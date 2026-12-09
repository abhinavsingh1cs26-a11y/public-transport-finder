import { AlertCircle, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navbar } from './components/Navbar.tsx';
import { DEFAULT_USER_ID } from './data/seedData.ts';
import { PlanJourneyPage } from './pages/PlanJourneyPage.tsx';
import { RouteDetailsPage } from './pages/RouteDetailsPage.tsx';
import { RouteDirectoryPage } from './pages/RouteDirectoryPage.tsx';
import { SavedRoutesPage } from './pages/SavedRoutesPage.tsx';
import { ApiClientError, transportService } from './services/TransportService.ts';
import type {
  OsmRoutePlan,
  PageKey,
  RouteWithDetails,
  SavedOsmRoute,
  Stop,
} from './types/transport.ts';

export default function App() {
  const [activePage, setActivePage] = useState<PageKey>('plan');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>('route_c1');

  const [prefillOriginId, setPrefillOriginId] = useState<string>('');
  const [prefillDestinationId, setPrefillDestinationId] = useState<string>('');
  const [prefillOsmRoute, setPrefillOsmRoute] = useState<SavedOsmRoute | null>(null);
  const [activeOsmPlan, setActiveOsmPlan] = useState<OsmRoutePlan | null>(null);

  const [stops, setStops] = useState<Stop[]>([]);
  const [stopsLoading, setStopsLoading] = useState(true);
  const [stopsError, setStopsError] = useState<string | null>(null);

  const [routes, setRoutes] = useState<RouteWithDetails[]>([]);
  const [routesLoading, setRoutesLoading] = useState(true);
  const [routesError, setRoutesError] = useState<string | null>(null);

  const [savedRoutes, setSavedRoutes] = useState<RouteWithDetails[]>([]);
  const [favouriteRouteIds, setFavouriteRouteIds] = useState<string[]>([]);
  const [favouritesLoading, setFavouritesLoading] = useState(true);
  const [favouritesError, setFavouritesError] = useState<string | null>(null);

  const [savedOsmRoutes, setSavedOsmRoutes] = useState<SavedOsmRoute[]>([]);
  const [savedOsmLoading, setSavedOsmLoading] = useState(true);
  const [savingOsmRoute, setSavingOsmRoute] = useState(false);
  const [deletingOsmRouteId, setDeletingOsmRouteId] = useState<string | null>(null);

  const [togglingRouteId, setTogglingRouteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadStops = useCallback(async () => {
    setStopsLoading(true);
    setStopsError(null);
    try {
      const data = await transportService.getStops();
      setStops(data);
    } catch (err) {
      setStopsError(
        err instanceof ApiClientError ? err.message : 'Unable to load campus stops.'
      );
    } finally {
      setStopsLoading(false);
    }
  }, []);

  const loadRoutes = useCallback(async () => {
    setRoutesLoading(true);
    setRoutesError(null);
    try {
      const data = await transportService.getRoutes();
      setRoutes(data);
    } catch (err) {
      setRoutesError(
        err instanceof ApiClientError ? err.message : 'Unable to load route directory.'
      );
    } finally {
      setRoutesLoading(false);
    }
  }, []);

  const loadFavourites = useCallback(async () => {
    setFavouritesLoading(true);
    setFavouritesError(null);
    try {
      const data = await transportService.getFavourites(DEFAULT_USER_ID);
      setFavouriteRouteIds(data.routeIds);
      setSavedRoutes(data.routes);
    } catch (err) {
      setFavouritesError(
        err instanceof ApiClientError ? err.message : 'Unable to load saved routes.'
      );
    } finally {
      setFavouritesLoading(false);
    }
  }, []);

  const loadSavedOsmRoutes = useCallback(async () => {
    setSavedOsmLoading(true);
    try {
      const data = await transportService.getSavedOsmRoutes(DEFAULT_USER_ID);
      setSavedOsmRoutes(data.savedRoutes);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load saved OpenStreetMap routes.'
      );
    } finally {
      setSavedOsmLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStops();
    void loadRoutes();
    void loadFavourites();
    void loadSavedOsmRoutes();
  }, [loadStops, loadRoutes, loadFavourites, loadSavedOsmRoutes]);

  const favouriteIdSet = useMemo(() => new Set(favouriteRouteIds), [favouriteRouteIds]);

  async function handleToggleFavourite(routeId: string) {
    setTogglingRouteId(routeId);
    setActionError(null);
    try {
      const updated = await transportService.toggleFavourite(routeId, DEFAULT_USER_ID);
      setFavouriteRouteIds(updated.routeIds);
      setSavedRoutes(updated.routes);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update saved routes.'
      );
    } finally {
      setTogglingRouteId(null);
    }
  }

  async function handleSaveOsmRoute(plan: OsmRoutePlan) {
    setSavingOsmRoute(true);
    setActionError(null);
    try {
      const result = await transportService.saveOsmRoute(plan, DEFAULT_USER_ID);
      setSavedOsmRoutes(result.savedRoutes);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save OpenStreetMap route.'
      );
    } finally {
      setSavingOsmRoute(false);
    }
  }

  async function handleDeleteOsmRoute(id: string) {
    setDeletingOsmRouteId(id);
    setActionError(null);
    try {
      const result = await transportService.deleteSavedOsmRoute(id, DEFAULT_USER_ID);
      setSavedOsmRoutes(result.savedRoutes);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to delete saved OpenStreetMap route.'
      );
    } finally {
      setDeletingOsmRouteId(null);
    }
  }

  function handleViewRoute(routeId: string) {
    setSelectedRouteId(routeId);
    setActivePage('details');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handlePlanWithStops(originStopId: string, destinationStopId: string) {
    setPrefillOsmRoute(null);
    setPrefillOriginId(originStopId);
    setPrefillDestinationId(destinationStopId);
    setActivePage('plan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenOsmRouteInPlanner(route: SavedOsmRoute) {
    setPrefillOriginId('');
    setPrefillDestinationId('');
    setPrefillOsmRoute(route);
    setActivePage('plan');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleNavigate(page: PageKey) {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Navbar
        activePage={activePage}
        savedCount={favouriteRouteIds.length + savedOsmRoutes.length}
        onNavigate={handleNavigate}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {actionError && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="cursor-pointer rounded p-1 text-red-600 hover:bg-red-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {activePage === 'plan' && (
          <PlanJourneyPage
            stops={stops}
            stopsLoading={stopsLoading}
            stopsError={stopsError}
            favouriteIds={favouriteIdSet}
            togglingRouteId={togglingRouteId}
            savedOsmRoutes={savedOsmRoutes}
            savingOsmRoute={savingOsmRoute}
            deletingOsmRouteId={deletingOsmRouteId}
            initialOriginId={prefillOriginId}
            initialDestinationId={prefillDestinationId}
            initialOsmRoute={prefillOsmRoute}
            onToggleFavourite={(id) => void handleToggleFavourite(id)}
            onSaveOsmRoute={(plan) => void handleSaveOsmRoute(plan)}
            onDeleteOsmRoute={(id) => void handleDeleteOsmRoute(id)}
            onActiveOsmPlanChange={setActiveOsmPlan}
            onGeminiFlowSaved={setSavedOsmRoutes}
            onViewRoute={handleViewRoute}
            onBrowseDirectory={() => handleNavigate('directory')}
          />
        )}

        {activePage === 'directory' && (
          <RouteDirectoryPage
            stops={stops}
            routes={routes}
            loading={routesLoading}
            error={routesError}
            favouriteIds={favouriteIdSet}
            togglingRouteId={togglingRouteId}
            savedOsmRoutes={savedOsmRoutes}
            activeOsmPlan={activeOsmPlan}
            savingOsmRoute={savingOsmRoute}
            deletingOsmRouteId={deletingOsmRouteId}
            onRetry={() => void loadRoutes()}
            onToggleFavourite={(id) => void handleToggleFavourite(id)}
            onViewRoute={handleViewRoute}
            onSaveOsmRoute={(plan) => void handleSaveOsmRoute(plan)}
            onDeleteOsmRoute={(id) => void handleDeleteOsmRoute(id)}
            onOpenOsmRouteInPlanner={handleOpenOsmRouteInPlanner}
          />
        )}

        {activePage === 'details' && (
          <RouteDetailsPage
            routeId={selectedRouteId}
            favouriteIds={favouriteIdSet}
            togglingRouteId={togglingRouteId}
            onToggleFavourite={(id) => void handleToggleFavourite(id)}
            onBackToDirectory={() => handleNavigate('directory')}
            onPlanWithStops={handlePlanWithStops}
          />
        )}

        {activePage === 'saved' && (
          <SavedRoutesPage
            savedRoutes={savedRoutes}
            savedOsmRoutes={savedOsmRoutes}
            loading={favouritesLoading}
            savedOsmLoading={savedOsmLoading}
            error={favouritesError}
            togglingRouteId={togglingRouteId}
            deletingOsmRouteId={deletingOsmRouteId}
            onRetry={() => {
              void loadFavourites();
              void loadSavedOsmRoutes();
            }}
            onRemoveFavourite={(id) => void handleToggleFavourite(id)}
            onDeleteOsmRoute={(id) => void handleDeleteOsmRoute(id)}
            onViewRoute={handleViewRoute}
            onPlanWithStops={handlePlanWithStops}
            onOpenOsmRouteInPlanner={handleOpenOsmRouteInPlanner}
            onBrowseDirectory={() => handleNavigate('directory')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            Public Transport Helper · Curated campus & local route guide
          </span>
          <span>
            All departure times are Static Schedules (not live GPS tracking).
          </span>
        </div>
      </footer>
    </div>
  );
}
