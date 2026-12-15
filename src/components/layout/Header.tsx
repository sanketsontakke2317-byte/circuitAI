import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Save,
  FolderOpen,
  Sparkles,
  ArrowRight,
  X,
  Search,
  Trash2,
  Check,
  Download,
  Lightbulb,
  RefreshCw,
  ScrollText,
  ChevronDown,
  RotateCcw,
  LogOut,
} from 'lucide-react';
import type { StructuredCircuitError } from '../../circuit/errors/circuitErrors';
import { layoutNetlistWithElk } from '../../circuit/layout/autoLayout';
import type { CircuitNetlist } from '../../circuit/schema/circuitSchema';
import { useAppContext } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { deleteSavedCircuitRecord, getSavedCircuitRecords, saveCircuitRecord } from '../../database/circuitDatabase';
import { CIRCUIT_TEMPLATES } from '../../database/circuitTemplates';
import sampleCircuits500 from '../../database/sampleCircuits500.json';
import type { SavedCircuitRecord } from '../../database/types';
import {
  editCircuitPrompt,
  fetchRequestLogs,
  processPrompt,
  type ClarifyingQuestion,
  type RequestLogRecord,
} from '../../services/aiService';
import { instantiateTemplate } from '../../services/circuitSynthesizer';
import { netlistToSpice } from '../../simulation/spice/netlistExport';
import {
  exportBomCsv,
  exportCircuitJson,
  exportSchematicSvg,
  exportSimulationCsv,
  exportSpiceNetlist,
} from '../../simulation/export/exporters';
import { svgToPngBlob, triggerFileDownload } from '../../simulation/export/browserExport';
import CircuitVerseModal from '../integrations/CircuitVerseModal';

const QUICK_PROMPTS = [
  'Design an LED circuit with a 9V battery',
  'Voltage divider 12V to 5V',
  'RC low-pass filter at 1kHz',
  'NPN transistor switch driving a load',
  'Inverting op-amp with gain of 10',
];

