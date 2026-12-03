import type { CircuitComponent, CircuitConnection, CircuitModel } from '../model/CircuitModel';
import { COMPONENT_LIBRARY, parseValueToSI, resolveSchematicPin } from '../schema/componentLibrary';
import type { CircuitNetlist, NetlistComponent } from '../schema/circuitSchema';

const GRID = 24;
const snap = (v: number) => Math.round(v / GRID) * GRID;

function buildComponentProperties(comp: NetlistComponent): Record<string, unknown> {
  const si = parseValueToSI(comp.value, comp.unit);
  switch (comp.type) {
    case 'battery':
    case 'dc_source':
      return { voltage: si ?? 5 };
    case 'ac_source':
      return { voltage: si ?? 5, frequency: comp.frequencyHz ?? 50, phase: 0 };
    case 'resistor':
      return { resistance: si ?? 1000 };
    case 'capacitor':
    case 'electrolytic_capacitor':
      return { capacitance: si ?? 1e-6 };
    case 'inductor':
      return { inductance: si ?? 1e-3, dcr: 0.2 };
    case 'diode':
      return { forwardVoltage: si ?? 0.7 };
    case 'zener':
      return { forwardVoltage: 0.7, zenerVoltage: si ?? 5.1 };
    case 'led':
      return { forwardVoltage: si ?? 2.0, color: 'Red' };
    case 'switch': {
      const closed = ['closed', '1', 'true'].includes(comp.value.trim().toLowerCase());
      return { closed };
    }
    case 'npn':
    case 'pnp':
      return { beta: si ?? 150, vbe: 0.7 };
    case 'nmos':
      return { vth: si ?? 2.0, rdsOn: 0.05 };
    case 'pmos':
      return { vth: si ?? -2.0, rdsOn: 0.1 };
    case 'opamp':
      return { openLoopGain: si ?? 100000, railHigh: 15, railLow: -15 };
    case 'timer555':
      return { vcc: si ?? 5, mode: 'astable' };
    case 'regulator7805':
      return { outputVoltage: si ?? 5, dropoutVoltage: 2 };
    case 'ground':
    default:
      return {};
  }
}

function formatShortLabel(comp: NetlistComponent): string {
  if (comp.label) return comp.label;
  if (comp.type === 'ground') return comp.id;
  if (comp.type === 'switch') return `${comp.id} (${comp.value})`;
  const unit = comp.unit ? comp.unit.replace(/ohm/gi, 'Ω').replace(/uF/g, 'μF').replace(/uH/g, 'μH') : '';
  return `${comp.id} (${comp.value}${unit})`;
}

/**
 * Deterministic schematic auto-layout from a validated netlist.
 * Places sources on the left, advances columns by BFS hop distance from sources,
 * puts ground at the bottom, and generates wires strictly from netlist.nets.
 */
