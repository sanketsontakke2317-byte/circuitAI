import React, { useState } from 'react';
import { Cpu, Sun, Bell, Save, FolderOpen, User, Sparkles, ArrowRight, X, Search, Trash2, Check } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { deleteSavedCircuitRecord, getSavedCircuitRecords, saveCircuitRecord } from '../../database/circuitDatabase';
import { CIRCUIT_TEMPLATES } from '../../database/circuitTemplates';
import type { SavedCircuitRecord } from '../../database/types';
import { processPrompt } from '../../services/aiService';
import { instantiateTemplate } from '../../services/circuitSynthesizer';

const Header: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [clarification, setClarification] = useState<{ message: string; suggestions: string[] } | null>(null);
  const [saveNotice, setSaveNotice] = useState(false);
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [savedRecords, setSavedRecords] = useState<SavedCircuitRecord[]>([]);
  const [loadTab, setLoadTab] = useState<'templates' | 'saved'>('templates');
  const [templateFilter, setTemplateFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Basic' | 'Intermediate' | 'Advanced'>('All');

  const { circuit, simulationResults, loadValidateAndSimulate } = useAppContext();

  const handleGenerate = async (overridePrompt?: string) => {
    const query = (overridePrompt ?? prompt).trim();
    if (!query) return;
    if (overridePrompt) setPrompt(overridePrompt);
    setClarification(null);
    setIsLoading(true);
    try {
      const result = await processPrompt(query);
      if (!result) return;
      if (result.status === 'clarification') {
        setClarification({ message: result.message, suggestions: result.suggestions });
      } else {
        loadValidateAndSimulate(result.circuit);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!circuit) return;
    await saveCircuitRecord(
      circuit,
      simulationResults,
      simulationResults?.calculations || [],
      simulationResults?.explanation || circuit.explanation
    );
    setSaveNotice(true);
    setTimeout(() => setSaveNotice(false), 1800);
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

  const filteredTemplates = CIRCUIT_TEMPLATES.filter((t) => {
    const matchesCat = categoryFilter === 'All' || t.category === categoryFilter;
    if (!matchesCat) return false;
    const q = templateFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.subcategory.toLowerCase().includes(q) ||
      t.aliases.some((a) => a.toLowerCase().includes(q)) ||
      t.tags.some((tag) => tag.toLowerCase().includes(q))
    );
  });

  return (
    <>
      <div className="h-16 bg-white border-b border-gray-100 flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center space-x-2 w-1/4">
          <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center">
            <Cpu className="text-white w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-gray-800 leading-tight">CircuitAI</h1>
            <p className="text-[10px] text-gray-400">Design • Simulate • Understand</p>
          </div>
        </div>

        <div className="flex-1 flex justify-center max-w-2xl px-4">
          <div className="relative w-full flex items-center">
            <Sparkles className="absolute left-3 w-4 h-4 text-blue-500" />
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
              placeholder="Ask AI... (e.g., LED blinker, 12V voltage divider, inverting op-amp)"
              className="w-full pl-10 pr-12 py-2 bg-blue-50/50 border border-blue-100 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all text-gray-700 placeholder-gray-400"
            />
            <button
              onClick={() => void handleGenerate()}
              disabled={isLoading}
              className="absolute right-2 p-1 text-blue-500 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
            </button>
          </div>
          {clarification && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 w-full max-w-xl bg-amber-50 border border-amber-200 rounded-xl shadow-lg p-3 z-50">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-amber-900 font-medium">{clarification.message}</p>
                <button
                  onClick={() => setClarification(null)}
                  className="text-amber-600 hover:text-amber-800 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {clarification.suggestions.map((sug) => (
                  <button
                    key={sug}
                    onClick={() => void handleGenerate(sug)}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 text-amber-800 rounded-full hover:bg-amber-100 transition-colors"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end space-x-3 w-1/4 text-gray-500">
          <button className="p-2 hover:bg-gray-50 rounded-full transition-colors">
            <Sun className="w-4 h-4" />
          </button>
          <button className="p-2 hover:bg-gray-50 rounded-full transition-colors">
            <Bell className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-gray-200 mx-1"></div>
          <button
            onClick={handleSave}
            disabled={!circuit}
            className="flex items-center px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            {saveNotice ? <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
            {saveNotice ? 'Saved' : 'Save'}
          </button>
          <button
            onClick={handleOpenLoad}
            className="flex items-center px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5 mr-1.5" /> Load
          </button>
          <div className="w-8 h-8 bg-gray-200 rounded-full ml-2 flex items-center justify-center overflow-hidden border border-gray-200">
            <User className="w-4 h-4 text-gray-500" />
          </div>
        </div>
      </div>

      {showLoadModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl border border-gray-200 w-full max-w-3xl max-h-[80vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-gray-800">Circuit Database & Templates</h2>
                <p className="text-[11px] text-gray-500">{CIRCUIT_TEMPLATES.length} built-in templates + saved circuits</p>
              </div>
              <button onClick={() => setShowLoadModal(false)} className="p-1.5 text-gray-400 hover:text-gray-600 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 pt-3 flex items-center justify-between border-b border-gray-100">
              <div className="flex space-x-2">
                <button
                  onClick={() => setLoadTab('templates')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 ${loadTab === 'templates' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500'}`}
                >
                  Templates ({CIRCUIT_TEMPLATES.length})
                </button>
                <button
                  onClick={() => setLoadTab('saved')}
                  className={`px-3 py-2 text-xs font-semibold border-b-2 ${loadTab === 'saved' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500'}`}
                >
                  Saved Circuits ({savedRecords.length})
                </button>
              </div>
              {loadTab === 'templates' && (
                <div className="flex items-center space-x-1 pb-2">
                  {(['All', 'Basic', 'Intermediate', 'Advanced'] as const).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 text-[10px] font-semibold rounded-full ${categoryFilter === cat ? 'bg-blue-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {loadTab === 'templates' && (
              <div className="p-3 border-b border-gray-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={templateFilter}
                    onChange={(e) => setTemplateFilter(e.target.value)}
                    placeholder="Search 130+ circuits (e.g., voltage divider, 555 blinker, op-amp, rectifier)..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {loadTab === 'templates' ? (
                filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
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
                    className="text-left p-3 border border-gray-200 rounded-lg hover:border-blue-400 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-gray-800">{tpl.name}</span>
                      <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                        {tpl.category}
                      </span>
                    </div>
                    <p className="text-[10px] text-gray-500 line-clamp-2">{tpl.description}</p>
                  </button>
                ))
              ) : savedRecords.length === 0 ? (
                <div className="col-span-2 text-center py-10 text-xs text-gray-400">
                  No saved circuits yet. Generate or build a circuit and click Save.
                </div>
              ) : (
                savedRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3 border border-gray-200 rounded-lg flex items-start justify-between hover:border-blue-300"
                  >
                    <button
                      onClick={() => {
                        loadValidateAndSimulate(rec.circuit);
                        setShowLoadModal(false);
                      }}
                      className="text-left flex-1 pr-2"
                    >
                      <div className="text-xs font-bold text-gray-800">{rec.name}</div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {rec.circuit.components.length} components • {new Date(rec.savedAt).toLocaleString()}
                      </div>
                    </button>
                    <button
                      onClick={() => handleDeleteSaved(rec.id)}
                      className="p-1 text-gray-400 hover:text-red-500"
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
    </>
  );
};

export default Header;