const Header: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [promptMode, setPromptMode] = useState<'new' | 'edit'>('new');
  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [generationError, setGenerationError] = useState<{
    message: string;
    structuredError?: StructuredCircuitError;
    canRetryMock?: boolean;
    lastQuery?: string;
  } | null>(null);
  const [clarificationState, setClarificationState] = useState<{
    originalPrompt: string;
    reason?: string;
    questions: ClarifyingQuestion[];
    answers: Record<string, string>;
  } | null>(null);
  const [llmBadge, setLlmBadge] = useState<{
    label: string;
    fromCache?: boolean;
    assumptions?: string;
  } | null>(null);
  const [showExamples, setShowExamples] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [requestLogs, setRequestLogs] = useState<RequestLogRecord[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);
  const [saveNotice, setSaveNotice] = useState(false);
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [showCircuitVerse, setShowCircuitVerse] = useState(false);
  const [savedRecords, setSavedRecords] = useState<SavedCircuitRecord[]>([]);
  const [loadTab, setLoadTab] = useState<'templates' | 'samples500' | 'saved'>('templates');
  const [templateFilter, setTemplateFilter] = useState('');
  const [sampleCategoryFilter, setSampleCategoryFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Basic' | 'Intermediate' | 'Advanced'>('All');

  const saveTimerRef = useRef<number | null>(null);
  const { circuit, simulationResults, loadValidateAndSimulate, markSaved } = useAppContext();
  const { session, logout } = useAuth();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLoadModal(false);
        setShowCircuitVerse(false);
        setShowLogsModal(false);
        setShowExportMenu(false);
        setClarificationState(null);
        setGenerationError(null);
        setShowExamples(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleGenerate = async (
    overridePrompt?: string,
    opts?: {
      forceMockMode?: boolean;
      bypassCache?: boolean;
      skipClarify?: boolean;
      answers?: Record<string, string>;
      assumptionsNote?: string;
      forceNewMode?: boolean;
    }
  ) => {
    const query = (overridePrompt ?? prompt).trim();
    if (!query) return;
    if (overridePrompt) setPrompt(overridePrompt);
    setGenerationError(null);
    setClarificationState(null);
    setShowExamples(false);
    setShowExportMenu(false);
    setIsLoading(true);
    try {
      const useEditMode = !opts?.forceNewMode && promptMode === 'edit' && Boolean(circuit?.netlist);
      const result = useEditMode && circuit?.netlist
        ? await editCircuitPrompt(
            circuit.netlist,
            query,
            opts?.forceMockMode ? { mockMode: true } : undefined
          )
        : await processPrompt(query, {
            ...(opts?.forceMockMode ? { mockMode: true } : {}),
            ...(opts?.bypassCache ? { bypassCache: true } : {}),
            ...(opts?.skipClarify ? { skipClarify: true } : {}),
            ...(opts?.answers ? { answers: opts.answers } : {}),
          });

      if (!result) return;
      if (result.status === 'needs_clarification') {
        const defaultAnswers: Record<string, string> = {};
        for (const q of result.questions) {
          defaultAnswers[q.id] = q.defaultValue;
        }
        setClarificationState({
          originalPrompt: result.originalPrompt,
          reason: result.reason,
          questions: result.questions,
          answers: defaultAnswers,
        });
        return;
      }

      if (result.status === 'error') {
        setGenerationError({
          message: result.message,
          structuredError: result.structuredError,
          canRetryMock: result.canRetryMock,
          lastQuery: query,
        });
      } else {
        setLastSubmittedPrompt(query);
        if (result.meta) {
          const baseLabel = `${result.meta.mode === 'mock' ? 'Mock' : result.meta.model}${
            result.meta.repaired ? ' • repaired' : ''
          }${result.meta.patchSummary ? ' • patched' : ''}`;
          setLlmBadge({
            label: baseLabel,
            fromCache: result.meta.fromCache,
            assumptions: opts?.assumptionsNote || result.meta.patchSummary,
          });
        }
        loadValidateAndSimulate(result.circuit, {
          versionLabel: useEditMode ? `Edit: ${query.slice(0, 28)}` : result.circuit.name,
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!circuit) return;
    const saved = await saveCircuitRecord(
      circuit,
      simulationResults,
      simulationResults?.calculations || [],
      simulationResults?.explanation || circuit.explanation
    );
    markSaved(saved.savedAt);
    setSaveNotice(true);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setSaveNotice(false), 1800);
  };

  const slugName = () => (circuit?.name || 'circuit').toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const handleExportSpice = () => {
    if (!circuit) return;
    triggerFileDownload(`${slugName()}.cir`, exportSpiceNetlist(circuit), 'text/plain;charset=utf-8');
    setShowExportMenu(false);
  };

  const handleExportSvg = () => {
    if (!circuit) return;
    triggerFileDownload(`${slugName()}.svg`, exportSchematicSvg(circuit), 'image/svg+xml;charset=utf-8');
    setShowExportMenu(false);
  };

  const handleExportPng = async () => {
    if (!circuit) return;
    setShowExportMenu(false);
    try {
      const svg = exportSchematicSvg(circuit);
      const pngBlob = await svgToPngBlob(svg, 2);
      triggerFileDownload(`${slugName()}.png`, pngBlob, 'image/png');
    } catch (err) {
      setGenerationError({
        message: err instanceof Error ? err.message : 'Failed to export schematic PNG.',
      });
    }
  };

  const handleExportJson = () => {
    if (!circuit) return;
    triggerFileDownload(`${slugName()}.json`, exportCircuitJson(circuit), 'application/json;charset=utf-8');
    setShowExportMenu(false);
  };

  const handleExportSimCsv = () => {
    if (!circuit) return;
    triggerFileDownload(
      `${slugName()}-simulation.csv`,
      exportSimulationCsv(circuit, simulationResults),
      'text/csv;charset=utf-8;'
    );
    setShowExportMenu(false);
  };

  const handleExportBomCsv = () => {
    if (!circuit) return;
    triggerFileDownload(`${slugName()}-bom.csv`, exportBomCsv(circuit), 'text/csv;charset=utf-8;');
    setShowExportMenu(false);
  };

  const handleOpenLogs = async () => {
    setShowLogsModal(true);
    setLogsLoading(true);
    setLogsError(null);
    try {
      const entries = await fetchRequestLogs(50);
      setRequestLogs(entries);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Unable to load backend logs.');
    } finally {
      setLogsLoading(false);
    }
  };

  const handleOpenLoad = async () => {
    const records = await getSavedCircuitRecords();
    setSavedRecords(records);
    setShowLoadModal(true);
  };

  const handleDeleteSaved = async (id: string) => {
    await deleteSavedCircuitRecord(id);
    setSavedRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const filteredTemplates = useMemo(() => {
    const q = templateFilter.trim().toLowerCase();
    return CIRCUIT_TEMPLATES.filter((t) => {
      const matchesCat = categoryFilter === 'All' || t.category === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.subcategory.toLowerCase().includes(q) ||
        t.aliases.some((a) => a.toLowerCase().includes(q)) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [templateFilter, categoryFilter]);

  const sampleCategories = useMemo(
    () => ['All', ...Array.from(new Set(sampleCircuits500.map((s) => s.category)))],
    []
  );

  const filteredSamples500 = useMemo(() => {
    const q = templateFilter.trim().toLowerCase();
    return sampleCircuits500
      .filter((s) => {
        const matchesCat = sampleCategoryFilter === 'All' || s.category === sampleCategoryFilter;
        if (!matchesCat) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.prompt.toLowerCase().includes(q)
        );
      })
      .slice(0, 80);
  }, [templateFilter, sampleCategoryFilter]);

  return (
    <>
      <header className="h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-center justify-between gap-3 px-4 shrink-0 z-30">
        <div className="flex items-center space-x-2.5 shrink-0">
          <div className="w-8 h-8 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-lg flex items-center justify-center shadow-sm">
            <Cpu className="text-white w-4 h-4" />
          </div>
          <div className="hidden sm:block">
            <h1 className="text-sm font-bold text-slate-900 leading-tight tracking-tight">CircuitAI</h1>
            <p className="hidden lg:block text-[10px] text-slate-400 font-medium">Design • Simulate • Understand</p>
          </div>
        </div>

        <div className="flex-1 flex justify-center max-w-xl min-w-[200px] relative items-center gap-2">
          {circuit?.netlist && (
            <div className="hidden sm:flex bg-slate-100 p-0.5 rounded-full border border-slate-200 shrink-0 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setPromptMode('new')}
                className={`px-2 py-1 rounded-full transition-colors ${
                  promptMode === 'new' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                New
              </button>
              <button
                type="button"
                onClick={() => setPromptMode('edit')}
                className={`px-2 py-1 rounded-full transition-colors ${
                  promptMode === 'edit' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Edit
              </button>
            </div>
          )}
          <div className="relative w-full flex items-center">
            <Sparkles className="absolute left-3.5 w-4 h-4 text-blue-500 pointer-events-none" />
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleGenerate()}
              placeholder={
                promptMode === 'edit' && circuit?.netlist
                  ? 'Edit current circuit... (e.g., change R1 to 1k, replace LED with green LED)'
                  : 'Ask AI to build a circuit... (e.g., LED with 9V battery, 12V to 5V divider)'
              }
              className="w-full pl-10 pr-20 py-2 bg-slate-50/90 border border-slate-200 rounded-full text-xs focus:outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 shadow-inner transition-all text-slate-800 placeholder-slate-400"
            />
            {prompt && (
              <button
                type="button"
                onClick={() => setPrompt('')}
                title="Clear prompt"
                className="absolute right-10 p-1 text-slate-400 hover:text-slate-600 rounded-full"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isLoading || !prompt.trim()}
              title={promptMode === 'edit' && circuit?.netlist ? 'Apply edit to circuit' : 'Generate circuit'}
              className="absolute right-1.5 p-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-700 hover:to-indigo-700 rounded-full shadow-sm transition-all disabled:opacity-40"
            >
              {isLoading ? (
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {generationError && (
            <div className="absolute top-11 left-4 right-4 bg-red-50 border border-red-200 rounded-xl shadow-lg p-3.5 z-50">
              <div className="flex items-start justify-between gap-2">
                <div>
                  {generationError.structuredError && (
                    <div className="text-[11px] font-bold text-red-900 uppercase tracking-wide mb-0.5">
                      {generationError.structuredError.title} ({generationError.structuredError.code})
                    </div>
                  )}
                  <p className="text-xs text-red-900 font-medium leading-relaxed">{generationError.message}</p>
                  {generationError.structuredError?.details && generationError.structuredError.details.length > 0 && (
                    <ul className="mt-1.5 list-disc list-inside text-[11px] text-red-800 space-y-0.5">
                      {generationError.structuredError.details.slice(0, 4).map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  )}
                  {generationError.structuredError?.suggestedFix && (
                    <p className="text-[11px] text-red-700 mt-1.5">
                      <span className="font-semibold">Suggested fix:</span> {generationError.structuredError.suggestedFix}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGenerationError(null)}
                  className="text-red-500 hover:text-red-700 p-0.5 rounded shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {generationError.canRetryMock && generationError.lastQuery && (
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleGenerate(generationError.lastQuery, { forceMockMode: true, bypassCache: true })
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-300 text-red-700 rounded-full hover:bg-red-100 transition-colors"
                  >
                    Run in Offline Mock Mode
                  </button>
                </div>
              )}
            </div>
          )}

          {clarificationState && !generationError && (
            <div className="absolute top-11 left-4 right-4 bg-white border border-blue-200 rounded-xl shadow-xl p-4 z-50">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">Quick Clarifying Details</h3>
                  <p className="text-[11px] text-slate-500">
                    {clarificationState.reason || 'Fill in target specs below or click Use Defaults.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClarificationState(null)}
                  className="text-slate-400 hover:text-slate-600 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 my-2.5">
                {clarificationState.questions.map((q) => (
                  <label key={q.id} className="block">
                    <span className="text-[10px] font-semibold text-slate-600 block mb-0.5">
                      {q.label} {q.unit ? `(${q.unit})` : ''}
                    </span>
                    <input
                      type="text"
                      value={clarificationState.answers[q.id] ?? ''}
                      placeholder={q.placeholder || q.defaultValue}
                      onChange={(e) =>
                        setClarificationState((prev) =>
                          prev ? { ...prev, answers: { ...prev.answers, [q.id]: e.target.value } } : prev
                        )
                      }
                      className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                    />
                  </label>
                ))}
              </div>
              <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    const defaults: Record<string, string> = {};
                    const notes: string[] = [];
                    for (const q of clarificationState.questions) {
                      defaults[q.id] = q.defaultValue;
                      notes.push(`${q.label}=${q.defaultValue}${q.unit}`);
                    }
                    void handleGenerate(clarificationState.originalPrompt, {
                      answers: defaults,
                      skipClarify: true,
                      forceNewMode: true,
                      assumptionsNote: `Assumed defaults: ${notes.join(', ')}`,
                    });
                  }}
                  className="px-3 py-1.5 text-[11px] font-semibold border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Use Defaults
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const resolved: Record<string, string> = {};
                    for (const q of clarificationState.questions) {
                      resolved[q.id] = clarificationState.answers[q.id]?.trim() || q.defaultValue;
                    }
                    void handleGenerate(clarificationState.originalPrompt, {
                      answers: resolved,
                      skipClarify: true,
                      forceNewMode: true,
                    });
                  }}
                  className="px-3.5 py-1.5 text-[11px] font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Generate Circuit
                </button>
              </div>
            </div>
          )}

          {llmBadge && !generationError && (
            <div className="hidden xl:flex items-center gap-1.5 shrink-0">
              <div
                title={llmBadge.assumptions || llmBadge.label}
                className="flex items-center px-2 py-0.5 text-[10px] font-mono font-semibold bg-blue-50 text-blue-700 border border-blue-100 rounded-full max-w-[200px] truncate"
              >
                {llmBadge.label}
              </div>
              {llmBadge.fromCache && (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full">
                  from cache
                </span>
              )}
              {lastSubmittedPrompt && (
                <button
                  type="button"
                  onClick={() =>
                    void handleGenerate(lastSubmittedPrompt, {
                      bypassCache: true,
                      skipClarify: true,
                      forceNewMode: true,
                    })
                  }
                  disabled={isLoading}
                  title="Regenerate bypassing cache"
                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {showExamples && (
            <div className="absolute top-11 right-4 w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-700 flex items-center">
                  <Lightbulb className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
                  Try an Example Prompt
                </span>
                <button
                  type="button"
                  onClick={() => setShowExamples(false)}
                  className="text-slate-400 hover:text-slate-600 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1">
                {QUICK_PROMPTS.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => void handleGenerate(example)}
                    className="w-full text-left px-2.5 py-1.5 text-[11px] text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0 relative">
          <button
            type="button"
            onClick={() => setShowCircuitVerse(true)}
            title="CircuitVerse: Browse & embed live digital logic simulations"
            className="flex items-center px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 transition-colors"
          >
            <Cpu className="w-3.5 h-3.5 text-emerald-600 2xl:mr-1.5" />
            <span className="hidden 2xl:inline">CircuitVerse</span>
          </button>

          <button
            type="button"
            onClick={() => void handleOpenLogs()}
            title="Logs: View structured LLM & simulation request logs"
            className="flex items-center px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
          >
            <ScrollText className="w-3.5 h-3.5 text-slate-500 2xl:mr-1.5" />
            <span className="hidden 2xl:inline">Logs</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExamples((prev) => !prev)}
            title="Sample AI prompts"
            className={`flex items-center px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              showExamples
                ? 'border-amber-300 bg-amber-50 text-amber-700'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-500 xl:mr-1.5" />
            <span className="hidden xl:inline">Examples</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((prev) => !prev)}
              disabled={!circuit}
              title="Export SPICE, SVG, PNG, JSON, Simulation CSV, or BOM"
              className="flex items-center px-2.5 py-1.5 text-xs font-medium border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Export
              <ChevronDown className="w-3 h-3 ml-1 text-slate-400" />
            </button>
            {showExportMenu && circuit && (
              <div className="absolute right-0 top-9 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-50 text-xs">
                <button
                  type="button"
                  onClick={handleExportSpice}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  SPICE Netlist (.cir)
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  Schematic Vector (.svg)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPng()}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  Schematic Image (.png)
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  Circuit Netlist (.json)
                </button>
                <button
                  type="button"
                  onClick={handleExportSimCsv}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  Simulation Data (.csv)
                </button>
                <button
                  type="button"
                  onClick={handleExportBomCsv}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  Bill of Materials (.csv)
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!circuit}
            className={`flex items-center px-3 py-1.5 text-xs font-semibold border rounded-lg transition-colors disabled:opacity-40 ${
              saveNotice
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {saveNotice ? <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
            {saveNotice ? 'Saved' : 'Save'}
          </button>

          <button
            type="button"
            onClick={() => void handleOpenLoad()}
            className="flex items-center px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors shadow-sm"
          >
            <FolderOpen className="w-3.5 h-3.5 mr-1.5" />
            Library
          </button>
          <button
            type="button"
            onClick={logout}
            title={session ? `Signed in as ${session.name} (${session.email}) — Click to logout` : 'Logout'}
            className="flex items-center px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 2xl:mr-1" />
            <span className="hidden 2xl:inline">Logout</span>
          </button>
        </div>
      </header>

      {showLoadModal && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
          onClick={() => setShowLoadModal(false)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Circuit Database & Templates</h2>
                <p className="text-[11px] text-slate-500">
                  {CIRCUIT_TEMPLATES.length} verified circuit templates • {savedRecords.length} saved locally
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLoadModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-2.5 flex items-center justify-between border-b border-slate-100">
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => setLoadTab('templates')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                    loadTab === 'templates' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Templates ({CIRCUIT_TEMPLATES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLoadTab('samples500')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                    loadTab === 'samples500' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  500 Samples ({sampleCircuits500.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLoadTab('saved')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors ${
                    loadTab === 'saved' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Saved Circuits ({savedRecords.length})
                </button>
              </div>
              {loadTab === 'templates' && (
                <div className="flex items-center space-x-1 pb-2">
                  {(['All', 'Basic', 'Intermediate', 'Advanced'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 text-[10px] font-semibold rounded-full transition-colors ${
                        categoryFilter === cat ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
              {loadTab === 'samples500' && (
                <div className="flex items-center flex-wrap gap-1 pb-2">
                  {sampleCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSampleCategoryFilter(cat)}
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded-full transition-colors ${
                        sampleCategoryFilter === cat ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {(loadTab === 'templates' || loadTab === 'samples500') && (
              <div className="p-3 border-b border-slate-100 bg-slate-50/50">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={templateFilter}
                    onChange={(e) => setTemplateFilter(e.target.value)}
                    placeholder={
                      loadTab === 'samples500'
                        ? `Search ${sampleCircuits500.length} validated sample circuits (e.g., 555, zener, op-amp, logic, 12V)...`
                        : `Search ${CIRCUIT_TEMPLATES.length} circuits (e.g., voltage divider, 555 blinker, op-amp, rectifier)...`
                    }
                    className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                  />
                  {templateFilter && (
                    <button
                      type="button"
                      onClick={() => setTemplateFilter('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-2.5 custom-scrollbar">
              {loadTab === 'samples500' ? (
                filteredSamples500.length === 0 ? (
                  <div className="col-span-2 text-center py-12 text-xs text-slate-400">
                    No sample circuits match &ldquo;{templateFilter}&rdquo;.
                  </div>
                ) : (
                  filteredSamples500.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={async () => {
                        const netlist = sample.netlist as CircuitNetlist;
                        const model = await layoutNetlistWithElk(netlist);
                        model.netlist = netlist;
                        model.spiceNetlist = netlistToSpice(netlist);
                        setPrompt(sample.prompt);
                        loadValidateAndSimulate(model, { versionLabel: sample.title });
                        setShowLoadModal(false);
                      }}
                      className="text-left p-3 border border-slate-200 rounded-xl hover:border-blue-400 hover:bg-blue-50/40 transition-all group"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-slate-800 group-hover:text-blue-700">{sample.title}</span>
                        <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 shrink-0">
                          {sample.category}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 line-clamp-2">{sample.prompt}</p>
                    </button>
                  ))
                )
              ) : loadTab === 'templates' ? (
                filteredTemplates.length === 0 ? (
                  <div className="col-span-2 text-center py-12 text-xs text-slate-400">
                    No templates match &ldquo;{templateFilter}&rdquo;. Try another keyword or category.
                  </div>
                ) : (
                  filteredTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const model = instantiateTemplate(tpl, {
                          voltages: [],
                          resistances: [],
                          capacitances: [],
                          inductances: [],
                          frequencies: [],
                        });
                        loadValidateAndSimulate(model);
                        setShowLoadModal(false);
                      }}
                      className="text-left p-3 border border-slate-200 rounded-xl hover:border-blue-400 hover:bg-blue-50/40 transition-all group"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-slate-800 group-hover:text-blue-700">{tpl.name}</span>
                        <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 line-clamp-2">{tpl.description}</p>
                      <div className="mt-1.5 text-[9px] text-slate-400 flex items-center gap-2">
                        <span>{tpl.subcategory}</span>
                        <span>•</span>
                        <span className="uppercase">{tpl.analysisType}</span>
                        <span>•</span>
                        <span>{tpl.components.length} parts</span>
                      </div>
                    </button>
                  ))
                )
              ) : savedRecords.length === 0 ? (
                <div className="col-span-2 text-center py-12 text-xs text-slate-400">
                  No saved circuits yet. Generate or build a circuit and click Save.
                </div>
              ) : (
                savedRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 border border-slate-200 rounded-xl flex items-start justify-between hover:border-blue-300 bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        loadValidateAndSimulate(rec.circuit);
                        setShowLoadModal(false);
                      }}
                      className="text-left flex-1 pr-2"
                    >
                      <div className="text-xs font-bold text-slate-800">{rec.name}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {rec.circuit.components.length} components • {new Date(rec.savedAt).toLocaleString()}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSaved(rec.id)}
                      className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete saved circuit"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {showLogsModal && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] z-50 flex items-center justify-center p-4"
          onClick={() => setShowLogsModal(false)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Structured Request & Validation Logs</h2>
                <p className="text-[11px] text-slate-500">
                  Recent LLM requests, ERC retries, cache hits, and errors from logs/requests.jsonl
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleOpenLogs()}
                  className="px-2.5 py-1 text-[11px] font-semibold border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setShowLogsModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/50">
              {logsLoading ? (
                <div className="text-center py-8 text-xs text-slate-500">Loading logs...</div>
              ) : logsError ? (
                <div className="text-center py-8 text-xs text-red-600">{logsError}</div>
              ) : requestLogs.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">No request logs recorded yet.</div>
              ) : (
                requestLogs.map((entry, idx) => (
                  <div
                    key={`${entry.timestamp}-${idx}`}
                    className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {entry.endpoint}
                        </span>
                        {entry.errorType ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                            {entry.errorType}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                            OK
                          </span>
                        )}
                        {entry.fromCache && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                            cached
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          {entry.latencyMs}ms • retries: {entry.retries ?? 0} •{' '}
                          {new Date(entry.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      {entry.userPrompt && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowLogsModal(false);
                            void handleGenerate(entry.userPrompt, {
                              bypassCache: true,
                              skipClarify: true,
                              forceNewMode: true,
                            });
                          }}
                          className="px-2 py-1 text-[10px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" /> Re-run
                        </button>
                      )}
                    </div>
                    <div className="font-medium text-slate-800">{entry.userPrompt}</div>
                    {entry.simulationSummary && (
                      <div className="text-[11px] text-slate-500">{entry.simulationSummary}</div>
                    )}
                    {entry.errorMessage && (
                      <div className="text-[11px] text-red-700 bg-red-50 px-2 py-1 rounded">
                        {entry.errorMessage}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <CircuitVerseModal open={showCircuitVerse} onClose={() => setShowCircuitVerse(false)} />
    </>
  );
};

export default Header;
