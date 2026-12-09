import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Compass,
  Loader2,
  Map as MapIcon,
  Trash2,
} from 'lucide-react';
import type { RouteWithDetails, SavedOsmRoute } from '../types/transport.ts';

interface SavedRoutesPageProps {
  savedRoutes: RouteWithDetails[];
  savedOsmRoutes: SavedOsmRoute[];
  loading: boolean;
  savedOsmLoading?: boolean;
  error: string | null;
  togglingRouteId: string | null;
  deletingOsmRouteId: string | null;
  onRetry: () => void;
  onRemoveFavourite: (routeId: string) => void;
  onDeleteOsmRoute: (id: string) => void;
  onViewRoute: (routeId: string) => void;
  onPlanWithStops: (originStopId: string, destinationStopId: string) => void;
  onOpenOsmRouteInPlanner: (route: SavedOsmRoute) => void;
  onBrowseDirectory: () => void;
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

export function SavedRoutesPage({
  savedRoutes,
  savedOsmRoutes,
  loading,
  savedOsmLoading = false,
  error,
  togglingRouteId,
  deletingOsmRouteId,
  onRetry,
  onRemoveFavourite,
  onDeleteOsmRoute,
  onViewRoute,
  onPlanWithStops,
  onOpenOsmRouteInPlanner,
  onBrowseDirectory,
}: SavedRoutesPageProps) {
  const isLoading = loading || savedOsmLoading;
  const isEmpty = savedRoutes.length === 0 && savedOsmRoutes.length === 0;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Saved Routes
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600 leading-relaxed">
          Quick-access campus routes and saved OpenStreetMap origin-to-destination corridors bookmarked for your trips.
        </p>
      </div>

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

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white p-6"
            >
              <div className="h-5 w-48 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-72 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : isEmpty ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600">
            <Bookmark className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">
            No saved routes yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Save any curated route or any custom OpenStreetMap origin-to-destination corridor from the Journey Planner or Route Directory.
          </p>
          <button
            type="button"
            onClick={onBrowseDirectory}
            className="mt-5 cursor-pointer rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
          >
            Browse Route Directory
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {savedOsmRoutes.length > 0 && (
            <section aria-labelledby="saved-osm-routes-heading" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="saved-osm-routes-heading"
                  className="text-lg font-semibold text-slate-900"
                >
                  Saved OpenStreetMap Routes ({savedOsmRoutes.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Includes transit stops, crossings & temples
                </span>
              </div>

              <div className="space-y-4">
                {savedOsmRoutes.map((osmRoute) => {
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
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:p-6"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono tabular-nums">
                            {formatDistance(osmRoute.distanceMeters)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            ~{formatDuration(osmRoute.durationSeconds)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>OpenStreetMap Corridor</span>
                        </div>

                        <h3 className="text-lg font-semibold text-slate-900">
                          {osmRoute.label}
                        </h3>

                        <p className="text-xs text-slate-600">
                          {osmRoute.origin.label} to {osmRoute.destination.label}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span>{transitCount} transit stops</span>
                          <span aria-hidden="true">·</span>
                          <span>{crossingCount} crossings</span>
                          <span aria-hidden="true">·</span>
                          <span>{templeCount} temples</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenOsmRouteInPlanner(osmRoute)}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                        >
                          <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open on Map</span>
                        </button>

                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => onDeleteOsmRoute(osmRoute.id)}
                          aria-label={`Remove ${osmRoute.label} from saved routes`}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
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

          {savedRoutes.length > 0 && (
            <section aria-labelledby="saved-curated-routes-heading" className="space-y-4">
              <h2
                id="saved-curated-routes-heading"
                className="text-lg font-semibold text-slate-900"
              >
                Saved Curated Routes ({savedRoutes.length})
              </h2>

              <div className="space-y-4">
                {savedRoutes.map((route) => {
                  const isRemoving = togglingRouteId === route.id;
                  const firstStop = route.route_stops[0];
                  const lastStop = route.route_stops[route.route_stops.length - 1];

                  return (
                    <article
                      key={route.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:p-6"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono">{route.id}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {route.route_stops.length} stops
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Static Schedule</span>
                        </div>

                        <h3 className="text-lg font-semibold text-slate-900">
                          {route.label}
                        </h3>

                        <p className="text-sm text-slate-700">{route.fare_note}</p>

                        {firstStop && lastStop && (
                          <p className="text-xs text-slate-500">
                            Corridor: {firstStop.stop.name} to {lastStop.stop.name}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        {firstStop && lastStop && (
                          <button
                            type="button"
                            onClick={() =>
                              onPlanWithStops(firstStop.stop_id, lastStop.stop_id)
                            }
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Compass className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                            <span>Plan Journey</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onViewRoute(route.id)}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                        >
                          <span>Route Details</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => onRemoveFavourite(route.id)}
                          aria-label={`Remove ${route.label} from saved routes`}
                          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60 whitespace-nowrap"
                        >
                          {isRemoving ? (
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
        </div>
      )}
    </div>
  );
}
