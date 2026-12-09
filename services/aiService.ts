import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type Database from 'better-sqlite3';
import { env } from '../config/env.ts';
import {
  findDirectJourneys,
  getAllRoutes,
  getAllStops,
  ServiceError,
  type RouteWithDetails,
  type StopRecord,
} from './journeyService.ts';

export interface AiHelperResponse {
  source: 'LIVE_API' | 'LABELLED_MOCK';
  endpoint: string;
  answer: string;
  recommendedRouteId: string | null;
  timestamp: string;
}

function findStopMention(promptLower: string, stops: StopRecord[]): StopRecord | null {
  for (const stop of stops) {
    const nameTokens = stop.name.toLowerCase().split(/\s+/).filter((t) => t.length > 3);
    const landmarkTokens = stop.landmark.toLowerCase().split(/\s+/).filter((t) => t.length > 3);
    if (
      promptLower.includes(stop.name.toLowerCase()) ||
      promptLower.includes(stop.id.toLowerCase()) ||
      nameTokens.some((tok) => promptLower.includes(tok)) ||
      landmarkTokens.some((tok) => promptLower.includes(tok))
    ) {
      return stop;
    }
  }
  return null;
}

function buildDeterministicMockAnswer(
  db: Database.Database,
  prompt: string,
  originStopId?: string,
  destinationStopId?: string
): { answer: string; recommendedRouteId: string | null } {
  const stops = getAllStops(db);
  const routes = getAllRoutes(db);
  const promptLower = prompt.toLowerCase();

  // 1. If both origin and destination are provided and valid, check direct journeys first
  if (originStopId && destinationStopId && originStopId !== destinationStopId) {
    try {
      const result = findDirectJourneys(db, {
        originStopId,
        destinationStopId,
        weekday: 'ALL',
      });

      if (result.journeys.length > 0) {
        const best = result.journeys[0];
        const sampleTimes = best.departures
          .filter((d) => d.weekday === 'Mon-Fri')
          .slice(0, 3)
          .map((d) => d.time)
          .join(', ');

        return {
          recommendedRouteId: best.route.id,
          answer: `For travel from ${result.originStop.name} to ${result.destinationStop.name}, take ${best.route.label} (${best.stopCount} ordered stops on this segment). Fare: ${best.route.fare_note}. Sample Mon-Fri static schedule departures: ${sampleTimes || 'see full schedule'}. Note: All times are static schedules rather than live GPS arrival feeds.`,
        };
      }

      // Check for a 1-transfer suggestion in the deterministic dataset
      const routesWithOrigin = routes.filter((r) =>
        r.route_stops.some((rs) => rs.stop_id === originStopId)
      );
      const routesWithDest = routes.filter((r) =>
        r.route_stops.some((rs) => rs.stop_id === destinationStopId)
      );

      for (const firstRoute of routesWithOrigin) {
        const originEntry = firstRoute.route_stops.find((rs) => rs.stop_id === originStopId)!;
        const downstreamStops = firstRoute.route_stops.filter(
          (rs) => rs.sequence > originEntry.sequence
        );
        for (const transferCandidate of downstreamStops) {
          for (const secondRoute of routesWithDest) {
            const transferOnSecond = secondRoute.route_stops.find(
              (rs) => rs.stop_id === transferCandidate.stop_id
            );
            const destOnSecond = secondRoute.route_stops.find(
              (rs) => rs.stop_id === destinationStopId
            );
            if (
              transferOnSecond &&
              destOnSecond &&
              transferOnSecond.sequence < destOnSecond.sequence
            ) {
              return {
                recommendedRouteId: firstRoute.id,
                answer: `There is no direct one-seat route from ${result.originStop.name} to ${result.destinationStop.name} in that direction. Suggested 1-transfer option: board ${firstRoute.label} to ${transferCandidate.stop.name}, then transfer to ${secondRoute.label} toward ${result.destinationStop.name}. Check both static schedules before boarding.`,
              };
            }
          }
        }
      }

      return {
        recommendedRouteId: null,
        answer: `No direct ordered route connects ${result.originStop.name} to ${result.destinationStop.name}. Open the Route Directory to inspect reverse-direction loops or nearby landmark stops.`,
      };
    } catch {
      // Fall through to keyword matching if stop IDs were invalid
    }
  }

  // 2. Match explicit route keywords (fare, weekend, hospital, rail, library, dorms, tech)
  if (promptLower.includes('fare') || promptLower.includes('free') || promptLower.includes('cost') || promptLower.includes('pass')) {
    const c1 = routes.find((r) => r.id === 'route_c1');
    return {
      recommendedRouteId: c1?.id ?? null,
      answer: `Campus Loop C1 is free with a Student/Staff ID ($1.00 Visitor Day Pass). Regional routes range from $1.50 (204 Medical & Tech Connector) to $1.75 (102 Downtown Express) and $2.00 (305 Rail & Stadium Crosstown, $1.00 student discount).`,
    };
  }

  if (promptLower.includes('weekend') || promptLower.includes('saturday') || promptLower.includes('sunday')) {
    return {
      recommendedRouteId: 'route_c1',
      answer: `All 4 curated routes operate reduced static schedules on Saturday and Sunday. For example, Campus Loop C1 runs at 09:00, 11:30, 14:00, and 17:00 on Saturday, and 10:00, 13:00, and 16:00 on Sunday. Check each Route Details page for exact static departure times.`,
    };
  }

  const matchedStop = findStopMention(promptLower, stops);
  if (matchedStop) {
    const servingRoutes = routes.filter((r) =>
      r.route_stops.some((rs) => rs.stop_id === matchedStop.id)
    );
    const primary = servingRoutes[0] ?? null;
    const labels = servingRoutes.map((r) => r.label).join(', ');
    return {
      recommendedRouteId: primary?.id ?? null,
      answer: `${matchedStop.name} (${matchedStop.landmark}) is served by: ${labels || 'no active curated routes'}. Select it as your origin or destination in Plan Journey to view ordered stops and static schedules.`,
    };
  }

  const defaultRoute: RouteWithDetails | undefined = routes[0];
  return {
    recommendedRouteId: defaultRoute?.id ?? null,
    answer: `Ask about any campus landmark (Library, Engineering Hub, Student Union, Hospital, Central Rail Station), fares, or weekend static schedules. For getting around central campus quickly, Campus Loop C1 connects North Gate Terminal through South Dormitories and the Athletic Center.`,
  };
}

