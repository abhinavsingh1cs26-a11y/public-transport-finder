import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  Bot,
  CheckCircle2,
  Circle,
  Compass,
  Info,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError, transportService } from '../services/TransportService.ts';
import type {
  AiHelperResponse,
  GeminiFlowResponse,
  MapPoint,
  OsmRoutePlan,
} from '../types/transport.ts';

interface AiHelperPanelProps {
  originStopId: string;
  destinationStopId: string;
  originPoint: MapPoint | null;
  destinationPoint: MapPoint | null;
  currentOsmPlan: OsmRoutePlan | null;
  flowResult: GeminiFlowResponse | null;
  flowLoading: boolean;
  flowError: string | null;
  autoSave: boolean;
  onAutoSaveChange: (next: boolean) => void;
  onExecuteGeminiFlow: (customPrompt?: string, overrideAutoSave?: boolean) => Promise<void>;
  onViewRoute: (routeId: string) => void;
  onOpenRouteDirectory: () => void;
}

const SAMPLE_FLOW_PROMPTS = [
  'Connect my updated coordinates through OpenStreetMap and Route Directory and save',
  'Plan and save a route from North Gate Terminal to Central Rail Station',
  'Find public transport stops and temples from Mathura Junction to Prem Mandir Vrindavan',
];

const SAMPLE_QA_QUESTIONS = [
  'Which route goes from North Gate to Central Rail Station?',
  'How much does Campus Loop C1 cost for visitors?',
  'What are the weekend schedules?',
];

