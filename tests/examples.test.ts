import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateCircuitNetlist } from '../src/circuit/erc/validateNetlist';
import { layoutNetlistToCircuitModel } from '../src/circuit/layout/autoLayout';
import { simulateCircuit } from '../src/simulation/adapters/simulator';
import { netlistToSpice } from '../src/simulation/spice/netlistExport';

interface ExampleSpec {
  id: string;
  prompt: string;
  expectedNetlist: unknown;
  expectedSimulation: {
    vin: number;
    vout: number;
    totalCurrentMa?: number;
    toleranceV?: number;
    toleranceMa?: number;
  };
}

const examplesDir = path.join(process.cwd(), 'tests', 'examples');
const exampleFiles = fs
  .readdirSync(examplesDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

describe(`Reference Circuit Example Suite (${exampleFiles.length} examples)`, () => {
  it('contains all 15 reference circuit JSON files', () => {
    expect(exampleFiles.length).toBe(15);
  });

  for (const file of exampleFiles) {
    const raw = JSON.parse(fs.readFileSync(path.join(examplesDir, file), 'utf8')) as ExampleSpec;

    it(`${raw.id}: "${raw.prompt}" passes ERC, layout, SPICE export, and simulation within tolerance`, () => {
      const erc = validateCircuitNetlist(raw.expectedNetlist);
      expect(erc.errors, `ERC failed for ${file}`).toEqual([]);
      expect(erc.valid).toBe(true);
      if (!erc.netlist) return;

      const model = layoutNetlistToCircuitModel(erc.netlist);
      const spice = netlistToSpice(erc.netlist);
      expect(spice).toContain('.end');

      const sim = simulateCircuit(model);
      expect(sim?.status, `Simulation failed for ${file}`).toBe('Success');
      if (!sim || !('vout' in sim)) {
        throw new Error(`Simulation failed for ${file}`);
      }

      const tolV = raw.expectedSimulation.toleranceV ?? 0.3;
      expect(Math.abs(sim.vin - raw.expectedSimulation.vin)).toBeLessThanOrEqual(tolV);
      expect(Math.abs(sim.vout - raw.expectedSimulation.vout)).toBeLessThanOrEqual(tolV);

      if (raw.expectedSimulation.totalCurrentMa !== undefined) {
        const tolMa = raw.expectedSimulation.toleranceMa ?? 1.5;
        expect(Math.abs(sim.totalCurrentMa - raw.expectedSimulation.totalCurrentMa)).toBeLessThanOrEqual(tolMa);
      }
    });
  }
});
