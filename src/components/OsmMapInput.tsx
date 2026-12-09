import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Check, Crosshair, LocateFixed, MapPin, Navigation } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { transportService } from '../services/TransportService.ts';
import type {
  FocusedMapLocation,
  MapPoint,
  OsmRoutePlan,
  OsmWaypoint,
  RouteStopWithDetails,
  RouteWithDetails,
  Stop,
} from '../types/transport.ts';

interface OsmMapInputProps {
  stops: Stop[];
  mode: 'picker' | 'route' | 'directory';
  originStopId?: string;
  destinationStopId?: string;
  originPoint?: MapPoint | null;
  destinationPoint?: MapPoint | null;
  focusedLocation?: FocusedMapLocation | null;
  highlightSegmentStops?: RouteStopWithDetails[];
  osmRouteGeometry?: Array<[number, number]>;
  osmWaypoints?: OsmWaypoint[];
  routeStops?: RouteStopWithDetails[];
  directoryRoutes?: RouteWithDetails[];
  selectedDirectoryRouteId?: string | null;
  selectedSavedOsmRoute?: OsmRoutePlan | null;
  onSelectStop?: (role: 'origin' | 'destination', stopId: string) => void;
  onSelectMapPoint?: (
    role: 'origin' | 'destination',
    point: MapPoint,
    stopId?: string | null
  ) => void;
  onSelectRouteOrigin?: (stopId: string) => void;
  onSelectDirectoryRoute?: (routeId: string) => void;
}

const DEFAULT_CENTER: [number, number] = [42.3612, -71.0905];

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

function waypointColor(category: OsmWaypoint['category']): string {
  if (category === 'transit_stop') return '#15803d'; // green: public transport stop
  if (category === 'temple') return '#6d28d9'; // violet: temple / landmark
  return '#b45309'; // amber: crossing / junction
}

function waypointLabel(category: OsmWaypoint['category']): string {
  if (category === 'transit_stop') return 'Transit Stop';
  if (category === 'temple') return 'Temple / Landmark';
  return 'Crossing / Junction';
}

