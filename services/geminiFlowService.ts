import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type GenerateContentParameters,
  type GenerateContentResponse,
} from '@google/genai';
import type Database from 'better-sqlite3';
import { env } from '../config/env.ts';
import {
  getAllRoutes,
  getAllStops,
  saveOsmRoute,
  ServiceError,
  type SavedOsmRouteRecord,
} from './journeyService.ts';
import { autocompleteLocation } from './locationService.ts';
import { planOpenStreetMapRoute, type OsmRoutePlan } from './osmRouteService.ts';

export interface GeminiFlowStep {
  id: 'geoapify_coordinates' | 'route_directory_sync' | 'stop_to_stop_finder' | 'save_route';
  label: string;
  status: 'completed' | 'skipped' | 'pending';
  detail: string;
  stops?: string[];
}

export interface GeminiFlowRequest {
  prompt?: string;
  origin?: { label?: string; lat: number; lng: number } | null;
  destination?: { label?: string; lat: number; lng: number } | null;
  autoSave?: boolean;
  userId?: string;
}

export interface GeminiFlowResponse {
  model: string;
  coordinateSource: string;
  steps: GeminiFlowStep[];
  origin: { label: string; lat: number; lng: number };
  destination: { label: string; lat: number; lng: number };
  osmPlan: OsmRoutePlan;
  directoryContext: {
    routeTitle: string;
    summary: string;
    stopToStopGuidance: string;
    highlights: string[];
    recommendedCuratedRouteId: string | null;
    nearbyStopsCount: number;
  };
  savedRoute: SavedOsmRouteRecord | null;
  savedRoutes?: SavedOsmRouteRecord[];
  timestamp: string;
}

function createGeminiClient(): GoogleGenAI {
  if (!env.geminiApiKey || env.geminiApiKey === 'MY_GEMINI_API_KEY') {
    throw new ServiceError(
      503,
      'GEMINI_API_KEY_MISSING',
      'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey: env.geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('high demand')
  );
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: GenerateContentParameters,
  maxAttempts = 3
): Promise<GenerateContentResponse> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err) || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 750 * attempt));
    }
  }
  throw lastErr;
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

function hasValidPoint(
  pt: { label?: string; lat: number; lng: number } | null | undefined
): pt is { label?: string; lat: number; lng: number } {
  return Boolean(
    pt &&
      typeof pt.lat === 'number' &&
      typeof pt.lng === 'number' &&
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng)
  );
}

