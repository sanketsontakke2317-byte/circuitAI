import ELK from 'elkjs/lib/elk.bundled.js';
import type { CircuitComponent, CircuitConnection, CircuitModel } from '../model/CircuitModel';
import { COMPONENT_LIBRARY, parseValueToSI, resolveSchematicPin } from '../schema/componentLibrary';
import type { CircuitNetlist, NetlistComponent } from '../schema/circuitSchema';

const elk = new ELK();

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
    case 'and_gate':
    case 'or_gate':
    case 'not_gate':
    case 'nand_gate':
    case 'nor_gate':
    case 'xor_gate':
      return { vcc: si ?? 5 };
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

function getPortOffset(
  side: 'left' | 'right' | 'top' | 'bottom',
  ratio: number,
  width: number,
  height: number
): { x: number; y: number } {
  switch (side) {
    case 'left':
      return { x: 0, y: Math.round(height * ratio) };
    case 'right':
      return { x: width, y: Math.round(height * ratio) };
    case 'top':
      return { x: Math.round(width * ratio), y: 0 };
    case 'bottom':
      return { x: Math.round(width * ratio), y: height };
  }
}

/**
 * ELK.js orthogonal schematic layout with fixed IC/component pin ports,
 * left-to-right signal flow, supply at top, and local ground symbols
 * instead of long crossing return wires.
 */
