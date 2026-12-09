import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.ts';

let dbInstance: Database.Database | null = null;

export function initializeSchema(db: Database.Database): void {
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS stops (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      landmark TEXT NOT NULL,
      lat REAL,
      lng REAL
    );

    CREATE TABLE IF NOT EXISTS routes (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      fare_note TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS route_stops (
      route_id TEXT NOT NULL,
      stop_id TEXT NOT NULL,
      sequence INTEGER NOT NULL CHECK (sequence > 0),
      PRIMARY KEY (route_id, stop_id),
      UNIQUE (route_id, sequence),
      FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE,
      FOREIGN KEY (stop_id) REFERENCES stops(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS departures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_id TEXT NOT NULL,
      weekday TEXT NOT NULL CHECK (weekday IN ('Mon-Fri', 'Saturday', 'Sunday')),
      time TEXT NOT NULL,
      UNIQUE (route_id, weekday, time),
      FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favourites (
      user_id TEXT NOT NULL,
      route_id TEXT NOT NULL,
      PRIMARY KEY (user_id, route_id),
      FOREIGN KEY (route_id) REFERENCES routes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS saved_osm_routes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      origin_label TEXT NOT NULL,
      origin_lat REAL NOT NULL,
      origin_lng REAL NOT NULL,
      destination_label TEXT NOT NULL,
      destination_lat REAL NOT NULL,
      destination_lng REAL NOT NULL,
      distance_meters REAL NOT NULL,
      duration_seconds REAL NOT NULL,
      geometry_json TEXT NOT NULL,
      waypoints_json TEXT NOT NULL,
      fare_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const stopCols = db.prepare('PRAGMA table_info(stops)').all() as Array<{ name: string }>;
  const stopColNames = new Set(stopCols.map((c) => c.name));
  if (!stopColNames.has('lat')) {
    db.exec('ALTER TABLE stops ADD COLUMN lat REAL');
  }
  if (!stopColNames.has('lng')) {
    db.exec('ALTER TABLE stops ADD COLUMN lng REAL');
  }
}

export function getDatabase(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dbDir = path.dirname(env.dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  dbInstance = new Database(env.dbPath);
  initializeSchema(dbInstance);
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