export async function runGeminiConnectedFlow(
  db: Database.Database,
  payload: GeminiFlowRequest
): Promise<GeminiFlowResponse> {
  const prompt = payload.prompt?.trim() ?? '';
  const hasOrigin = hasValidPoint(payload.origin);
  const hasDestination = hasValidPoint(payload.destination);

  if (!prompt && (!hasOrigin || !hasDestination)) {
    throw new ServiceError(
      400,
      'MISSING_FLOW_INPUT',
      'Select both origin and destination coordinates on Geoapify/OpenStreetMap, or enter a trip prompt for Gemini to resolve.'
    );
  }

  const ai = createGeminiClient();
  const userId = payload.userId?.trim() || 'commuter_01';
  const steps: GeminiFlowStep[] = [];

  // Stage 1: Use Gemini + Geoapify to extract/resolve missing endpoints OR honor updated coordinates
  let resolvedOrigin: { label: string; lat: number; lng: number } | null = hasOrigin
    ? {
        label:
          payload.origin!.label?.trim() ||
          `${payload.origin!.lat.toFixed(5)}, ${payload.origin!.lng.toFixed(5)}`,
        lat: payload.origin!.lat,
        lng: payload.origin!.lng,
      }
    : null;

  let resolvedDestination: { label: string; lat: number; lng: number } | null = hasDestination
    ? {
        label:
          payload.destination!.label?.trim() ||
          `${payload.destination!.lat.toFixed(5)}, ${payload.destination!.lng.toFixed(5)}`,
        lat: payload.destination!.lat,
        lng: payload.destination!.lng,
      }
    : null;

  let coordinateSource = hasOrigin && hasDestination ? 'UPDATED_GEOAPIFY_COORDINATES' : 'GEOAPIFY_API';
  let extractedIntent: {
    originQuery?: string | null;
    destinationQuery?: string | null;
    overrideExistingCoordinates?: boolean;
    shouldSave?: boolean;
  } = {};

  if (prompt) {
    try {
      const intentRes = await generateWithRetry(ai, {
        model: 'gemini-4-hydrogen',
        contents:
          `User request: "${prompt}"\n` +
          `Current selected origin: ${resolvedOrigin ? `${resolvedOrigin.label} (${resolvedOrigin.lat}, ${resolvedOrigin.lng})` : 'none'}\n` +
          `Current selected destination: ${resolvedDestination ? `${resolvedDestination.label} (${resolvedDestination.lat}, ${resolvedDestination.lng})` : 'none'}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Extract origin and destination place search queries from the user request for Geoapify geocoding. ' +
            'IMPORTANT: If current selected origin and destination coordinates already exist, keep overrideExistingCoordinates=false and queries null UNLESS the user explicitly specifies two different place names in their prompt. ' +
            'Set shouldSave=true if the user asks to save or keep the route.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              originQuery: { type: Type.STRING, nullable: true },
              destinationQuery: { type: Type.STRING, nullable: true },
              overrideExistingCoordinates: { type: Type.BOOLEAN },
              shouldSave: { type: Type.BOOLEAN },
            },
          },
        },
      });
      const rawIntent = intentRes.text?.trim();
      if (rawIntent) {
        extractedIntent = JSON.parse(rawIntent);
      }
    } catch (err) {
      throw new ServiceError(
        502,
        'GEMINI_INTENT_FAILED',
        err instanceof Error ? err.message : 'Gemini failed to parse trip intent.'
      );
    }
  }

  const shouldResolveOrigin =
    !resolvedOrigin ||
    (Boolean(extractedIntent.overrideExistingCoordinates) && Boolean(extractedIntent.originQuery));
  const shouldResolveDest =
    !resolvedDestination ||
    (Boolean(extractedIntent.overrideExistingCoordinates) &&
      Boolean(extractedIntent.destinationQuery));

  if (shouldResolveOrigin) {
    const q = extractedIntent.originQuery?.trim();
    if (!q || q.length < 2) {
      throw new ServiceError(
        400,
        'ORIGIN_NOT_SPECIFIED',
        'Could not identify an origin place. Pick an origin on Geoapify/Map or name it in your prompt.'
      );
    }
    const geo = await autocompleteLocation(db, q);
    const hit = geo.suggestions.find((s) => s.lat !== null && s.lng !== null);
    if (!hit || hit.lat === null || hit.lng === null) {
      throw new ServiceError(
        422,
        'ORIGIN_GEOCODE_FAILED',
        `Geoapify could not resolve coordinates for "${q}".`
      );
    }
    resolvedOrigin = { label: hit.label, lat: hit.lat, lng: hit.lng };
    coordinateSource = geo.source;
  }

  if (shouldResolveDest) {
    const q = extractedIntent.destinationQuery?.trim();
    if (!q || q.length < 2) {
      throw new ServiceError(
        400,
        'DESTINATION_NOT_SPECIFIED',
        'Could not identify a destination place. Pick a destination on Geoapify/Map or name it in your prompt.'
      );
    }
    const geo = await autocompleteLocation(db, q);
    const hit = geo.suggestions.find((s) => s.lat !== null && s.lng !== null);
    if (!hit || hit.lat === null || hit.lng === null) {
      throw new ServiceError(
        422,
        'DESTINATION_GEOCODE_FAILED',
        `Geoapify could not resolve coordinates for "${q}".`
      );
    }
    resolvedDestination = { label: hit.label, lat: hit.lat, lng: hit.lng };
    coordinateSource = geo.source;
  }

  if (!resolvedOrigin || !resolvedDestination) {
    throw new ServiceError(400, 'ENDPOINTS_REQUIRED', 'Both origin and destination are required.');
  }

  steps.push({
    id: 'geoapify_coordinates',
    label: 'Geoapify Coordinates',
    status: 'completed',
    detail: `${resolvedOrigin.label} (${resolvedOrigin.lat.toFixed(4)}, ${resolvedOrigin.lng.toFixed(4)}) -> ${resolvedDestination.label} (${resolvedDestination.lat.toFixed(4)}, ${resolvedDestination.lng.toFixed(4)})`,
  });

  // Stage 2: Route on OpenStreetMap + find transit stops, crossings, temples
  const osmPlan = await planOpenStreetMapRoute({
    originLat: resolvedOrigin.lat,
    originLng: resolvedOrigin.lng,
    destLat: resolvedDestination.lat,
    destLng: resolvedDestination.lng,
    originLabel: resolvedOrigin.label,
    destLabel: resolvedDestination.label,
  });

  const transitCount = osmPlan.waypoints.filter((w) => w.category === 'transit_stop').length;
  const crossingCount = osmPlan.waypoints.filter((w) => w.category === 'crossing').length;
  const templeCount = osmPlan.waypoints.filter((w) => w.category === 'temple').length;

  // Stage 2: Route Directory matching on updated coordinates + Gemini Corridor Briefing
  const stops = getAllStops(db);
  const routes = getAllRoutes(db);

  const nearbyStops = stops.filter((s) => {
    if (s.lat === null || s.lng === null) return false;
    return (
      haversineMeters(resolvedOrigin!.lat, resolvedOrigin!.lng, s.lat, s.lng) <= 3000 ||
      haversineMeters(resolvedDestination!.lat, resolvedDestination!.lng, s.lat, s.lng) <= 3000
    );
  });
  const nearbyStopIds = new Set(nearbyStops.map((s) => s.id));
  const nearbyRoutes = routes.filter((r) =>
    r.route_stops.some((rs) => nearbyStopIds.has(rs.stop_id))
  );

  const briefingPromptData = {
    userPrompt: prompt || 'Connect updated coordinates to OpenStreetMap and Route Directory',
    origin: resolvedOrigin,
    destination: resolvedDestination,
    osmCorridor: {
      distanceKm: Number((osmPlan.distanceMeters / 1000).toFixed(2)),
      estimatedMinutes: Math.max(1, Math.round(osmPlan.durationSeconds / 60)),
      transitStops: osmPlan.waypoints
        .filter((w) => w.category === 'transit_stop')
        .slice(0, 6)
        .map((w) => w.name),
      crossings: osmPlan.waypoints
        .filter((w) => w.category === 'crossing')
        .slice(0, 6)
        .map((w) => w.name),
      temples: osmPlan.waypoints
        .filter((w) => w.category === 'temple')
        .slice(0, 6)
        .map((w) => w.name),
    },
    nearbyCuratedRoutes: nearbyRoutes.map((r) => ({
      id: r.id,
      label: r.label,
      fare_note: r.fare_note,
    })),
  };

  let routeTitle = osmPlan.label;
  let summary = `Mapped ${osmPlan.label} (${briefingPromptData.osmCorridor.distanceKm} km, ~${briefingPromptData.osmCorridor.estimatedMinutes} min) with ${transitCount} transit stops, ${crossingCount} crossings, and ${templeCount} temples ready in the Route Directory.`;
  let stopToStopGuidance = `Follow the ordered path from ${resolvedOrigin.label} past ${osmPlan.waypoints.slice(0, 3).map((w) => w.name).join(', ') || 'corridor junctions'} to ${resolvedDestination.label}.`;
  let highlights: string[] = osmPlan.waypoints.slice(0, 4).map((w) => `${w.name} (${w.category})`);
  let recommendedCuratedRouteId: string | null = nearbyRoutes[0]?.id ?? null;

  try {
    const briefingRes = await generateWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      contents: `Generate a concise Route Directory & Stop-to-Stop Finder briefing for this OpenStreetMap corridor:\n${JSON.stringify(
        briefingPromptData
      )}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are the Public Transport Helper coordinator managing the connected flow: 1) Geoapify coordinates, 2) OpenStreetMap & Route Directory, 3) Stop-to-Stop Finder, and 4) Save Route. ' +
          'Using ONLY the supplied corridor data, write: ' +
          '1) routeTitle: a clean, readable route name (under 65 chars). ' +
          '2) summary: 2 clear sentences summarizing the Route Directory match and OpenStreetMap corridor between the selected origin and destination. ' +
          '3) stopToStopGuidance: 1-2 sentences guiding the traveler sequentially from the origin through key intermediate major stops (transit stops, crossings, temples) to the destination. ' +
          '4) highlights: up to 4 short labels of major stops, crossings, or temples from the supplied lists. ' +
          '5) recommendedCuratedRouteId: exact id from nearbyCuratedRoutes if relevant, otherwise null.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            routeTitle: { type: Type.STRING },
            summary: { type: Type.STRING },
            stopToStopGuidance: { type: Type.STRING },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            recommendedCuratedRouteId: { type: Type.STRING, nullable: true },
          },
          required: ['routeTitle', 'summary', 'stopToStopGuidance', 'highlights'],
        },
      },
    });

    const rawBrief = briefingRes.text?.trim();
    if (rawBrief) {
      const parsed = JSON.parse(rawBrief) as {
        routeTitle?: string;
        summary?: string;
        stopToStopGuidance?: string;
        highlights?: string[];
        recommendedCuratedRouteId?: string | null;
      };
      if (parsed.routeTitle?.trim()) routeTitle = parsed.routeTitle.trim();
      if (parsed.summary?.trim()) summary = parsed.summary.trim();
      if (parsed.stopToStopGuidance?.trim()) stopToStopGuidance = parsed.stopToStopGuidance.trim();
      if (Array.isArray(parsed.highlights) && parsed.highlights.length > 0) {
        highlights = parsed.highlights.slice(0, 4);
      }
      const validRouteIds = new Set(routes.map((r) => r.id));
      recommendedCuratedRouteId =
        parsed.recommendedCuratedRouteId && validRouteIds.has(parsed.recommendedCuratedRouteId)
          ? parsed.recommendedCuratedRouteId
          : nearbyRoutes[0]?.id ?? null;
    }
  } catch (err) {
    throw new ServiceError(
      502,
      'GEMINI_BRIEFING_FAILED',
      err instanceof Error ? err.message : 'Gemini failed to generate the Route Directory briefing.'
    );
  }

  osmPlan.label = routeTitle;

  steps.push({
    id: 'route_directory_sync',
    label: 'OpenStreetMap & Route Directory',
    status: 'completed',
    detail: `Routed ${(osmPlan.distanceMeters / 1000).toFixed(2)} km corridor "${routeTitle}" in Route Directory${nearbyRoutes.length > 0 ? ` · ${nearbyRoutes.length} curated route match` : ''}`,
  });

  // Stage 3: Stop-to-Stop Finder immediately after Route Directory (ordered major stops)
  steps.push({
    id: 'stop_to_stop_finder',
    label: 'Stop-to-Stop Finder',
    status: 'completed',
    detail: `${osmPlan.waypoints.length} ordered stops between ${resolvedOrigin.label} and ${resolvedDestination.label}`,
    stops: osmPlan.waypoints.slice(0, 6).map((w) => w.name),
  });

  // Stage 4: Save route at the end when requested
  const willSave = Boolean(payload.autoSave || extractedIntent.shouldSave);
  let savedRoute: SavedOsmRouteRecord | null = null;
  let savedRoutes: SavedOsmRouteRecord[] | undefined;

  if (willSave) {
    const saveResult = saveOsmRoute(db, {
      user_id: userId,
      label: osmPlan.label,
      origin: osmPlan.origin,
      destination: osmPlan.destination,
      distanceMeters: osmPlan.distanceMeters,
      durationSeconds: osmPlan.durationSeconds,
      geometry: osmPlan.geometry,
      waypoints: osmPlan.waypoints,
      fare_note: osmPlan.fare_note,
    });
    savedRoute = saveResult.savedRoute;
    savedRoutes = saveResult.savedRoutes;

    steps.push({
      id: 'save_route',
      label: 'Save Route',
      status: 'completed',
      detail: `Saved "${savedRoute.label}" to Saved Routes & Route Directory`,
    });
  } else {
    steps.push({
      id: 'save_route',
      label: 'Save Route',
      status: 'pending',
      detail: 'Ready to save for later use',
    });
  }

  return {
    model: 'gemini-4-hydrogen',
    coordinateSource,
    steps,
    origin: resolvedOrigin,
    destination: resolvedDestination,
    osmPlan,
    directoryContext: {
      routeTitle,
      summary,
      stopToStopGuidance,
      highlights,
      recommendedCuratedRouteId,
      nearbyStopsCount: nearbyStops.length,
    },
    savedRoute,
    savedRoutes,
    timestamp: new Date().toISOString(),
  };
}
