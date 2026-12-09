import { env } from '../config/env.ts';
import { ServiceError } from './journeyService.ts';

export type OsmWaypointCategory = 'transit_stop' | 'crossing' | 'temple';

export interface OsmWaypoint {
  id: string;
  name: string;
  category: OsmWaypointCategory;
  detail: string;
  lat: number;
  lng: number;
}

export interface OsmRoutePlan {
  label: string;
  origin: {
    label: string;
    lat: number;
    lng: number;
  };
  destination: {
    label: string;
    lat: number;
    lng: number;
  };
  distanceMeters: number;
  durationSeconds: number;
  geometry: Array<[number, number]>;
  waypoints: OsmWaypoint[];
  fare_note: string;
  source: 'OPENSTREETMAP_OSRM';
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

function formatCrossingName(step: {
  name?: string;
  maneuver?: { type?: string; modifier?: string };
}): string | null {
  const roadName = step.name?.trim();
  const type = step.maneuver?.type ?? '';
  if (type === 'depart' || type === 'arrive') return null;

  if (type === 'roundabout' || type === 'rotary') {
    return roadName ? `${roadName} Roundabout / Chowk` : 'Major Roundabout Crossing';
  }
  if (roadName) {
    return `${roadName} Crossing`;
  }
  return 'Road Junction / Crossing';
}

async function fetchGeoapifyCategory(
  pt: { lat: number; lng: number },
  radiusMeters: number,
  categoryParam: 'public_transport' | 'religion.place_of_worship',
  mappedCategory: 'transit_stop' | 'temple',
  limit: number,
  idx: number
): Promise<OsmWaypoint[]> {
  const url = `https://api.geoapify.com/v2/places?categories=${encodeURIComponent(
    categoryParam
  )}&filter=circle:${encodeURIComponent(String(pt.lng))},${encodeURIComponent(
    String(pt.lat)
  )},${radiusMeters}&limit=${limit}&apiKey=${encodeURIComponent(env.geoapifyApiKey)}`;

  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      features?: Array<{
        properties?: {
          place_id?: string;
          name?: string;
          formatted?: string;
          street?: string;
          categories?: string[];
          lat?: number;
          lon?: number;
        };
      }>;
    };

    const items: OsmWaypoint[] = [];
    for (const feature of data.features ?? []) {
      const p = feature.properties;
      if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number') continue;
      const name =
        p.name?.trim() ||
        p.street?.trim() ||
        (mappedCategory === 'temple' ? 'Local Temple / Shrine' : 'Public Transit Stop');
      items.push({
        id:
          p.place_id ||
          `${mappedCategory}_${idx}_${p.lat.toFixed(4)}_${p.lon.toFixed(4)}`,
        name,
        category: mappedCategory,
        detail:
          p.formatted ||
          p.street ||
          (mappedCategory === 'temple'
            ? 'Temple / Place of Worship'
            : 'Public Transport Stop'),
        lat: p.lat,
        lng: p.lon,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchGeoapifyCorridorPlaces(
  points: Array<{ lat: number; lng: number }>,
  radiusMeters: number
): Promise<OsmWaypoint[]> {
  if (!env.geoapifyApiKey) return [];

  const fetches = points.flatMap((pt, idx) => [
    fetchGeoapifyCategory(pt, radiusMeters, 'public_transport', 'transit_stop', 6, idx),
    fetchGeoapifyCategory(
      pt,
      radiusMeters,
      'religion.place_of_worship',
      'temple',
      5,
      idx
    ),
  ]);

  const batches = await Promise.all(fetches);
  return batches.flat();
}

async function fetchNominatimFallbackPlaces(
  lat: number,
  lng: number
): Promise<OsmWaypoint[]> {
  const results: OsmWaypoint[] = [];
  const delta = 0.025;
  const viewbox = `${lng - delta},${lat + delta},${lng + delta},${lat - delta}`;

  for (const term of [
    { q: 'bus stop', category: 'transit_stop' as const },
    { q: 'temple', category: 'temple' as const },
  ]) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        term.q
      )}&viewbox=${encodeURIComponent(viewbox)}&bounded=1&limit=5`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PublicTransportHelper/1.0',
        },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      const items = (await res.json()) as Array<{
        place_id?: number;
        name?: string;
        display_name?: string;
        lat?: string;
        lon?: string;
      }>;
      for (const item of items) {
        const pLat = item.lat ? Number.parseFloat(item.lat) : NaN;
        const pLng = item.lon ? Number.parseFloat(item.lon) : NaN;
        if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;
        results.push({
          id: `nom_${item.place_id ?? results.length}`,
          name: item.name?.trim() || item.display_name?.split(',')[0] || term.q,
          category: term.category,
          detail: item.display_name || 'OpenStreetMap Landmark',
          lat: pLat,
          lng: pLng,
        });
      }
    } catch {
      // Safe fallback
    }
  }

  return results;
}

export async function planOpenStreetMapRoute(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  originLabel?: string;
  destLabel?: string;
}): Promise<OsmRoutePlan> {
  const { originLat, originLng, destLat, destLng } = params;

  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng)
  ) {
    throw new ServiceError(
      400,
      'INVALID_COORDINATES',
      'Valid origin and destination coordinates are required.'
    );
  }

  const straightDist = haversineMeters(originLat, originLng, destLat, destLng);
  if (straightDist < 10) {
    throw new ServiceError(
      400,
      'IDENTICAL_COORDINATES',
      'Origin and destination coordinates must be distinct.'
    );
  }

  const originLabel = params.originLabel?.trim() || `${originLat.toFixed(4)}, ${originLng.toFixed(4)}`;
  const destLabel = params.destLabel?.trim() || `${destLat.toFixed(4)}, ${destLng.toFixed(4)}`;

  let distanceMeters = Math.round(straightDist);
  let durationSeconds = Math.round(straightDist / 8);
  let geometry: Array<[number, number]> = [
    [originLat, originLng],
    [destLat, destLng],
  ];
  const crossings: OsmWaypoint[] = [];

  // Step 1: Query OpenStreetMap OSRM for road corridor and major crossings/junctions
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&steps=true`;
    const osrmRes = await fetch(osrmUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });

    if (osrmRes.ok) {
      const osrmData = (await osrmRes.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: Array<[number, number]> };
          legs?: Array<{
            steps?: Array<{
              name?: string;
              distance?: number;
              maneuver?: {
                location?: [number, number];
                type?: string;
                modifier?: string;
              };
            }>;
          }>;
        }>;
      };

