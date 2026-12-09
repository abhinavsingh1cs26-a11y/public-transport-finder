import type Database from 'better-sqlite3';

export type Weekday = 'Mon-Fri' | 'Saturday' | 'Sunday';
export type WeekdayFilter = 'ALL' | Weekday;

export interface StopRecord {
  id: string;
  name: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
}

export interface RouteRecord {
  id: string;
  label: string;
  fare_note: string;
}

export interface RouteStopWithDetails {
  route_id: string;
  stop_id: string;
  sequence: number;
  stop: StopRecord;
}

export interface DepartureRecord {
  route_id: string;
  weekday: Weekday;
  time: string;
}

export interface RouteWithDetails extends RouteRecord {
  route_stops: RouteStopWithDetails[];
  departures: DepartureRecord[];
}

export interface JourneyMatch {
  route: RouteRecord;
  originStop: RouteStopWithDetails;
  destinationStop: RouteStopWithDetails;
  segmentStops: RouteStopWithDetails[];
  stopCount: number;
  departures: DepartureRecord[];
  schedule_type: 'STATIC';
}

export class ServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const VALID_WEEKDAYS: ReadonlySet<string> = new Set(['ALL', 'Mon-Fri', 'Saturday', 'Sunday']);
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function getAllStops(db: Database.Database): StopRecord[] {
  return db
    .prepare('SELECT id, name, landmark, lat, lng FROM stops ORDER BY id ASC')
    .all() as StopRecord[];
}

export function getAllRoutes(db: Database.Database): RouteWithDetails[] {
  const routes = db
    .prepare('SELECT id, label, fare_note FROM routes ORDER BY id ASC')
    .all() as RouteRecord[];

  const routeStopsRows = db
    .prepare(`
      SELECT
        rs.route_id,
        rs.stop_id,
        rs.sequence,
        s.name AS stop_name,
        s.landmark AS stop_landmark,
        s.lat AS stop_lat,
        s.lng AS stop_lng
      FROM route_stops rs
      INNER JOIN stops s ON s.id = rs.stop_id
      ORDER BY rs.route_id ASC, rs.sequence ASC
    `)
    .all() as Array<{
      route_id: string;
      stop_id: string;
      sequence: number;
      stop_name: string;
      stop_landmark: string;
      stop_lat: number | null;
      stop_lng: number | null;
    }>;

  const departureRows = db
    .prepare(`
      SELECT route_id, weekday, time
      FROM departures
      ORDER BY
        route_id ASC,
        CASE weekday
          WHEN 'Mon-Fri' THEN 1
          WHEN 'Saturday' THEN 2
          WHEN 'Sunday' THEN 3
        END ASC,
        time ASC
    `)
    .all() as DepartureRecord[];

  const stopsByRoute = new Map<string, RouteStopWithDetails[]>();
  for (const row of routeStopsRows) {
    const list = stopsByRoute.get(row.route_id) ?? [];
    list.push({
      route_id: row.route_id,
      stop_id: row.stop_id,
      sequence: row.sequence,
      stop: {
        id: row.stop_id,
        name: row.stop_name,
        landmark: row.stop_landmark,
        lat: row.stop_lat,
        lng: row.stop_lng,
      },
    });
    stopsByRoute.set(row.route_id, list);
  }

  const departuresByRoute = new Map<string, DepartureRecord[]>();
  for (const row of departureRows) {
    const list = departuresByRoute.get(row.route_id) ?? [];
    list.push({
      route_id: row.route_id,
      weekday: row.weekday,
      time: row.time,
    });
    departuresByRoute.set(row.route_id, list);
  }

  return routes.map((route) => ({
    ...route,
    route_stops: stopsByRoute.get(route.id) ?? [],
    departures: departuresByRoute.get(route.id) ?? [],
  }));
}

