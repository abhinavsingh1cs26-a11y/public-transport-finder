export type Weekday = 'Mon-Fri' | 'Saturday' | 'Sunday';
export type WeekdayFilter = 'ALL' | Weekday;
export type PageKey = 'plan' | 'directory' | 'details' | 'saved';

export interface Stop {
  id: string;
  name: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
}

export interface Route {
  id: string;
  label: string;
  fare_note: string;
}

export interface RouteStop {
  route_id: string;
  stop_id: string;
  sequence: number;
}

export interface RouteStopWithDetails extends RouteStop {
  stop: Stop;
}

export interface Departure {
  route_id: string;
  weekday: Weekday;
  time: string;
}

export interface Favourite {
  user_id: string;
  route_id: string;
}

export interface RouteWithDetails extends Route {
  route_stops: RouteStopWithDetails[];
  departures: Departure[];
}

export interface JourneyMatch {
  route: Route;
  originStop: RouteStopWithDetails;
  destinationStop: RouteStopWithDetails;
  segmentStops: RouteStopWithDetails[];
  stopCount: number;
  departures: Departure[];
  schedule_type: 'STATIC';
}

export interface JourneySearchResponse {
  originStop: Stop;
  destinationStop: Stop;
  weekday: WeekdayFilter;
  afterTime: string | null;
  journeys: JourneyMatch[];
}

export interface AiHelperResponse {
  source: 'LIVE_API' | 'LABELLED_MOCK';
  endpoint: string;
  answer: string;
  recommendedRouteId: string | null;
  timestamp: string;
}

export interface LocationSuggestion {
  id: string;
  label: string;
  subtitle: string;
  lat: number | null;
  lng: number | null;
  nearestStop: Stop | null;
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
  nearestStop: Stop | null;
  distanceMeters: number | null;
}

export interface FocusedMapLocation {
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  source: string;
  nearestStop: Stop | null;
}

export interface MapPoint {
  label: string;
  subtitle?: string;
  lat: number;
  lng: number;
  source: string;
  stopId?: string | null;
}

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

export interface SavedOsmRoute extends OsmRoutePlan {
  id: string;
  user_id: string;
  created_at: string;
}

export interface GeminiFlowStep {
  id: 'geoapify_coordinates' | 'route_directory_sync' | 'stop_to_stop_finder' | 'save_route';
  label: string;
  status: 'completed' | 'skipped' | 'pending';
  detail: string;
  stops?: string[];
}

export interface GeminiFlowRequestMeta {
  model: string;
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
    stopToStopGuidance?: string;
    highlights: string[];
    recommendedCuratedRouteId: string | null;
    nearbyStopsCount: number;
  };
  savedRoute: SavedOsmRoute | null;
  savedRoutes?: SavedOsmRoute[];
  timestamp: string;
}
