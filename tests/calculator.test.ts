import { describe, expect, it } from 'vitest';
import {
  lcResonance,
  ledSeriesResistor,
  ohmsLaw,
  opampGainResistors,
  powerRating,
  rcCutoff,
  rlCutoff,
  timer555Timing,
  transistorBaseResistor,
  voltageDivider,
  zenerSeriesResistor,
} from '../src/circuit/calc/calculator';
import { snapToStandardValue } from '../src/circuit/calc/standardValues';

describe('Feature 1 & 2: Calculator & Standard E-Series Values', () => {
  it('snaps resistors to E12/E24/E96 and capacitors to E6/E12 with error percent', () => {
    const rUp = snapToStandardValue(350, 'E24', 'up', 'ohm');
    expect(rUp.standardValue).toBe(360);
    expect(rUp.errorPercent).toBeGreaterThan(0);

    const rE12 = snapToStandardValue(350, 'E12', 'up', 'ohm');
    expect(rE12.standardValue).toBe(390);

    const cE6 = snapToStandardValue(1.4e-7, 'E6', 'nearest', 'F');
    expect(cE6.standardValue).toBeCloseTo(1.5e-7, 10);
  });

  it('computes LED series resistor and snaps UP safely (never below raw resistance)', () => {
    const res = ledSeriesResistor({ supplyV: 9, forwardV: 2.0, targetCurrentA: 0.02 });
    expect(res.rawResistance).toBeCloseTo(350, 1);
    expect(res.resistance).toBe(360); // E24 next step up
    expect(res.actualCurrentMa).toBeLessThanOrEqual(20);
    expect(res.recommendedWattageW).toBeGreaterThanOrEqual(0.25);
  });

  it('computes Ohm law and power ratings', () => {
    const o = ohmsLaw({ voltage: 12, resistance: 1000 });
    expect(o.currentA).toBeCloseTo(0.012, 6);
    expect(o.powerW).toBeCloseTo(0.144, 6);

    const p = powerRating({ voltage: 12, resistance: 300 });
    expect(p.powerW).toBeCloseTo(0.48, 3);
    expect(p.recommendedWattageW).toBe(1);
  });

  it('designs 12V -> 5V voltage divider with E24 resistors', () => {
    const div = voltageDivider({ vin: 12, voutTarget: 5 });
    expect(div.vout).toBeCloseTo(5.0, 1);
    expect(Math.abs(div.errorPercent)).toBeLessThan(5);
  });

  it('designs 1kHz RC filter, RL filter, and LC resonance with standard values', () => {
    const rc = rcCutoff({ targetCutoffHz: 1000 });
    expect(rc.cutoffHz).toBeGreaterThan(900);
    expect(rc.cutoffHz).toBeLessThan(1100);

    const rl = rlCutoff({ targetCutoffHz: 1000, l: 0.01 });
    expect(rl.cutoffHz).toBeGreaterThan(900);
    expect(rl.cutoffHz).toBeLessThan(1100);

    const lc = lcResonance({ targetFreqHz: 1000, l: 0.01 });
    expect(lc.resonanceHz).toBeGreaterThan(850);
    expect(lc.resonanceHz).toBeLessThan(1150);
  });

  it('computes op-amp gain, 555 timing, BJT base, and Zener series resistors', () => {
    const op = opampGainResistors({ mode: 'inverting', gain: 10, rin: 1000 });
    expect(op.actualGain).toBeCloseTo(-10, 1);

    const t555 = timer555Timing({ mode: 'astable', targetFreqHz: 1 });
    expect(t555.freqHz).toBeGreaterThan(0.8);
    expect(t555.freqHz).toBeLessThan(1.2);

    const bjt = transistorBaseResistor({ vDrive: 5, loadCurrentA: 0.01, beta: 150 });
    expect(bjt.rb).toBeLessThanOrEqual(bjt.rawRb);

    const zen = zenerSeriesResistor({ vinMin: 12, vz: 5.1, iLoadA: 0.01 });
    expect(zen.rs).toBeLessThanOrEqual(zen.rawRs);
    expect(zen.izMa).toBeGreaterThanOrEqual(4.9);
  });
});