export function getRouteById(db: Database.Database, routeId: string): RouteWithDetails {
  const cleanId = routeId.trim();
  if (!cleanId) {
    throw new ServiceError(400, 'INVALID_ROUTE_ID', 'Route ID is required.');
  }

  const route = db
    .prepare('SELECT id, label, fare_note FROM routes WHERE id = ?')
    .get(cleanId) as RouteRecord | undefined;

  if (!route) {
    throw new ServiceError(404, 'ROUTE_NOT_FOUND', `Route "${cleanId}" was not found.`);
  }

  const routeStopsRows = db
    .prepare(`
      SELECT
        rs.route_id,
        rs.stop_id,
        rs.sequence,
        s.name AS stop_name,
        s.landmark AS stop_landmark,
        s.lat AS stop_lat,
        s.lng AS stop_lng
      FROM route_stops rs
      INNER JOIN stops s ON s.id = rs.stop_id
      WHERE rs.route_id = ?
      ORDER BY rs.sequence ASC
    `)
    .all(cleanId) as Array<{
      route_id: string;
      stop_id: string;
      sequence: number;
      stop_name: string;
      stop_landmark: string;
      stop_lat: number | null;
      stop_lng: number | null;
    }>;

  const departures = db
    .prepare(`
      SELECT route_id, weekday, time
      FROM departures
      WHERE route_id = ?
      ORDER BY
        CASE weekday
          WHEN 'Mon-Fri' THEN 1
          WHEN 'Saturday' THEN 2
          WHEN 'Sunday' THEN 3
        END ASC,
        time ASC
    `)
    .all(cleanId) as DepartureRecord[];

  return {
    ...route,
    route_stops: routeStopsRows.map((row) => ({
      route_id: row.route_id,
      stop_id: row.stop_id,
      sequence: row.sequence,
      stop: {
        id: row.stop_id,
        name: row.stop_name,
        landmark: row.stop_landmark,
        lat: row.stop_lat,
        lng: row.stop_lng,
      },
    })),
    departures,
  };
}

export function findDirectJourneys(
  db: Database.Database,
  params: {
    originStopId?: string;
    destinationStopId?: string;
    weekday?: string;
    afterTime?: string;
  }
): {
  originStop: StopRecord;
  destinationStop: StopRecord;
  weekday: WeekdayFilter;
  afterTime: string | null;
  journeys: JourneyMatch[];
} {
  const originStopId = params.originStopId?.trim() ?? '';
  const destinationStopId = params.destinationStopId?.trim() ?? '';
  const weekday = (params.weekday?.trim() || 'ALL') as WeekdayFilter;
  const afterTime = params.afterTime?.trim() || null;

  if (!originStopId || !destinationStopId) {
    throw new ServiceError(
      400,
      'MISSING_STOPS',
      'Both originStopId and destinationStopId query parameters are required.'
    );
  }

  if (originStopId === destinationStopId) {
    throw new ServiceError(
      400,
      'IDENTICAL_STOPS',
      'Origin stop and destination stop cannot be the same.'
    );
  }

  if (!VALID_WEEKDAYS.has(weekday)) {
    throw new ServiceError(
      400,
      'INVALID_WEEKDAY',
      'weekday must be one of ALL, Mon-Fri, Saturday, or Sunday.'
    );
  }

  if (afterTime !== null && !TIME_PATTERN.test(afterTime)) {
    throw new ServiceError(
      400,
      'INVALID_TIME_FORMAT',
      'afterTime must follow 24-hour HH:MM format (e.g. 08:30).'
    );
  }

  const originStop = db
    .prepare('SELECT id, name, landmark, lat, lng FROM stops WHERE id = ?')
    .get(originStopId) as StopRecord | undefined;

  if (!originStop) {
    throw new ServiceError(404, 'ORIGIN_STOP_NOT_FOUND', `Origin stop "${originStopId}" was not found.`);
  }

  const destinationStop = db
    .prepare('SELECT id, name, landmark, lat, lng FROM stops WHERE id = ?')
    .get(destinationStopId) as StopRecord | undefined;

  if (!destinationStop) {
    throw new ServiceError(
      404,
      'DESTINATION_STOP_NOT_FOUND',
      `Destination stop "${destinationStopId}" was not found.`
    );
  }

  const matchingRoutes = db
    .prepare(`
      SELECT
        r.id,
        r.label,
        r.fare_note,
        o.sequence AS origin_seq,
        d.sequence AS dest_seq
      FROM routes r
      INNER JOIN route_stops o ON o.route_id = r.id AND o.stop_id = ?
      INNER JOIN route_stops d ON d.route_id = r.id AND d.stop_id = ?
      WHERE o.sequence < d.sequence
      ORDER BY (d.sequence - o.sequence) ASC, r.id ASC
    `)
    .all(originStopId, destinationStopId) as Array<{
      id: string;
      label: string;
      fare_note: string;
      origin_seq: number;
      dest_seq: number;
    }>;

  const journeys: JourneyMatch[] = matchingRoutes.map((match) => {
    const segmentRows = db
      .prepare(`
        SELECT
          rs.route_id,
          rs.stop_id,
          rs.sequence,
          s.name AS stop_name,
          s.landmark AS stop_landmark,
          s.lat AS stop_lat,
          s.lng AS stop_lng
        FROM route_stops rs
        INNER JOIN stops s ON s.id = rs.stop_id
        WHERE rs.route_id = ?
          AND rs.sequence >= ?
          AND rs.sequence <= ?
        ORDER BY rs.sequence ASC
      `)
      .all(match.id, match.origin_seq, match.dest_seq) as Array<{
        route_id: string;
        stop_id: string;
        sequence: number;
        stop_name: string;
        stop_landmark: string;
        stop_lat: number | null;
        stop_lng: number | null;
      }>;

    const segmentStops: RouteStopWithDetails[] = segmentRows.map((row) => ({
      route_id: row.route_id,
      stop_id: row.stop_id,
      sequence: row.sequence,
      stop: {
        id: row.stop_id,
        name: row.stop_name,
        landmark: row.stop_landmark,
        lat: row.stop_lat,
        lng: row.stop_lng,
      },
    }));

    let departureSql = `
      SELECT route_id, weekday, time
      FROM departures
      WHERE route_id = ?
    `;
    const sqlArgs: Array<string> = [match.id];

    if (weekday !== 'ALL') {
      departureSql += ' AND weekday = ?';
      sqlArgs.push(weekday);
    }

    if (afterTime !== null) {
      departureSql += ' AND time >= ?';
      sqlArgs.push(afterTime);
    }

    departureSql += `
      ORDER BY
        CASE weekday
          WHEN 'Mon-Fri' THEN 1
          WHEN 'Saturday' THEN 2
          WHEN 'Sunday' THEN 3
        END ASC,
        time ASC
    `;

    const departures = db.prepare(departureSql).all(...sqlArgs) as DepartureRecord[];

    return {
      route: {
        id: match.id,
        label: match.label,
        fare_note: match.fare_note,
      },
      originStop: segmentStops[0],
      destinationStop: segmentStops[segmentStops.length - 1],
      segmentStops,
      stopCount: segmentStops.length,
      departures,
      schedule_type: 'STATIC',
    };
  });

  return {
    originStop,
    destinationStop,
    weekday,
    afterTime,
    journeys,
  };
}