export async function layoutNetlistWithElk(netlist: CircuitNetlist): Promise<CircuitModel> {
  const compById = new Map<string, NetlistComponent>();
  for (const c of netlist.components) compById.set(c.id, c);

  const nonGroundComps = netlist.components.filter((c) => c.type !== 'ground');
  const elkNodes = nonGroundComps.map((comp) => {
    const spec = COMPONENT_LIBRARY[comp.type];
    const { width, height } = spec.dimensions;
    const isSource = comp.type === 'battery' || comp.type === 'dc_source' || comp.type === 'ac_source';
    const ports = spec.pinSpecs.map((pin) => {
      const pos = getPortOffset(pin.side, pin.offsetRatio, width, height);
      return {
        id: `${comp.id}:${pin.handleId}`,
        x: pos.x,
        y: pos.y,
        width: 1,
        height: 1,
        layoutOptions: {
          'elk.port.side': pin.side.toUpperCase(),
        },
      };
    });

    return {
      id: comp.id,
      width,
      height,
      ports,
      layoutOptions: {
        'elk.portConstraints': 'FIXED_POS',
        ...(isSource ? { 'elk.partitioning.partition': '0' } : {}),
      },
    };
  });

  const elkEdges: Array<{
    id: string;
    sources: string[];
    targets: string[];
    _meta: { source: string; sourcePin: string; target: string; targetPin: string; netName: string };
  }> = [];

  let edgeSeq = 0;
  for (const net of netlist.nets) {
    if (net.name === netlist.ground) continue;
    const terminals = net.connections.map((conn) => {
      const dotIdx = conn.indexOf('.');
      const compId = conn.slice(0, dotIdx);
      const canonicalPin = conn.slice(dotIdx + 1);
      const comp = compById.get(compId);
      const handleId = comp ? COMPONENT_LIBRARY[comp.type]?.schematicPinMap[canonicalPin] ?? canonicalPin : canonicalPin;
      return { compId, handleId };
    });

    if (terminals.length < 2) continue;
    const anchor = terminals[0];
    for (let i = 1; i < terminals.length; i++) {
      const target = terminals[i];
      elkEdges.push({
        id: `e_${edgeSeq++}`,
        sources: [`${anchor.compId}:${anchor.handleId}`],
        targets: [`${target.compId}:${target.handleId}`],
        _meta: {
          source: anchor.compId,
          sourcePin: anchor.handleId,
          target: target.compId,
          targetPin: target.handleId,
          netName: net.name,
        },
      });
    }
  }

  const layoutGraph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.partitioning.activate': 'true',
      'elk.layered.spacing.nodeNodeBetweenLayers': '96',
      'elk.spacing.nodeNode': '64',
      'elk.spacing.edgeNode': '28',
      'elk.spacing.edgeEdge': '18',
      'elk.layered.thoroughness': '10',
    },
    children: elkNodes,
    edges: elkEdges.map(({ id, sources, targets }) => ({ id, sources, targets })),
  };

  const laidOut = await elk.layout(layoutGraph);
  const posById = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const child of laidOut.children || []) {
    posById.set(child.id, {
      x: snap((child.x ?? 0) + 60),
      y: snap((child.y ?? 0) + 60),
      width: child.width ?? 80,
      height: child.height ?? 60,
    });
  }

  const components: CircuitComponent[] = nonGroundComps.map((comp) => {
    const spec = COMPONENT_LIBRARY[comp.type];
    const p = posById.get(comp.id) ?? { x: 120, y: 120, width: spec.dimensions.width, height: spec.dimensions.height };
    return {
      id: comp.id,
      type: spec.schematicType,
      label: formatShortLabel(comp),
      position: { x: p.x, y: p.y },
      properties: buildComponentProperties(comp),
    };
  });

  const connections: CircuitConnection[] = [];
  const laidEdges = (laidOut.edges || []) as Array<{
    sections?: Array<{
      startPoint: { x: number; y: number };
      bendPoints?: Array<{ x: number; y: number }>;
      endPoint: { x: number; y: number };
    }>;
    junctionPoints?: Array<{ x: number; y: number }>;
  }>;
  elkEdges.forEach((edgeSpec, idx) => {
    const laidEdge = laidEdges[idx];
    const section = laidEdge?.sections?.[0];
    const routedPoints = section
      ? [
          { x: section.startPoint.x + 60, y: section.startPoint.y + 60 },
          ...(section.bendPoints || []).map((bp) => ({ x: bp.x + 60, y: bp.y + 60 })),
          { x: section.endPoint.x + 60, y: section.endPoint.y + 60 },
        ]
      : undefined;
    const junctionPoints = (laidEdge?.junctionPoints || []).map((jp) => ({ x: jp.x + 60, y: jp.y + 60 }));
    connections.push({
      ...edgeSpec._meta,
      routedPoints,
      junctionPoints,
    });
  });

  // Add local ground symbols directly beneath each grounded component pin (no long crossing return wires)
  const groundNet = netlist.nets.find((n) => n.name === netlist.ground);
  if (groundNet) {
    let gIdx = 1;
    for (const conn of groundNet.connections) {
      const dotIdx = conn.indexOf('.');
      const compId = conn.slice(0, dotIdx);
      const canonicalPin = conn.slice(dotIdx + 1);
      const comp = compById.get(compId);
      if (!comp || comp.type === 'ground') continue;

      const spec = COMPONENT_LIBRARY[comp.type];
      const handleId = spec.schematicPinMap[canonicalPin] ?? canonicalPin;
      const pinSpec = spec.pinSpecs.find((p) => p.name === canonicalPin);
      const compBox = posById.get(compId) ?? { x: 120, y: 120, width: spec.dimensions.width, height: spec.dimensions.height };
      const portOff = pinSpec
        ? getPortOffset(pinSpec.side, pinSpec.offsetRatio, compBox.width, compBox.height)
        : { x: Math.round(compBox.width / 2), y: compBox.height };

      const gndId = `GND_${gIdx++}`;
      const gx = snap(compBox.x + portOff.x - 22);
      const gy = snap(compBox.y + compBox.height + 44);
      components.push({
        id: gndId,
        type: 'ground',
        label: 'GND',
        position: { x: gx, y: gy },
        properties: {},
      });
      connections.push({
        source: compId,
        sourcePin: handleId,
        target: gndId,
        targetPin: 'top',
        netName: netlist.ground,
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
