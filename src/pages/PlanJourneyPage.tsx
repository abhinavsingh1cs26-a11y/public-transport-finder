import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  BookmarkCheck,
  Clock,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AiHelperPanel } from '../components/AiHelperPanel.tsx';
import { LocationLookup } from '../components/LocationLookup.tsx';
import { OsmMapInput } from '../components/OsmMapInput.tsx';
import { ApiClientError, transportService } from '../services/TransportService.ts';
import type {
  FocusedMapLocation,
  GeminiFlowResponse,
  JourneySearchResponse,
  MapPoint,
  OsmRoutePlan,
  OsmWaypointCategory,
  SavedOsmRoute,
  Stop,
  WeekdayFilter,
} from '../types/transport.ts';

interface PlanJourneyPageProps {
  stops: Stop[];
  stopsLoading: boolean;
  stopsError: string | null;
  favouriteIds: Set<string>;
  togglingRouteId: string | null;
  savedOsmRoutes: SavedOsmRoute[];
  savingOsmRoute: boolean;
  deletingOsmRouteId: string | null;
  initialOriginId?: string;
  initialDestinationId?: string;
  initialOsmRoute?: SavedOsmRoute | null;
  onToggleFavourite: (routeId: string) => void;
  onSaveOsmRoute: (plan: OsmRoutePlan) => void;
  onDeleteOsmRoute: (id: string) => void;
  onActiveOsmPlanChange: (plan: OsmRoutePlan | null) => void;
  onGeminiFlowSaved: (savedRoutes: SavedOsmRoute[]) => void;
  onViewRoute: (routeId: string) => void;
  onBrowseDirectory: () => void;
}

const WEEKDAY_OPTIONS: Array<{ value: WeekdayFilter; label: string }> = [
  { value: 'ALL', label: 'All Days' },
  { value: 'Mon-Fri', label: 'Mon-Fri' },
  { value: 'Saturday', label: 'Saturday' },
  { value: 'Sunday', label: 'Sunday' },
];

type WaypointFilter = 'ALL' | OsmWaypointCategory;

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}

function waypointCategoryLabel(category: OsmWaypointCategory): string {
  if (category === 'transit_stop') return 'Public Transport Stop';
  if (category === 'temple') return 'Temple / Place of Worship';
  return 'Crossing / Junction';
}

function waypointDotClass(category: OsmWaypointCategory): string {
  if (category === 'transit_stop') return 'bg-green-700';
  if (category === 'temple') return 'bg-violet-700';
  return 'bg-amber-700';
}

function coordsKey(origin: MapPoint, destination: MapPoint): string {
  return `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}->${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`;
}

