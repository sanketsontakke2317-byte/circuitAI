import type { CircuitNetlist } from '../src/circuit/schema/circuitSchema';
import { CIRCUIT_PATCH_LLM_JSON_SCHEMA, CircuitPatchSchema, type CircuitPatch, type PatchOperation } from '../src/circuit/schema/patchSchema';
import { applyCircuitPatch } from '../src/circuit/erc/applyPatch';
import { validateCircuitNetlist, type ErcIssue } from '../src/circuit/erc/validateNetlist';
import { COMPONENT_LIBRARY } from '../src/circuit/schema/componentLibrary';
import { generateStructuredJson, loadLlmConfig, LlmConfigError, LlmRequestError } from './llm_client';

function buildHeuristicMockPatch(netlist: CircuitNetlist, instruction: string): CircuitPatch {
  const lower = instruction.toLowerCase();
  const operations: PatchOperation[] = [];

  // 1. "change R1 to 1k" / "set R1 to 470 ohm"
  const modifyMatch = instruction.match(/(?:change|set|update|make)\s+([A-Za-z][A-Za-z0-9_]*)\s+(?:to|=)\s*(\d+(?:\.\d+)?)\s*(k|m|meg|u|μ|n|p)?\s*(ohm|ohms|ω|v|f|h|hz)?/i);
  if (modifyMatch) {
    const id = modifyMatch[1];
    const existing = netlist.components.find((c) => c.id.toLowerCase() === id.toLowerCase());
    if (existing) {
      const prefix = (modifyMatch[3] || '').toLowerCase();
      const baseUnit = (modifyMatch[4] || '').toLowerCase();
      let unit = existing.unit;
      if (existing.type === 'resistor') {
        unit = prefix === 'k' ? 'kohm' : prefix === 'm' || prefix === 'meg' ? 'Mohm' : 'ohm';
      } else if (existing.type === 'capacitor' || existing.type === 'electrolytic_capacitor') {
        unit = prefix === 'u' || prefix === 'μ' ? 'uF' : prefix === 'n' ? 'nF' : prefix === 'p' ? 'pF' : prefix === 'm' ? 'mF' : 'uF';
      } else if (existing.type === 'inductor') {
        unit = prefix === 'm' ? 'mH' : prefix === 'u' || prefix === 'μ' ? 'uH' : 'H';
      } else if (baseUnit === 'v' || existing.type.includes('source') || existing.type === 'battery') {
        unit = 'V';
      }
      operations.push({
        op: 'modify_component',
        id: existing.id,
        value: modifyMatch[2],
        unit,
      });
      return {
        operations,
        summary: `Updated ${existing.id} to ${modifyMatch[2]} ${unit}`,
      };
    }
  }

  // 2. "replace the LED with a green LED" / "blue LED" / "yellow LED"
  if (lower.includes('led') && (lower.includes('green') || lower.includes('blue') || lower.includes('yellow') || lower.includes('white') || lower.includes('red'))) {
    const led = netlist.components.find((c) => c.type === 'led');
    if (led) {
      const color = lower.includes('green')
        ? { name: 'Green', vf: '2.2' }
        : lower.includes('blue')
        ? { name: 'Blue', vf: '3.2' }
        : lower.includes('white')
        ? { name: 'White', vf: '3.3' }
        : lower.includes('yellow')
        ? { name: 'Yellow', vf: '2.1' }
        : { name: 'Red', vf: '2.0' };
      operations.push({
        op: 'modify_component',
        id: led.id,
        value: color.vf,
        unit: 'V',
        label: `${led.id} (${color.name} LED ${color.vf}V)`,
      });
      return {
        operations,
        summary: `Replaced ${led.id} with ${color.name} LED (Vf=${color.vf}V)`,
      };
    }
  }

  // 3. "add a capacitor across the output"
  if (lower.includes('add') && lower.includes('capacitor')) {
    const capMatch = instruction.match(/(\d+(?:\.\d+)?)\s*(u|μ|n|p|m)?\s*f\b/i);
    const val = capMatch ? capMatch[1] : '10';
    const unit = capMatch ? `${capMatch[2] || 'u'}F`.replace('μ', 'u') : 'uF';
    let idx = 1;
    while (netlist.components.some((c) => c.id === `C${idx}`)) idx++;
    const capId = `C${idx}`;
    const outNet =
      netlist.nets.find((n) => ['VOUT', 'OUT', 'V_OUT', 'N2'].includes(n.name))?.name ||
      netlist.nets.find((n) => n.name !== netlist.ground)?.name ||
      'VOUT';

    operations.push({
      op: 'add_component',
      component: { id: capId, type: 'capacitor', value: val, unit },
    });
    operations.push({
      op: 'connect_pin',
      netName: outNet,
      connection: `${capId}.pin1`,
    });
    operations.push({
      op: 'connect_pin',
      netName: netlist.ground,
      connection: `${capId}.pin2`,
    });
    return {
      operations,
      summary: `Added decoupling/filter capacitor ${capId} (${val}${unit}) between ${outNet} and ${netlist.ground}`,
    };
  }

  // 4. "remove <ID>"
  const removeMatch = instruction.match(/remove\s+([A-Za-z][A-Za-z0-9_]*)/i);
  if (removeMatch) {
    const target = netlist.components.find((c) => c.id.toLowerCase() === removeMatch[1].toLowerCase());
    if (target) {
      operations.push({ op: 'remove_component', id: target.id });
      return { operations, summary: `Removed ${target.id}` };
    }
  }

  throw new Error(`Could not interpret mock edit instruction "${instruction}" for current netlist.`);
}

