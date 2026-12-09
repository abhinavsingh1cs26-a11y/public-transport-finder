import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Compass,
  Loader2,
  MapPin,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { OsmMapInput } from '../components/OsmMapInput.tsx';
import { ScheduleTable } from '../components/ScheduleTable.tsx';
import { ApiClientError, transportService } from '../services/TransportService.ts';
import type { RouteWithDetails } from '../types/transport.ts';

interface RouteDetailsPageProps {
  routeId: string | null;
  favouriteIds: Set<string>;
  togglingRouteId: string | null;
  onToggleFavourite: (routeId: string) => void;
  onBackToDirectory: () => void;
  onPlanWithStops: (originStopId: string, destinationStopId: string) => void;
}

export function RouteDetailsPage({
  routeId,
  favouriteIds,
  togglingRouteId,
  onToggleFavourite,
  onBackToDirectory,
  onPlanWithStops,
}: RouteDetailsPageProps) {
  const [route, setRoute] = useState<RouteWithDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!routeId) {
      setRoute(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    transportService
      .getRouteDetails(routeId)
      .then((data) => {
        if (!cancelled) setRoute(data);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : 'Unable to load route details.';
          setError(msg);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [routeId, reloadNonce]);

  if (!routeId) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-lg font-semibold text-slate-900">No route selected</h1>
        <p className="mt-1 text-sm text-slate-600">
          Choose a route from the directory to view its ordered stops and static schedule.
        </p>
        <button
          type="button"
          onClick={onBackToDirectory}
          className="mt-4 cursor-pointer rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
        >
          Go to Route Directory
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-5 w-36 animate-pulse rounded bg-slate-200" />
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white p-6" />
      </div>
    );
  }

  if (error || !route) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBackToDirectory}
          className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Route Directory</span>
        </button>

        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <span>{error ?? 'Route could not be loaded.'}</span>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="cursor-pointer rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const isSaved = favouriteIds.has(route.id);
  const isToggling = togglingRouteId === route.id;
  const firstStop = route.route_stops[0];
  const lastStop = route.route_stops[route.route_stops.length - 1];

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={onBackToDirectory}
          className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Route Directory</span>
        </button>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono">{route.id}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {route.route_stops.length} ordered stops
              </span>
              <span aria-hidden="true">·</span>
              <span>Static Schedule</span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {route.label}
            </h1>
            <p className="mt-2 text-sm font-medium text-slate-700">
              Fare Note: {route.fare_note}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isToggling}
              onClick={() => onToggleFavourite(route.id)}
              className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                isSaved
                  ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {isToggling ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isSaved ? (
                <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Bookmark className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isSaved ? 'Saved Route' : 'Save Route'}</span>
            </button>

            {firstStop && lastStop && (
              <button
                type="button"
                onClick={() => onPlanWithStops(firstStop.stop_id, lastStop.stop_id)}
                className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                <span>Plan on This Route</span>
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <section
          aria-labelledby="ordered-stops-heading"
          className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 lg:col-span-6"
        >
          <h2
            id="ordered-stops-heading"
            className="mb-4 text-base font-semibold text-slate-900"
          >
            Ordered Stop Sequence
          </h2>

          <ol className="divide-y divide-slate-100">
            {route.route_stops.map((rs) => (
              <li key={`${route.id}-${rs.stop_id}`} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-900 font-mono text-xs font-semibold text-white tabular-nums">
                      {rs.sequence}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        {rs.stop.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span>{rs.stop.landmark}</span>
                      </div>
                    </div>
                  </div>

                  {lastStop && rs.stop_id !== lastStop.stop_id && (
                    <button
                      type="button"
                      onClick={() => onPlanWithStops(rs.stop_id, lastStop.stop_id)}
                      className="cursor-pointer rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-blue-700 hover:text-blue-700 whitespace-nowrap shrink-0"
                    >
                      Ride from here
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="space-y-6 lg:col-span-6">
          <OsmMapInput
            stops={route.route_stops.map((rs) => rs.stop)}
            mode="route"
            routeStops={route.route_stops}
            onSelectRouteOrigin={
              lastStop
                ? (stopId) => {
                    if (stopId !== lastStop.stop_id) {
                      onPlanWithStops(stopId, lastStop.stop_id);
                    }
                  }
                : undefined
            }
          />
          <section
            aria-labelledby="route-static-schedule-heading"
            className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
          >
            <h2
              id="route-static-schedule-heading"
              className="mb-4 text-base font-semibold text-slate-900"
            >
              Static Departure Times
            </h2>
            <ScheduleTable departures={route.departures} />
          </section>
        </div>
      </div>
    </div>
  );
}