export function layoutNetlistToCircuitModel(netlist: CircuitNetlist): CircuitModel {
  const compById = new Map<string, NetlistComponent>();
  for (const c of netlist.components) compById.set(c.id, c);

  // Build component-to-component adjacency (excluding ground net so signal paths layer left-to-right cleanly)
  const adj = new Map<string, Set<string>>();
  for (const c of netlist.components) adj.set(c.id, new Set());

  for (const net of netlist.nets) {
    if (net.name === netlist.ground) continue;
    const members = Array.from(
      new Set(
        net.connections
          .map((conn) => conn.slice(0, conn.indexOf('.')))
          .filter((id) => compById.has(id))
      )
    );
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        adj.get(members[i])?.add(members[j]);
        adj.get(members[j])?.add(members[i]);
      }
    }
  }

  // BFS layers starting from voltage sources
  const layerMap = new Map<string, number>();
  const queue: string[] = [];
  for (const c of netlist.components) {
    if (c.type === 'battery' || c.type === 'dc_source' || c.type === 'ac_source') {
      layerMap.set(c.id, 0);
      queue.push(c.id);
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const nextLayer = (layerMap.get(curr) ?? 0) + 1;
    for (const neighbor of adj.get(curr) ?? []) {
      if (!layerMap.has(neighbor)) {
        layerMap.set(neighbor, nextLayer);
        queue.push(neighbor);
      }
    }
  }

  let maxLayer = 0;
  for (const l of layerMap.values()) maxLayer = Math.max(maxLayer, l);
  for (const c of netlist.components) {
    if (c.type === 'ground') continue;
    if (!layerMap.has(c.id)) {
      layerMap.set(c.id, maxLayer + 1);
    }
  }

  // Group non-ground components by column layer
  const columns = new Map<number, NetlistComponent[]>();
  for (const c of netlist.components) {
    if (c.type === 'ground') continue;
    const layer = layerMap.get(c.id) ?? 0;
    if (!columns.has(layer)) columns.set(layer, []);
    columns.get(layer)!.push(c);
  }

  const groundNet = netlist.nets.find((n) => n.name === netlist.ground);
  const groundedComps = new Set<string>(
    (groundNet?.connections ?? []).map((conn) => conn.slice(0, conn.indexOf('.')))
  );

  const components: CircuitComponent[] = [];
  const baseX = 96;
  const colSpacing = 168;
  const rowSpacing = 120;

  let maxY = 192;
  const sortedLayers = Array.from(columns.keys()).sort((a, b) => a - b);

  for (const layer of sortedLayers) {
    const items = columns.get(layer)!;
    items.forEach((comp, rowIdx) => {
      const spec = COMPONENT_LIBRARY[comp.type];
      const isVerticalShunt =
        comp.type === 'resistor' &&
        groundedComps.has(comp.id) &&
        layer > 0;
      const schematicType = isVerticalShunt ? 'resistorVertical' : spec.schematicType;

      const x = snap(baseX + layer * colSpacing);
      const y = snap(96 + rowIdx * rowSpacing + (layer === 0 ? 48 : 0));
      maxY = Math.max(maxY, y);

      components.push({
        id: comp.id,
        type: schematicType,
        label: formatShortLabel(comp),
        position: { x, y },
        properties: buildComponentProperties(comp),
      });
    });
  }

  // Place ground components cleanly below the bottom row
  const groundComps = netlist.components.filter((c) => c.type === 'ground');
  const midX = snap(baseX + (Math.max(1, sortedLayers.length - 1) * colSpacing) / 2);
  groundComps.forEach((gComp, idx) => {
    components.push({
      id: gComp.id,
      type: 'ground',
      label: gComp.id,
      position: { x: snap(midX + idx * 96), y: snap(maxY + 144) },
      properties: {},
    });
  });

  // Build schematic component lookup for vertical-resistor pin mapping
  const placedTypeMap = new Map<string, string>();
  for (const c of components) placedTypeMap.set(c.id, c.type);

  const mapPin = (compId: string, canonicalPin: string): string => {
    const comp = compById.get(compId);
    if (!comp) return canonicalPin;
    const placedType = placedTypeMap.get(compId) || comp.type;
    return resolveSchematicPin(comp.type, placedType, canonicalPin);
  };

  // Convert each net into a spanning chain of wires connecting every pin in the net
  const connections: CircuitConnection[] = [];
  for (const net of netlist.nets) {
    const terminals = net.connections.map((conn) => {
      const dotIdx = conn.indexOf('.');
      const compId = conn.slice(0, dotIdx);
      const pin = conn.slice(dotIdx + 1);
      return { compId, pin: mapPin(compId, pin) };
    });

    if (terminals.length < 2) continue;

    // For ground net, anchor to the ground component if present (star topology looks cleanest)
    if (net.name === netlist.ground && groundComps.length > 0) {
      const gndId = groundComps[0].id;
      const gndTerm = terminals.find((t) => t.compId === gndId) || terminals[0];
      for (const term of terminals) {
        if (term.compId === gndTerm.compId && term.pin === gndTerm.pin) continue;
        connections.push({
          source: term.compId,
          sourcePin: term.pin,
          target: gndTerm.compId,
          targetPin: gndTerm.pin,
        });
      }
      continue;
    }

    for (let i = 0; i < terminals.length - 1; i++) {
      const a = terminals[i];
      const b = terminals[i + 1];
      connections.push({
        source: a.compId,
        sourcePin: a.pin,
        target: b.compId,
        targetPin: b.pin,
      });
    }
  }

  return {
    id: `circuit_${Date.now()}`,
    name: netlist.name || 'AI Generated Circuit',
    category: 'Custom',
    analysisType: netlist.analysisType || (netlist.components.some((c) => c.type === 'ac_source') ? 'ac' : 'dc'),
    description: netlist.explanation || 'Generated from validated electrical netlist.',
    formulas: netlist.formulas || [],
    explanation: netlist.explanation,
    components,
    connections,
    netlist,
    createdAt: new Date().toISOString(),
  };
}
