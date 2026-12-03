import React, { useState } from 'react';
import { Trash2, Sparkles, Send, Bot, Activity, Sliders, Cpu } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { getComponentDefinition } from '../../database/componentsDb';

type RightPanelTab = 'Properties' | 'AI Assistant' | 'Simulation';

const SECONDARY_PROP_CONFIG: Record<string, Array<{ key: string; label: string; unit: string; step?: number }>> = {
  acSource: [
    { key: 'frequency', label: 'Frequency', unit: 'Hz', step: 1 },
    { key: 'phase', label: 'Phase', unit: '°', step: 15 },
  ],
  pulseSource: [
    { key: 'voltage', label: 'Amplitude', unit: 'V', step: 0.5 },
    { key: 'dutyCycle', label: 'Duty Cycle', unit: '%', step: 5 },
  ],
  zener: [{ key: 'forwardVoltage', label: 'Forward Vf', unit: 'V', step: 0.1 }],
  opamp: [
    { key: 'railHigh', label: 'Rail +VCC', unit: 'V', step: 1 },
    { key: 'railLow', label: 'Rail -VEE', unit: 'V', step: 1 },
  ],
  comparator: [
    { key: 'railHigh', label: 'Output High', unit: 'V', step: 0.5 },
    { key: 'railLow', label: 'Output Low', unit: 'V', step: 0.5 },
  ],
  relay: [{ key: 'triggerVoltage', label: 'Pull-in V', unit: 'V', step: 0.5 }],
  inductor: [{ key: 'dcr', label: 'Series DCR', unit: 'Ω', step: 0.05 }],
};

