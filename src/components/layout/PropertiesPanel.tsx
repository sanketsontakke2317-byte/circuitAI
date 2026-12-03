import React, { useState } from 'react';
import { Trash2, Sparkles, Send, ChevronDown, User, Bot, RefreshCw } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { getComponentDefinition } from '../../database/componentsDb';

const PropertiesPanel: React.FC = () => {
  const {
    circuit,
    setCircuit,
    selectedComponent,
    updateComponentProperty,
    simulationResults,
    setActiveSimulationTab,
  } = useAppContext();
  const [activeTab, setActiveTab] = useState('Properties');
  const [followUp, setFollowUp] = useState('');
  const [assistantReply, setAssistantReply] = useState<string | null>(null);

  const component = circuit?.components.find((c) => c.id === selectedComponent);
  const compDef = component ? getComponentDefinition(component.type) : undefined;

  const handleDelete = () => {
    if (!circuit || !component) return;
    setCircuit({
      ...circuit,
      components: circuit.components.filter((c) => c.id !== component.id),
      connections: circuit.connections.filter((c) => c.source !== component.id && c.target !== component.id),
    });
  };

  const handlePropChange = (propName: string, value: any) => {
    if (component && !Number.isNaN(value)) {
      updateComponentProperty(component.id, propName, value);
    }
  };

  const handleAskFollowUp = () => {
    const q = followUp.trim();
    if (!q) return;
    const lower = q.toLowerCase();

    if (!circuit) {
      setAssistantReply('Create or generate a circuit first using the top AI prompt bar, and I will analyze it for you.');
    } else if (lower.includes('calc') || lower.includes('formula') || lower.includes('equation')) {
      setActiveSimulationTab('Calculation');
      setAssistantReply(
        circuit.formulas?.length
          ? `Key equations for ${circuit.name}: ${circuit.formulas.join(' | ')}`
          : 'Switched to the Calculation tab to show step-by-step Ohm’s Law and power values.'
      );
    } else if (lower.includes('power') || lower.includes('current') || lower.includes('vout') || lower.includes('voltage')) {
      if (simulationResults && !simulationResults.error) {
        setAssistantReply(
          `Simulated ${circuit.name}: Vin = ${(simulationResults.vin || 0).toFixed(2)}V, Vout = ${(simulationResults.vout || 0).toFixed(2)}V, Total Current = ${(simulationResults.totalCurrentMa || 0).toFixed(2)}mA, Power = ${(simulationResults.totalPowerMw || 0).toFixed(2)}mW.`
        );
      } else {
        setAssistantReply('Click Simulate to compute node voltages, branch currents, and power dissipation.');
      }
    } else {
      setAssistantReply(
        simulationResults?.explanation ||
          circuit.explanation ||
          `${circuit.name} has ${circuit.components.length} components and ${circuit.connections.length} connections.`
      );
    }
    setFollowUp('');
  };

  return (
    <div className="w-[320px] bg-white border-l border-gray-100 flex flex-col h-full shrink-0">
      <div className="flex border-b border-gray-100 shrink-0">
        <button
          onClick={() => setActiveTab('Properties')}
          className={`flex-1 py-3 text-xs font-semibold ${activeTab === 'Properties' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Properties
        </button>
        <button
          onClick={() => setActiveTab('AI Assistant')}
          className={`flex-1 py-3 text-xs font-semibold ${activeTab === 'AI Assistant' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
        >
          AI Assistant
        </button>
        <button
          onClick={() => setActiveTab('Simulation')}
          className={`flex-1 py-3 text-xs font-semibold ${activeTab === 'Simulation' ? 'text-blue-600 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Simulation
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
        {activeTab === 'Properties' && (
          <div className="p-4 flex flex-col flex-1">
            {!component ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-4 opacity-60">
                <div className="w-12 h-12 bg-gray-50 rounded-full flex items-center justify-center mb-3">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-400">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M9 3v18M15 3v18" />
                  </svg>
                </div>
                <p className="text-sm font-medium text-gray-700">No Component Selected</p>
                <p className="text-xs text-gray-500 mt-1">Click on a component in the schematic to view and edit its properties.</p>
              </div>
            ) : (
              <>
                <div className="mb-6">
                  <h3 className="text-[11px] font-bold text-gray-800 mb-4 flex justify-between items-center">
                    Component Properties
                  </h3>

                  <div className="flex items-center space-x-3 mb-5 p-2 bg-gray-50 rounded-lg border border-gray-100">
                    <div className="w-9 h-9 bg-white rounded flex items-center justify-center border border-gray-200 text-[10px] font-bold text-gray-700">
                      {compDef?.kicadRefPrefix || component.type.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-gray-800 truncate">{component.label}</div>
                      <div className="text-[10px] text-gray-500 truncate">{compDef?.kicadSymbol || component.type}</div>
                    </div>
                    <button
                      onClick={handleDelete}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                      title="Delete Component"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    {compDef?.primaryProperty && (
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] text-gray-600 font-medium">{compDef.primaryProperty.label}</label>
                        <div className="flex w-[140px] border border-gray-200 rounded-md overflow-hidden bg-white focus-within:border-blue-400 focus-within:ring-1 focus-within:ring-blue-400 transition-all">
                          <input
                            type="number"
                            step="any"
                            value={component.properties[compDef.primaryProperty.key] ?? 0}
                            onChange={(e) => handlePropChange(compDef.primaryProperty!.key, parseFloat(e.target.value))}
                            className="w-full px-2 py-1 text-xs outline-none"
                          />
                          <div className="w-12 bg-gray-50 border-l border-gray-200 px-2 py-1 text-[11px] text-gray-500 flex items-center justify-center">
                            <span>{compDef.primaryProperty.unit}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <label className="text-[11px] text-gray-600 font-medium">Power Rating</label>
                      <div className="flex w-[140px] border border-gray-200 rounded-md overflow-hidden bg-white focus-within:border-blue-400">
                        <input type="text" defaultValue="0.25" className="w-full px-2 py-1 text-xs outline-none" />
                        <div className="w-12 bg-gray-50 border-l border-gray-200 px-2 py-1 text-[11px] text-gray-500 flex items-center justify-center">
                          <span>W</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <label className="text-[11px] text-gray-600 font-medium">Tolerance</label>
                      <div className="flex w-[140px] border border-gray-200 rounded-md overflow-hidden bg-white relative">
                        <select defaultValue="5%" className="w-full px-2 py-1 text-xs outline-none appearance-none bg-transparent relative z-10 text-gray-700">
                          <option value="1%">1%</option>
                          <option value="5%">5%</option>
                          <option value="10%">10%</option>
                        </select>
                        <div className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400">
                          <ChevronDown className="w-3 h-3" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mb-6">
                  <h3 className="text-[11px] font-bold text-gray-800 mb-3">Position</h3>
                  <div className="flex space-x-2">
                    <div className="flex-1 flex border border-gray-200 rounded-md overflow-hidden bg-white">
                      <div className="w-6 bg-gray-50 flex items-center justify-center text-[10px] font-bold text-gray-400 border-r border-gray-200">X</div>
                      <div className="w-full px-2 py-1.5 text-xs text-gray-600 flex items-center">{Math.round(component.position.x)}</div>
                    </div>
                    <div className="flex-1 flex border border-gray-200 rounded-md overflow-hidden bg-white">
                      <div className="w-6 bg-gray-50 flex items-center justify-center text-[10px] font-bold text-gray-400 border-r border-gray-200">Y</div>
                      <div className="w-full px-2 py-1.5 text-xs text-gray-600 flex items-center">{Math.round(component.position.y)}</div>
                    </div>
                    <div className="flex-1 flex border border-gray-200 rounded-md overflow-hidden bg-white">
                      <div className="w-14 bg-gray-50 flex items-center justify-center text-[9px] font-bold text-gray-400 border-r border-gray-200">Rot</div>
                      <div className="w-full px-1 py-1.5 text-xs text-gray-600 flex items-center justify-center">0°</div>
                    </div>
                  </div>
                </div>

                {compDef?.commonValues && compDef.commonValues.length > 0 && compDef.primaryProperty && (
                  <div className="mb-6">
                    <h3 className="text-[11px] font-bold text-gray-800 mb-3">Common Values</h3>
                    <div className="grid grid-cols-3 gap-1.5">
                      {compDef.commonValues.map((item) => {
                        const isSelected = component.properties[compDef.primaryProperty!.key] === item.value;
                        return (
                          <button
                            key={item.label}
                            onClick={() => handlePropChange(compDef.primaryProperty!.key, item.value)}
                            className={`px-1 py-1.5 text-[10px] font-medium rounded-md transition-colors ${
                              isSelected
                                ? 'bg-blue-500 text-white shadow-sm'
                                : 'bg-gray-50 text-gray-600 hover:bg-gray-100 border border-gray-200'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* AI Assistant Section docked at the bottom of the right panel */}
        <div className="border-t border-gray-100 flex flex-col shrink-0 bg-gray-50/50 mt-auto">
          <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-white">
            <div className="flex items-center space-x-2">
              <Sparkles className="w-3.5 h-3.5 text-blue-500" />
              <h3 className="text-xs font-bold text-gray-800">AI Assistant</h3>
            </div>
            <ChevronDown className="w-4 h-4 text-gray-400" />
          </div>

          <div className="p-4 flex flex-col space-y-3 max-h-[280px] overflow-y-auto">
            <div className="flex justify-end">
              <button
                onClick={() => setActiveSimulationTab('AI Explanation')}
                className="flex items-center px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 text-[10px] font-bold rounded-full transition-colors border border-blue-100 shadow-sm"
              >
                Explain this circuit <User className="w-3 h-3 ml-1.5 bg-blue-500 text-white rounded-full p-[1px]" />
              </button>
            </div>

            <div className="flex items-start space-x-2.5">
              <div className="w-6 h-6 bg-purple-100 rounded-full flex items-center justify-center shrink-0 border border-purple-200">
                <Bot className="w-3.5 h-3.5 text-purple-600" />
              </div>
              <div className="flex-1 bg-white border border-gray-200 p-3 rounded-xl rounded-tl-none shadow-sm text-[11px] text-gray-600 leading-relaxed">
                <p className="mb-2">
                  {assistantReply ||
                    simulationResults?.explanation ||
                    circuit?.explanation ||
                    'Type any circuit name in the top AI prompt bar (e.g. "LED Blinker", "Voltage Divider", "Inverting Op-Amp") to generate, validate, and simulate it.'}
                </p>

                {circuit?.formulas && circuit.formulas.length > 0 && (
                  <div className="bg-gray-50 p-2 rounded-md font-mono text-[9px] text-gray-700 mb-2 border border-gray-100">
                    {circuit.formulas.map((f, i) => (
                      <div key={i}>{f}</div>
                    ))}
                  </div>
                )}

                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setActiveSimulationTab('Calculation')}
                    className="flex items-center px-2 py-1 bg-white border border-gray-200 rounded text-[9px] font-medium hover:bg-gray-50 text-gray-600"
                  >
                    <svg className="w-2.5 h-2.5 mr-1 text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 16v-4M12 8h.01" />
                    </svg>
                    Show Calculation
                  </button>
                  <button
                    onClick={() => setActiveSimulationTab('Waveforms')}
                    className="flex items-center px-2 py-1 bg-white border border-gray-200 rounded text-[9px] font-medium hover:bg-gray-50 text-gray-600"
                  >
                    <RefreshCw className="w-2.5 h-2.5 mr-1 text-blue-500" /> Waveforms
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 bg-white border-t border-gray-100 relative">
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAskFollowUp()}
              placeholder="Ask a follow-up question..."
              className="w-full pl-3 pr-8 py-2 bg-gray-50 border border-gray-200 rounded-full text-[11px] focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              onClick={handleAskFollowUp}
              className="absolute right-4 top-1/2 -translate-y-1/2 w-6 h-6 bg-blue-500 hover:bg-blue-600 rounded-full flex items-center justify-center transition-colors"
            >
              <Send className="w-3 h-3 text-white -ml-0.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PropertiesPanel;
