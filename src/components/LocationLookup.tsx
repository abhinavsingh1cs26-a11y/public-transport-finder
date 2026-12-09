import { AlertCircle, Check, Crosshair, Loader2, MapPin, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError, transportService } from '../services/TransportService.ts';
import type {
  FocusedMapLocation,
  LocationAutocompleteResponse,
  LocationSuggestion,
  MapPoint,
} from '../types/transport.ts';

interface LocationLookupProps {
  originPoint: MapPoint | null;
  destinationPoint: MapPoint | null;
  onApplyMapPoint: (
    role: 'origin' | 'destination',
    point: MapPoint,
    stopId?: string | null
  ) => void;
  onFocusMapLocation: (location: FocusedMapLocation) => void;
}

export function LocationLookup({
  originPoint,
  destinationPoint,
  onApplyMapPoint,
  onFocusMapLocation,
}: LocationLookupProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LocationAutocompleteResponse | null>(null);

  function toFocusedLocation(
    item: LocationSuggestion,
    sourceLabel: string
  ): FocusedMapLocation | null {
    if (item.lat === null || item.lng === null) return null;
    return {
      label: item.label,
      subtitle: item.subtitle,
      lat: item.lat,
      lng: item.lng,
      source: sourceLabel,
      nearestStop: item.nearestStop,
    };
  }

  function toMapPoint(item: LocationSuggestion, sourceLabel: string): MapPoint | null {
    if (item.lat === null || item.lng === null) return null;
    return {
      label: item.label,
      subtitle: item.subtitle,
      lat: item.lat,
      lng: item.lng,
      source: sourceLabel,
      stopId: item.nearestStop?.id ?? null,
    };
  }

  function isSamePoint(a: MapPoint | null, item: LocationSuggestion): boolean {
    if (!a || item.lat === null || item.lng === null) return false;
    return (
      Math.abs(a.lat - item.lat) < 0.0001 &&
      Math.abs(a.lng - item.lng) < 0.0001
    );
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError('Enter at least 2 characters to search a building, landmark, or address.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await transportService.autocompleteLocation(trimmed);
      setResult(data);

      const firstWithCoords = data.suggestions.find(
        (s) => s.lat !== null && s.lng !== null
      );
      if (firstWithCoords) {
        const focused = toFocusedLocation(firstWithCoords, data.source);
        if (focused) {
          onFocusMapLocation(focused);
        }
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to look up locations right now.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      aria-labelledby="location-lookup-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="location-lookup-heading"
          className="text-base font-semibold text-slate-900"
        >
          1. Geoapify Coordinate Lookup
        </h2>
        <span className="text-xs font-medium text-slate-500">
          {result?.source === 'GEOAPIFY_API'
            ? 'Geoapify API'
            : result?.source === 'OPENSTREETMAP_NOMINATIM'
              ? 'OpenStreetMap Fallback'
              : 'Geoapify Geocoder'}
        </span>
      </div>

      <p className="mb-4 text-sm text-slate-600 leading-relaxed">
        Search any address, station, or landmark anywhere to fetch coordinates from Geoapify and move Origin or Destination pins on OpenStreetMap.
      </p>

      <form onSubmit={handleSearch} className="flex flex-col gap-2.5 sm:flex-row">
        <label htmlFor="geoapify-location-input" className="sr-only">
          Search landmark or street address
        </label>
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="geoapify-location-input"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. Mathura Junction, GLA University, Library"
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Geocoding</span>
            </>
          ) : (
            <span>Get Coordinates</span>
          )}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {result && !loading && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <div className="mb-2 text-xs text-slate-500">{result.note}</div>

          {result.suggestions.length === 0 ? (
            <p className="py-2 text-xs text-slate-500">
              No matching places found for "{result.query}". Try a city, street, or campus landmark.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {result.suggestions.map((item) => {
                const hasCoords = item.lat !== null && item.lng !== null;
                const isOrigin = isSamePoint(originPoint, item);
                const isDest = isSamePoint(destinationPoint, item);

                return (
                  <li key={item.id} className="space-y-2 py-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-slate-900 min-w-0">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-blue-700"
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </div>
                        {hasCoords && (
                          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                            {item.lat!.toFixed(5)}, {item.lng!.toFixed(5)}
                          </span>
                        )}
                      </div>
                      <p className="truncate pl-5 text-xs text-slate-500">
                        {item.subtitle}
                      </p>
                    </div>

                    {hasCoords && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-5">
                        <button
                          type="button"
                          onClick={() => {
                            const focused = toFocusedLocation(item, result.source);
                            if (focused) onFocusMapLocation(focused);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <Crosshair className="h-3 w-3" aria-hidden="true" />
                          <span>Plot on Map</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const pt = toMapPoint(item, result.source);
                            if (pt) {
                              onApplyMapPoint('origin', pt, item.nearestStop?.id ?? null);
                            }
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                            isOrigin
                              ? 'border-blue-700 bg-blue-700 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-blue-700 hover:text-blue-700'
                          }`}
                        >
                          {isOrigin && <Check className="h-3 w-3" aria-hidden="true" />}
                          <span>{isOrigin ? 'Origin Set' : 'Set Origin'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const pt = toMapPoint(item, result.source);
                            if (pt) {
                              onApplyMapPoint(
                                'destination',
                                pt,
                                item.nearestStop?.id ?? null
                              );
                            }
                          }}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                            isDest
                              ? 'border-rose-700 bg-rose-700 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-rose-700 hover:text-rose-700'
                          }`}
                        >
                          {isDest && <Check className="h-3 w-3" aria-hidden="true" />}
                          <span>{isDest ? 'Destination Set' : 'Set Destination'}</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