export type EditCircuitOutcome =
  | {
      ok: true;
      netlist: CircuitNetlist;
      patch: CircuitPatch;
      mode: 'live' | 'mock';
      attempts: number;
      repaired: boolean;
    }
  | {
      ok: false;
      error: string;
      issues: ErcIssue[];
      attempts: number;
    };

export async function editCircuitByPrompt(
  currentNetlist: CircuitNetlist,
  instruction: string,
  options: { mockMode?: boolean; maxRepairRetries?: number } = {}
): Promise<EditCircuitOutcome> {
  const maxRepairRetries = options.maxRepairRetries ?? 3;
  let mockMode = options.mockMode;
  if (mockMode === undefined) {
    try {
      mockMode = loadLlmConfig().mockMode;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        issues: [],
        attempts: 1,
      };
    }
  }

  if (mockMode) {
    try {
      const patch = buildHeuristicMockPatch(currentNetlist, instruction);
      const patched = applyCircuitPatch(currentNetlist, patch);
      const erc = validateCircuitNetlist(patched);
      if (!erc.valid || !erc.netlist) {
        return {
          ok: false,
          error: erc.errors.map((e) => e.message).join(' | '),
          issues: erc.errors,
          attempts: 1,
        };
      }
      return {
        ok: true,
        netlist: erc.netlist,
        patch,
        mode: 'mock',
        attempts: 1,
        repaired: false,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        issues: [],
        attempts: 1,
      };
    }
  }

  const libLines = Object.values(COMPONENT_LIBRARY)
    .map((s) => `- ${s.type}: pins=[${s.pins.join(', ')}]`)
    .join('\n');

  const systemInstruction = `You generate minimal JSON patch operations to edit an existing circuit netlist based on user instructions.
Return JSON with "operations" (modify_component, add_component, remove_component, replace_component, add_net, remove_net, connect_pin, disconnect_pin) and optional "summary".
Valid component types & pins:\n${libLines}\n
Never return a full replacement circuit unless editing via patch operations; keep existing IDs and ground net intact.`;

  let userPrompt = `CURRENT NETLIST:\n${JSON.stringify(currentNetlist)}\n\nINSTRUCTION: "${instruction.trim()}"\n\nReturn JSON patch operations only.`;
  let lastIssues: ErcIssue[] = [];

  for (let attempt = 0; attempt <= maxRepairRetries; attempt++) {
    try {
      const res = await generateStructuredJson<unknown>({
        systemInstruction,
        userPrompt,
        jsonSchema: CIRCUIT_PATCH_LLM_JSON_SCHEMA,
        temperature: 0.1,
        mockMode: false,
      });

      const patchParsed = CircuitPatchSchema.safeParse(res.data);
      if (!patchParsed.success) {
        const msg = patchParsed.error.issues.map((i) => i.message).join('; ');
        lastIssues = [{ code: 'SCHEMA_ERROR', message: msg }];
        userPrompt = `Patch JSON failed schema validation: ${msg}\nPrevious output: ${res.rawText}\nFix and return valid patch JSON.`;
        continue;
      }

      const patched = applyCircuitPatch(currentNetlist, patchParsed.data);
      const erc = validateCircuitNetlist(patched);
      if (erc.valid && erc.netlist) {
        return {
          ok: true,
          netlist: erc.netlist,
          patch: patchParsed.data,
          mode: 'live',
          attempts: attempt + 1,
          repaired: attempt > 0,
        };
      }

      lastIssues = erc.errors;
      userPrompt = `Applying your patch produced ERC validation errors:\n${erc.errors.map((e) => `- ${e.message}`).join('\n')}\nCurrent netlist:\n${JSON.stringify(currentNetlist)}\nInstruction: "${instruction}"\nReturn corrected patch operations.`;
    } catch (err) {
      if (err instanceof LlmConfigError) {
        return { ok: false, error: err.message, issues: [], attempts: attempt + 1 };
      }
      const msg = err instanceof LlmRequestError ? err.message : String(err);
      return { ok: false, error: msg, issues: lastIssues, attempts: attempt + 1 };
    }
  }

  return {
    ok: false,
    error: `Circuit patch failed ERC after ${maxRepairRetries} repair retries: ${lastIssues.map((e) => e.message).join(' | ')}`,
    issues: lastIssues,
    attempts: maxRepairRetries + 1,
  };
}
