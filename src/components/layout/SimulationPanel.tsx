import React, { useState } from 'react';
import {
  Activity,
  Zap,
  PlayCircle,
  ShieldCheck,
  Download,
  Maximize2,
  Minimize2,
  Sparkles,
  LineChart,
  Table2,
  Calculator,
} from 'lucide-react';
import { useAppContext, type SimulationTabName } from '../../context/AppContext';
import { formatCircuitError } from '../../circuit/errors/circuitErrors';
import { checkComponentRatings } from '../../database/componentsDb';
import { exportSimulationCsv } from '../../simulation/export/exporters';
import { triggerFileDownload } from '../../simulation/export/browserExport';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend);

interface StatCardProps {
  icon: React.ReactNode;
  color: string;
  bg: string;
  label: string;
  value: string;
}

const StatCard: React.FC<StatCardProps> = ({ icon, color, bg, label, value }) => (
  <div className="flex items-center space-x-2.5 px-2.5 py-2 bg-slate-50 rounded-lg border border-slate-100">
    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${bg}`}>{icon}</div>
    <div className="min-w-0">
      <div className="text-[10px] text-slate-500 leading-tight">{label}</div>
      <div className={`text-xs font-bold truncate ${color}`}>{value}</div>
    </div>
  </div>
);

const TABS: Array<{ name: SimulationTabName; icon: React.ComponentType<{ className?: string }> }> = [
  { name: 'Simulation Results', icon: Activity },
  { name: 'Waveforms', icon: LineChart },
  { name: 'Analysis', icon: Table2 },
  { name: 'AI Explanation', icon: Sparkles },
  { name: 'Calculation', icon: Calculator },
];

const SimulationPanel: React.FC = () => {
  const { circuit, simulationResults, activeSimulationTab, setActiveSimulationTab } = useAppContext();
  const [expanded, setExpanded] = useState(false);
  const [waveformMode, setWaveformMode] = useState<'time' | 'bode'>('time');

  if (!simulationResults) {
    return (
      <div className="h-[108px] bg-white border-t border-slate-200 shrink-0 flex items-center justify-center text-slate-400 px-6">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-full bg-slate-50 border border-slate-100 flex items-center justify-center">
            <PlayCircle className="w-5 h-5 text-slate-300" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600">No Simulation Data Yet</p>
            <p className="text-[11px] text-slate-400">
              Generate a circuit or click <span className="font-semibold text-blue-600">▶ Simulate</span> to compute voltages, currents, and waveforms.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (simulationResults.error) {
    const structured = formatCircuitError(String(simulationResults.error), { code: 'SIMULATION_FAILED' });
    return (
      <div className="h-[118px] bg-red-50/80 border-t border-red-200 shrink-0 flex items-center justify-center text-red-700 px-6">
        <div className="flex items-start space-x-3 max-w-3xl">
          <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <p className="text-xs font-bold">{structured.title}</p>
            <p className="text-[11px] text-red-700 mt-0.5">{structured.message}</p>
            <p className="text-[11px] text-red-600/90 mt-1">
              <span className="font-semibold">Suggested fix:</span> {structured.suggestedFix}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const sources =
    circuit?.components.filter((c) => ['dcSource', 'battery', 'acSource', 'pulseSource'].includes(c.type)) || [];
  const vin =
    simulationResults.vin ??
    (sources.length > 0 ? Math.max(...sources.map((s) => Number(s.properties.voltage || 0))) : 0);

  let totalCurrent = 0;
  let totalPower = 0;
  if (simulationResults.components) {
    sources.forEach((src) => {
      if (simulationResults.components[src.id]) {
        totalCurrent += simulationResults.components[src.id].current;
        totalPower += simulationResults.components[src.id].power;
      }
    });
  }

  const vout = simulationResults.vout || 0;
  const currentMa = simulationResults.totalCurrentMa ?? totalCurrent * 1000;
  const powerMw = simulationResults.totalPowerMw ?? totalPower * 1000;
  const ratingWarnings = checkComponentRatings(circuit, simulationResults);

  const wf = simulationResults.waveforms;
  const vinData: number[] = wf?.vinData || [vin, vin, vin, vin, vin, vin];
  const voutData: number[] = wf?.voutData || [vout, vout, vout, vout, vout, vout];
  const minVal = Math.min(...vinData, ...voutData, 0);
  const maxVal = Math.max(...vinData, ...voutData, 5);

  const chartData = {
    labels: wf?.labels || ['0.0', '0.2', '0.4', '0.6', '0.8', '1.0'],
    datasets: [
      {
        label: `Input (${vin.toFixed(1)}V)`,
        data: vinData,
        borderColor: '#2563eb',
        backgroundColor: '#2563eb',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.25,
      },
      {
        label: `Output (${vout.toFixed(1)}V)`,
        data: voutData,
        borderColor: '#f97316',
        backgroundColor: '#f97316',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.25,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top' as const,
        align: 'end' as const,
        labels: { boxWidth: 12, usePointStyle: true, pointStyle: 'line', font: { size: 10 } },
      },
    },
    scales: {
      y: {
        suggestedMin: minVal < 0 ? Math.floor(minVal - 2) : 0,
        suggestedMax: Math.ceil(maxVal + 2),
        title: { display: true, text: 'Voltage (V)', font: { size: 10 } },
      },
      x: { title: { display: true, text: wf?.xLabel || 'Time (s)', font: { size: 10 } } },
    },
  };

  const bodeSweep = simulationResults.acAnalysis?.bodeSweep as
    | { frequenciesHz: number[]; labels: string[]; gainDb: number[]; phaseDeg: number[] }
    | undefined;
  const showBode = Boolean(bodeSweep) && waveformMode === 'bode';

  const bodeChartData = bodeSweep
    ? {
        labels: bodeSweep.labels,
        datasets: [
          {
            label: 'Gain (dB)',
            data: bodeSweep.gainDb,
            borderColor: '#2563eb',
            backgroundColor: '#2563eb',
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.25,
            yAxisID: 'y',
          },
          {
            label: 'Phase (°)',
            data: bodeSweep.phaseDeg,
            borderColor: '#f97316',
            backgroundColor: '#f97316',
            borderWidth: 1.5,
            borderDash: [4, 3],
            pointRadius: 0,
            tension: 0.25,
            yAxisID: 'y1',
          },
        ],
      }
    : chartData;

  const bodeChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top' as const,
        align: 'end' as const,
        labels: { boxWidth: 12, usePointStyle: true, pointStyle: 'line', font: { size: 10 } },
      },
    },
    scales: {
      y: {
        position: 'left' as const,
        title: { display: true, text: 'Gain (dB)', font: { size: 10 } },
      },
      y1: {
        position: 'right' as const,
        grid: { drawOnChartArea: false },
        title: { display: true, text: 'Phase (°)', font: { size: 10 } },
      },
      x: { title: { display: true, text: 'Frequency', font: { size: 10 } } },
    },
  };

  const handleDownloadCsv = () => {
    if (!circuit) return;
    const csv = exportSimulationCsv(circuit, simulationResults);
    const base = (circuit.name || 'simulation').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerFileDownload(`${base}-simulation.csv`, csv, 'text/csv;charset=utf-8;');
  };

  return (
    <div
      className={`${
        expanded ? 'h-[340px]' : 'h-[240px]'
      } bg-white border-t border-slate-200 shrink-0 flex flex-col font-sans transition-[height] duration-150`}
    >
      <div className="flex items-center justify-between px-4 border-b border-slate-100 shrink-0">
        <div className="flex space-x-1">
          {TABS.map(({ name, icon: Icon }) => (
            <button
              key={name}
              type="button"
              onClick={() => setActiveSimulationTab(name)}
              className={`px-3 py-2 text-[11px] font-semibold flex items-center space-x-1.5 border-b-2 transition-colors ${
                activeSimulationTab === name
                  ? 'text-blue-600 border-blue-600'
                  : 'text-slate-500 border-transparent hover:text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{name}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          title={expanded ? 'Collapse panel' : 'Expand panel'}
          className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
        >
          {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {activeSimulationTab === 'Calculation' ? (
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50/40 custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-5">
            <div>
              <h4 className="text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-wider">
                Overall System Performance
              </h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-[10px] text-slate-500 mb-0.5">Input Voltage (Vin)</div>
                  <div className="text-sm font-bold text-emerald-600">{vin.toFixed(2)} V</div>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-[10px] text-slate-500 mb-0.5">Output Voltage (Vout)</div>
                  <div className="text-sm font-bold text-blue-600">{vout.toFixed(2)} V</div>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-[10px] text-slate-500 mb-0.5">Source Current (Is)</div>
                  <div className="text-sm font-bold text-purple-600">{currentMa.toFixed(3)} mA</div>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                  <div className="text-[10px] text-slate-500 mb-0.5">Total Power (P)</div>
                  <div className="text-sm font-bold text-orange-600">{powerMw.toFixed(3)} mW</div>
                </div>
              </div>
            </div>

            {simulationResults.calculations && simulationResults.calculations.length > 0 && (
              <div>
                <h4 className="text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-wider">
                  Circuit Equations &amp; Calculations
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {simulationResults.calculations.map((calc: any, i: number) => (
                    <div key={i} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                      <div className="text-[11px] font-bold text-blue-700 font-mono">{calc.formula}</div>
                      <div className="text-[10px] text-slate-500 mt-1">{calc.substituted}</div>
                      <div className="text-xs font-bold text-slate-800 mt-1">{calc.result}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-[10px] font-bold text-slate-500 mb-2.5 uppercase tracking-wider">
                Component Step-by-Step Analysis
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {circuit?.components
                  .filter((c) => c.type !== 'ground')
                  .map((comp) => {
                    const res = simulationResults.components?.[comp.id];
                    if (!res) return null;

                    return (
                      <div key={comp.id} className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
                        <div className="flex justify-between items-center mb-2">
                          <div className="font-bold text-xs text-slate-800">{comp.label || comp.type}</div>
                          <div className="text-[9px] text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full uppercase">
                            {comp.type}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                          <div>
                            <div className="text-[9px] text-slate-400">V_drop</div>
                            <div className="font-semibold text-slate-800">{Math.abs(res.voltageDrop).toFixed(3)}V</div>
                          </div>
                          <div>
                            <div className="text-[9px] text-slate-400">Current</div>
                            <div className="font-semibold text-slate-800">{(Math.abs(res.current) * 1000).toFixed(3)}mA</div>
                          </div>
                          <div>
                            <div className="text-[9px] text-slate-400">Power</div>
                            <div className="font-semibold text-orange-600">{(Math.abs(res.power) * 1000).toFixed(3)}mW</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {(simulationResults.spiceNetlist || circuit?.spiceNetlist) && (
              <div>
                <h4 className="text-[10px] font-bold text-slate-500 mb-2 uppercase tracking-wider">
                  Generated SPICE Netlist
                </h4>
                <pre className="bg-slate-900 text-slate-100 rounded-xl p-3 text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {simulationResults.spiceNetlist || circuit?.spiceNetlist}
                </pre>
              </div>
            )}
          </div>
        </div>
      ) : activeSimulationTab === 'AI Explanation' ? (
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50/40 custom-scrollbar">
          <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 flex items-center">
                <Sparkles className="w-3.5 h-3.5 mr-1.5 text-blue-600" />
                How {circuit?.name || 'This Circuit'} Works
              </h4>
              {circuit?.sourceReference && (
                <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                  Ref: {circuit.sourceReference}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {simulationResults.explanation || circuit?.explanation || 'Circuit simulated successfully.'}
            </p>
            {circuit?.formulas && circuit.formulas.length > 0 && (
              <div className="bg-blue-50/60 border border-blue-100 rounded-lg p-3">
                <div className="text-[10px] font-bold text-blue-700 uppercase mb-1">Key Design Equations</div>
                <div className="space-y-1 font-mono text-[11px] text-slate-800">
                  {circuit.formulas.map((f, idx) => (
                    <div key={idx}>• {f}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : activeSimulationTab === 'Waveforms' ? (
        <div className="flex-1 p-3 bg-slate-50/40 flex flex-col min-h-0">
          <div className="flex-1 bg-white border border-slate-200 rounded-xl p-3 flex flex-col shadow-sm min-h-0">
            <div className="flex justify-between items-center mb-1.5 gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-[11px] font-bold text-slate-800">
                  {showBode
                    ? 'AC Bode Plot (Gain & Phase)'
                    : `Oscilloscope Waveform (${circuit?.analysisType?.toUpperCase() || 'DC'})`}
                </h3>
                {bodeSweep && (
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setWaveformMode('time')}
                      className={`px-2 py-0.5 rounded ${
                        !showBode ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      Time Domain
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaveformMode('bode')}
                      className={`px-2 py-0.5 rounded ${
                        showBode ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      Bode Plot
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleDownloadCsv}
                title="Download waveform CSV"
                className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-blue-600 px-2 py-1 rounded hover:bg-slate-50"
              >
                <Download className="w-3 h-3" />
                CSV
              </button>
            </div>
            <div className="flex-1 relative min-h-0">
              <Line data={showBode ? bodeChartData : chartData} options={showBode ? bodeChartOptions : chartOptions} />
            </div>
          </div>
        </div>
      ) : activeSimulationTab === 'Analysis' ? (
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50/40 custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-3">
            {ratingWarnings.length > 0 ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-[11px] text-amber-900">
                <div className="font-bold text-amber-800 mb-1">
                  Component Datasheet Rating Warnings ({ratingWarnings.length})
                </div>
                <ul className="space-y-0.5 list-disc list-inside">
                  {ratingWarnings.map((w, idx) => (
                    <li key={`${w.componentId}-${w.metric}-${idx}`} className={w.severity === 'exceeded' ? 'text-red-700 font-semibold' : ''}>
                      {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 text-[11px] text-emerald-800 flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>All components operating within 80% datasheet safety margins.</span>
              </div>
            )}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
              <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3">Component</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Voltage (V)</th>
                  <th className="py-2 px-3">Current (mA)</th>
                  <th className="py-2 px-3">Power (mW)</th>
                </tr>
              </thead>
              <tbody>
                {circuit?.components
                  .filter((c) => c.type !== 'ground')
                  .map((comp) => {
                    const res = simulationResults.components?.[comp.id];
                    if (!res) return null;
                    return (
                      <tr key={comp.id} className="border-b border-slate-100 last:border-none hover:bg-slate-50/50">
                        <td className="py-2 px-3 font-semibold text-slate-800">{comp.label || comp.id}</td>
                        <td className="py-2 px-3 text-slate-500">{comp.type}</td>
                        <td className="py-2 px-3 font-mono">{res.voltageDrop.toFixed(3)}</td>
                        <td className="py-2 px-3 font-mono">{(res.current * 1000).toFixed(3)}</td>
                        <td className="py-2 px-3 font-mono text-orange-600">{(res.power * 1000).toFixed(3)}</td>
                      </tr>
                    );
                  })}
              </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex p-3 space-x-3 bg-slate-50/40 overflow-hidden min-h-0">
          <div className="w-52 flex flex-col space-y-1.5 shrink-0 overflow-y-auto custom-scrollbar pr-1">
            <StatCard
              icon={<Zap className="w-4 h-4 text-emerald-600" />}
              bg="bg-emerald-100"
              color="text-slate-800"
              label="Input Voltage"
              value={`${vin.toFixed(2)} V`}
            />
            <StatCard
              icon={<Activity className="w-4 h-4 text-blue-600" />}
              bg="bg-blue-100"
              color="text-slate-800"
              label="Output Voltage"
              value={`${vout.toFixed(2)} V`}
            />
            <StatCard
              icon={<Sparkles className="w-4 h-4 text-purple-600" />}
              bg="bg-purple-100"
              color="text-purple-700"
              label="Source Current"
              value={`${currentMa.toFixed(2)} mA`}
            />
            <StatCard
              icon={<ShieldCheck className="w-4 h-4 text-orange-600" />}
              bg="bg-orange-100"
              color="text-slate-800"
              label="Total Power"
              value={`${powerMw.toFixed(2)} mW`}
            />
          </div>

          <div className="flex-1 bg-white border border-slate-200 rounded-xl p-3 flex flex-col shadow-sm min-w-0 min-h-0">
            <div className="flex justify-between items-center mb-1.5">
              <h3 className="text-[11px] font-bold text-slate-800">
                Voltage vs Time ({circuit?.analysisType?.toUpperCase() || 'DC'})
              </h3>
              <div className="flex items-center space-x-1 text-slate-400">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  title="Download waveform CSV"
                  className="p-1 hover:text-blue-600 hover:bg-slate-50 rounded"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSimulationTab('Waveforms')}
                  title="Open full waveforms view"
                  className="p-1 hover:text-blue-600 hover:bg-slate-50 rounded"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 w-full relative min-h-0">
              <Line data={chartData} options={chartOptions} />
            </div>
          </div>

          <div className="w-60 bg-white border border-slate-200 rounded-xl p-3 flex flex-col shadow-sm shrink-0 overflow-y-auto custom-scrollbar">
            <h3 className="text-[11px] font-bold text-slate-800 mb-2.5">Node Voltages</h3>
            <div className="space-y-1.5">
              {Object.entries(
                simulationResults.netVoltages && Object.keys(simulationResults.netVoltages).length > 0
                  ? simulationResults.netVoltages
                  : simulationResults.nodes || {}
              ).map(([node, v]: any) => (
                <div key={node} className="flex items-center justify-between text-[10px] py-0.5 border-b border-slate-50 last:border-none">
                  <div className="text-slate-500 truncate pr-2 font-mono">{node}</div>
                  <div className="font-semibold font-mono text-slate-800 shrink-0">{Number(v).toFixed(3)} V</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SimulationPanel;
