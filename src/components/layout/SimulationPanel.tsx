import React from 'react';
import { Activity, Zap, PlayCircle, ShieldCheck, Download, Maximize2, Sparkles } from 'lucide-react';
import { useAppContext, type SimulationTabName } from '../../context/AppContext';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend);

const SimulationPanel: React.FC = () => {
  const { circuit, simulationResults, activeSimulationTab, setActiveSimulationTab } = useAppContext();

  const tabs: SimulationTabName[] = ['Simulation Results', 'Waveforms', 'Analysis', 'AI Explanation', 'Calculation'];

  if (!simulationResults) {
    return (
      <div className="h-[120px] bg-white border-t border-gray-200 shrink-0 flex flex-col items-center justify-center text-gray-400 p-4">
        <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center mb-3">
          <PlayCircle className="w-6 h-6 text-gray-300" />
        </div>
        <p className="text-sm font-medium text-gray-500">Run simulation to see results</p>
      </div>
    );
  }

  if (simulationResults.error) {
    return (
      <div className="h-[120px] bg-red-50 border-t border-red-200 shrink-0 flex flex-col items-center justify-center text-red-600 p-4">
        <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-3">
          <ShieldCheck className="w-6 h-6 text-red-500" />
        </div>
        <p className="text-sm font-bold">Simulation Failed</p>
        <p className="text-xs mt-1 text-red-500">{simulationResults.error}</p>
      </div>
    );
  }

  const sources = circuit?.components.filter((c) => ['dcSource', 'battery', 'acSource', 'pulseSource'].includes(c.type)) || [];
  const vin = simulationResults.vin ?? (sources.length > 0 ? Math.max(...sources.map((s) => Number(s.properties.voltage || 0))) : 0);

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

  const wf = simulationResults.waveforms;
  const chartData = {
    labels: wf?.labels || ['0.0', '0.2', '0.4', '0.6', '0.8', '1.0'],
    datasets: [
      {
        label: `Input (${vin.toFixed(1)}V)`,
        data: wf?.vinData || [vin, vin, vin, vin, vin, vin],
        borderColor: '#3b82f6',
        backgroundColor: '#3b82f6',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.25,
      },
      {
        label: `Output (${vout.toFixed(1)}V)`,
        data: wf?.voutData || [vout, vout, vout, vout, vout, vout],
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
        labels: { boxWidth: 12, usePointStyle: true, pointStyle: 'line', font: { size: 9 } },
      },
    },
    scales: {
      y: {
        suggestedMin: 0,
        suggestedMax: Math.max(6, Math.abs(vin) + 2, Math.abs(vout) + 2),
        title: { display: true, text: 'Voltage (V)', font: { size: 9 } },
      },
      x: { title: { display: true, text: wf?.xLabel || 'Time (s)', font: { size: 9 } } },
    },
  };

  const StatCard = ({ icon, color, bg, label, value }: any) => (
    <div className="flex items-center space-x-3 p-2 bg-gray-50 rounded-lg border border-gray-100">
      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${bg}`}>
        {icon}
      </div>
      <div>
        <div className="text-[10px] text-gray-500">{label}</div>
        <div className={`text-[13px] font-bold ${color}`}>{value}</div>
      </div>
    </div>
  );

  return (
    <div className="h-[240px] bg-white border-t border-gray-200 shrink-0 flex flex-col font-sans">
      <div className="flex px-4 border-b border-gray-100 space-x-1 shrink-0">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveSimulationTab(tab)}
            className={`px-4 py-2.5 text-[11px] font-semibold flex items-center space-x-1.5 ${
              activeSimulationTab === tab ? 'text-blue-600 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab === 'Simulation Results' && <Activity className="w-3.5 h-3.5" />}
            {tab === 'AI Explanation' && <Sparkles className="w-3.5 h-3.5" />}
            <span>{tab}</span>
          </button>
        ))}
      </div>

      {activeSimulationTab === 'Calculation' ? (
        <div className="flex-1 overflow-y-auto p-4 bg-gray-50/30">
          <div className="max-w-4xl mx-auto space-y-5">
            <div>
              <h4 className="text-[11px] font-bold text-gray-800 mb-2 uppercase tracking-wide">Overall System Performance</h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-sm">
                  <div className="text-[10px] text-gray-500 mb-0.5">Total Input Voltage (Vin)</div>
                  <div className="text-sm font-bold text-emerald-600">{vin.toFixed(2)} V</div>
                </div>
                <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-sm">
                  <div className="text-[10px] text-gray-500 mb-0.5">Primary Output Voltage (Vout)</div>
                  <div className="text-sm font-bold text-blue-600">{vout.toFixed(2)} V</div>
                </div>
                <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-sm">
                  <div className="text-[10px] text-gray-500 mb-0.5">Total Source Current (Is)</div>
                  <div className="text-sm font-bold text-purple-600">{currentMa.toFixed(3)} mA</div>
                </div>
                <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-sm">
                  <div className="text-[10px] text-gray-500 mb-0.5">Total Power (P)</div>
                  <div className="text-sm font-bold text-orange-600">{powerMw.toFixed(3)} mW</div>
                </div>
              </div>
            </div>

            {simulationResults.calculations && simulationResults.calculations.length > 0 && (
              <div>
                <h4 className="text-[11px] font-bold text-gray-800 mb-2 uppercase tracking-wide">Circuit Equations & Calculations</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {simulationResults.calculations.map((calc: any, i: number) => (
                    <div key={i} className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm">
                      <div className="text-[11px] font-bold text-blue-700 font-mono">{calc.formula}</div>
                      <div className="text-[10px] text-gray-500 mt-1">{calc.substituted}</div>
                      <div className="text-xs font-bold text-gray-800 mt-1">{calc.result}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-[11px] font-bold text-gray-800 mb-3 uppercase tracking-wide">Component Step-by-Step Analysis</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {circuit?.components
                  .filter((c) => c.type !== 'ground')
                  .map((comp) => {
                    const res = simulationResults.components?.[comp.id];
                    if (!res) return null;

                    const vDrop = res.voltageDrop;
                    const current = res.current * 1000;
                    const power = res.power * 1000;

                    return (
                      <div key={comp.id} className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm">
                        <div className="flex justify-between items-center mb-2">
                          <div className="font-bold text-xs text-gray-800">{comp.label || comp.type}</div>
                          <div className="text-[9px] text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full uppercase">
                            {comp.type}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4 text-[11px] font-mono mb-2">
                          <div className="space-y-1">
                            <div className="text-gray-500 flex justify-between">
                              <span>V_drop</span>
                              <span className="text-gray-800 font-semibold">{Math.abs(vDrop).toFixed(3)}V</span>
                            </div>
                            <div className="text-gray-500 flex justify-between">
                              <span>Current</span>
                              <span className="text-gray-800 font-semibold">{Math.abs(current).toFixed(3)}mA</span>
                            </div>
                          </div>
                          <div className="space-y-1 border-l border-gray-100 pl-4">
                            <div className="text-gray-500 flex justify-between">
                              <span>Power</span>
                              <span className="text-orange-600 font-semibold">{Math.abs(power).toFixed(3)}mW</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      ) : activeSimulationTab === 'AI Explanation' ? (
        <div className="flex-1 overflow-y-auto p-4 bg-gray-50/30">
          <div className="max-w-3xl mx-auto bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-gray-800 flex items-center">
                <Sparkles className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
                How {circuit?.name || 'This Circuit'} Works
              </h4>
              {circuit?.sourceReference && (
                <span className="text-[10px] text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                  Ref: {circuit.sourceReference}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              {simulationResults.explanation || circuit?.explanation || 'Circuit simulated successfully.'}
            </p>
            {circuit?.formulas && circuit.formulas.length > 0 && (
              <div className="bg-blue-50/60 border border-blue-100 rounded-lg p-3">
                <div className="text-[10px] font-bold text-blue-700 uppercase mb-1">Key Design Equations</div>
                <div className="space-y-1 font-mono text-[11px] text-gray-800">
                  {circuit.formulas.map((f, idx) => (
                    <div key={idx}>• {f}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : activeSimulationTab === 'Waveforms' ? (
        <div className="flex-1 p-4 bg-gray-50/30 flex flex-col">
          <div className="flex-1 bg-white border border-gray-200 rounded-lg p-3 flex flex-col shadow-sm">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-[11px] font-bold text-gray-800">Oscilloscope Waveform ({circuit?.analysisType?.toUpperCase() || 'DC'})</h3>
            </div>
            <div className="flex-1 relative">
              <Line data={chartData} options={chartOptions} />
            </div>
          </div>
        </div>
      ) : activeSimulationTab === 'Analysis' ? (
        <div className="flex-1 overflow-y-auto p-4 bg-gray-50/30">
          <div className="max-w-4xl mx-auto bg-white border border-gray-200 rounded-lg overflow-hidden shadow-sm">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600">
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
                      <tr key={comp.id} className="border-b border-gray-100 last:border-none">
                        <td className="py-2 px-3 font-semibold text-gray-800">{comp.label || comp.id}</td>
                        <td className="py-2 px-3 text-gray-500">{comp.type}</td>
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
      ) : (
        <div className="flex-1 flex p-4 space-x-4 bg-gray-50/30 overflow-hidden">
          <div className="w-56 flex flex-col space-y-2 shrink-0 overflow-y-auto">
            <StatCard
              icon={<Zap className="w-4 h-4 text-emerald-600" />}
              bg="bg-emerald-100"
              color="text-gray-800"
              label="Input Voltage"
              value={`${vin.toFixed(1)} V`}
            />
            <StatCard
              icon={<Activity className="w-4 h-4 text-blue-600" />}
              bg="bg-blue-100"
              color="text-gray-800"
              label="Output Voltage"
              value={`${vout.toFixed(2)} V`}
            />
            <StatCard
              icon={
                <svg className="w-4 h-4 text-purple-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 12h16M12 4v16" />
                </svg>
              }
              bg="bg-purple-100"
              color="text-purple-700"
              label="Source Current"
              value={`${currentMa.toFixed(2)} mA`}
            />
            <StatCard
              icon={
                <svg className="w-4 h-4 text-orange-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" />
                </svg>
              }
              bg="bg-orange-100"
              color="text-gray-800"
              label="Total Power"
              value={`${powerMw.toFixed(2)} mW`}
            />
            <StatCard
              icon={<ShieldCheck className="w-4 h-4 text-emerald-600" />}
              bg="bg-emerald-100"
              color="text-emerald-600"
              label="Status"
              value="Success"
            />
          </div>

          <div className="flex-1 bg-white border border-gray-200 rounded-lg p-3 flex flex-col shadow-sm">
            <div className="flex justify-between items-center mb-2">
              <h3 className="text-[11px] font-bold text-gray-800">Voltage vs Time ({circuit?.analysisType?.toUpperCase() || 'DC'} Analysis)</h3>
              <div className="flex space-x-2 text-gray-400">
                <button className="hover:text-gray-600">
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setActiveSimulationTab('Waveforms')} className="hover:text-gray-600">
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 w-full h-full relative">
              <Line data={chartData} options={chartOptions} />
            </div>
          </div>

          <div className="w-64 bg-white border border-gray-200 rounded-lg p-4 flex flex-col shadow-sm shrink-0 overflow-y-auto">
            <h3 className="text-[11px] font-bold text-gray-800 mb-4">Node Voltages</h3>
            <div className="space-y-2">
              {simulationResults.nodes &&
                Object.entries(simulationResults.nodes).map(([node, v]: any) => (
                  <div key={node} className="grid grid-cols-2 text-[10px]">
                    <div className="text-gray-500 truncate pr-2">Node {node}</div>
                    <div className="font-medium text-gray-800">{Number(v).toFixed(3)} V</div>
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
