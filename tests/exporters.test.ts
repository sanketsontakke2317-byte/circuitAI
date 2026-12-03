import { describe, expect, it } from 'vitest';
import { layoutNetlistToCircuitModel } from '../src/circuit/layout/autoLayout';
import type { CircuitNetlist } from '../src/circuit/schema/circuitSchema';
import { simulateCircuit } from '../src/simulation/adapters/simulator';
import {
  exportBomCsv,
  exportCircuitJson,
  exportSchematicSvg,
  exportSimulationCsv,
  exportSpiceNetlist,
} from '../src/simulation/export/exporters';

const LED_NETLIST: CircuitNetlist = {
  name: '9V Dual-Resistor Indicator',
  analysisType: 'dc',
  components: [
    { id: 'V1', type: 'battery', value: '9', unit: 'V' },
    { id: 'R1', type: 'resistor', value: '330', unit: 'ohm' },
    { id: 'R2', type: 'resistor', value: '330', unit: 'ohm' },
    { id: 'D1', type: 'led', value: '2', unit: 'V' },
    { id: 'D2', type: 'led', value: '2', unit: 'V' },
    { id: 'GND', type: 'ground', value: '0', unit: 'V' },
  ],
  nets: [
    { name: 'VIN', connections: ['V1.positive', 'R1.pin1', 'R2.pin1'] },
    { name: 'N1', connections: ['R1.pin2', 'D1.anode'] },
    { name: 'N2', connections: ['R2.pin2', 'D2.anode'] },
    { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'D2.cathode', 'GND.gnd'] },
  ],
  ground: 'GND',
};

describe('Feature 6: Multi-format Export Suite', () => {
  it('generates valid SPICE (.cir), JSON, and standalone SVG schematic', () => {
    const model = layoutNetlistToCircuitModel(LED_NETLIST);

    const spice = exportSpiceNetlist(model);
    expect(spice).toContain('V_V1');
    expect(spice).toContain('R_R1');
    expect(spice).toContain('.end');

    const jsonText = exportCircuitJson(model);
    const parsed = JSON.parse(jsonText);
    expect(parsed.name).toBe('9V Dual-Resistor Indicator');
    expect(parsed.components.length).toBe(6);

    const svg = exportSchematicSvg(model);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('polyline');
    expect(svg).toContain('R1');
    expect(svg).toContain('D1');
  });

  it('generates simulation CSV with node voltages, component operating points, and waveform samples', () => {
    const model = layoutNetlistToCircuitModel(LED_NETLIST);
    const sim = simulateCircuit(model);
    expect(sim?.status).toBe('Success');

    const csv = exportSimulationCsv(model, sim);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('Section,Name,Metric,Value,Unit');
    expect(csv).toContain('Summary,Vin,Voltage,9.0000,V');
    expect(csv).toContain('NetVoltage,VIN');
    expect(csv).toContain('Component,R1,Current');
    expect(csv).toContain('Waveform,');
  });

  it('groups identical parts cleanly in BOM CSV', () => {
    const model = layoutNetlistToCircuitModel(LED_NETLIST);
    const bom = exportBomCsv(model);
    const lines = bom.split('\n');

    expect(lines[0]).toBe('Item,Type,Value,Unit,Qty,Designators,Notes');
    // R1 and R2 grouped together as Qty 2, D1 and D2 grouped together as Qty 2
    expect(bom).toContain('resistor,330,ohm,2,R1 R2');
    expect(bom).toContain('led,2,V,2,D1 D2');
    expect(bom).toContain('battery,9,V,1,V1');
    // Ground symbol should not appear in parts BOM
    expect(bom).not.toContain(',ground,');
  });
});