export async function getAiRouteHelp(
  db: Database.Database,
  payload: {
    prompt?: string;
    originStopId?: string;
    destinationStopId?: string;
  }
): Promise<AiHelperResponse> {
  const prompt = payload.prompt?.trim() ?? '';
  if (!prompt) {
    throw new ServiceError(400, 'EMPTY_PROMPT', 'Please enter a question for the route helper.');
  }

  if (prompt.length > 600) {
    throw new ServiceError(
      400,
      'PROMPT_TOO_LONG',
      'Prompt must be 600 characters or fewer.'
    );
  }

  const endpoint = '/api/ai-helper';
  const timestamp = new Date().toISOString();

  // Mode 1: Deterministic Labelled Mock when ENABLE_LIVE_AI is false or no Gemini key is set
  if (!env.enableLiveAi || !env.geminiApiKey || env.geminiApiKey === 'MY_GEMINI_API_KEY') {
    const mockResult = buildDeterministicMockAnswer(
      db,
      prompt,
      payload.originStopId,
      payload.destinationStopId
    );
    return {
      source: 'LABELLED_MOCK',
      endpoint,
      answer: mockResult.answer,
      recommendedRouteId: mockResult.recommendedRouteId,
      timestamp,
    };
  }

  // Mode 2: Live Gemini API grounded strictly in SQLite routes & stops dataset
  const stops = getAllStops(db);
  const routes = getAllRoutes(db);

  const groundingContext = {
    stops,
    routes: routes.map((r) => ({
      id: r.id,
      label: r.label,
      fare_note: r.fare_note,
      ordered_stops: r.route_stops.map((rs) => ({
        sequence: rs.sequence,
        stop_id: rs.stop_id,
        name: rs.stop.name,
        landmark: rs.stop.landmark,
      })),
      static_departures: r.departures,
    })),
    selected_origin_stop_id: payload.originStopId ?? null,
    selected_destination_stop_id: payload.destinationStopId ?? null,
  };

  const ai = new GoogleGenAI({
    apiKey: env.geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Commuter question: "${prompt}"\n\nAuthoritative transit dataset:\n${JSON.stringify(groundingContext)}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You are the Public Transport Helper assistant for new campus commuters and visitors. ' +
        'Answer strictly using ONLY the provided stops, ordered_stops sequences, fare_note values, and static_departures. ' +
        'Never invent new stop names, route IDs, or live GPS arrival predictions. ' +
        'Remind commuters briefly that schedules are static schedules, not live GPS. ' +
        'Keep your answer concise (2-4 sentences) and return recommendedRouteId as one of the exact route id strings or null if none applies.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Concise, grounded answer for the commuter based strictly on the dataset.',
          },
          recommendedRouteId: {
            type: Type.STRING,
            nullable: true,
            description: 'Exact matching route id (e.g. route_c1) or null.',
          },
        },
        required: ['answer'],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new ServiceError(502, 'AI_EMPTY_RESPONSE', 'The AI helper returned an empty response.');
  }

  let parsed: { answer?: string; recommendedRouteId?: string | null };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = { answer: rawText, recommendedRouteId: null };
  }

  const validRouteIds = new Set(routes.map((r) => r.id));
  const safeRouteId =
    parsed.recommendedRouteId && validRouteIds.has(parsed.recommendedRouteId)
      ? parsed.recommendedRouteId
      : null;

  return {
    source: 'LIVE_API',
    endpoint,
    answer: parsed.answer?.trim() || 'Unable to generate route guidance.',
    recommendedRouteId: safeRouteId,
    timestamp: new Date().toISOString(),
  };
}
