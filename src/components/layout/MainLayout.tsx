import React, { Suspense, useState } from 'react';
import { Plus, Pencil, CheckCircle2, Play, Trash2, Check, Layers, Box, Cpu, Undo2, Redo2, Maximize2, Minimize2 } from 'lucide-react';
import Header from './Header';
import Sidebar from './Sidebar';
import PropertiesPanel from './PropertiesPanel';
import SimulationPanel from './SimulationPanel';
import SchematicEditor from '../schematic/SchematicEditor';
import Layout2D from '../schematic/Layout2D';
import { useAppContext } from '../../context/AppContext';
import { saveCircuitRecord } from '../../database/circuitDatabase';
import { simulateCircuitAsync } from '../../simulation/adapters/simulator';

const View3D = React.lazy(() => import('../schematic/View3D'));

type WorkspaceView = 'schematic' | '2d' | '3d';

const MainLayout: React.FC = () => {
  const {
    circuit,
    setCircuit,
    renameCircuit,
    setSimulationResults,
    simulationResults,
    isSimulating,
    setIsSimulating,
    validateCircuit,
    validationErrors,
    setValidationErrors,
    setSelectedComponent,
    setPendingComponent,
    lastSavedAt,
    markSaved,
    hasUnsavedChanges,
    versions,
    historyIndex,
    canUndo,
    canRedo,
    undo,
    redo,
    jumpToVersion,
  } = useAppContext();

  const [viewMode, setViewMode] = useState<WorkspaceView>('schematic');
  const [canvasExpanded, setCanvasExpanded] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const handleSimulate = () => {
    if (!circuit || isSimulating) return;
    setIsSimulating(true);

    const errors = validateCircuit();
    if (errors.length > 0) {
      setSimulationResults({ error: errors[0].message, status: 'Error' });
      setIsSimulating(false);
      return;
    }

    void simulateCircuitAsync(circuit).then((results) => {
      setSimulationResults(results);
      void saveCircuitRecord(
        circuit,
        results,
        results && 'calculations' in results ? results.calculations : [],
        (results && 'explanation' in results ? results.explanation : undefined) || circuit.explanation
      ).then((rec) => markSaved(rec.savedAt));
      setIsSimulating(false);
    });
  };

  const handleNewCircuit = () => {
    setCircuit({ id: `circuit_${Date.now()}`, name: 'Untitled Circuit', components: [], connections: [] });
    setSimulationResults(null);
    setValidationErrors([]);
    setSelectedComponent(null);
    setPendingComponent(null);
  };

  const handleClearCanvas = () => {
    setCircuit(null);
    setSimulationResults(null);
    setValidationErrors([]);
    setSelectedComponent(null);
    setPendingComponent(null);
  };

  const startEditingName = () => {
    if (!circuit) return;
    setNameDraft(circuit.name);
    setIsEditingName(true);
  };

  const commitNameEdit = () => {
    if (nameDraft.trim()) {
      renameCircuit(nameDraft);
    }
    setIsEditingName(false);
  };

  const statusText = !circuit
    ? 'Empty workspace • Choose a starter or ask AI'
    : hasUnsavedChanges
    ? 'Unsaved changes'
    : lastSavedAt
    ? `Saved at ${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : `${circuit.components.length} parts • ${circuit.connections.length} wires`;

  const hasCircuit = Boolean(circuit && circuit.components.length > 0);
  const isValidated = hasCircuit && validationErrors.length === 0;
  const isSimulated = Boolean(simulationResults && !simulationResults.error);

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-slate-100/70">
      <Header />
      <div className="flex flex-1 overflow-hidden">
        {!canvasExpanded && <Sidebar />}
        <div className="flex flex-col flex-1 min-w-0">
          <div className={`flex-1 relative overflow-hidden bg-white ${canvasExpanded ? 'm-1.5' : 'm-2 mb-1.5'} rounded-xl shadow-sm border border-slate-200 flex flex-col`}>
            <div className="h-12 border-b border-slate-100 flex items-center justify-between px-4 bg-white shrink-0 gap-3">
              <div className="flex items-center space-x-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleNewCircuit}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors flex items-center border border-blue-100 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> New
                </button>
                {circuit && (
                  <button
                    type="button"
                    onClick={handleClearCanvas}
                    title="Clear workspace"
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <div className="h-4 w-px bg-slate-200 shrink-0" />
                <div className="min-w-0">
                  {isEditingName && circuit ? (
                    <input
                      type="text"
                      autoFocus
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={commitNameEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitNameEdit();
                        if (e.key === 'Escape') setIsEditingName(false);
                      }}
                      className="text-xs font-semibold text-slate-800 bg-slate-50 border border-blue-400 rounded px-2 py-0.5 outline-none w-56"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={startEditingName}
                      disabled={!circuit}
                      title={circuit ? 'Click to rename circuit' : undefined}
                      className="text-xs font-semibold text-slate-800 flex items-center gap-1.5 group disabled:cursor-default truncate max-w-[260px]"
                    >
                      <span className="truncate">{circuit ? circuit.name : 'Workspace Ready'}</span>
                      {circuit && <Pencil className="w-3 h-3 text-slate-300 group-hover:text-blue-500 shrink-0" />}
                    </button>
                  )}
                  <p className="text-[10px] text-slate-400 truncate">{statusText}</p>
                </div>
              </div>

              <div className="flex bg-slate-100 p-0.5 rounded-lg shrink-0 border border-slate-200/70">
                {([
                  { id: 'schematic', label: 'Schematic', icon: Cpu },
                  { id: '2d', label: '2D PCB', icon: Layers },
                  { id: '3d', label: '3D View', icon: Box },
                ] as const).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setViewMode(id)}
                    className={`px-3 py-1 text-[11px] font-semibold rounded-md transition-all flex items-center gap-1.5 ${
                      viewMode === id
                        ? 'bg-white text-blue-600 shadow-sm'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                {versions.length > 0 && (
                  <div className="hidden md:flex items-center gap-1 mr-1 bg-slate-50 border border-slate-200 rounded-lg px-1.5 py-0.5">
                    <button
                      type="button"
                      onClick={undo}
                      disabled={!canUndo}
                      title="Undo circuit version"
                      className="p-1 text-slate-600 hover:text-blue-600 hover:bg-white rounded disabled:opacity-35 transition-colors"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={redo}
                      disabled={!canRedo}
                      title="Redo circuit version"
                      className="p-1 text-slate-600 hover:text-blue-600 hover:bg-white rounded disabled:opacity-35 transition-colors"
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                    </button>
                    <select
                      aria-label="Circuit version history"
                      value={historyIndex}
                      onChange={(e) => jumpToVersion(Number(e.target.value))}
                      className="text-[10px] font-medium text-slate-600 bg-transparent outline-none max-w-[130px] truncate cursor-pointer pr-1"
                    >
                      {versions.map((v, idx) => (
                        <option key={v.id} value={idx}>
                          v{idx + 1}: {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => validateCircuit()}
                  disabled={!hasCircuit}
                  className="px-3 py-1.5 text-[11px] font-semibold border border-slate-200 rounded-lg text-slate-700 flex items-center hover:bg-slate-50 transition-colors disabled:opacity-40"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-slate-500" />
                  Validate
                </button>
                <button
                  type="button"
                  onClick={handleSimulate}
                  disabled={!hasCircuit || isSimulating}
                  className="px-3.5 py-1.5 text-[11px] font-semibold bg-blue-600 text-white rounded-lg flex items-center shadow-sm hover:bg-blue-700 transition-colors disabled:opacity-40"
                >
                  <Play className="w-3 h-3 mr-1.5 fill-current" />
                  {isSimulating ? 'Simulating...' : 'Simulate'}
                </button>
                <button
                  type="button"
                  onClick={() => setCanvasExpanded((prev) => !prev)}
                  title={canvasExpanded ? 'Restore side panels' : 'Maximize schematic window'}
                  className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-50 transition-colors"
                >
                  {canvasExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="flex-1 relative min-h-0 min-w-0 overflow-hidden">
              {viewMode === 'schematic' && <SchematicEditor />}
              {viewMode === '2d' && <Layout2D />}
              {viewMode === '3d' && (
                <Suspense
                  fallback={
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 bg-slate-50">
                      Loading 3D renderer...
                    </div>
                  }
                >
                  <View3D />
                </Suspense>
              )}
            </div>
          </div>
          {!canvasExpanded && <SimulationPanel />}
        </div>
        {!canvasExpanded && <PropertiesPanel />}
      </div>

      {/* Live Workflow Progress Footer */}
      <footer className="h-9 bg-white border-t border-slate-200 shrink-0 flex items-center justify-between px-5 text-[10px] font-medium text-slate-500">
        <div className="flex items-center space-x-2">
          {[
            { label: 'Design / Prompt', active: hasCircuit },
            { label: 'Validate', active: isValidated },
            { label: 'Simulate', active: isSimulated },
            { label: 'Analyze', active: isSimulated },
          ].map((step, idx, arr) => (
            <React.Fragment key={step.label}>
              <div
                className={`flex items-center font-semibold ${
                  step.active ? 'text-blue-600' : 'text-slate-400'
                }`}
              >
                <Check className={`w-3 h-3 mr-1 stroke-[2.5] ${step.active ? 'text-blue-600' : 'text-slate-300'}`} />
                {step.label}
              </div>
              {idx < arr.length - 1 && <span className="text-slate-300">→</span>}
            </React.Fragment>
          ))}
        </div>
        <div className="flex items-center text-slate-400">
          Smarter Circuits • Interactive Engineering Lab
        </div>
      </footer>
    </div>
  );
};

export default MainLayout;
