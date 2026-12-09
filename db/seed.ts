import type Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDatabase, getDatabase } from './database.ts';

export interface StopSeed {
  id: string;
  name: string;
  landmark: string;
  lat: number;
  lng: number;
}

export interface RouteSeed {
  id: string;
  label: string;
  fare_note: string;
}

export interface RouteStopSeed {
  route_id: string;
  stop_id: string;
  sequence: number;
}

export interface DepartureSeed {
  route_id: string;
  weekday: 'Mon-Fri' | 'Saturday' | 'Sunday';
  time: string;
}

export interface FavouriteSeed {
  user_id: string;
  route_id: string;
}

export const SEED_STOPS: StopSeed[] = [
  {
    id: 'stop_01',
    name: 'North Gate Terminal',
    landmark: 'Main Campus Entrance & Visitor Welcome Center',
    lat: 42.3624,
    lng: -71.0954,
  },
  {
    id: 'stop_02',
    name: 'Central Library Quad',
    landmark: 'University Main Library & Clock Tower',
    lat: 42.3604,
    lng: -71.0938,
  },
  {
    id: 'stop_03',
    name: 'Engineering & Science Hub',
    landmark: 'STEM Complex & Innovation Labs',
    lat: 42.3609,
    lng: -71.0901,
  },
  {
    id: 'stop_04',
    name: 'Student Union Plaza',
    landmark: 'Dining Hall, Bookstore & Health Clinic',
    lat: 42.3591,
    lng: -71.0919,
  },
  {
    id: 'stop_05',
    name: 'South Dormitories',
    landmark: 'Oak & Maple Residence Halls',
    lat: 42.3574,
    lng: -71.0947,
  },
  {
    id: 'stop_06',
    name: 'Athletic & Recreation Center',
    landmark: 'Campus Stadium & Aquatics Complex',
    lat: 42.3586,
    lng: -71.0982,
  },
  {
    id: 'stop_07',
    name: 'University Hospital Stop',
    landmark: 'Medical School & Outpatient Clinic',
    lat: 42.3621,
    lng: -71.0872,
  },
  {
    id: 'stop_08',
    name: 'Civic Center Market',
    landmark: 'Downtown Grocery, Post Office & Town Square',
    lat: 42.3636,
    lng: -71.0846,
  },
  {
    id: 'stop_09',
    name: 'Riverside Tech Park',
    landmark: 'Research Annex & Co-Working District',
    lat: 42.3612,
    lng: -71.0825,
  },
  {
    id: 'stop_10',
    name: 'Central Rail Station',
    landmark: 'Intercity Train Concourse & Regional Coach Bay',
    lat: 42.3654,
    lng: -71.0806,
  },
];

export const SEED_ROUTES: RouteSeed[] = [
  {
    id: 'route_c1',
    label: 'Campus Loop C1',
    fare_note: 'Free with Student/Staff ID · $1.00 Visitor Day Pass',
  },
  {
    id: 'route_102',
    label: '102 Downtown Express',
    fare_note: '$1.75 Single Ride · $3.50 Day Cap · Free with Semester Pass',
  },
  {
    id: 'route_204',
    label: '204 Medical & Tech Connector',
    fare_note: '$1.50 Single Ride · Exact Fare or Transit Card',
  },
  {
    id: 'route_305',
    label: '305 Rail & Stadium Crosstown',
    fare_note: '$2.00 Single Ride · $1.00 Student Discount',
  },
];

