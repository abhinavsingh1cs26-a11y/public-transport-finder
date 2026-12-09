import { DEFAULT_USER_ID } from '../data/seedData.ts';
import type {
  AiHelperResponse,
  GeminiFlowResponse,
  JourneySearchResponse,
  LocationAutocompleteResponse,
  OsmRoutePlan,
  ReverseGeocodeResponse,
  RouteWithDetails,
  SavedOsmRoute,
  Stop,
  WeekdayFilter,
} from '../types/transport.ts';

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class TransportService {
  private readonly baseUrl: string;
  private readonly aiUrl: string;

  constructor(
    baseUrl = import.meta.env.VITE_API_BASE_URL || '/api',
    aiUrl = import.meta.env.VITE_AI_API_URL || '/api/ai-helper'
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.aiUrl = aiUrl;
  }

  private async requestJson<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });

    const data = (await response.json().catch(() => null)) as
      | { error?: { code?: string; message?: string } }
      | null;

    if (!response.ok) {
      const code = data?.error?.code ?? 'REQUEST_FAILED';
      const message =
        data?.error?.message ?? `Request failed with HTTP status ${response.status}.`;
      throw new ApiClientError(response.status, code, message);
    }

    return data as T;
  }

  async getStops(): Promise<Stop[]> {
    const data = await this.requestJson<{ stops: Stop[] }>(`${this.baseUrl}/stops`);
    return data.stops;
  }

  async getRoutes(): Promise<RouteWithDetails[]> {
    const data = await this.requestJson<{ routes: RouteWithDetails[] }>(
      `${this.baseUrl}/routes`
    );
    return data.routes;
  }

  async getRouteDetails(routeId: string): Promise<RouteWithDetails> {
    const data = await this.requestJson<{ route: RouteWithDetails }>(
      `${this.baseUrl}/routes/${encodeURIComponent(routeId)}`
    );
    return data.route;
  }

  async planJourney(params: {
    originStopId: string;
    destinationStopId: string;
    weekday?: WeekdayFilter;
    afterTime?: string;
  }): Promise<JourneySearchResponse> {
    const search = new URLSearchParams({
      originStopId: params.originStopId,
      destinationStopId: params.destinationStopId,
    });

    if (params.weekday && params.weekday !== 'ALL') {
      search.set('weekday', params.weekday);
    } else if (params.weekday === 'ALL') {
      search.set('weekday', 'ALL');
    }

    if (params.afterTime?.trim()) {
      search.set('afterTime', params.afterTime.trim());
    }

    return this.requestJson<JourneySearchResponse>(
      `${this.baseUrl}/journeys?${search.toString()}`
    );
  }

  async getFavourites(userId = DEFAULT_USER_ID): Promise<{
    user_id: string;
    routeIds: string[];
    routes: RouteWithDetails[];
  }> {
    const search = new URLSearchParams({ userId });
    return this.requestJson(`${this.baseUrl}/favourites?${search.toString()}`);
  }

  async toggleFavourite(
    routeId: string,
    userId = DEFAULT_USER_ID
  ): Promise<{
    user_id: string;
    route_id: string;
    is_favourite: boolean;
    routeIds: string[];
    routes: RouteWithDetails[];
  }> {
    return this.requestJson(`${this.baseUrl}/favourites/toggle`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, route_id: routeId }),
    });
  }

  async askAiHelper(payload: {
    prompt: string;
    originStopId?: string;
    destinationStopId?: string;
  }): Promise<AiHelperResponse> {
    return this.requestJson<AiHelperResponse>(this.aiUrl, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async autocompleteLocation(text: string): Promise<LocationAutocompleteResponse> {
    const search = new URLSearchParams({ text });
    return this.requestJson<LocationAutocompleteResponse>(
      `${this.baseUrl}/locations/autocomplete?${search.toString()}`
    );
  }

  async reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResponse> {
    const search = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
    });
    return this.requestJson<ReverseGeocodeResponse>(
      `${this.baseUrl}/locations/reverse?${search.toString()}`
    );
  }

  async planOsmRoute(params: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    originLabel?: string;
    destLabel?: string;
  }): Promise<OsmRoutePlan> {
    return this.requestJson<OsmRoutePlan>(`${this.baseUrl}/osm-routes/plan`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
  }

  async getSavedOsmRoutes(
    userId = DEFAULT_USER_ID
  ): Promise<{ user_id: string; savedRoutes: SavedOsmRoute[] }> {
    const search = new URLSearchParams({ userId });
    return this.requestJson(`${this.baseUrl}/osm-routes/saved?${search.toString()}`);
  }

  async saveOsmRoute(
    plan: OsmRoutePlan,
    userId = DEFAULT_USER_ID
  ): Promise<{ savedRoute: SavedOsmRoute; savedRoutes: SavedOsmRoute[] }> {
    return this.requestJson(`${this.baseUrl}/osm-routes/save`, {
      method: 'POST',
      body: JSON.stringify({
        user_id: userId,
        label: plan.label,
        origin: plan.origin,
        destination: plan.destination,
        distanceMeters: plan.distanceMeters,
        durationSeconds: plan.durationSeconds,
        geometry: plan.geometry,
        waypoints: plan.waypoints,
        fare_note: plan.fare_note,
      }),
    });
  }

  async deleteSavedOsmRoute(
    id: string,
    userId = DEFAULT_USER_ID
  ): Promise<{ savedRoutes: SavedOsmRoute[] }> {
    const search = new URLSearchParams({ userId });
    return this.requestJson(
      `${this.baseUrl}/osm-routes/saved/${encodeURIComponent(id)}?${search.toString()}`,
      { method: 'DELETE' }
    );
  }

  async runGeminiFlow(payload: {
    prompt?: string;
    origin?: { label?: string; lat: number; lng: number } | null;
    destination?: { label?: string; lat: number; lng: number } | null;
    autoSave?: boolean;
    userId?: string;
  }): Promise<GeminiFlowResponse> {
    return this.requestJson<GeminiFlowResponse>(`${this.baseUrl}/gemini-flow`, {
      method: 'POST',
      body: JSON.stringify({
        userId: DEFAULT_USER_ID,
        ...payload,
      }),
    });
  }
}

export const transportService = new TransportService();
