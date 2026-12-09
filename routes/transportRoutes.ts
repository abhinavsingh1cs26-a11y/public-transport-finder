import { Router, type NextFunction, type Request, type Response } from 'express';
import { getDatabase } from '../db/database.ts';
import { getAiRouteHelp } from '../services/aiService.ts';
import { runGeminiConnectedFlow } from '../services/geminiFlowService.ts';
import {
  deleteSavedOsmRoute,
  findDirectJourneys,
  getAllRoutes,
  getAllStops,
  getFavouritesForUser,
  getRouteById,
  getSavedOsmRoutes,
  saveOsmRoute,
  toggleFavouriteRoute,
  type SavedOsmWaypoint,
} from '../services/journeyService.ts';
import { autocompleteLocation, reverseGeocodeCoordinates } from '../services/locationService.ts';
import { planOpenStreetMapRoute } from '../services/osmRouteService.ts';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'public-transport-helper-api' });
});

router.get('/stops', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const stops = getAllStops(db);
    res.json({ stops });
  } catch (err) {
    next(err);
  }
});

router.get('/routes', (_req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const routes = getAllRoutes(db);
    res.json({ routes });
  } catch (err) {
    next(err);
  }
});

router.get('/routes/:routeId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const route = getRouteById(db, String(req.params.routeId ?? ''));
    res.json({ route });
  } catch (err) {
    next(err);
  }
});

router.get('/journeys', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const result = findDirectJourneys(db, {
      originStopId: typeof req.query.originStopId === 'string' ? req.query.originStopId : undefined,
      destinationStopId:
        typeof req.query.destinationStopId === 'string' ? req.query.destinationStopId : undefined,
      weekday: typeof req.query.weekday === 'string' ? req.query.weekday : undefined,
      afterTime: typeof req.query.afterTime === 'string' ? req.query.afterTime : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/favourites', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const userId =
      typeof req.query.userId === 'string' && req.query.userId.trim()
        ? req.query.userId
        : 'commuter_01';
    const result = getFavouritesForUser(db, userId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/favourites/toggle', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const body = (req.body ?? {}) as { user_id?: unknown; route_id?: unknown };
    const userId = typeof body.user_id === 'string' ? body.user_id : 'commuter_01';
    const routeId = typeof body.route_id === 'string' ? body.route_id : '';
    const result = toggleFavouriteRoute(db, userId, routeId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/ai-helper', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const body = (req.body ?? {}) as {
      prompt?: unknown;
      originStopId?: unknown;
      destinationStopId?: unknown;
    };
    const result = await getAiRouteHelp(db, {
      prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
      originStopId: typeof body.originStopId === 'string' ? body.originStopId : undefined,
      destinationStopId:
        typeof body.destinationStopId === 'string' ? body.destinationStopId : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/gemini-flow', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const body = (req.body ?? {}) as {
      prompt?: unknown;
      origin?: { label?: string; lat: number; lng: number } | null;
      destination?: { label?: string; lat: number; lng: number } | null;
      autoSave?: unknown;
      userId?: unknown;
    };
    const result = await runGeminiConnectedFlow(db, {
      prompt: typeof body.prompt === 'string' ? body.prompt : undefined,
      origin: body.origin ?? null,
      destination: body.destination ?? null,
      autoSave: Boolean(body.autoSave),
      userId: typeof body.userId === 'string' ? body.userId : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/locations/autocomplete', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const text = typeof req.query.text === 'string' ? req.query.text : undefined;
    const result = await autocompleteLocation(db, text);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/locations/reverse', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const lat = typeof req.query.lat === 'string' ? req.query.lat : undefined;
    const lng = typeof req.query.lng === 'string' ? req.query.lng : undefined;
    const result = await reverseGeocodeCoordinates(db, lat, lng);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/osm-routes/plan', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = (req.body ?? {}) as {
      originLat?: unknown;
      originLng?: unknown;
      destLat?: unknown;
      destLng?: unknown;
      originLabel?: unknown;
      destLabel?: unknown;
    };
    const result = await planOpenStreetMapRoute({
      originLat: Number(body.originLat),
      originLng: Number(body.originLng),
      destLat: Number(body.destLat),
      destLng: Number(body.destLng),
      originLabel: typeof body.originLabel === 'string' ? body.originLabel : undefined,
      destLabel: typeof body.destLabel === 'string' ? body.destLabel : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/osm-routes/saved', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const userId =
      typeof req.query.userId === 'string' && req.query.userId.trim()
        ? req.query.userId
        : 'commuter_01';
    const savedRoutes = getSavedOsmRoutes(db, userId);
    res.json({ user_id: userId, savedRoutes });
  } catch (err) {
    next(err);
  }
});

router.post('/osm-routes/save', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const body = (req.body ?? {}) as {
      user_id?: string;
      label: string;
      origin: { label: string; lat: number; lng: number };
      destination: { label: string; lat: number; lng: number };
      distanceMeters: number;
      durationSeconds: number;
      geometry: Array<[number, number]>;
      waypoints: SavedOsmWaypoint[];
      fare_note?: string;
    };
    const result = saveOsmRoute(db, body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.delete('/osm-routes/saved/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDatabase();
    const userId =
      typeof req.query.userId === 'string' && req.query.userId.trim()
        ? req.query.userId
        : 'commuter_01';
    const result = deleteSavedOsmRoute(db, String(req.params.id ?? ''), userId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
