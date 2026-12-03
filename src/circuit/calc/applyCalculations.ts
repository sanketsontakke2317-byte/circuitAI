import { executeCalculationRequest, type CalculationRequest } from './calculator';
import { formatValueWithUnit } from './standardValues';
import type { CircuitNetlist } from '../schema/circuitSchema';

export function applyCalculationRequestsToNetlist(
  netlist: CircuitNetlist,
  requests?: CalculationRequest[]
): CircuitNetlist {
  if (!requests || requests.length === 0) return netlist;

  const components = netlist.components.map((c) => ({ ...c }));
  const formulas = [...(netlist.formulas || [])];

  const findComp = (id?: string) => (id ? components.find((c) => c.id === id) : undefined);

  for (const req of requests) {
    try {
      const res = executeCalculationRequest(req);
      if (typeof res.formula === 'string') {
        formulas.push(res.formula);
      }

      const targets = req.targetComponentIds || [];
      if (req.kind === 'led_resistor') {
        const comp = findComp(targets[0]) || components.find((c) => c.type === 'resistor');
        if (comp && typeof res.value === 'string' && typeof res.unit === 'string') {
          comp.value = res.value;
          comp.unit = res.unit;
        }
      } else if (req.kind === 'voltage_divider') {
        const resistors = components.filter((c) => c.type === 'resistor');
        const c1 = findComp(targets[0]) || resistors[0];
        const c2 = findComp(targets[1]) || resistors[1];
        if (c1 && typeof res.r1 === 'number') {
          const f1 = formatValueWithUnit(res.r1, 'ohm');
          c1.value = f1.value;
          c1.unit = f1.unit;
        }
        if (c2 && typeof res.r2 === 'number') {
          const f2 = formatValueWithUnit(res.r2, 'ohm');
          c2.value = f2.value;
          c2.unit = f2.unit;
        }
      } else if (req.kind === 'rc_cutoff') {
        const rComp = findComp(targets[0]) || components.find((c) => c.type === 'resistor');
        const cComp = findComp(targets[1]) || components.find((c) => c.type === 'capacitor' || c.type === 'electrolytic_capacitor');
        if (rComp && typeof res.r === 'number') {
          const fr = formatValueWithUnit(res.r, 'ohm');
          rComp.value = fr.value;
          rComp.unit = fr.unit;
        }
        if (cComp && typeof res.c === 'number') {
          const fc = formatValueWithUnit(res.c, 'F');
          cComp.value = fc.value;
          cComp.unit = fc.unit;
        }
      } else if (req.kind === 'opamp_gain') {
        const resistors = components.filter((c) => c.type === 'resistor');
        const rIn = findComp(targets[0]) || resistors[0];
        const rF = findComp(targets[1]) || resistors[1];
        if (rIn && typeof res.rin === 'number') {
          const fIn = formatValueWithUnit(res.rin, 'ohm');
          rIn.value = fIn.value;
          rIn.unit = fIn.unit;
        }
        if (rF && typeof res.rf === 'number') {
          const fOut = formatValueWithUnit(res.rf, 'ohm');
          rF.value = fOut.value;
          rF.unit = fOut.unit;
        }
      } else if (req.kind === 'bjt_base' && typeof res.rb === 'number') {
        const rbComp = findComp(targets[0]) || components.find((c) => c.type === 'resistor');
        if (rbComp) {
          const fb = formatValueWithUnit(res.rb, 'ohm');
          rbComp.value = fb.value;
          rbComp.unit = fb.unit;
        }
      } else if (req.kind === 'zener_resistor' && typeof res.rs === 'number') {
        const rsComp = findComp(targets[0]) || components.find((c) => c.type === 'resistor');
        if (rsComp) {
          const fs = formatValueWithUnit(res.rs, 'ohm');
          rsComp.value = fs.value;
          rsComp.unit = fs.unit;
        }
      }
    } catch {
      // If a calculation request has incomplete params, keep original component values for ERC to inspect
    }
  }

  return {
    ...netlist,
    components,
    formulas: Array.from(new Set(formulas)),
  };
}