export const SEED_ROUTE_STOPS: RouteStopSeed[] = [
  // Campus Loop C1 (North Gate -> Library -> Engineering -> Student Union -> South Dorms -> Athletics)
  { route_id: 'route_c1', stop_id: 'stop_01', sequence: 1 },
  { route_id: 'route_c1', stop_id: 'stop_02', sequence: 2 },
  { route_id: 'route_c1', stop_id: 'stop_03', sequence: 3 },
  { route_id: 'route_c1', stop_id: 'stop_04', sequence: 4 },
  { route_id: 'route_c1', stop_id: 'stop_05', sequence: 5 },
  { route_id: 'route_c1', stop_id: 'stop_06', sequence: 6 },

  // 102 Downtown Express (North Gate -> Library -> Student Union -> Civic Center -> Central Rail Station)
  { route_id: 'route_102', stop_id: 'stop_01', sequence: 1 },
  { route_id: 'route_102', stop_id: 'stop_02', sequence: 2 },
  { route_id: 'route_102', stop_id: 'stop_04', sequence: 3 },
  { route_id: 'route_102', stop_id: 'stop_08', sequence: 4 },
  { route_id: 'route_102', stop_id: 'stop_10', sequence: 5 },

  // 204 Medical & Tech Connector (South Dorms -> Student Union -> Engineering -> University Hospital -> Riverside Tech Park)
  { route_id: 'route_204', stop_id: 'stop_05', sequence: 1 },
  { route_id: 'route_204', stop_id: 'stop_04', sequence: 2 },
  { route_id: 'route_204', stop_id: 'stop_03', sequence: 3 },
  { route_id: 'route_204', stop_id: 'stop_07', sequence: 4 },
  { route_id: 'route_204', stop_id: 'stop_09', sequence: 5 },

  // 305 Rail & Stadium Crosstown (Central Rail Station -> Civic Center -> University Hospital -> Athletics -> North Gate)
  { route_id: 'route_305', stop_id: 'stop_10', sequence: 1 },
  { route_id: 'route_305', stop_id: 'stop_08', sequence: 2 },
  { route_id: 'route_305', stop_id: 'stop_07', sequence: 3 },
  { route_id: 'route_305', stop_id: 'stop_06', sequence: 4 },
  { route_id: 'route_305', stop_id: 'stop_01', sequence: 5 },
];

export const SEED_DEPARTURES: DepartureSeed[] = [
  // route_c1
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '07:15' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '07:45' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '08:15' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '09:00' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '10:30' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '12:00' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '14:15' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '16:30' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '18:00' },
  { route_id: 'route_c1', weekday: 'Mon-Fri', time: '20:00' },
  { route_id: 'route_c1', weekday: 'Saturday', time: '09:00' },
  { route_id: 'route_c1', weekday: 'Saturday', time: '11:30' },
  { route_id: 'route_c1', weekday: 'Saturday', time: '14:00' },
  { route_id: 'route_c1', weekday: 'Saturday', time: '17:00' },
  { route_id: 'route_c1', weekday: 'Sunday', time: '10:00' },
  { route_id: 'route_c1', weekday: 'Sunday', time: '13:00' },
  { route_id: 'route_c1', weekday: 'Sunday', time: '16:00' },

  // route_102
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '06:50' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '07:30' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '08:30' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '10:00' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '12:30' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '15:00' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '17:15' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '19:00' },
  { route_id: 'route_102', weekday: 'Mon-Fri', time: '21:15' },
  { route_id: 'route_102', weekday: 'Saturday', time: '08:30' },
  { route_id: 'route_102', weekday: 'Saturday', time: '11:00' },
  { route_id: 'route_102', weekday: 'Saturday', time: '14:30' },
  { route_id: 'route_102', weekday: 'Saturday', time: '18:00' },
  { route_id: 'route_102', weekday: 'Sunday', time: '09:30' },
  { route_id: 'route_102', weekday: 'Sunday', time: '13:30' },
  { route_id: 'route_102', weekday: 'Sunday', time: '17:30' },

  // route_204
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '07:05' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '08:05' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '09:30' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '11:15' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '13:30' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '15:45' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '17:45' },
  { route_id: 'route_204', weekday: 'Mon-Fri', time: '19:30' },
  { route_id: 'route_204', weekday: 'Saturday', time: '09:15' },
  { route_id: 'route_204', weekday: 'Saturday', time: '12:45' },
  { route_id: 'route_204', weekday: 'Saturday', time: '16:15' },
  { route_id: 'route_204', weekday: 'Sunday', time: '10:45' },
  { route_id: 'route_204', weekday: 'Sunday', time: '15:15' },

  // route_305
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '06:40' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '07:50' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '09:15' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '11:45' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '14:00' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '16:20' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '18:30' },
  { route_id: 'route_305', weekday: 'Mon-Fri', time: '20:45' },
  { route_id: 'route_305', weekday: 'Saturday', time: '08:45' },
  { route_id: 'route_305', weekday: 'Saturday', time: '12:00' },
  { route_id: 'route_305', weekday: 'Saturday', time: '15:30' },
  { route_id: 'route_305', weekday: 'Saturday', time: '19:00' },
  { route_id: 'route_305', weekday: 'Sunday', time: '09:45' },
  { route_id: 'route_305', weekday: 'Sunday', time: '14:15' },
  { route_id: 'route_305', weekday: 'Sunday', time: '18:15' },
];