export function getFavouritesForUser(
  db: Database.Database,
  userId = 'commuter_01'
): { user_id: string; routeIds: string[]; routes: RouteWithDetails[] } {
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    throw new ServiceError(400, 'INVALID_USER_ID', 'userId cannot be empty.');
  }

  const favRows = db
    .prepare('SELECT route_id FROM favourites WHERE user_id = ? ORDER BY route_id ASC')
    .all(cleanUserId) as Array<{ route_id: string }>;

  const routeIds = favRows.map((r) => r.route_id);
  if (routeIds.length === 0) {
    return { user_id: cleanUserId, routeIds: [], routes: [] };
  }

  const allRoutes = getAllRoutes(db);
  const favSet = new Set(routeIds);
  const routes = allRoutes.filter((r) => favSet.has(r.id));

  return {
    user_id: cleanUserId,
    routeIds,
    routes,
  };
}

export function toggleFavouriteRoute(
  db: Database.Database,
  userId: string,
  routeId: string
): {
  user_id: string;
  route_id: string;
  is_favourite: boolean;
  routeIds: string[];
  routes: RouteWithDetails[];
} {
  const cleanUserId = userId.trim();
  const cleanRouteId = routeId.trim();

  if (!cleanUserId || !cleanRouteId) {
    throw new ServiceError(400, 'MISSING_FIELDS', 'Both user_id and route_id are required.');
  }

  const routeExists = db
    .prepare('SELECT id FROM routes WHERE id = ?')
    .get(cleanRouteId) as { id: string } | undefined;

  if (!routeExists) {
    throw new ServiceError(404, 'ROUTE_NOT_FOUND', `Route "${cleanRouteId}" was not found.`);
  }

  const existing = db
    .prepare('SELECT 1 FROM favourites WHERE user_id = ? AND route_id = ?')
    .get(cleanUserId, cleanRouteId);

  let isFavourite = false;
  if (existing) {
    db.prepare('DELETE FROM favourites WHERE user_id = ? AND route_id = ?').run(
      cleanUserId,
      cleanRouteId
    );
    isFavourite = false;
  } else {
    db.prepare('INSERT INTO favourites (user_id, route_id) VALUES (?, ?)').run(
      cleanUserId,
      cleanRouteId
    );
    isFavourite = true;
  }

  const updated = getFavouritesForUser(db, cleanUserId);

  return {
    user_id: cleanUserId,
    route_id: cleanRouteId,
    is_favourite: isFavourite,
    routeIds: updated.routeIds,
    routes: updated.routes,
  };
}

export interface SavedOsmWaypoint {
  id: string;
  name: string;
  category: 'transit_stop' | 'crossing' | 'temple';
  detail: string;
  lat: number;
  lng: number;
}

export interface SavedOsmRouteRecord {
  id: string;
  user_id: string;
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
  waypoints: SavedOsmWaypoint[];
  fare_note: string;
  source: 'OPENSTREETMAP_OSRM';
  created_at: string;
}

