import type Database from 'better-sqlite3';
import { env } from '../config/env.ts';
import { getAllStops, ServiceError, type StopRecord } from './journeyService.ts';

export interface LocationSuggestion {
  id: string;
  label: string;
  subtitle: string;
  lat: number | null;
  lng: number | null;
  nearestStop: StopRecord | null;
  source: 'GEOAPIFY' | 'OSM_NOMINATIM' | 'LOCAL_STOP';
}

export interface LocationAutocompleteResponse {
  source: 'GEOAPIFY_API' | 'OPENSTREETMAP_NOMINATIM' | 'LOCAL_STOPS_FALLBACK';
  query: string;
  suggestions: LocationSuggestion[];
  note: string;
}

export interface ReverseGeocodeResponse {
  source: 'GEOAPIFY_API' | 'LOCAL_STOPS_FALLBACK';
  lat: number;
  lng: number;
  label: string;
  nearestStop: StopRecord | null;
  distanceMeters: number | null;
}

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

function findNearestStopWithDistance(
  stops: StopRecord[],
  lat: number | null,
  lng: number | null
): { stop: StopRecord | null; distanceMeters: number | null } {
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { stop: null, distanceMeters: null };
  }

  let best: StopRecord | null = null;
  let bestDist = Infinity;
  for (const stop of stops) {
    if (stop.lat === null || stop.lng === null) continue;
    const d = haversineMeters(lat, lng, stop.lat, stop.lng);
    if (d < bestDist) {
      bestDist = d;
      best = stop;
    }
  }
  return {
    stop: best,
    distanceMeters: best ? Math.round(bestDist) : null,
  };
}

function matchStopByName(stops: StopRecord[], text: string): StopRecord | null {
  const combined = text.toLowerCase();
  return (
    stops.find(
      (stop) =>
        combined.includes(stop.name.toLowerCase()) ||
        stop.name
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.length > 4 && combined.includes(w))
    ) ?? null
  );
}