export function PlanJourneyPage({
  stops,
  stopsLoading,
  stopsError,
  favouriteIds,
  togglingRouteId,
  savedOsmRoutes,
  savingOsmRoute,
  deletingOsmRouteId,
  initialOriginId = '',
  initialDestinationId = '',
  initialOsmRoute = null,
  onToggleFavourite,
  onSaveOsmRoute,
  onDeleteOsmRoute,
  onActiveOsmPlanChange,
  onGeminiFlowSaved,
  onViewRoute,
  onBrowseDirectory,
}: PlanJourneyPageProps) {
  const [originStopId, setOriginStopId] = useState(initialOriginId);
  const [destinationStopId, setDestinationStopId] = useState(initialDestinationId);
  const [weekday, setWeekday] = useState<WeekdayFilter>('ALL');
  const [afterTime, setAfterTime] = useState('');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<JourneySearchResponse | null>(null);
  const [focusedLocation, setFocusedLocation] = useState<FocusedMapLocation | null>(null);
  const [originPoint, setOriginPoint] = useState<MapPoint | null>(null);
  const [destinationPoint, setDestinationPoint] = useState<MapPoint | null>(null);

  const [osmPlan, setOsmPlan] = useState<OsmRoutePlan | null>(null);
  const [osmLoading, setOsmLoading] = useState(false);
  const [osmError, setOsmError] = useState<string | null>(null);
  const [waypointFilter, setWaypointFilter] = useState<WaypointFilter>('ALL');

  const [geminiFlowResult, setGeminiFlowResult] = useState<GeminiFlowResponse | null>(null);
  const [geminiFlowLoading, setGeminiFlowLoading] = useState(false);
  const [geminiFlowError, setGeminiFlowError] = useState<string | null>(null);
  const [autoSaveFlow, setAutoSaveFlow] = useState(true);
  const lastFlowKeyRef = useRef<string | null>(null);
  const activeFlowRequestIdRef = useRef(0);

  const findMatchingCuratedStop = useCallback(
    (lat: number, lng: number): Stop | null => {
      let best: Stop | null = null;
      let bestDist = Infinity;
      for (const stop of stops) {
        if (stop.lat === null || stop.lng === null) continue;
        const dist = haversineMeters(lat, lng, stop.lat, stop.lng);
        if (dist <= 400 && dist < bestDist) {
          bestDist = dist;
          best = stop;
        }
      }
      return best;
    },
    [stops]
  );

  const runJourneySearch = useCallback(
    async (orig: string, dest: string, day: WeekdayFilter, time: string) => {
      if (!orig || !dest) {
        setValidationError('Select both an origin stop and a destination stop.');
        return;
      }
      if (orig === dest) {
        setValidationError('Origin stop and destination stop must be different.');
        return;
      }

      setValidationError(null);
      setSearchError(null);
      setSearchLoading(true);
      try {
        const result = await transportService.planJourney({
          originStopId: orig,
          destinationStopId: dest,
          weekday: day,
          afterTime: time || undefined,
        });
        setSearchResult(result);
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.message
            : 'Could not search journeys. Please try again.';
        setSearchError(msg);
      } finally {
        setSearchLoading(false);
      }
    },
    []
  );

  const runUnifiedGeminiFlow = useCallback(
    async (options?: {
      customPrompt?: string;
      overrideAutoSave?: boolean;
      orig?: MapPoint | null;
      dest?: MapPoint | null;
    }) => {
      const origToSend = options?.orig !== undefined ? options.orig : originPoint;
      const destToSend = options?.dest !== undefined ? options.dest : destinationPoint;
      const promptToSend = options?.customPrompt?.trim() ?? '';

      if (!promptToSend && (!origToSend || !destToSend)) {
        setGeminiFlowError(
          'Pick Origin and Destination coordinates on Geoapify/Map first, or type a trip request for Gemini.'
        );
        return;
      }

      if (!promptToSend && origToSend && destToSend) {
        const separation = haversineMeters(
          origToSend.lat,
          origToSend.lng,
          destToSend.lat,
          destToSend.lng
        );
        if (separation < 10) {
          setOsmPlan(null);
          setGeminiFlowResult(null);
          const msg = 'Origin and destination locations must be different.';
          setGeminiFlowError(msg);
          setOsmError(msg);
          return;
        }
        lastFlowKeyRef.current = coordsKey(origToSend, destToSend);
      }

      const reqId = ++activeFlowRequestIdRef.current;
      setGeminiFlowLoading(true);
      setGeminiFlowError(null);
      setOsmLoading(true);
      setOsmError(null);

      try {
        const result = await transportService.runGeminiFlow({
          prompt: promptToSend || undefined,
          origin: origToSend
            ? { label: origToSend.label, lat: origToSend.lat, lng: origToSend.lng }
            : null,
          destination: destToSend
            ? { label: destToSend.label, lat: destToSend.lat, lng: destToSend.lng }
            : null,
          autoSave: options?.overrideAutoSave ?? autoSaveFlow,
        });

        if (reqId !== activeFlowRequestIdRef.current) return;

        const keptOriginalOrigin =
          Boolean(origToSend) &&
          Math.abs(result.origin.lat - origToSend!.lat) < 0.0001 &&
          Math.abs(result.origin.lng - origToSend!.lng) < 0.0001;
        const keptOriginalDest =
          Boolean(destToSend) &&
          Math.abs(result.destination.lat - destToSend!.lat) < 0.0001 &&
          Math.abs(result.destination.lng - destToSend!.lng) < 0.0001;

        let finalOriginPoint: MapPoint;
        let finalDestPoint: MapPoint;

        if (keptOriginalOrigin && origToSend) {
          finalOriginPoint = origToSend;
        } else {
          const matchedOrigStop = findMatchingCuratedStop(result.origin.lat, result.origin.lng);
          finalOriginPoint = {
            label: result.origin.label,
            lat: result.origin.lat,
            lng: result.origin.lng,
            source: result.coordinateSource,
            stopId: matchedOrigStop?.id ?? null,
          };
          setOriginPoint(finalOriginPoint);
          setOriginStopId(matchedOrigStop?.id ?? '');
        }

        if (keptOriginalDest && destToSend) {
          finalDestPoint = destToSend;
        } else {
          const matchedDestStop = findMatchingCuratedStop(
            result.destination.lat,
            result.destination.lng
          );
          finalDestPoint = {
            label: result.destination.label,
            lat: result.destination.lat,
            lng: result.destination.lng,
            source: result.coordinateSource,
            stopId: matchedDestStop?.id ?? null,
          };
          setDestinationPoint(finalDestPoint);
          setDestinationStopId(matchedDestStop?.id ?? '');
        }

        if (!keptOriginalOrigin || !keptOriginalDest) {
          setSearchResult(null);
          setFocusedLocation(null);
          const origId = finalOriginPoint.stopId ?? '';
          const destId = finalDestPoint.stopId ?? '';
          if (origId && destId && origId !== destId) {
            void runJourneySearch(origId, destId, weekday, afterTime);
          }
        }

        lastFlowKeyRef.current = coordsKey(finalOriginPoint, finalDestPoint);
        setValidationError(null);
        setGeminiFlowResult(result);
        setOsmPlan(result.osmPlan);
        setWaypointFilter('ALL');

        if (result.savedRoutes) {
          onGeminiFlowSaved(result.savedRoutes);
        }
      } catch (err) {
        if (reqId !== activeFlowRequestIdRef.current) return;
        const msg =
          err instanceof ApiClientError
            ? err.message
            : 'Unable to complete the Gemini connected route flow.';
        setGeminiFlowError(msg);
        setOsmError(msg);
      } finally {
        if (reqId === activeFlowRequestIdRef.current) {
          setGeminiFlowLoading(false);
          setOsmLoading(false);
        }
      }
    },
    [
      originPoint,
      destinationPoint,
      autoSaveFlow,
      findMatchingCuratedStop,
      runJourneySearch,
      weekday,
      afterTime,
      onGeminiFlowSaved,
    ]
  );

  useEffect(() => {
    if (initialOriginId) {
      setOriginStopId(initialOriginId);
      const stop = stops.find((s) => s.id === initialOriginId);
      if (stop && stop.lat !== null && stop.lng !== null) {
        setOriginPoint({
          label: stop.name,
          subtitle: stop.landmark,
          lat: stop.lat,
          lng: stop.lng,
          source: 'CURATED_STOP',
          stopId: stop.id,
        });
      }
    }
    if (initialDestinationId) {
      setDestinationStopId(initialDestinationId);
      const stop = stops.find((s) => s.id === initialDestinationId);
      if (stop && stop.lat !== null && stop.lng !== null) {
        setDestinationPoint({
          label: stop.name,
          subtitle: stop.landmark,
          lat: stop.lat,
          lng: stop.lng,
          source: 'CURATED_STOP',
          stopId: stop.id,
        });
      }
    }
  }, [initialOriginId, initialDestinationId, stops]);

  useEffect(() => {
    if (!initialOsmRoute) return;
    setOriginStopId('');
    setDestinationStopId('');
    setSearchResult(null);
    setValidationError(null);
    const loadedOrigin: MapPoint = {
      label: initialOsmRoute.origin.label,
      lat: initialOsmRoute.origin.lat,
      lng: initialOsmRoute.origin.lng,
      source: 'SAVED_OSM_ROUTE',
      stopId: null,
    };
    const loadedDest: MapPoint = {
      label: initialOsmRoute.destination.label,
      lat: initialOsmRoute.destination.lat,
      lng: initialOsmRoute.destination.lng,
      source: 'SAVED_OSM_ROUTE',
      stopId: null,
    };
    lastFlowKeyRef.current = coordsKey(loadedOrigin, loadedDest);
    setOriginPoint(loadedOrigin);
    setDestinationPoint(loadedDest);
    setOsmPlan(initialOsmRoute);
    setOsmError(null);
    setOsmLoading(false);
    setGeminiFlowResult(null);
    setGeminiFlowError(null);
    setGeminiFlowLoading(false);
    setWaypointFilter('ALL');
  }, [initialOsmRoute]);

  // Automatically run Gemini-managed flow when originally selected Origin and Destination are both set
  useEffect(() => {
    if (!originPoint || !destinationPoint) {
      lastFlowKeyRef.current = null;
      setOsmPlan(null);
      setOsmError(null);
      setOsmLoading(false);
      setGeminiFlowResult(null);
      setGeminiFlowError(null);
      setGeminiFlowLoading(false);
      return;
    }

    const separation = haversineMeters(
      originPoint.lat,
      originPoint.lng,
      destinationPoint.lat,
      destinationPoint.lng
    );
    if (separation < 10) {
      lastFlowKeyRef.current = null;
      setOsmPlan(null);
      setOsmError(null);
      setGeminiFlowResult(null);
      setGeminiFlowError(null);
      return;
    }

    const key = coordsKey(originPoint, destinationPoint);
    if (lastFlowKeyRef.current === key) {
      return;
    }

    if (
      osmPlan &&
      Math.abs(osmPlan.origin.lat - originPoint.lat) < 0.00001 &&
      Math.abs(osmPlan.origin.lng - originPoint.lng) < 0.00001 &&
      Math.abs(osmPlan.destination.lat - destinationPoint.lat) < 0.00001 &&
      Math.abs(osmPlan.destination.lng - destinationPoint.lng) < 0.00001
    ) {
      lastFlowKeyRef.current = key;
      return;
    }

    void runUnifiedGeminiFlow({
      orig: originPoint,
      dest: destinationPoint,
      overrideAutoSave: false,
    });
  }, [originPoint, destinationPoint, osmPlan, runUnifiedGeminiFlow]);

  useEffect(() => {
    onActiveOsmPlanChange(osmPlan);
  }, [osmPlan, onActiveOsmPlanChange]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (originStopId && destinationStopId && originStopId === destinationStopId) {
      setValidationError('Origin stop and destination stop must be different.');
      return;
    }

    const hasCuratedPair = Boolean(originStopId && destinationStopId);
    const hasMapPair = Boolean(originPoint && destinationPoint);

    if (!hasCuratedPair && !hasMapPair) {
      setValidationError(
        'Select both an origin and destination (via dropdown, Geoapify lookup, map click, or Gemini Flow).'
      );
      return;
    }

    if (originPoint && destinationPoint) {
      const separation = haversineMeters(
        originPoint.lat,
        originPoint.lng,
        destinationPoint.lat,
        destinationPoint.lng
      );
      if (separation < 10) {
        setValidationError('Origin and destination locations must be different.');
        return;
      }
    }

    setValidationError(null);

    const tasks: Array<Promise<unknown>> = [];
    if (hasCuratedPair) {
      tasks.push(runJourneySearch(originStopId, destinationStopId, weekday, afterTime));
    }
    if (hasMapPair) {
      tasks.push(
        runUnifiedGeminiFlow({
          orig: originPoint,
          dest: destinationPoint,
          overrideAutoSave: false,
        })
      );
    }
    await Promise.all(tasks);
  }

  function handleSwap() {
    const nextOrigin = destinationStopId;
    const nextDestination = originStopId;
    const nextOriginPoint = destinationPoint;
    const nextDestinationPoint = originPoint;

    lastFlowKeyRef.current = null;
    setOriginStopId(nextOrigin);
    setDestinationStopId(nextDestination);
    setOriginPoint(nextOriginPoint);
    setDestinationPoint(nextDestinationPoint);
    setOsmPlan(null);
    setGeminiFlowResult(null);
    setGeminiFlowError(null);
    setValidationError(null);

    if (nextOrigin && nextDestination && nextOrigin !== nextDestination) {
      void runJourneySearch(nextOrigin, nextDestination, weekday, afterTime);
    } else {
      setSearchResult(null);
    }
  }

  function handleReset() {
    activeFlowRequestIdRef.current += 1;
    lastFlowKeyRef.current = null;
    setOriginStopId('');
    setDestinationStopId('');
    setOriginPoint(null);
    setDestinationPoint(null);
    setOsmPlan(null);
    setOsmError(null);
    setOsmLoading(false);
    setGeminiFlowResult(null);
    setGeminiFlowError(null);
    setGeminiFlowLoading(false);
    setWaypointFilter('ALL');
    setWeekday('ALL');
    setAfterTime('');
    setValidationError(null);
    setSearchError(null);
    setSearchResult(null);
    setFocusedLocation(null);
  }

  function handleApplyMapPoint(
    role: 'origin' | 'destination',
    point: MapPoint,
    stopId?: string | null
  ) {
    setOsmPlan(null);
    setGeminiFlowResult(null);
    setGeminiFlowError(null);
    if (role === 'origin') {
      setOriginPoint(point);
      if (stopId !== undefined) {
        setOriginStopId(stopId ?? '');
      }
    } else {
      setDestinationPoint(point);
      if (stopId !== undefined) {
        setDestinationStopId(stopId ?? '');
      }
    }

    const nextOriginId = role === 'origin' ? (stopId ?? '') : originStopId;
    const nextDestId = role === 'destination' ? (stopId ?? '') : destinationStopId;

    if (nextOriginId && nextDestId) {
      if (nextOriginId === nextDestId) {
        setValidationError('Origin stop and destination stop must be different.');
        setSearchResult(null);
      } else {
        void runJourneySearch(nextOriginId, nextDestId, weekday, afterTime);
      }
    } else {
      setValidationError(null);
      setSearchResult(null);
    }
  }

  function handleApplyLookupStop(role: 'origin' | 'destination', stopId: string) {
    setOsmPlan(null);
    setGeminiFlowResult(null);
    setGeminiFlowError(null);
    const stop = stops.find((s) => s.id === stopId);
    const pt: MapPoint | null =
      stop && stop.lat !== null && stop.lng !== null
        ? {
            label: stop.name,
            subtitle: stop.landmark,
            lat: stop.lat,
            lng: stop.lng,
            source: 'CURATED_STOP',
            stopId: stop.id,
          }
        : null;

    if (role === 'origin') {
      setOriginStopId(stopId);
      if (pt) setOriginPoint(pt);
    } else {
      setDestinationStopId(stopId);
      if (pt) setDestinationPoint(pt);
    }

    const nextOrigin = role === 'origin' ? stopId : originStopId;
    const nextDestination = role === 'destination' ? stopId : destinationStopId;

    if (nextOrigin && nextDestination) {
      if (nextOrigin === nextDestination) {
        setValidationError('Origin stop and destination stop must be different.');
        setSearchResult(null);
      } else {
        void runJourneySearch(nextOrigin, nextDestination, weekday, afterTime);
      }
    } else {
      setValidationError(null);
      setSearchResult(null);
    }
  }

  const matchedSavedOsmRoute = useMemo(() => {
    if (!osmPlan) return null;
    return (
      savedOsmRoutes.find(
        (saved) =>
          Math.abs(saved.origin.lat - osmPlan.origin.lat) < 0.0002 &&
          Math.abs(saved.origin.lng - osmPlan.origin.lng) < 0.0002 &&
          Math.abs(saved.destination.lat - osmPlan.destination.lat) < 0.0002 &&
          Math.abs(saved.destination.lng - osmPlan.destination.lng) < 0.0002
      ) ?? null
    );
  }, [osmPlan, savedOsmRoutes]);

  const waypointCounts = useMemo(() => {
    const waypoints = osmPlan?.waypoints ?? [];
    return {
      all: waypoints.length,
      transit_stop: waypoints.filter((w) => w.category === 'transit_stop').length,
      crossing: waypoints.filter((w) => w.category === 'crossing').length,
      temple: waypoints.filter((w) => w.category === 'temple').length,
    };
  }, [osmPlan]);

  const filteredWaypoints = useMemo(() => {
    const waypoints = osmPlan?.waypoints ?? [];
    if (waypointFilter === 'ALL') return waypoints;
    return waypoints.filter((w) => w.category === waypointFilter);
  }, [osmPlan, waypointFilter]);

  const selectedOrigin = stops.find((s) => s.id === originStopId);
  const selectedDestination = stops.find((s) => s.id === destinationStopId);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Plan a Campus Journey
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600 leading-relaxed">
          Find direct stop-to-stop campus routes or pick any origin and destination to map OpenStreetMap corridors, public transport stops, crossings, and temples.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <aside className="space-y-6 lg:col-span-5">
          <LocationLookup
            originPoint={originPoint}
            destinationPoint={destinationPoint}
            onApplyMapPoint={handleApplyMapPoint}
            onFocusMapLocation={(loc) => setFocusedLocation(loc)}
          />
          <OsmMapInput
            stops={stops}
            mode="picker"
            originStopId={originStopId}
            destinationStopId={destinationStopId}
            originPoint={originPoint}
            destinationPoint={destinationPoint}
            focusedLocation={focusedLocation}
            highlightSegmentStops={searchResult?.journeys[0]?.segmentStops ?? []}
            osmRouteGeometry={osmPlan?.geometry ?? []}
            osmWaypoints={osmPlan?.waypoints ?? []}
            onSelectStop={handleApplyLookupStop}
            onSelectMapPoint={handleApplyMapPoint}
          />
          <section
            aria-label="Route Directory Sync"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-xs"
          >
            <div className="min-w-0">
              <div className="font-semibold text-slate-900">
                2b. Route Directory (Updated Coordinates)
              </div>
              <div className="truncate text-slate-600">
                {osmPlan
                  ? `Synced: ${osmPlan.label} · ${osmPlan.waypoints.length} stops ready`
                  : 'Select origin & destination to sync corridor to Route Directory'}
              </div>
            </div>
            <button
              type="button"
              onClick={onBrowseDirectory}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:border-blue-700 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              <span>Open Route Directory</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </section>
          <AiHelperPanel
            originStopId={originStopId}
            destinationStopId={destinationStopId}
            originPoint={originPoint}
            destinationPoint={destinationPoint}
            currentOsmPlan={osmPlan}
            flowResult={geminiFlowResult}
            flowLoading={geminiFlowLoading}
            flowError={geminiFlowError}
            autoSave={autoSaveFlow}
            onAutoSaveChange={setAutoSaveFlow}
            onExecuteGeminiFlow={(customPrompt, overrideAutoSave) =>
              runUnifiedGeminiFlow({
                customPrompt,
                overrideAutoSave,
                orig: originPoint,
                dest: destinationPoint,
              })
            }
            onViewRoute={onViewRoute}
            onOpenRouteDirectory={onBrowseDirectory}
          />
        </aside>

        <div className="space-y-6 lg:col-span-7">
          <section
            aria-labelledby="journey-planner-form-heading"
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2
                id="journey-planner-form-heading"
                className="text-base font-semibold text-slate-900"
              >
                3. Stop-to-Stop Route Finder
              </h2>
              <span className="text-xs font-medium text-slate-500">
                Gemini-Managed Flow · Original Origin & Destination
              </span>
            </div>

            {stopsError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{stopsError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                <div>
                  <label
                    htmlFor="origin-stop-select"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Origin Stop
                  </label>
                  <select
                    id="origin-stop-select"
                    value={originStopId || (originPoint ? '__CUSTOM__' : '')}
                    disabled={stopsLoading}
                    onChange={(e) => {
                      const nextOrigin = e.target.value;
                      if (nextOrigin === '__CUSTOM__') return;
                      setOriginStopId(nextOrigin);
                      setOsmPlan(null);
                      const stop = stops.find((s) => s.id === nextOrigin);
                      setOriginPoint(
                        stop && stop.lat !== null && stop.lng !== null
                          ? {
                              label: stop.name,
                              subtitle: stop.landmark,
                              lat: stop.lat,
                              lng: stop.lng,
                              source: 'CURATED_STOP',
                              stopId: stop.id,
                            }
                          : null
                      );
                      setSearchResult(null);
                      if (nextOrigin && destinationStopId && nextOrigin === destinationStopId) {
                        setValidationError('Origin stop and destination stop must be different.');
                      } else {
                        setValidationError(null);
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50"
                  >
                    <option value="">
                      {stopsLoading ? 'Loading stops...' : 'Select origin stop'}
                    </option>
                    {originPoint && !originStopId && (
                      <option value="__CUSTOM__">
                        {originPoint.label} (Geoapify / Map)
                      </option>
                    )}
                    {stops.map((stop) => (
                      <option key={stop.id} value={stop.id}>
                        {stop.name}
                      </option>
                    ))}
                  </select>
                  {selectedOrigin ? (
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {selectedOrigin.landmark}
                    </p>
                  ) : originPoint ? (
                    <p className="mt-1 truncate font-mono text-[11px] text-blue-700 tabular-nums">
                      {originPoint.lat.toFixed(5)}, {originPoint.lng.toFixed(5)} · Map / Geoapify
                    </p>
                  ) : null}
                </div>

                <div className="flex justify-center sm:pb-0.5">
                  <button
                    type="button"
                    onClick={handleSwap}
                    aria-label="Swap origin and destination stops"
                    title="Swap origin and destination"
                    className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700"
                  >
                    <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="destination-stop-select"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Destination Stop
                  </label>
                  <select
                    id="destination-stop-select"
                    value={destinationStopId || (destinationPoint ? '__CUSTOM__' : '')}
                    disabled={stopsLoading}
                    onChange={(e) => {
                      const nextDest = e.target.value;
                      if (nextDest === '__CUSTOM__') return;
                      setDestinationStopId(nextDest);
                      setOsmPlan(null);
                      const stop = stops.find((s) => s.id === nextDest);
                      setDestinationPoint(
                        stop && stop.lat !== null && stop.lng !== null
                          ? {
                              label: stop.name,
                              subtitle: stop.landmark,
                              lat: stop.lat,
                              lng: stop.lng,
                              source: 'CURATED_STOP',
                              stopId: stop.id,
                            }
                          : null
                      );
                      setSearchResult(null);
                      if (originStopId && nextDest && originStopId === nextDest) {
                        setValidationError('Origin stop and destination stop must be different.');
                      } else {
                        setValidationError(null);
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 disabled:bg-slate-50"
                  >
                    <option value="">
                      {stopsLoading ? 'Loading stops...' : 'Select destination stop'}
                    </option>
                    {destinationPoint && !destinationStopId && (
                      <option value="__CUSTOM__">
                        {destinationPoint.label} (Geoapify / Map)
                      </option>
                    )}
                    {stops.map((stop) => (
                      <option key={stop.id} value={stop.id}>
                        {stop.name}
                      </option>
                    ))}
                  </select>
                  {selectedDestination ? (
                    <p className="mt-1 truncate text-xs text-slate-500">
                      {selectedDestination.landmark}
                    </p>
                  ) : destinationPoint ? (
                    <p className="mt-1 truncate font-mono text-[11px] text-rose-700 tabular-nums">
                      {destinationPoint.lat.toFixed(5)}, {destinationPoint.lng.toFixed(5)} · Map / Geoapify
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Service Day Filter (Optional)
                  </span>
                  <div
                    role="group"
                    aria-label="Select service day"
                    className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
                  >
                    {WEEKDAY_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setWeekday(option.value)}
                        className={`flex-1 cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          weekday === option.value
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="after-time-input"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Depart After (Optional)
                  </label>
                  <input
                    id="after-time-input"
                    type="time"
                    value={afterTime}
                    onChange={(e) => setAfterTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
              </div>

              {validationError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{validationError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOsmPlan(null);
                      setOriginStopId('stop_01');
                      setDestinationStopId('stop_10');
                      setWeekday('Mon-Fri');
                      setAfterTime('');
                      const origStop = stops.find((s) => s.id === 'stop_01');
                      const destStop = stops.find((s) => s.id === 'stop_10');
                      if (origStop && origStop.lat !== null && origStop.lng !== null) {
                        setOriginPoint({
                          label: origStop.name,
                          subtitle: origStop.landmark,
                          lat: origStop.lat,
                          lng: origStop.lng,
                          source: 'CURATED_STOP',
                          stopId: origStop.id,
                        });
                      }
                      if (destStop && destStop.lat !== null && destStop.lng !== null) {
                        setDestinationPoint({
                          label: destStop.name,
                          subtitle: destStop.landmark,
                          lat: destStop.lat,
                          lng: destStop.lng,
                          source: 'CURATED_STOP',
                          stopId: destStop.id,
                        });
                      }
                      void runJourneySearch('stop_01', 'stop_10', 'Mon-Fri', '');
                    }}
                    className="cursor-pointer text-xs font-medium text-blue-700 hover:text-blue-900"
                  >
                    Try: North Gate to Rail Station
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="submit"
                    disabled={searchLoading || osmLoading || geminiFlowLoading || stopsLoading}
                    className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                  >
                    {searchLoading || osmLoading || geminiFlowLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Finding Stops & Routes</span>
                      </>
                    ) : (
                      <span>Find Stops & Routes</span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {(osmLoading || geminiFlowLoading || osmError || geminiFlowError || osmPlan) && (
            <section
              aria-labelledby="osm-corridor-heading"
              className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Navigation className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                    <h2
                      id="osm-corridor-heading"
                      className="text-base font-semibold text-slate-900"
                    >
                      OpenStreetMap Corridor & Major Points
                    </h2>
                  </div>
                  {osmPlan && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="font-medium text-slate-900">{osmPlan.label}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDistance(osmPlan.distanceMeters)}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="tabular-nums">
                        ~{formatDuration(osmPlan.durationSeconds)} corridor travel
                      </span>
                    </div>
                  )}
                </div>

                {osmPlan && (
                  <button
                    type="button"
                    disabled={
                      savingOsmRoute ||
                      (matchedSavedOsmRoute !== null &&
                        deletingOsmRouteId === matchedSavedOsmRoute.id)
                    }
                    onClick={() => {
                      if (matchedSavedOsmRoute) {
                        onDeleteOsmRoute(matchedSavedOsmRoute.id);
                      } else {
                        onSaveOsmRoute(osmPlan);
                      }
                    }}
                    className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      matchedSavedOsmRoute
                        ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-blue-700 hover:text-blue-700'
                    }`}
                  >
                    {savingOsmRoute ||
                    (matchedSavedOsmRoute &&
                      deletingOsmRouteId === matchedSavedOsmRoute.id) ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : matchedSavedOsmRoute ? (
                      <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {matchedSavedOsmRoute ? 'Saved in Directory' : 'Save Route for Later'}
                    </span>
                  </button>
                )}
              </div>

              {(osmLoading || geminiFlowLoading) && (
                <div className="flex items-center gap-2.5 text-xs text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-700" aria-hidden="true" />
                  <span>
                    Gemini is routing your original endpoints through OpenStreetMap, Route Directory, and Stop-to-Stop Finder...
                  </span>
                </div>
              )}

              {(osmError || geminiFlowError) && !(osmLoading || geminiFlowLoading) && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    <span>{geminiFlowError || osmError}</span>
                  </div>
                  {originPoint && destinationPoint && (
                    <button
                      type="button"
                      onClick={() =>
                        void runUnifiedGeminiFlow({
                          orig: originPoint,
                          dest: destinationPoint,
                          overrideAutoSave: false,
                        })
                      }
                      className="cursor-pointer rounded-md border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-100 whitespace-nowrap"
                    >
                      Retry Gemini Flow
                    </button>
                  )}
                </div>
              )}

              {osmPlan && !(osmLoading || geminiFlowLoading) && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">{osmPlan.fare_note}</p>
                    <button
                      type="button"
                      onClick={onBrowseDirectory}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                    >
                      <span>Open in Route Directory</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {geminiFlowResult?.directoryContext.stopToStopGuidance && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-3.5 py-2.5 text-xs text-slate-800 space-y-1">
                      <div className="font-semibold text-blue-900">
                        Gemini Stop-to-Stop Guidance · {geminiFlowResult.model}
                      </div>
                      <p className="leading-relaxed text-slate-700">
                        {geminiFlowResult.directoryContext.stopToStopGuidance}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Ordered Major Stops Between Origin & Destination ({waypointCounts.all})
                    </span>

                    <div
                      role="group"
                      aria-label="Filter discovered OpenStreetMap points"
                      className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
                    >
                      {(
                        [
                          { key: 'ALL', label: `All (${waypointCounts.all})` },
                          {
                            key: 'transit_stop',
                            label: `Transit Stops (${waypointCounts.transit_stop})`,
                          },
                          {
                            key: 'crossing',
                            label: `Crossings (${waypointCounts.crossing})`,
                          },
                          {
                            key: 'temple',
                            label: `Temples (${waypointCounts.temple})`,
                          },
                        ] as Array<{ key: WaypointFilter; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setWaypointFilter(tab.key)}
                          className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            waypointFilter === tab.key
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <ol className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                    <li className="flex items-start justify-between gap-3 bg-blue-50/50 px-3.5 py-2.5 text-xs">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="inline-flex h-5 w-12 shrink-0 items-center justify-center rounded bg-blue-700 font-semibold text-white">
                          Origin
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">
                            {osmPlan.origin.label}
                          </div>
                          <div className="text-slate-600">Starting point</div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                        {osmPlan.origin.lat.toFixed(4)}, {osmPlan.origin.lng.toFixed(4)}
                      </span>
                    </li>

                    {filteredWaypoints.length === 0 ? (
                      <li className="px-3.5 py-3 text-xs text-slate-500">
                        No points found in this category between Origin and Destination. Switch to "All".
                      </li>
                    ) : (
                      filteredWaypoints.map((wp, idx) => (
                        <li key={wp.id}>
                          <button
                            type="button"
                            onClick={() =>
                              setFocusedLocation({
                                label: wp.name,
                                subtitle: wp.detail,
                                lat: wp.lat,
                                lng: wp.lng,
                                source: 'OPENSTREETMAP_NOMINATIM',
                                nearestStop: null,
                              })
                            }
                            className="flex w-full cursor-pointer items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                                {idx + 1}
                              </span>
                              <span
                                className={`mt-2 h-2 w-2 shrink-0 rounded-full ${waypointDotClass(
                                  wp.category
                                )}`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-slate-900">
                                  {wp.name}
                                </div>
                                <div className="mt-0.5 text-xs text-slate-500">
                                  {waypointCategoryLabel(wp.category)} · {wp.detail}
                                </div>
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                              {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                            </span>
                          </button>
                        </li>
                      ))
                    )}

                    <li className="flex items-start justify-between gap-3 bg-rose-50/50 px-3.5 py-2.5 text-xs">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="inline-flex h-5 w-12 shrink-0 items-center justify-center rounded bg-rose-700 font-semibold text-white">
                          Dest
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">
                            {osmPlan.destination.label}
                          </div>
                          <div className="text-slate-600">Destination point</div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                        {osmPlan.destination.lat.toFixed(4)}, {osmPlan.destination.lng.toFixed(4)}
                      </span>
                    </li>
                  </ol>
                </div>
              )}
            </section>
          )}

          {searchError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">Journey lookup failed</p>
                <p className="mt-0.5 text-xs text-red-700">{searchError}</p>
              </div>
            </div>
          )}

          {searchLoading && (
            <div
              aria-busy="true"
              aria-label="Searching direct routes"
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
            >
              <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
              <div className="h-24 w-full animate-pulse rounded bg-slate-100" />
            </div>
          )}

          {!searchLoading && !searchResult && !searchError && !osmPlan && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center sm:text-left">
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <Compass className="h-6 w-6 shrink-0 text-blue-700" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Ready for stop-to-stop or OpenStreetMap planning
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Choose campus stops above or use Geoapify & OpenStreetMap on the right to pick any origin and destination, inspect transit stops, crossings, and temples, and save routes for later.
                  </p>
                </div>
              </div>
            </div>
          )}

          {!searchLoading && searchResult && (
            <section aria-label="Journey search results" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  {searchResult.originStop.name} to {searchResult.destinationStop.name}
                </h2>
                <span className="text-xs font-medium text-slate-500">
                  {searchResult.journeys.length}{' '}
                  {searchResult.journeys.length === 1 ? 'direct route' : 'direct routes'} ·
                  Static Schedule
                </span>
              </div>

              {searchResult.journeys.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <h3 className="text-base font-semibold text-slate-900">
                    No direct ordered route found
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    No single curated shuttle travels directly from{' '}
                    <span className="font-medium text-slate-900">
                      {searchResult.originStop.name}
                    </span>{' '}
                    to{' '}
                    <span className="font-medium text-slate-900">
                      {searchResult.destinationStop.name}
                    </span>{' '}
                    in that stop sequence direction. Inspect the OpenStreetMap corridor above or browse the full Route Directory.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onBrowseDirectory}
                      className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Open Route Directory
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {searchResult.journeys.map((match) => {
                    const isSaved = favouriteIds.has(match.route.id);
                    const isToggling = togglingRouteId === match.route.id;

                    return (
                      <article
                        key={match.route.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                          <div>
                            <h3 className="text-lg font-semibold text-slate-900">
                              {match.route.label}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                              <span>{match.stopCount} stops on segment</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span>{match.route.fare_note}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => onToggleFavourite(match.route.id)}
                              className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                                isSaved
                                  ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {isToggling ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : isSaved ? (
                                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{isSaved ? 'Saved' : 'Save Route'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onViewRoute(match.route.id)}
                              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                            >
                              <span>Route Details</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <div className="mb-2.5 text-xs font-semibold text-slate-700">
                            Ordered Stops Along Segment
                          </div>
                          <ol className="space-y-2">
                            {match.segmentStops.map((seg, idx) => {
                              const isEndpoint =
                                idx === 0 || idx === match.segmentStops.length - 1;
                              return (
                                <li
                                  key={`${match.route.id}-${seg.stop_id}`}
                                  className="flex items-start gap-3 text-sm"
                                >
                                  <span
                                    className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-xs font-semibold tabular-nums ${
                                      isEndpoint
                                        ? 'bg-blue-700 text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {seg.sequence}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={
                                          isEndpoint
                                            ? 'font-semibold text-slate-900'
                                            : 'font-medium text-slate-800'
                                        }
                                      >
                                        {seg.stop.name}
                                      </span>
                                      {idx === 0 && (
                                        <span className="text-xs font-medium text-blue-700">
                                          Board here
                                        </span>
                                      )}
                                      {idx === match.segmentStops.length - 1 && (
                                        <span className="text-xs font-medium text-slate-600">
                                          Exit here
                                        </span>
                                      )}
                                    </div>
                                    <p className="flex items-center gap-1 text-xs text-slate-500">
                                      <MapPin className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                                      <span>{seg.stop.landmark}</span>
                                    </p>
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        </div>

                        <div className="border-t border-slate-100 pt-4">
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                              <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                              <span>
                                Static Schedule Departures ({match.schedule_type})
                              </span>
                            </div>
                            <span className="text-xs text-slate-500">
                              Fixed timetable · No live GPS
                            </span>
                          </div>

                          {match.departures.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              No static departures remain for the selected day/time filter. Clear the "Depart After" filter or switch service day.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {match.departures.map((dep) => (
                                <span
                                  key={`${dep.route_id}-${dep.weekday}-${dep.time}`}
                                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-800 tabular-nums"
                                >
                                  <span className="text-slate-500">{dep.weekday}</span>
                                  <span className="font-semibold">{dep.time}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