export function OsmMapInput({
  stops,
  mode,
  originStopId = '',
  destinationStopId = '',
  originPoint = null,
  destinationPoint = null,
  focusedLocation = null,
  highlightSegmentStops = [],
  osmRouteGeometry = [],
  osmWaypoints = [],
  routeStops = [],
  directoryRoutes = [],
  selectedDirectoryRouteId = null,
  selectedSavedOsmRoute = null,
  onSelectStop,
  onSelectMapPoint,
  onSelectRouteOrigin,
  onSelectDirectoryRoute,
}: OsmMapInputProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  const [pickRole, setPickRole] = useState<'origin' | 'destination'>('origin');
  const [clickedCoords, setClickedCoords] = useState<{
    lat: number;
    lng: number;
    label?: string;
    nearestStop?: Stop | null;
  } | null>(null);
  const [inspectedStop, setInspectedStop] = useState<Stop | null>(null);
  const [inspectedWaypoint, setInspectedWaypoint] = useState<OsmWaypoint | null>(null);

  const pickRoleRef = useRef(pickRole);
  pickRoleRef.current = pickRole;

  const destinationPointRef = useRef(destinationPoint);
  destinationPointRef.current = destinationPoint;

  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;

  const onSelectMapPointRef = useRef(onSelectMapPoint);
  onSelectMapPointRef.current = onSelectMapPoint;

  const onSelectDirectoryRouteRef = useRef(onSelectDirectoryRoute);
  onSelectDirectoryRouteRef.current = onSelectDirectoryRoute;

  const stopsRef = useRef(stops);
  stopsRef.current = stops;

  const markerClickTimestampRef = useRef(0);

  const straightLineDistance = useMemo(() => {
    if (!originPoint || !destinationPoint) return null;
    return haversineMeters(
      originPoint.lat,
      originPoint.lng,
      destinationPoint.lat,
      destinationPoint.lng
    );
  }, [originPoint, destinationPoint]);

  const activePin = useMemo(() => {
    if (clickedCoords) {
      return {
        lat: clickedCoords.lat,
        lng: clickedCoords.lng,
        label: clickedCoords.label ?? `Map pin (${clickedCoords.lat}, ${clickedCoords.lng})`,
        sourceLabel: 'Map Click',
        nearestStopOverride: clickedCoords.nearestStop ?? null,
      };
    }
    if (focusedLocation) {
      return {
        lat: focusedLocation.lat,
        lng: focusedLocation.lng,
        label: focusedLocation.label,
        sourceLabel:
          focusedLocation.source === 'GEOAPIFY_API'
            ? 'Geoapify Coordinates'
            : focusedLocation.source === 'OPENSTREETMAP_NOMINATIM'
              ? 'OpenStreetMap Coordinates'
              : 'Stop Coordinates',
        nearestStopOverride: focusedLocation.nearestStop,
      };
    }
    return null;
  }, [clickedCoords, focusedLocation]);

  const nearestCampusStop = useMemo(() => {
    if (!activePin) return null;
    if (
      activePin.nearestStopOverride &&
      activePin.nearestStopOverride.lat !== null &&
      activePin.nearestStopOverride.lng !== null
    ) {
      const dist = haversineMeters(
        activePin.lat,
        activePin.lng,
        activePin.nearestStopOverride.lat,
        activePin.nearestStopOverride.lng
      );
      if (dist <= 25000) {
        return { stop: activePin.nearestStopOverride, distanceMeters: dist };
      }
    }
    let best: { stop: Stop; distanceMeters: number } | null = null;
    for (const stop of stops) {
      if (stop.lat === null || stop.lng === null) continue;
      const dist = haversineMeters(activePin.lat, activePin.lng, stop.lat, stop.lng);
      if (!best || dist < best.distanceMeters) {
        best = { stop, distanceMeters: dist };
      }
    }
    if (best && best.distanceMeters <= 25000) {
      return best;
    }
    return null;
  }, [activePin, stops]);

  // Initialize Leaflet + OpenStreetMap map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 15,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    if (mode === 'picker') {
      map.on('click', (event: L.LeafletMouseEvent) => {
        if (Date.now() - markerClickTimestampRef.current < 150) {
          return;
        }
        const lat = Number(event.latlng.lat.toFixed(5));
        const lng = Number(event.latlng.lng.toFixed(5));
        const activeRole = pickRoleRef.current;

        setClickedCoords({ lat, lng });
        setInspectedStop(null);
        setInspectedWaypoint(null);

        if (onSelectMapPointRef.current) {
          let matchedStopId: string | null = null;
          for (const stop of stopsRef.current) {
            if (stop.lat !== null && stop.lng !== null) {
              if (haversineMeters(lat, lng, stop.lat, stop.lng) <= 25000) {
                matchedStopId = stop.id;
                break;
              }
            }
          }
          onSelectMapPointRef.current(
            activeRole,
            {
              label: `Map pin (${lat}, ${lng})`,
              lat,
              lng,
              source: 'MAP_CLICK',
              stopId: matchedStopId,
            },
            matchedStopId
          );
          if (activeRole === 'origin' && !destinationPointRef.current) {
            setPickRole('destination');
          }
        }

        void transportService
          .reverseGeocode(lat, lng)
          .then((res) => {
            setClickedCoords((prev) =>
              prev && prev.lat === lat && prev.lng === lng
                ? { lat, lng, label: res.label, nearestStop: res.nearestStop }
                : prev
            );
            if (onSelectMapPointRef.current) {
              const matchedId =
                res.distanceMeters !== null && res.distanceMeters <= 25000
                  ? res.nearestStop?.id ?? null
                  : null;
              onSelectMapPointRef.current(
                activeRole,
                {
                  label: res.label,
                  lat,
                  lng,
                  source: res.source,
                  stopId: matchedId,
                },
                matchedId
              );
            }
          })
          .catch(() => {
            // Keep raw coordinates label on reverse geocode error
          });
      });
    }

    mapRef.current = map;
    overlayGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
    };
  }, [mode]);

  // Center map when Geoapify focusedLocation updates
  useEffect(() => {
    if (!focusedLocation || mode !== 'picker') return;
    setClickedCoords(null);
    setInspectedStop(null);
    setInspectedWaypoint(null);

    const map = mapRef.current;
    if (map) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      map.setView([focusedLocation.lat, focusedLocation.lng], 15, {
        animate: !reducedMotion,
      });
    }
  }, [focusedLocation, mode]);

  // Fit or pan map around active Origin, Destination, or OSRM corridor geometry
  useEffect(() => {
    if (mode !== 'picker') return;
    const map = mapRef.current;
    if (!map) return;

    const points: [number, number][] = [];
    if (osmRouteGeometry.length >= 2) {
      points.push(...osmRouteGeometry);
    } else {
      if (originPoint) points.push([originPoint.lat, originPoint.lng]);
      if (destinationPoint) points.push([destinationPoint.lat, destinationPoint.lng]);
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), {
        padding: [42, 42],
        maxZoom: 16,
        animate: !reducedMotion,
      });
    } else if (points.length === 1) {
      map.setView(points[0], 15, { animate: !reducedMotion });
    }
  }, [mode, originPoint, destinationPoint, osmRouteGeometry]);

  // Sync markers and polylines across all modes
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Directory mode: plot all curated routes + optional selected saved OpenStreetMap corridor
    if (mode === 'directory') {
      if (selectedSavedOsmRoute) {
        const polyCoords =
          selectedSavedOsmRoute.geometry.length >= 2
            ? selectedSavedOsmRoute.geometry
            : ([
                [selectedSavedOsmRoute.origin.lat, selectedSavedOsmRoute.origin.lng],
                [
                  selectedSavedOsmRoute.destination.lat,
                  selectedSavedOsmRoute.destination.lng,
                ],
              ] as [number, number][]);

        L.polyline(polyCoords, {
          color: '#1d4ed8',
          weight: 4,
          opacity: 0.9,
        }).addTo(group);

        for (const wp of selectedSavedOsmRoute.waypoints) {
          const wpMarker = L.circleMarker([wp.lat, wp.lng], {
            radius: 6,
            color: '#ffffff',
            weight: 1.5,
            fillColor: waypointColor(wp.category),
            fillOpacity: 0.95,
          });
          wpMarker.bindTooltip(`${wp.name} (${waypointLabel(wp.category)})`, {
            direction: 'top',
            offset: [0, -6],
          });
          wpMarker.on('click', () => setInspectedWaypoint(wp));
          wpMarker.addTo(group);
        }

        L.circleMarker(
          [selectedSavedOsmRoute.origin.lat, selectedSavedOsmRoute.origin.lng],
          {
            radius: 9,
            color: '#ffffff',
            weight: 2,
            fillColor: '#1d4ed8',
            fillOpacity: 1,
          }
        )
          .bindTooltip(`Origin: ${selectedSavedOsmRoute.origin.label}`, { direction: 'top' })
          .addTo(group);

        L.circleMarker(
          [selectedSavedOsmRoute.destination.lat, selectedSavedOsmRoute.destination.lng],
          {
            radius: 9,
            color: '#ffffff',
            weight: 2,
            fillColor: '#be123c',
            fillOpacity: 1,
          }
        )
          .bindTooltip(`Destination: ${selectedSavedOsmRoute.destination.label}`, {
            direction: 'top',
          })
          .addTo(group);

        map.fitBounds(L.latLngBounds(polyCoords), { padding: [36, 36], maxZoom: 15 });
        return;
      }

      const routePalette = ['#1d4ed8', '#0f766e', '#7c3aed', '#b45309'];
      const allBounds: [number, number][] = [];

      directoryRoutes.forEach((route, idx) => {
        const isSelected = selectedDirectoryRouteId === route.id;
        const color = routePalette[idx % routePalette.length];
        const coords = route.route_stops
          .filter((rs) => rs.stop.lat !== null && rs.stop.lng !== null)
          .map((rs) => [rs.stop.lat!, rs.stop.lng!] as [number, number]);

        if (coords.length >= 2) {
          const line = L.polyline(coords, {
            color,
            weight: isSelected ? 5 : 3,
            opacity: selectedDirectoryRouteId ? (isSelected ? 0.95 : 0.3) : 0.75,
          });
          line.bindTooltip(route.label, { sticky: true });
          line.on('click', () => {
            onSelectDirectoryRouteRef.current?.(route.id);
          });
          line.addTo(group);
        }

        if (!selectedDirectoryRouteId || isSelected) {
          for (const rs of route.route_stops) {
            if (rs.stop.lat === null || rs.stop.lng === null) continue;
            allBounds.push([rs.stop.lat, rs.stop.lng]);
            const m = L.circleMarker([rs.stop.lat, rs.stop.lng], {
              radius: isSelected ? 8 : 6,
              color: '#ffffff',
              weight: 2,
              fillColor: color,
              fillOpacity: 1,
            });
            m.bindTooltip(`${rs.stop.name} (${route.label})`, {
              direction: 'top',
              offset: [0, -6],
            });
            m.on('click', () => {
              setInspectedStop(rs.stop);
              onSelectDirectoryRouteRef.current?.(route.id);
            });
            m.addTo(group);
          }
        }
      });

      if (allBounds.length > 0) {
        map.fitBounds(L.latLngBounds(allBounds), { padding: [28, 28], maxZoom: 15 });
      }
      return;
    }

    // Route details mode
    if (mode === 'route' && routeStops.length > 0) {
      const coords: [number, number][] = [];

      for (const rs of routeStops) {
        if (rs.stop.lat !== null && rs.stop.lng !== null) {
          coords.push([rs.stop.lat, rs.stop.lng]);
        }
      }

      if (coords.length >= 2) {
        L.polyline(coords, {
          color: '#1d4ed8',
          weight: 4,
          opacity: 0.85,
        }).addTo(group);
      }

      routeStops.forEach((rs, idx) => {
        if (rs.stop.lat === null || rs.stop.lng === null) return;
        const isTerminal = idx === 0 || idx === routeStops.length - 1;
        const marker = L.circleMarker([rs.stop.lat, rs.stop.lng], {
          radius: isTerminal ? 9 : 7,
          color: '#ffffff',
          weight: 2,
          fillColor:
            idx === 0 ? '#1d4ed8' : idx === routeStops.length - 1 ? '#be123c' : '#334155',
          fillOpacity: 1,
        });

        marker.bindTooltip(`${rs.sequence}. ${rs.stop.name}`, {
          direction: 'top',
          offset: [0, -8],
        });

        marker.on('click', () => {
          setInspectedStop(rs.stop);
        });

        marker.addTo(group);
      });

      if (coords.length > 0) {
        map.fitBounds(L.latLngBounds(coords), { padding: [28, 28], maxZoom: 15 });
      }
      return;
    }

    // Picker mode: render curated stops
    const segmentCoords: [number, number][] = [];
    for (const seg of highlightSegmentStops) {
      if (seg.stop.lat !== null && seg.stop.lng !== null) {
        segmentCoords.push([seg.stop.lat, seg.stop.lng]);
      }
    }

    if (segmentCoords.length >= 2) {
      L.polyline(segmentCoords, {
        color: '#1d4ed8',
        weight: 4,
        opacity: 0.85,
      }).addTo(group);
    }

    const segmentStopIds = new Set(highlightSegmentStops.map((s) => s.stop_id));

    for (const stop of stops) {
      if (stop.lat === null || stop.lng === null) continue;
      const isOriginStop = stop.id === originStopId && originPoint?.stopId === stop.id;
      const isDestStop = stop.id === destinationStopId && destinationPoint?.stopId === stop.id;
      const onSegment = segmentStopIds.has(stop.id);

      const fillColor = isOriginStop
        ? '#1d4ed8'
        : isDestStop
          ? '#be123c'
          : onSegment
            ? '#3b82f6'
            : '#64748b';

      const marker = L.circleMarker([stop.lat, stop.lng], {
        radius: isOriginStop || isDestStop ? 10 : 7,
        color: '#ffffff',
        weight: 2,
        fillColor,
        fillOpacity: 1,
      });

      const roleTag = isOriginStop ? ' (Origin)' : isDestStop ? ' (Destination)' : '';
      marker.bindTooltip(`${stop.name}${roleTag}`, {
        direction: 'top',
        offset: [0, -8],
      });

      marker.on('click', (e: L.LeafletMouseEvent) => {
        markerClickTimestampRef.current = Date.now();
        if (e.originalEvent) {
          L.DomEvent.stopPropagation(e.originalEvent);
        }
        setInspectedStop(stop);
        setInspectedWaypoint(null);
        setClickedCoords(null);
        const activeRole = pickRoleRef.current;
        if (onSelectMapPointRef.current && stop.lat !== null && stop.lng !== null) {
          onSelectMapPointRef.current(
            activeRole,
            {
              label: stop.name,
              subtitle: stop.landmark,
              lat: stop.lat,
              lng: stop.lng,
              source: 'CURATED_STOP',
              stopId: stop.id,
            },
            stop.id
          );
        } else if (onSelectStopRef.current) {
          onSelectStopRef.current(activeRole, stop.id);
        }
        if (activeRole === 'origin' && !destinationPointRef.current) {
          setPickRole('destination');
        }
      });

      marker.addTo(group);
    }

    // Draw OSRM OpenStreetMap road corridor when available, otherwise dashed direct connector
    if (osmRouteGeometry.length >= 2) {
      L.polyline(osmRouteGeometry, {
        color: '#1d4ed8',
        weight: 4,
        opacity: 0.85,
      }).addTo(group);
    } else if (originPoint && destinationPoint) {
      L.polyline(
        [
          [originPoint.lat, originPoint.lng],
          [destinationPoint.lat, destinationPoint.lng],
        ],
        {
          color: '#0f172a',
          weight: 2.5,
          dashArray: '6 5',
          opacity: 0.75,
        }
      ).addTo(group);
    }

    // Plot major OpenStreetMap points along corridor (public transport stops, temples, crossings)
    for (const wp of osmWaypoints) {
      const wpMarker = L.circleMarker([wp.lat, wp.lng], {
        radius: 6,
        color: '#ffffff',
        weight: 1.5,
        fillColor: waypointColor(wp.category),
        fillOpacity: 0.95,
      });
      wpMarker.bindTooltip(`${wp.name} · ${waypointLabel(wp.category)}`, {
        direction: 'top',
        offset: [0, -6],
      });
      wpMarker.on('click', (e: L.LeafletMouseEvent) => {
        markerClickTimestampRef.current = Date.now();
        if (e.originalEvent) {
          L.DomEvent.stopPropagation(e.originalEvent);
        }
        setInspectedWaypoint(wp);
        setInspectedStop(null);
      });
      wpMarker.addTo(group);
    }

    // Render active focused preview pin (Amber)
    if (activePin) {
      const pin = L.circleMarker([activePin.lat, activePin.lng], {
        radius: 8,
        color: '#b45309',
        weight: 2.5,
        fillColor: '#f59e0b',
        fillOpacity: 0.9,
      });
      pin.bindTooltip(
        `${activePin.label} (${activePin.lat.toFixed(4)}, ${activePin.lng.toFixed(4)})`,
        { direction: 'top', offset: [0, -8] }
      );
      pin.addTo(group);
    }

    // Render movable Origin Point (Blue)
    if (originPoint) {
      const originMarker = L.circleMarker([originPoint.lat, originPoint.lng], {
        radius: 10,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#1d4ed8',
        fillOpacity: 1,
      });
      originMarker.bindTooltip(`Origin: ${originPoint.label}`, {
        direction: 'top',
        offset: [0, -10],
      });
      originMarker.addTo(group);
    }

    // Render movable Destination Point (Crimson)
    if (destinationPoint) {
      const destMarker = L.circleMarker([destinationPoint.lat, destinationPoint.lng], {
        radius: 10,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#be123c',
        fillOpacity: 1,
      });
      destMarker.bindTooltip(`Destination: ${destinationPoint.label}`, {
        direction: 'top',
        offset: [0, -10],
      });
      destMarker.addTo(group);
    }
  }, [
    mode,
    stops,
    originStopId,
    destinationStopId,
    originPoint,
    destinationPoint,
    highlightSegmentStops,
    osmRouteGeometry,
    osmWaypoints,
    routeStops,
    directoryRoutes,
    selectedDirectoryRouteId,
    selectedSavedOsmRoute,
    activePin,
  ]);

  function handleResetMapView() {
    const map = mapRef.current;
    if (!map) return;
    if (mode === 'route' && routeStops.length > 0) {
      const coords = routeStops
        .filter((rs) => rs.stop.lat !== null && rs.stop.lng !== null)
        .map((rs) => [rs.stop.lat!, rs.stop.lng!] as [number, number]);
      if (coords.length > 0) {
        map.fitBounds(L.latLngBounds(coords), { padding: [28, 28], maxZoom: 15 });
        return;
      }
    }
    if (osmRouteGeometry.length >= 2) {
      map.fitBounds(L.latLngBounds(osmRouteGeometry), { padding: [42, 42], maxZoom: 16 });
      return;
    }
    if (originPoint && destinationPoint) {
      map.fitBounds(
        L.latLngBounds([
          [originPoint.lat, originPoint.lng],
          [destinationPoint.lat, destinationPoint.lng],
        ]),
        { padding: [48, 48], maxZoom: 16 }
      );
      return;
    }
    if (originPoint) {
      map.setView([originPoint.lat, originPoint.lng], 15);
      return;
    }
    if (destinationPoint) {
      map.setView([destinationPoint.lat, destinationPoint.lng], 15);
      return;
    }
    setClickedCoords(null);
    map.setView(DEFAULT_CENTER, 15);
  }

  return (
    <section
      aria-labelledby="osm-map-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
          <h2 id="osm-map-heading" className="text-base font-semibold text-slate-900">
            {mode === 'picker'
              ? '2. Leaflet + OpenStreetMap View'
              : mode === 'directory'
                ? 'OpenStreetMap Route Directory Map'
                : 'Route Corridor on OpenStreetMap'}
          </h2>
        </div>

        <button
          type="button"
          onClick={handleResetMapView}
          className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Center Map</span>
        </button>
      </div>

      {mode === 'picker' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              Pick Origin and Destination on OpenStreetMap to plot the route corridor, transit stops, crossings, and temples.
            </p>
            <div
              role="group"
              aria-label="Choose whether map clicks set origin or destination"
              className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            >
              <button
                type="button"
                onClick={() => setPickRole('origin')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  pickRole === 'origin'
                    ? 'bg-white text-blue-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pick Origin
              </button>
              <button
                type="button"
                onClick={() => setPickRole('destination')}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  pickRole === 'destination'
                    ? 'bg-white text-rose-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pick Destination
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs sm:grid-cols-2">
            <div className="min-w-0">
              <div className="truncate">
                <span className="font-semibold text-blue-800">Origin: </span>
                <span className="text-slate-800">
                  {originPoint ? originPoint.label : 'Not selected'}
                </span>
              </div>
              {originPoint && (
                <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {originPoint.lat.toFixed(5)}, {originPoint.lng.toFixed(5)}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate">
                <span className="font-semibold text-rose-700">Destination: </span>
                <span className="text-slate-800">
                  {destinationPoint ? destinationPoint.label : 'Not selected'}
                </span>
              </div>
              {destinationPoint && (
                <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {destinationPoint.lat.toFixed(5)}, {destinationPoint.lng.toFixed(5)}
                </div>
              )}
            </div>
          </div>

          {straightLineDistance !== null && (
            <div className="text-xs font-medium text-slate-600 tabular-nums">
              Direct map span:{' '}
              <span className="font-semibold text-slate-900">
                {formatDistance(straightLineDistance)}
              </span>
            </div>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        aria-label="Interactive OpenStreetMap transit stops map"
        className="h-80 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 z-0"
      />

      {mode === 'picker' && activePin && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 min-w-0">
              <Crosshair className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span className="truncate">{activePin.label}</span>
            </div>
            <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
              {activePin.lat.toFixed(5)}, {activePin.lng.toFixed(5)} · {activePin.sourceLabel}
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1.5 text-xs text-slate-700">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                {nearestCampusStop
                  ? `Nearest campus stop: ${nearestCampusStop.stop.name} (${formatDistance(nearestCampusStop.distanceMeters)})`
                  : 'Apply these coordinates as Origin or Destination'}
              </span>
            </p>

            {onSelectMapPoint && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onSelectMapPoint(
                      'origin',
                      {
                        label: activePin.label,
                        lat: activePin.lat,
                        lng: activePin.lng,
                        source: activePin.sourceLabel,
                        stopId: nearestCampusStop?.stop.id ?? null,
                      },
                      nearestCampusStop?.stop.id ?? null
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-blue-700 hover:text-blue-700 whitespace-nowrap"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Set Origin</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectMapPoint(
                      'destination',
                      {
                        label: activePin.label,
                        lat: activePin.lat,
                        lng: activePin.lng,
                        source: activePin.sourceLabel,
                        stopId: nearestCampusStop?.stop.id ?? null,
                      },
                      nearestCampusStop?.stop.id ?? null
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-rose-700 hover:text-rose-700 whitespace-nowrap"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Set Destination</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {inspectedWaypoint && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-slate-900">{inspectedWaypoint.name}</span>
            <span aria-hidden="true" className="mx-1.5 text-slate-300">
              ·
            </span>
            <span className="font-medium text-slate-700">
              {waypointLabel(inspectedWaypoint.category)}
            </span>
            <span aria-hidden="true" className="mx-1.5 text-slate-300">
              ·
            </span>
            <span className="text-slate-600">{inspectedWaypoint.detail}</span>
          </div>
        </div>
      )}

      {inspectedStop && (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span className="font-semibold text-slate-900">{inspectedStop.name}</span>
            <span aria-hidden="true" className="mx-1.5 text-slate-300">
              ·
            </span>
            <span className="text-slate-600">{inspectedStop.landmark}</span>
          </div>

          {mode === 'route' && onSelectRouteOrigin && (
            <button
              type="button"
              onClick={() => onSelectRouteOrigin(inspectedStop.id)}
              className="cursor-pointer font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              Ride from here
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>Blue: Origin</span>
        <span aria-hidden="true">·</span>
        <span>Crimson: Destination</span>
        <span aria-hidden="true">·</span>
        <span>Green: Transit Stops</span>
        <span aria-hidden="true">·</span>
        <span>Violet: Temples</span>
        <span aria-hidden="true">·</span>
        <span>Amber: Crossings</span>
        <span aria-hidden="true">·</span>
        <span>© OpenStreetMap contributors</span>
      </div>
    </section>
  );
}