export function AiHelperPanel({
  originStopId,
  destinationStopId,
  originPoint,
  destinationPoint,
  currentOsmPlan,
  flowResult,
  flowLoading,
  flowError,
  autoSave,
  onAutoSaveChange,
  onExecuteGeminiFlow,
  onViewRoute,
  onOpenRouteDirectory,
}: AiHelperPanelProps) {
  const [mode, setMode] = useState<'flow' | 'qa'>('flow');

  // Prompt input for Connected Flow
  const [flowPrompt, setFlowPrompt] = useState('');

  // Q&A Helper state
  const [qaPrompt, setQaPrompt] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaResponse, setQaResponse] = useState<AiHelperResponse | null>(null);

  const hasBothCoordinates = Boolean(originPoint && destinationPoint);

  function handleFlowSubmit(e: FormEvent) {
    e.preventDefault();
    void onExecuteGeminiFlow(flowPrompt, autoSave);
  }

  async function submitQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed) {
      setQaError('Enter a commuter question before asking the route helper.');
      return;
    }

    setQaLoading(true);
    setQaError(null);
    try {
      const data = await transportService.askAiHelper({
        prompt: trimmed,
        originStopId: originStopId || undefined,
        destinationStopId: destinationStopId || undefined,
      });
      setQaResponse(data);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach the route helper service.';
      setQaError(msg);
    } finally {
      setQaLoading(false);
    }
  }

  function handleQaSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(qaPrompt);
  }

  return (
    <section
      aria-labelledby="ai-helper-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
          <h2 id="ai-helper-heading" className="text-base font-semibold text-slate-900">
            Gemini Flow Manager
          </h2>
        </div>

        <div
          role="group"
          aria-label="Choose Gemini mode"
          className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
        >
          <button
            type="button"
            onClick={() => setMode('flow')}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'flow'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Connected Flow
          </button>
          <button
            type="button"
            onClick={() => setMode('qa')}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'qa'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Q&A Helper
          </button>
        </div>
      </div>

      {mode === 'flow' ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            Gemini manages the full flow from Geoapify coordinates, OpenStreetMap & Route Directory sync, Stop-to-Stop Finder on your selected endpoints, and saving your route.
          </p>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">Original Endpoint Context</span>
              <span className="font-mono text-[11px] text-slate-500">
                {hasBothCoordinates ? 'Synced with Gemini' : 'Pick points or enter prompt'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1 text-slate-600">
              <div className="truncate">
                <span className="font-medium text-blue-800">Origin: </span>
                {originPoint
                  ? `${originPoint.label} (${originPoint.lat.toFixed(4)}, ${originPoint.lng.toFixed(4)})`
                  : 'Not set'}
              </div>
              <div className="truncate">
                <span className="font-medium text-rose-700">Destination: </span>
                {destinationPoint
                  ? `${destinationPoint.label} (${destinationPoint.lat.toFixed(4)}, ${destinationPoint.lng.toFixed(4)})`
                  : 'Not set'}
              </div>
              {currentOsmPlan && (
                <div className="text-slate-500">
                  Active OpenStreetMap corridor: {(currentOsmPlan.distanceMeters / 1000).toFixed(2)} km ·{' '}
                  {currentOsmPlan.waypoints.length} stops
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_FLOW_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={flowLoading}
                onClick={() => {
                  setFlowPrompt(sample);
                  void onExecuteGeminiFlow(sample, autoSave);
                }}
                className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-60"
              >
                {sample}
              </button>
            ))}
          </div>

          <form onSubmit={handleFlowSubmit} className="space-y-3">
            <div>
              <label htmlFor="gemini-flow-prompt" className="sr-only">
                Describe trip endpoints or instruct Gemini to sync updated coordinates
              </label>
              <textarea
                id="gemini-flow-prompt"
                rows={2}
                value={flowPrompt}
                onChange={(e) => setFlowPrompt(e.target.value)}
                placeholder={
                  hasBothCoordinates
                    ? 'Optional instruction (e.g. "Sync updated coordinates and save") or leave blank to run with current pins...'
                    : 'e.g. "Route from Mathura Junction to Prem Mandir and save"'
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={autoSave}
                  onChange={(e) => onAutoSaveChange(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>Save route automatically at end</span>
              </label>

              <button
                type="submit"
                disabled={flowLoading}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {flowLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Running Gemini Flow</span>
                  </>
                ) : (
                  <>
                    <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {hasBothCoordinates ? 'Sync Coordinates & Run Flow' : 'Run Gemini Flow'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>

          {flowError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{flowError}</span>
            </div>
          )}

          {flowResult && !flowLoading && (
            <div className="border-t border-slate-200 pt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-800">
                  Gemini Pipeline Complete · {flowResult.model}
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {new Date(flowResult.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              <ol className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                {flowResult.steps.map((step, index) => (
                  <li key={step.id} className="flex items-start gap-2.5 text-xs">
                    {step.status === 'completed' ? (
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900">
                        {index + 1}. {step.label}
                      </div>
                      <div className="text-slate-600">{step.detail}</div>
                      {step.stops && step.stops.length > 0 && (
                        <div className="mt-1 text-[11px] text-slate-700">
                          <span className="font-medium text-blue-800">Stops:</span>{' '}
                          {step.stops.join(' -> ')}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ol>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">
                  {flowResult.directoryContext.routeTitle}
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {flowResult.directoryContext.summary}
                </p>

                {flowResult.directoryContext.stopToStopGuidance && (
                  <p className="rounded-md border border-blue-100 bg-blue-50/60 px-2.5 py-2 text-xs text-slate-700 leading-relaxed">
                    <span className="font-semibold text-blue-900">Stop-to-Stop Guidance: </span>
                    {flowResult.directoryContext.stopToStopGuidance}
                  </p>
                )}

                {flowResult.directoryContext.highlights.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-600">
                    {flowResult.directoryContext.highlights.map((h) => (
                      <li key={h} className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-blue-700 shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenRouteDirectory}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  <span>View in Route Directory</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                {flowResult.directoryContext.recommendedCuratedRouteId && (
                  <button
                    type="button"
                    onClick={() =>
                      onViewRoute(flowResult.directoryContext.recommendedCuratedRouteId!)
                    }
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    <span>Curated Route Details</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}

                {flowResult.savedRoute && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Saved</span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Ask about campus stops, fares, or static schedules</span>
            </span>
            <span>
              {qaResponse
                ? qaResponse.source === 'LIVE_API'
                  ? 'Live Gemini API'
                  : 'Labelled Mock'
                : 'Grounded Q&A'}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_QA_QUESTIONS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQaPrompt(sample);
                  void submitQuestion(sample);
                }}
                disabled={qaLoading}
                className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-60"
              >
                {sample}
              </button>
            ))}
          </div>

          <form onSubmit={handleQaSubmit} className="space-y-3">
            <div>
              <label htmlFor="ai-helper-prompt" className="sr-only">
                Ask a route or schedule question
              </label>
              <textarea
                id="ai-helper-prompt"
                rows={2}
                value={qaPrompt}
                onChange={(e) => {
                  setQaPrompt(e.target.value);
                  if (qaError) setQaError(null);
                }}
                placeholder="Ask about fares, transfers, or static departures..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-slate-500">POST /api/ai-helper</span>
              <button
                type="submit"
                disabled={qaLoading}
                className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {qaLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Checking Routes</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ask Assistant</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {qaError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{qaError}</span>
            </div>
          )}

          {qaResponse && !qaLoading && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {qaResponse.source === 'LIVE_API' ? (
                    <>
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-600 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-emerald-800">
                        LIVE_API — Grounded Gemini Response
                      </span>
                    </>
                  ) : (
                    <>
                      <Info className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
                      <span className="text-amber-800">
                        LABELLED_MOCK — Deterministic Rule-Based Response
                      </span>
                    </>
                  )}
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {new Date(qaResponse.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              <p className="text-sm text-slate-800 leading-relaxed">{qaResponse.answer}</p>

              {qaResponse.recommendedRouteId && (
                <div>
                  <button
                    type="button"
                    onClick={() => onViewRoute(qaResponse.recommendedRouteId!)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900"
                  >
                    <span>Open recommended route details</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
