import { Simulation } from 'eecircuit-engine';
import type { CircuitNetlist } from '../../circuit/schema/circuitSchema';
import { netlistToSpice } from './netlistExport';

export interface NgspiceSimulationResult {
  ok: boolean;
  spiceNetlist: string;
  vin: number;
  vout: number;
  frequencyHz?: number;
  netVoltages: Record<string, number>;
  waveforms?: {
    labels: string[];
    vinData: number[];
    voutData: number[];
    xLabel: string;
  };
  errors: string[];
}

let sharedSimPromise: Promise<Simulation> | null = null;

async function getStartedSimulation(): Promise<Simulation> {
  if (!sharedSimPromise) {
    sharedSimPromise = (async () => {
      const sim = new Simulation();
      await sim.start();
      return sim;
    })();
  }
  return sharedSimPromise;
}

function normalizeSpiceVarName(raw: string): string {
  const m = raw.match(/^v\(([^)]+)\)$/i);
  return (m ? m[1] : raw).toUpperCase();
}

function estimateFrequencyFromWaveform(times: number[], values: number[]): number | undefined {
  if (times.length < 10 || values.length < 10) return undefined;
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = maxV - minV;
  if (span < 0.5) return undefined;
  const lo = minV + span * 0.25;
  const hi = minV + span * 0.75;

  const risingCrossings: number[] = [];
  const fallingCrossings: number[] = [];
  let state: 'low' | 'high' | null = values[0] >= hi ? 'high' : values[0] <= lo ? 'low' : null;
  for (let i = 1; i < values.length; i++) {
    if (state !== 'high' && values[i] >= hi) {
      if (state === 'low') risingCrossings.push(times[i]);
      state = 'high';
    } else if (state !== 'low' && values[i] <= lo) {
      if (state === 'high') fallingCrossings.push(times[i]);
      state = 'low';
    }
  }

  const crossings = risingCrossings.length >= 2 ? risingCrossings : fallingCrossings;
  if (crossings.length < 2) return undefined;
  const periods: number[] = [];
  for (let i = 1; i < crossings.length; i++) {
    periods.push(crossings[i] - crossings[i - 1]);
  }
  const avgPeriod = periods.reduce((a, b) => a + b, 0) / periods.length;
  return avgPeriod > 0 ? Number((1 / avgPeriod).toFixed(3)) : undefined;
}

/**
 * Runs a real SPICE simulation on a validated CircuitNetlist using ngspice WASM (eecircuit-engine).
 */
export async function simulateNetlistWithNgspice(netlist: CircuitNetlist): Promise<NgspiceSimulationResult> {
  const spiceNetlist = netlistToSpice(netlist);
  const sim = await getStartedSimulation();
  sim.setNetList(spiceNetlist);
  const rawResult = await sim.runSim();
  const engineErrors = sim.getError();

  if (!rawResult || !rawResult.data || rawResult.data.length === 0) {
    return {
      ok: false,
      spiceNetlist,
      vin: 0,
      vout: 0,
      netVoltages: {},
      errors: engineErrors.length > 0 ? engineErrors : ['ngspice returned no simulation data.'],
    };
  }

  const netVoltages: Record<string, number> = {};
  const seriesByNet: Record<string, number[]> = {};
  let timeAxis: number[] = [];

  for (const item of rawResult.data) {
    const vals = item.values.map((v) =>
      typeof v === 'number' ? v : Math.hypot(v.real, v.img)
    );
    if (item.type === 'time' || item.name.toLowerCase() === 'time') {
      timeAxis = vals;
      continue;
    }
    if (item.type === 'voltage') {
      const netName = normalizeSpiceVarName(item.name);
      seriesByNet[netName] = vals;
      if (vals.length > 0) {
        netVoltages[netName] = Number(vals[vals.length - 1].toFixed(4));
      }
    }
  }

  const inKey =
    Object.keys(netVoltages).find((k) => k === 'VIN' || k === 'VCC' || k === 'N1') ||
    Object.keys(netVoltages)[0];
  const outKey =
    Object.keys(netVoltages).find((k) => k === 'VOUT' || k === 'OUT' || k === 'N2') ||
    Object.keys(netVoltages).find((k) => k !== inKey) ||
    inKey;

  const vin = inKey ? netVoltages[inKey] : 0;
  const vout = outKey ? netVoltages[outKey] : 0;

  let waveforms: NgspiceSimulationResult['waveforms'];
  let estimatedFreq: number | undefined;
  if (timeAxis.length > 1 && outKey && seriesByNet[outKey]) {
    const useMs = timeAxis[timeAxis.length - 1] < 0.2;
    const labels = timeAxis.map((t) => (useMs ? `${(t * 1000).toFixed(1)}ms` : `${t.toFixed(2)}s`));
    const vinData = (inKey && seriesByNet[inKey] ? seriesByNet[inKey] : timeAxis.map(() => vin)).map((v) =>
      Number(v.toFixed(3))
    );
    const voutData = seriesByNet[outKey].map((v) => Number(v.toFixed(3)));
    waveforms = {
      labels,
      vinData,
      voutData,
      xLabel: useMs ? 'Time (ms)' : 'Time (s)',
    };
    estimatedFreq = estimateFrequencyFromWaveform(timeAxis, seriesByNet[outKey]);
  }

  return {
    ok: engineErrors.length === 0,
    spiceNetlist,
    vin,
    vout,
    frequencyHz: estimatedFreq,
    netVoltages,
    waveforms,
    errors: engineErrors,
  };
}