export function getSavedOsmRoutes(
  db: Database.Database,
  userId = 'commuter_01'
): SavedOsmRouteRecord[] {
  const cleanUserId = userId.trim() || 'commuter_01';
  const rows = db
    .prepare(`
      SELECT
        id,
        user_id,
        label,
        origin_label,
        origin_lat,
        origin_lng,
        destination_label,
        destination_lat,
        destination_lng,
        distance_meters,
        duration_seconds,
        geometry_json,
        waypoints_json,
        fare_note,
        created_at
      FROM saved_osm_routes
      WHERE user_id = ?
      ORDER BY created_at DESC
    `)
    .all(cleanUserId) as Array<{
      id: string;
      user_id: string;
      label: string;
      origin_label: string;
      origin_lat: number;
      origin_lng: number;
      destination_label: string;
      destination_lat: number;
      destination_lng: number;
      distance_meters: number;
      duration_seconds: number;
      geometry_json: string;
      waypoints_json: string;
      fare_note: string;
      created_at: string;
    }>;

  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    label: row.label,
    origin: {
      label: row.origin_label,
      lat: row.origin_lat,
      lng: row.origin_lng,
    },
    destination: {
      label: row.destination_label,
      lat: row.destination_lat,
      lng: row.destination_lng,
    },
    distanceMeters: row.distance_meters,
    durationSeconds: row.duration_seconds,
    geometry: JSON.parse(row.geometry_json) as Array<[number, number]>,
    waypoints: JSON.parse(row.waypoints_json) as SavedOsmWaypoint[],
    fare_note: row.fare_note,
    source: 'OPENSTREETMAP_OSRM',
    created_at: row.created_at,
  }));
}

export function saveOsmRoute(
  db: Database.Database,
  payload: {
    user_id?: string;
    label: string;
    origin: { label: string; lat: number; lng: number };
    destination: { label: string; lat: number; lng: number };
    distanceMeters: number;
    durationSeconds: number;
    geometry: Array<[number, number]>;
    waypoints: SavedOsmWaypoint[];
    fare_note?: string;
  }
): { savedRoute: SavedOsmRouteRecord; savedRoutes: SavedOsmRouteRecord[] } {
  const userId = payload.user_id?.trim() || 'commuter_01';
  const label = payload.label?.trim();

  if (!label || !payload.origin || !payload.destination) {
    throw new ServiceError(400, 'INVALID_ROUTE_PAYLOAD', 'Route label, origin, and destination are required.');
  }

  if (
    !Number.isFinite(payload.origin.lat) ||
    !Number.isFinite(payload.origin.lng) ||
    !Number.isFinite(payload.destination.lat) ||
    !Number.isFinite(payload.destination.lng)
  ) {
    throw new ServiceError(400, 'INVALID_COORDINATES', 'Valid origin and destination coordinates are required.');
  }

  const id = `osm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = new Date().toISOString();
  const fareNote =
    payload.fare_note?.trim() || 'OpenStreetMap corridor · Check local operator fare at stop';

  db.prepare(`
    INSERT INTO saved_osm_routes (
      id,
      user_id,
      label,
      origin_label,
      origin_lat,
      origin_lng,
      destination_label,
      destination_lat,
      destination_lng,
      distance_meters,
      duration_seconds,
      geometry_json,
      waypoints_json,
      fare_note,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    label,
    payload.origin.label,
    payload.origin.lat,
    payload.origin.lng,
    payload.destination.label,
    payload.destination.lat,
    payload.destination.lng,
    payload.distanceMeters,
    payload.durationSeconds,
    JSON.stringify(payload.geometry ?? []),
    JSON.stringify(payload.waypoints ?? []),
    fareNote,
    createdAt
  );

  const savedRoutes = getSavedOsmRoutes(db, userId);
  const savedRoute = savedRoutes.find((r) => r.id === id)!;

  return { savedRoute, savedRoutes };
}

export function deleteSavedOsmRoute(
  db: Database.Database,
  routeId: string,
  userId = 'commuter_01'
): { savedRoutes: SavedOsmRouteRecord[] } {
  const cleanId = routeId.trim();
  const cleanUserId = userId.trim() || 'commuter_01';
  if (!cleanId) {
    throw new ServiceError(400, 'INVALID_ROUTE_ID', 'Route ID is required.');
  }

  const info = db
    .prepare('DELETE FROM saved_osm_routes WHERE id = ? AND user_id = ?')
    .run(cleanId, cleanUserId);

  if (info.changes === 0) {
    throw new ServiceError(404, 'SAVED_ROUTE_NOT_FOUND', `Saved route "${cleanId}" was not found.`);
  }

  return { savedRoutes: getSavedOsmRoutes(db, cleanUserId) };
}