export const SEED_FAVOURITES: FavouriteSeed[] = [
  { user_id: 'commuter_01', route_id: 'route_c1' },
  { user_id: 'commuter_01', route_id: 'route_102' },
];

export function seedDatabase(db: Database.Database, { resetFavourites = false } = {}): void {
  const upsertStop = db.prepare(`
    INSERT INTO stops (id, name, landmark, lat, lng)
    VALUES (@id, @name, @landmark, @lat, @lng)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      landmark = excluded.landmark,
      lat = excluded.lat,
      lng = excluded.lng
  `);

  const upsertRoute = db.prepare(`
    INSERT INTO routes (id, label, fare_note)
    VALUES (@id, @label, @fare_note)
    ON CONFLICT(id) DO UPDATE SET
      label = excluded.label,
      fare_note = excluded.fare_note
  `);

  const insertRouteStop = db.prepare(`
    INSERT INTO route_stops (route_id, stop_id, sequence)
    VALUES (@route_id, @stop_id, @sequence)
  `);

  const insertDeparture = db.prepare(`
    INSERT OR IGNORE INTO departures (route_id, weekday, time)
    VALUES (@route_id, @weekday, @time)
  `);

  const insertFavourite = db.prepare(`
    INSERT OR IGNORE INTO favourites (user_id, route_id)
    VALUES (@user_id, @route_id)
  `);

  const runSeed = db.transaction(() => {
    for (const stop of SEED_STOPS) {
      upsertStop.run(stop);
    }

    for (const route of SEED_ROUTES) {
      upsertRoute.run(route);
    }

    // Replace ordered route_stops & static departures for seeded routes idempotently
    const deleteRouteStops = db.prepare('DELETE FROM route_stops WHERE route_id = ?');
    const deleteDepartures = db.prepare('DELETE FROM departures WHERE route_id = ?');
    for (const route of SEED_ROUTES) {
      deleteRouteStops.run(route.id);
      deleteDepartures.run(route.id);
    }

    for (const rs of SEED_ROUTE_STOPS) {
      insertRouteStop.run(rs);
    }

    for (const dep of SEED_DEPARTURES) {
      insertDeparture.run(dep);
    }

    const existingFavCount = db
      .prepare('SELECT COUNT(*) as count FROM favourites WHERE user_id = ?')
      .get('commuter_01') as { count: number };

    if (resetFavourites || existingFavCount.count === 0) {
      if (resetFavourites) {
        db.prepare('DELETE FROM favourites WHERE user_id = ?').run('commuter_01');
      }
      for (const fav of SEED_FAVOURITES) {
        insertFavourite.run(fav);
      }
    }
  });

  runSeed();
}

export function seedDatabaseIfEmpty(db: Database.Database): void {
  const row = db.prepare('SELECT COUNT(*) as count FROM stops').get() as { count: number };
  const missingCoords = db
    .prepare('SELECT COUNT(*) as count FROM stops WHERE lat IS NULL OR lng IS NULL')
    .get() as { count: number };
  if (row.count === 0 || missingCoords.count > 0) {
    seedDatabase(db);
  }
}

const currentFile = path.resolve(fileURLToPath(import.meta.url));
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';

if (invokedFile === currentFile) {
  const db = getDatabase();
  seedDatabase(db, { resetFavourites: true });
  console.log(
    `Seeded SQLite database with ${SEED_STOPS.length} stops, ${SEED_ROUTES.length} routes, ${SEED_ROUTE_STOPS.length} route stops, and ${SEED_DEPARTURES.length} static departures.`
  );
  closeDatabase();
}