export async function autocompleteLocation(
  db: Database.Database,
  rawText?: string
): Promise<LocationAutocompleteResponse> {
  const query = rawText?.trim() ?? '';
  if (query.length < 2) {
    throw new ServiceError(
      400,
      'QUERY_TOO_SHORT',
      'Enter at least 2 characters to search places or campus landmarks.'
    );
  }

  if (query.length > 120) {
    throw new ServiceError(400, 'QUERY_TOO_LONG', 'Location query must be 120 characters or fewer.');
  }

  const stops = getAllStops(db);
  const queryLower = query.toLowerCase();

  const localMatches: LocationSuggestion[] = stops
    .filter(
      (stop) =>
        stop.name.toLowerCase().includes(queryLower) ||
        stop.landmark.toLowerCase().includes(queryLower)
    )
    .slice(0, 5)
    .map((stop) => ({
      id: `local_${stop.id}`,
      label: stop.name,
      subtitle: stop.landmark,
      lat: stop.lat,
      lng: stop.lng,
      nearestStop: stop,
      source: 'LOCAL_STOP',
    }));

  // Step 1: Use Geoapify Geocoding/Autocomplete to fetch global coordinates without US location bias
  if (env.geoapifyApiKey) {
    const url = `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(
      query
    )}&limit=5&format=json&apiKey=${encodeURIComponent(env.geoapifyApiKey)}`;

    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      throw new ServiceError(
        502,
        'GEOAPIFY_UPSTREAM_ERROR',
        `Geoapify location lookup failed with status ${response.status}.`
      );
    }

    const data = (await response.json()) as {
      results?: Array<{
        place_id?: string;
        formatted?: string;
        address_line1?: string;
        address_line2?: string;
        lat?: number;
        lon?: number;
      }>;
    };

    const geoSuggestions: LocationSuggestion[] = (data.results ?? []).map((item, idx) => {
      const label = item.address_line1 || item.formatted || query;
      const subtitle = item.address_line2 || item.formatted || 'Geoapify place';
      const lat = typeof item.lat === 'number' ? item.lat : null;
      const lng = typeof item.lon === 'number' ? item.lon : null;
      const nearest = findNearestStopWithDistance(stops, lat, lng);
      const isNearCampus =
        nearest.distanceMeters === null || nearest.distanceMeters <= 25000;
      const matchedStop = isNearCampus
        ? (matchStopByName(stops, `${label} ${subtitle}`) ?? nearest.stop)
        : null;

      return {
        id: item.place_id || `geo_${idx}`,
        label,
        subtitle,
        lat,
        lng,
        nearestStop: matchedStop,
        source: 'GEOAPIFY',
      };
    });

    return {
      source: 'GEOAPIFY_API',
      query,
      suggestions: [...geoSuggestions, ...localMatches].slice(0, 6),
      note: 'Coordinates fetched from Geoapify Geocoding API. Click Set Origin or Set Destination to move markers on the map.',
    };
  }

  // Fallback when GEOAPIFY_API_KEY is not set: OpenStreetMap Nominatim + curated campus stops
  try {
    const osmUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
      query
    )}&limit=4&viewbox=-71.115,42.378,-71.065,42.345&bounded=0`;

    const osmRes = await fetch(osmUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PublicTransportHelper/1.0',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (osmRes.ok) {
      const places = (await osmRes.json()) as Array<{
        place_id?: number;
        display_name?: string;
        name?: string;
        lat?: string;
        lon?: string;
      }>;

      const osmSuggestions: LocationSuggestion[] = places.map((place, idx) => {
        const parts = (place.display_name ?? '').split(',').map((p) => p.trim());
        const label = place.name?.trim() || parts[0] || query;
        const subtitle = parts.slice(1, 4).join(', ') || place.display_name || 'OpenStreetMap place';
        const lat = place.lat ? Number.parseFloat(place.lat) : null;
        const lng = place.lon ? Number.parseFloat(place.lon) : null;
        const cleanLat = lat !== null && Number.isFinite(lat) ? lat : null;
        const cleanLng = lng !== null && Number.isFinite(lng) ? lng : null;
        const matchedStop =
          matchStopByName(stops, `${label} ${subtitle}`) ??
          findNearestStopWithDistance(stops, cleanLat, cleanLng).stop;

        return {
          id: `osm_${place.place_id ?? idx}`,
          label,
          subtitle,
          lat: cleanLat,
          lng: cleanLng,
          nearestStop: matchedStop,
          source: 'OSM_NOMINATIM',
        };
      });

      return {
        source: 'OPENSTREETMAP_NOMINATIM',
        query,
        suggestions: [...localMatches, ...osmSuggestions].slice(0, 6),
        note: 'Set GEOAPIFY_API_KEY in api-key.env for Geoapify coordinates; using OpenStreetMap Nominatim + curated stops.',
      };
    }
  } catch {
    // Gracefully fall back to curated campus stops
  }

  return {
    source: 'LOCAL_STOPS_FALLBACK',
    query,
    suggestions: localMatches,
    note: 'Set GEOAPIFY_API_KEY in api-key.env for Geoapify coordinates; showing matching curated campus stops.',
  };
}

export async function reverseGeocodeCoordinates(
  db: Database.Database,
  rawLat?: string,
  rawLng?: string
): Promise<ReverseGeocodeResponse> {
  const lat = rawLat ? Number.parseFloat(rawLat) : NaN;
  const lng = rawLng ? Number.parseFloat(rawLng) : NaN;

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new ServiceError(400, 'INVALID_COORDINATES', 'Valid lat and lng query parameters are required.');
  }

  const stops = getAllStops(db);
  const nearest = findNearestStopWithDistance(stops, lat, lng);

  if (env.geoapifyApiKey) {
    try {
      const url = `https://api.geoapify.com/v1/geocode/reverse?lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}&format=json&apiKey=${encodeURIComponent(
        env.geoapifyApiKey
      )}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ formatted?: string; address_line1?: string }>;
        };
        const first = data.results?.[0];
        if (first) {
          return {
            source: 'GEOAPIFY_API',
            lat,
            lng,
            label: first.address_line1 || first.formatted || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
            nearestStop: nearest.stop,
            distanceMeters: nearest.distanceMeters,
          };
        }
      }
    } catch {
      // Fall through to local nearest-stop fallback
    }
  }

  return {
    source: 'LOCAL_STOPS_FALLBACK',
    lat,
    lng,
    label: `Map pin (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
    nearestStop: nearest.stop,
    distanceMeters: nearest.distanceMeters,
  };
}