const PropertiesPanel: React.FC = () => {
  const {
    circuit,
    setCircuit,
    selectedComponent,
    setSelectedComponent,
    updateComponentProperty,
    simulationResults,
    setActiveSimulationTab,
  } = useAppContext();

  const [activeTab, setActiveTab] = useState<RightPanelTab>('Properties');
  const [followUp, setFollowUp] = useState('');
  const [assistantReplyState, setAssistantReplyState] = useState<{ circuitId?: string; text: string } | null>(null);

  const assistantReply =
    assistantReplyState && assistantReplyState.circuitId === circuit?.id ? assistantReplyState.text : null;

  const setAssistantReply = (text: string) => {
    setAssistantReplyState({ circuitId: circuit?.id, text });
  };

  const component = circuit?.components.find((c) => c.id === selectedComponent);
  const compDef = component ? getComponentDefinition(component.type) : undefined;
  const compSim = component ? simulationResults?.components?.[component.id] : undefined;

  const handleDelete = () => {
    if (!circuit || !component) return;
    setCircuit({
      ...circuit,
      components: circuit.components.filter((c) => c.id !== component.id),
      connections: circuit.connections.filter((c) => c.source !== component.id && c.target !== component.id),
    });
    setSelectedComponent(null);
  };

  const handleLabelChange = (newLabel: string) => {
    if (!circuit || !component) return;
    setCircuit({
      ...circuit,
      components: circuit.components.map((c) => (c.id === component.id ? { ...c, label: newLabel } : c)),
    });
  };

  const handlePropChange = (propName: string, value: any) => {
    if (!component) return;
    if (typeof value === 'number' && Number.isNaN(value)) return;
    updateComponentProperty(component.id, propName, value);
  };

  const handleAskFollowUp = (presetQuery?: string) => {
    const q = (presetQuery ?? followUp).trim();
    if (!q) return;
    const lower = q.toLowerCase();

    if (!circuit) {
      setAssistantReply('Create or generate a circuit first using the top AI prompt bar, and I will analyze it for you.');
    } else if (lower.includes('calc') || lower.includes('formula') || lower.includes('equation')) {
      setActiveSimulationTab('Calculation');
      setAssistantReply(
        circuit.formulas?.length
          ? `Key equations for ${circuit.name}: ${circuit.formulas.join(' | ')}`
          : 'Switched to the Calculation tab to show step-by-step equations and power values.'
      );
    } else if (lower.includes('power') || lower.includes('current') || lower.includes('vout') || lower.includes('voltage')) {
      if (simulationResults && !simulationResults.error) {
        setAssistantReply(
          `Simulated ${circuit.name}: Vin = ${(simulationResults.vin || 0).toFixed(2)} V, Vout = ${(simulationResults.vout || 0).toFixed(2)} V, Total Current = ${(simulationResults.totalCurrentMa || 0).toFixed(2)} mA, Total Power = ${(simulationResults.totalPowerMw || 0).toFixed(2)} mW.`
        );
      } else {
        setAssistantReply('Click Simulate to compute node voltages, branch currents, and power dissipation.');
      }
    } else if (lower.includes('component') || lower.includes('role') || lower.includes('part')) {
      const partSummary = circuit.components
        .filter((c) => c.type !== 'ground')
        .map((c) => c.label || c.type)
        .join(', ');
      setAssistantReply(`${circuit.name} uses ${circuit.components.length} parts: ${partSummary}.`);
    } else {
      setAssistantReply(
        simulationResults?.explanation ||
          circuit.explanation ||
          `${circuit.name} has ${circuit.components.length} components and ${circuit.connections.length} connections.`
      );
    }
    if (!presetQuery) setFollowUp('');
  };

  const secondaryProps = component ? SECONDARY_PROP_CONFIG[component.type] || [] : [];
  const isSwitch = component?.type === 'switchSpst' || component?.type === 'pushButton';
  const isSpdt = component?.type === 'switchSpdt';
  const isPot = component?.type === 'potentiometer';
  const isResistorLike = component?.type.includes('resistor');

  return (
    <aside className="w-[320px] bg-white border-l border-slate-200 flex flex-col h-full shrink-0">
      <div className="flex border-b border-slate-100 shrink-0 px-2 pt-1 gap-1">
        {([
          { id: 'Properties', icon: Sliders },
          { id: 'AI Assistant', icon: Sparkles },
          { id: 'Simulation', icon: Activity },
        ] as const).map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex-1 py-2.5 text-[11px] font-semibold flex items-center justify-center gap-1 border-b-2 transition-colors ${
              activeTab === id
                ? 'text-blue-600 border-blue-600'
                : 'text-slate-500 border-transparent hover:text-slate-700'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{id}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
        {activeTab === 'Properties' && (
          <div className="p-4 flex flex-col flex-1 space-y-5">
            {!component ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
                <div className="w-12 h-12 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-center mb-3">
                  <Cpu className="w-5 h-5 text-slate-400" />
                </div>
                <p className="text-xs font-semibold text-slate-700">No Component Selected</p>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  Click any component in the schematic to inspect or edit its parameters.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center space-x-3 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                  <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center border border-slate-200 text-[10px] font-bold text-slate-700 shrink-0">
                    {compDef?.kicadRefPrefix || component.type.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{component.label || component.id}</div>
                    <div className="text-[10px] text-slate-400 truncate">{compDef?.kicadSymbol || component.type}</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Delete component"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-3">
                  <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Parameters</h3>

                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-slate-600 font-medium">Label</label>
                    <input
                      type="text"
                      value={component.label || ''}
                      onChange={(e) => handleLabelChange(e.target.value)}
                      className="w-[156px] px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
                    />
                  </div>

                  {compDef?.primaryProperty && (
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-600 font-medium">{compDef.primaryProperty.label}</label>
                      <div className="flex w-[156px] border border-slate-200 rounded-md overflow-hidden bg-white focus-within:border-blue-400 focus-within:ring-1 focus-within:ring-blue-400 transition-all">
                        <input
                          type="number"
                          step="any"
                          value={component.properties[compDef.primaryProperty.key] ?? 0}
                          onChange={(e) => handlePropChange(compDef.primaryProperty!.key, parseFloat(e.target.value))}
                          className="w-full px-2 py-1 text-xs outline-none min-w-0"
                        />
                        {compDef.primaryProperty.unit && (
                          <div className="px-2 bg-slate-50 border-l border-slate-200 py-1 text-[10px] font-medium text-slate-500 flex items-center justify-center shrink-0">
                            {compDef.primaryProperty.unit}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {isSwitch && (
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-600 font-medium">Switch State</label>
                      <div className="flex w-[156px] bg-slate-100 p-0.5 rounded-md">
                        {[
                          { label: 'Closed', val: true },
                          { label: 'Open', val: false },
                        ].map((opt) => {
                          const isCurrent = (component.properties.closed !== false) === opt.val;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => handlePropChange('closed', opt.val)}
                              className={`flex-1 py-1 text-[10px] font-semibold rounded transition-colors ${
                                isCurrent ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isSpdt && (
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-600 font-medium">Throw Position</label>
                      <div className="flex w-[156px] bg-slate-100 p-0.5 rounded-md">
                        {(['top', 'bottom'] as const).map((pos) => {
                          const isCurrent = (component.properties.position || 'top') === pos;
                          return (
                            <button
                              key={pos}
                              type="button"
                              onClick={() => handlePropChange('position', pos)}
                              className={`flex-1 py-1 text-[10px] font-semibold rounded capitalize transition-colors ${
                                isCurrent ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                              }`}
                            >
                              {pos}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isPot && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] text-slate-600 font-medium">Wiper Position</label>
                        <span className="text-[10px] font-mono font-semibold text-blue-600">
                          {Math.round(Number(component.properties.wiperPosition ?? 0.5) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.02}
                        max={0.98}
                        step={0.02}
                        value={Number(component.properties.wiperPosition ?? 0.5)}
                        onChange={(e) => handlePropChange('wiperPosition', parseFloat(e.target.value))}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  )}

                  {secondaryProps.map((sp) => (
                    <div key={sp.key} className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-600 font-medium">{sp.label}</label>
                      <div className="flex w-[156px] border border-slate-200 rounded-md overflow-hidden bg-white focus-within:border-blue-400">
                        <input
                          type="number"
                          step={sp.step ?? 'any'}
                          value={component.properties[sp.key] ?? 0}
                          onChange={(e) => handlePropChange(sp.key, parseFloat(e.target.value))}
                          className="w-full px-2 py-1 text-xs outline-none min-w-0"
                        />
                        <div className="px-2 bg-slate-50 border-l border-slate-200 py-1 text-[10px] font-medium text-slate-500 flex items-center justify-center shrink-0">
                          {sp.unit}
                        </div>
                      </div>
                    </div>
                  ))}

                  {isResistorLike && (
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-slate-600 font-medium">Tolerance</label>
                      <select
                        value={String(component.properties.tolerance ?? '5%')}
                        onChange={(e) => handlePropChange('tolerance', e.target.value)}
                        className="w-[156px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-700 focus:outline-none focus:border-blue-400"
                      >
                        <option value="1%">1%</option>
                        <option value="5%">5%</option>
                        <option value="10%">10%</option>
                      </select>
                    </div>
                  )}
                </div>

                {compDef?.commonValues && compDef.commonValues.length > 0 && compDef.primaryProperty && (
                  <div>
                    <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Quick Values</h3>
                    <div className="grid grid-cols-3 gap-1.5">
                      {compDef.commonValues.map((item) => {
                        const isSelected = component.properties[compDef.primaryProperty!.key] === item.value;
                        return (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => handlePropChange(compDef.primaryProperty!.key, item.value)}
                            className={`px-1.5 py-1.5 text-[10px] font-semibold rounded-md transition-colors ${
                              isSelected
                                ? 'bg-blue-600 text-white shadow-sm'
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Canvas Position</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex border border-slate-200 rounded-md overflow-hidden bg-slate-50/70">
                      <div className="w-7 bg-slate-100 flex items-center justify-center text-[10px] font-bold text-slate-500 border-r border-slate-200">
                        X
                      </div>
                      <div className="px-2.5 py-1.5 text-xs font-mono text-slate-700">{Math.round(component.position.x)}</div>
                    </div>
                    <div className="flex border border-slate-200 rounded-md overflow-hidden bg-slate-50/70">
                      <div className="w-7 bg-slate-100 flex items-center justify-center text-[10px] font-bold text-slate-500 border-r border-slate-200">
                        Y
                      </div>
                      <div className="px-2.5 py-1.5 text-xs font-mono text-slate-700">{Math.round(component.position.y)}</div>
                    </div>
                  </div>
                </div>

                {compSim && (
                  <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100 space-y-1.5">
                    <div className="text-[10px] font-bold text-blue-700 uppercase tracking-wider">Live Reading</div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                      <div>
                        <div className="text-[9px] text-slate-500">Voltage</div>
                        <div className="font-bold text-slate-800">{compSim.voltageDrop.toFixed(2)}V</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-slate-500">Current</div>
                        <div className="font-bold text-slate-800">{(compSim.current * 1000).toFixed(2)}mA</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-slate-500">Power</div>
                        <div className="font-bold text-orange-600">{(compSim.power * 1000).toFixed(2)}mW</div>
                      </div>
                    </div>
                  </div>
                )}

                {compDef?.description && (
                  <p className="text-[10px] text-slate-400 leading-relaxed pt-1 border-t border-slate-100">
                    {compDef.description}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'AI Assistant' && (
          <div className="flex-1 flex flex-col bg-slate-50/40">
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Explain circuit', query: 'Explain how this circuit works' },
                  { label: 'Key formulas', query: 'Show formulas' },
                  { label: 'Power & Vout', query: 'What are Vout and power?' },
                  { label: 'List parts', query: 'Explain component roles' },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleAskFollowUp(chip.query)}
                    className="px-2.5 py-1 bg-white hover:bg-blue-50 text-blue-600 text-[10px] font-semibold rounded-full transition-colors border border-blue-200 shadow-sm"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="flex items-start space-x-2.5">
                <div className="w-7 h-7 bg-indigo-100 rounded-full flex items-center justify-center shrink-0 border border-indigo-200">
                  <Bot className="w-3.5 h-3.5 text-indigo-600" />
                </div>
                <div className="flex-1 bg-white border border-slate-200 p-3 rounded-xl rounded-tl-none shadow-sm text-[11px] text-slate-700 leading-relaxed space-y-2">
                  <p>
                    {assistantReply ||
                      simulationResults?.explanation ||
                      circuit?.explanation ||
                      'Ask a prompt in the top bar (e.g., "LED Blinker", "Voltage Divider", "Inverting Op-Amp") or load a template from the Library.'}
                  </p>

                  {circuit?.formulas && circuit.formulas.length > 0 && (
                    <div className="bg-slate-50 p-2 rounded-lg font-mono text-[10px] text-slate-700 border border-slate-100 space-y-0.5">
                      {circuit.formulas.map((f, i) => (
                        <div key={i}>{f}</div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveSimulationTab('Calculation')}
                      className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-[10px] font-medium hover:bg-slate-100 text-slate-700"
                    >
                      Open Calculations
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSimulationTab('Waveforms')}
                      className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-[10px] font-medium hover:bg-slate-100 text-slate-700"
                    >
                      Open Waveforms
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3 bg-white border-t border-slate-100 relative shrink-0">
              <input
                type="text"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAskFollowUp()}
                placeholder="Ask a follow-up question..."
                className="w-full pl-3 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-full text-[11px] focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
              />
              <button
                type="button"
                onClick={() => handleAskFollowUp()}
                disabled={!followUp.trim()}
                className="absolute right-4 top-1/2 -translate-y-1/2 w-6 h-6 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-full flex items-center justify-center transition-colors"
              >
                <Send className="w-3 h-3 text-white -ml-0.5" />
              </button>
            </div>
          </div>
        )}

        {activeTab === 'Simulation' && (
          <div className="p-4 space-y-4">
            {!simulationResults ? (
              <div className="text-center py-12 text-xs text-slate-400">
                Click <strong className="text-slate-600">Simulate</strong> in the toolbar to view live telemetry.
              </div>
            ) : simulationResults.error ? (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                <div className="font-bold mb-1">Simulation Error</div>
                <div className="text-[11px]">{simulationResults.error}</div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
                    <div className="text-[10px] text-emerald-700 font-medium">Input (Vin)</div>
                    <div className="text-sm font-bold text-slate-900">{(simulationResults.vin ?? 0).toFixed(2)} V</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100">
                    <div className="text-[10px] text-blue-700 font-medium">Output (Vout)</div>
                    <div className="text-sm font-bold text-slate-900">{(simulationResults.vout ?? 0).toFixed(2)} V</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-purple-50/70 border border-purple-100">
                    <div className="text-[10px] text-purple-700 font-medium">Current</div>
                    <div className="text-sm font-bold text-slate-900">{(simulationResults.totalCurrentMa ?? 0).toFixed(2)} mA</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100">
                    <div className="text-[10px] text-amber-700 font-medium">Power</div>
                    <div className="text-sm font-bold text-slate-900">{(simulationResults.totalPowerMw ?? 0).toFixed(2)} mW</div>
                  </div>
                </div>

                <div>
                  <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Components
                  </h3>
                  <div className="space-y-1.5">
                    {circuit?.components
                      .filter((c) => c.type !== 'ground')
                      .map((c) => {
                        const res = simulationResults.components?.[c.id];
                        if (!res) return null;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedComponent(c.id);
                              setActiveTab('Properties');
                            }}
                            className="w-full text-left p-2 rounded-lg border border-slate-100 hover:border-blue-300 bg-slate-50/50 hover:bg-blue-50/30 transition-colors flex items-center justify-between text-[11px]"
                          >
                            <span className="font-semibold text-slate-700 truncate pr-2">{c.label || c.id}</span>
                            <span className="font-mono text-slate-600 shrink-0">
                              {res.voltageDrop.toFixed(2)}V • {(res.current * 1000).toFixed(1)}mA
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

export default PropertiesPanel;
