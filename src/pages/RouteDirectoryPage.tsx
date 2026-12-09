import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Compass,
  Loader2,
  Map as MapIcon,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { OsmMapInput } from '../components/OsmMapInput.tsx';
import type {
  OsmRoutePlan,
  RouteWithDetails,
  SavedOsmRoute,
  Stop,
} from '../types/transport.ts';

interface RouteDirectoryPageProps {
  stops: Stop[];
  routes: RouteWithDetails[];
  loading: boolean;
  error: string | null;
  favouriteIds: Set<string>;
  togglingRouteId: string | null;
  savedOsmRoutes: SavedOsmRoute[];
  activeOsmPlan: OsmRoutePlan | null;
  savingOsmRoute: boolean;
  deletingOsmRouteId: string | null;
  onRetry: () => void;
  onToggleFavourite: (routeId: string) => void;
  onViewRoute: (routeId: string) => void;
  onSaveOsmRoute: (plan: OsmRoutePlan) => void;
  onDeleteOsmRoute: (id: string) => void;
  onOpenOsmRouteInPlanner: (route: SavedOsmRoute) => void;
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

export function RouteDirectoryPage({
  stops,
  routes,
  loading,
  error,
  favouriteIds,
  togglingRouteId,
  savedOsmRoutes,
  activeOsmPlan,
  savingOsmRoute,
  deletingOsmRouteId,
  onRetry,
  onToggleFavourite,
  onViewRoute,
  onSaveOsmRoute,
  onDeleteOsmRoute,
  onOpenOsmRouteInPlanner,
}: RouteDirectoryPageProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [previewRouteId, setPreviewRouteId] = useState<string | null>(null);
  const [previewSavedOsmId, setPreviewSavedOsmId] = useState<string | null>(null);
  const [previewActiveCorridor, setPreviewActiveCorridor] = useState<boolean>(
    Boolean(activeOsmPlan)
  );

  // When a new updated-coordinate corridor arrives (e.g. from Gemini or Geoapify), highlight it on the directory map
  useEffect(() => {
    if (activeOsmPlan) {
      setPreviewRouteId(null);
      setPreviewSavedOsmId(null);
      setPreviewActiveCorridor(true);
    }
  }, [activeOsmPlan]);

  const filteredRoutes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return routes;

    return routes.filter((route) => {
      if (route.label.toLowerCase().includes(q)) return true;
      if (route.fare_note.toLowerCase().includes(q)) return true;
      return route.route_stops.some(
        (rs) =>
          rs.stop.name.toLowerCase().includes(q) ||
          rs.stop.landmark.toLowerCase().includes(q)
      );
    });
  }, [routes, searchTerm]);

  const filteredSavedOsmRoutes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return savedOsmRoutes;

    return savedOsmRoutes.filter((route) => {
      if (route.label.toLowerCase().includes(q)) return true;
      if (route.origin.label.toLowerCase().includes(q)) return true;
      if (route.destination.label.toLowerCase().includes(q)) return true;
      return route.waypoints.some((w) => w.name.toLowerCase().includes(q));
    });
  }, [savedOsmRoutes, searchTerm]);

  const activeSavedOsmPreview = useMemo(
    () => savedOsmRoutes.find((r) => r.id === previewSavedOsmId) ?? null,
    [savedOsmRoutes, previewSavedOsmId]
  );

  const activeCuratedPreview = useMemo(
    () => routes.find((r) => r.id === previewRouteId) ?? null,
    [routes, previewRouteId]
  );

  const matchedSavedForActive = useMemo(() => {
    if (!activeOsmPlan) return null;
    return (
      savedOsmRoutes.find(
        (saved) =>
          Math.abs(saved.origin.lat - activeOsmPlan.origin.lat) < 0.0002 &&
          Math.abs(saved.origin.lng - activeOsmPlan.origin.lng) < 0.0002 &&
          Math.abs(saved.destination.lat - activeOsmPlan.destination.lat) < 0.0002 &&
          Math.abs(saved.destination.lng - activeOsmPlan.destination.lng) < 0.0002
      ) ?? null
    );
  }, [activeOsmPlan, savedOsmRoutes]);

  const mapSelectedCorridor: OsmRoutePlan | null = previewActiveCorridor
    ? activeOsmPlan
    : activeSavedOsmPreview;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            OpenStreetMap Route Directory
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 leading-relaxed">
            Explore curated local routes, updated-coordinate OpenStreetMap corridors, and saved routes with public transport stops, crossings, and temples.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <label htmlFor="route-directory-search" className="sr-only">
            Filter routes by route label, stop, landmark, or saved destination
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="route-directory-search"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search route, stop, crossing, temple..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {activeOsmPlan && (
        <section
          aria-labelledby="active-updated-corridor-heading"
          className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                <Sparkles className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
                <span id="active-updated-corridor-heading">
                  Active Corridor from Updated Coordinates
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {activeOsmPlan.label}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  {formatDistance(activeOsmPlan.distanceMeters)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  ~{formatDuration(activeOsmPlan.durationSeconds)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeOsmPlan.waypoints.length} transit stops, crossings & temples</span>
              </div>
              {activeOsmPlan.waypoints.length > 0 && (
                <p className="text-xs text-slate-700">
                  <span className="font-semibold">Stops between points:</span>{' '}
                  {activeOsmPlan.waypoints
                    .slice(0, 5)
                    .map((w) => w.name)
                    .join(' -> ')}
                  {activeOsmPlan.waypoints.length > 5
                    ? ` (+${activeOsmPlan.waypoints.length - 5} more)`
                    : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPreviewRouteId(null);
                  setPreviewSavedOsmId(null);
                  setPreviewActiveCorridor((prev) => !prev);
                }}
                className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  previewActiveCorridor
                    ? 'border-blue-700 bg-white text-blue-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{previewActiveCorridor ? 'Showing on Map' : 'Preview on Map'}</span>
              </button>

              <button
                type="button"
                disabled={
                  savingOsmRoute ||
                  (matchedSavedForActive !== null &&
                    deletingOsmRouteId === matchedSavedForActive.id)
                }
                onClick={() => {
                  if (matchedSavedForActive) {
                    onDeleteOsmRoute(matchedSavedForActive.id);
                  } else {
                    onSaveOsmRoute(activeOsmPlan);
                  }
                }}
                className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  matchedSavedForActive
                    ? 'border border-blue-200 bg-white text-blue-800 hover:bg-blue-50'
                    : 'bg-blue-700 text-white hover:bg-blue-800'
                }`}
              >
                {savingOsmRoute ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : matchedSavedForActive ? (
                  <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{matchedSavedForActive ? 'Saved' : 'Save Route'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="space-y-2">
        {(activeCuratedPreview || mapSelectedCorridor) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-900">
            <span>
              Previewing on OpenStreetMap:{' '}
              <span className="font-semibold">
                {mapSelectedCorridor
                  ? mapSelectedCorridor.label
                  : activeCuratedPreview?.label}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setPreviewRouteId(null);
                setPreviewSavedOsmId(null);
                setPreviewActiveCorridor(false);
              }}
              className="cursor-pointer font-semibold text-blue-800 hover:underline"
            >
              Show All Curated Routes
            </button>
          </div>
        )}

        <OsmMapInput
          stops={stops}
          mode="directory"
          directoryRoutes={routes}
          selectedDirectoryRouteId={previewRouteId}
          selectedSavedOsmRoute={mapSelectedCorridor}
          onSelectDirectoryRoute={(routeId) => {
            setPreviewActiveCorridor(false);
            setPreviewSavedOsmId(null);
            setPreviewRouteId((prev) => (prev === routeId ? null : routeId));
          }}
        />
      </div>

      {(mapSelectedCorridor || activeCuratedPreview) && (
        <section
          aria-labelledby="directory-stop-finder-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2
                id="directory-stop-finder-heading"
                className="text-base font-semibold text-slate-900"
              >
                3. Stop-to-Stop Finder — Ordered Stops Along Route
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {mapSelectedCorridor
                  ? `${mapSelectedCorridor.label} (${formatDistance(mapSelectedCorridor.distanceMeters)} · ${mapSelectedCorridor.waypoints.length} stops, crossings & temples)`
                  : `${activeCuratedPreview!.label} (${activeCuratedPreview!.route_stops.length} ordered curated stops)`}
              </p>
            </div>

            {mapSelectedCorridor && (
              <button
                type="button"
                disabled={savingOsmRoute}
                onClick={() => onSaveOsmRoute(mapSelectedCorridor)}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-blue-700 hover:text-blue-700 whitespace-nowrap"
              >
                {savingOsmRoute ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Save Route</span>
              </button>
            )}
          </div>

          {mapSelectedCorridor ? (
            <ol className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
              <li className="flex items-center justify-between gap-3 bg-blue-50/50 px-3.5 py-2 text-xs">
                <span className="font-semibold text-blue-900">
                  Origin: {mapSelectedCorridor.origin.label}
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {mapSelectedCorridor.origin.lat.toFixed(4)}, {mapSelectedCorridor.origin.lng.toFixed(4)}
                </span>
              </li>
              {mapSelectedCorridor.waypoints.map((wp, idx) => (
                <li
                  key={wp.id}
                  className="flex items-start justify-between gap-3 px-3.5 py-2 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-900">{wp.name}</div>
                      <div className="text-slate-500">
                        {wp.category === 'transit_stop'
                          ? 'Public Transport Stop'
                          : wp.category === 'temple'
                            ? 'Temple / Place of Worship'
                            : 'Crossing / Junction'}{' '}
                        · {wp.detail}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                    {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 bg-rose-50/50 px-3.5 py-2 text-xs">
                <span className="font-semibold text-rose-900">
                  Destination: {mapSelectedCorridor.destination.label}
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {mapSelectedCorridor.destination.lat.toFixed(4)}, {mapSelectedCorridor.destination.lng.toFixed(4)}
                </span>
              </li>
            </ol>
          ) : (
            <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {activeCuratedPreview!.route_stops.map((rs) => (
                <li
                  key={rs.stop_id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                      {rs.sequence}
                    </span>
                    <span className="font-semibold text-slate-900">{rs.stop.name}</span>
                    <span className="truncate text-slate-500">· {rs.stop.landmark}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {filteredSavedOsmRoutes.length > 0 && (
        <section aria-labelledby="saved-osm-directory-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="saved-osm-directory-heading"
              className="text-lg font-semibold text-slate-900"
            >
              Saved OpenStreetMap Routes ({filteredSavedOsmRoutes.length})
            </h2>
            <span className="text-xs text-slate-500">
              Custom origin & destination corridors with transit stops, crossings, and temples
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredSavedOsmRoutes.map((osmRoute) => {
              const isPreviewing = !previewActiveCorridor && previewSavedOsmId === osmRoute.id;
              const isDeleting = deletingOsmRouteId === osmRoute.id;
              const transitCount = osmRoute.waypoints.filter(
                (w) => w.category === 'transit_stop'
              ).length;
              const crossingCount = osmRoute.waypoints.filter(
                (w) => w.category === 'crossing'
              ).length;
              const templeCount = osmRoute.waypoints.filter(
                (w) => w.category === 'temple'
              ).length;

              return (
                <article
                  key={osmRoute.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors ${
                    isPreviewing ? 'border-blue-600' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900">
                        {osmRoute.label}
                      </h3>
                      <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                        {formatDistance(osmRoute.distanceMeters)} · ~
                        {formatDuration(osmRoute.durationSeconds)}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600">
                      <span className="font-medium text-slate-800">From:</span>{' '}
                      {osmRoute.origin.label} ·{' '}
                      <span className="font-medium text-slate-800">To:</span>{' '}
                      {osmRoute.destination.label}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span>{transitCount} transit stops</span>
                      <span aria-hidden="true">·</span>
                      <span>{crossingCount} crossings</span>
                      <span aria-hidden="true">·</span>
                      <span>{templeCount} temples</span>
                    </div>

                    {osmRoute.waypoints.length > 0 && (
                      <p className="truncate text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Major stops:</span>{' '}
                        {osmRoute.waypoints
                          .slice(0, 4)
                          .map((w) => w.name)
                          .join(' -> ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewActiveCorridor(false);
                          setPreviewRouteId(null);
                          setPreviewSavedOsmId(isPreviewing ? null : osmRoute.id);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isPreviewing
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isPreviewing ? 'Previewing' : 'Preview on Map'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenOsmRouteInPlanner(osmRoute)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open in Planner</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => {
                        if (isPreviewing) setPreviewSavedOsmId(null);
                        onDeleteOsmRoute(osmRoute.id);
                      }}
                      aria-label={`Remove ${osmRoute.label}`}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Remove</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="curated-routes-heading" className="space-y-4">
        <h2 id="curated-routes-heading" className="text-lg font-semibold text-slate-900">
          Curated Campus & Local Routes ({filteredRoutes.length})
        </h2>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="cursor-pointer rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {[1, 2, 3, 4].map((skeleton) => (
              <div
                key={skeleton}
                className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white p-6"
              >
                <div className="h-5 w-44 rounded bg-slate-200" />
                <div className="mt-3 h-4 w-64 rounded bg-slate-100" />
                <div className="mt-6 h-20 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : filteredRoutes.length === 0 && filteredSavedOsmRoutes.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <h3 className="text-base font-semibold text-slate-900">
              No matching routes found
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              No routes matched "{searchTerm}". Try searching for "Library", "Hospital", "Rail", or "C1".
            </p>
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="mt-4 cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {filteredRoutes.map((route) => {
              const isSaved = favouriteIds.has(route.id);
              const isToggling = togglingRouteId === route.id;
              const isPreviewing = !previewActiveCorridor && previewRouteId === route.id;
              const firstStop = route.route_stops[0]?.stop;
              const lastStop = route.route_stops[route.route_stops.length - 1]?.stop;

              return (
                <article
                  key={route.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-5 sm:p-6 transition-colors ${
                    isPreviewing
                      ? 'border-blue-600'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900">
                          {route.label}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="tabular-nums">
                            {route.route_stops.length} ordered stops
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {route.departures.length} static departures
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Static Schedule</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => onToggleFavourite(route.id)}
                        aria-label={
                          isSaved
                            ? `Remove ${route.label} from saved routes`
                            : `Save ${route.label}`
                        }
                        className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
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
                        <span>{isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>

                    <p className="text-sm font-medium text-slate-700">
                      {route.fare_note}
                    </p>

                    <div className="border-t border-slate-100 pt-3">
                      <div className="mb-2 text-xs font-semibold text-slate-600">
                        Key Stops & Landmarks
                        {firstStop && lastStop
                          ? ` (${firstStop.name} to ${lastStop.name})`
                          : ''}
                      </div>
                      <ul className="space-y-1.5">
                        {route.route_stops.map((rs) => (
                          <li
                            key={`${route.id}-${rs.stop_id}`}
                            className="flex items-baseline gap-2.5 text-xs"
                          >
                            <span className="w-4 shrink-0 font-mono font-semibold text-slate-400 tabular-nums">
                              {rs.sequence}.
                            </span>
                            <span className="font-medium text-slate-800 shrink-0">
                              {rs.stop.name}
                            </span>
                            <span className="flex items-center gap-1 truncate text-slate-500">
                              <MapPin className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                              <span className="truncate">{rs.stop.landmark}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewActiveCorridor(false);
                        setPreviewSavedOsmId(null);
                        setPreviewRouteId(isPreviewing ? null : route.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        isPreviewing
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isPreviewing ? 'Previewing on Map' : 'Preview on Map'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onViewRoute(route.id)}
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                    >
                      <span>View Route Details</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