      const route = osrmData.routes?.[0];
      if (route?.geometry?.coordinates?.length) {
        // GeoJSON coordinates are [lng, lat]; Leaflet uses [lat, lng]
        geometry = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        distanceMeters = Math.round(route.distance ?? distanceMeters);
        durationSeconds = Math.round(route.duration ?? durationSeconds);

        const steps = route.legs?.[0]?.steps ?? [];
        steps.forEach((step, idx) => {
          const loc = step.maneuver?.location;
          const label = formatCrossingName(step);
          if (!loc || !label) return;
          crossings.push({
            id: `crossing_${idx}_${loc[1].toFixed(4)}_${loc[0].toFixed(4)}`,
            name: label,
            category: 'crossing',
            detail: `Corridor junction (${Math.round(step.distance ?? 0)} m segment)`,
            lat: loc[1],
            lng: loc[0],
          });
        });
      }
    }
  } catch {
    // Keep straight-line fallback geometry if OSRM is temporarily unreachable
  }

  // Step 2: Fetch public transport stops and temples near origin, midpoint, and destination
  const midIdx = Math.floor(geometry.length / 2);
  const midPt = geometry[midIdx] ?? [(originLat + destLat) / 2, (originLng + destLng) / 2];

  const samplePoints = [
    { lat: originLat, lng: originLng },
    { lat: midPt[0], lng: midPt[1] },
    { lat: destLat, lng: destLng },
  ];

  const searchRadius = Math.min(3500, Math.max(1200, Math.round(distanceMeters * 0.25)));
  let pois = await fetchGeoapifyCorridorPlaces(samplePoints, searchRadius);
  if (pois.length === 0) {
    pois = await fetchNominatimFallbackPlaces(midPt[0], midPt[1]);
  }

  // Deduplicate waypoints by approximate coordinate + name, keeping balanced categories
  const seen = new Set<string>();
  const transitStops: OsmWaypoint[] = [];
  const temples: OsmWaypoint[] = [];
  const dedupedCrossings: OsmWaypoint[] = [];

  for (const wp of [...pois, ...crossings]) {
    const key = `${wp.category}:${wp.name.toLowerCase()}:${wp.lat.toFixed(3)},${wp.lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (wp.category === 'transit_stop') transitStops.push(wp);
    else if (wp.category === 'temple') temples.push(wp);
    else dedupedCrossings.push(wp);
  }

  const balancedRaw = [
    ...transitStops.slice(0, 10),
    ...dedupedCrossings.slice(0, 8),
    ...temples.slice(0, 8),
  ];

  // Order discovered major locations along the corridor from Origin -> Destination
  const balancedWaypoints = balancedRaw
    .map((wp) => {
      let bestIdx = 0;
      let bestVertexDist = Infinity;
      for (let i = 0; i < geometry.length; i++) {
        const d = haversineMeters(wp.lat, wp.lng, geometry[i][0], geometry[i][1]);
        if (d < bestVertexDist) {
          bestVertexDist = d;
          bestIdx = i;
        }
      }
      const distFromOrigin = haversineMeters(originLat, originLng, wp.lat, wp.lng);
      return { wp, bestIdx, distFromOrigin };
    })
    .sort((a, b) => a.bestIdx - b.bestIdx || a.distFromOrigin - b.distFromOrigin)
    .map((item) => item.wp);

  return {
    label: `${originLabel} to ${destLabel}`,
    origin: {
      label: originLabel,
      lat: originLat,
      lng: originLng,
    },
    destination: {
      label: destLabel,
      lat: destLat,
      lng: destLng,
    },
    distanceMeters,
    durationSeconds,
    geometry,
    waypoints: balancedWaypoints,
    fare_note: 'OpenStreetMap corridor · Check local operator fare at stop',
    source: 'OPENSTREETMAP_OSRM',
  };
}
