import type { CircuitComponent, CircuitModel } from '../../circuit/model/CircuitModel';
import { netlistToSpice } from '../spice/netlistExport';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatComponentValue(comp: CircuitComponent): { value: string; unit: string } {
  const p = comp.properties || {};
  if (p.resistance !== undefined) return { value: String(p.resistance), unit: 'ohm' };
  if (p.capacitance !== undefined) return { value: String(p.capacitance), unit: 'F' };
  if (p.inductance !== undefined) return { value: String(p.inductance), unit: 'H' };
  if (p.voltage !== undefined) return { value: String(p.voltage), unit: 'V' };
  if (p.zenerVoltage !== undefined) return { value: String(p.zenerVoltage), unit: 'V' };
  if (p.forwardVoltage !== undefined) return { value: String(p.forwardVoltage), unit: 'V' };
  if (p.beta !== undefined) return { value: String(p.beta), unit: 'beta' };
  if (p.vth !== undefined) return { value: String(p.vth), unit: 'V' };
  if (p.openLoopGain !== undefined) return { value: String(p.openLoopGain), unit: 'gain' };
  if (p.outputVoltage !== undefined) return { value: String(p.outputVoltage), unit: 'V' };
  if (p.vcc !== undefined) return { value: String(p.vcc), unit: 'V' };
  if (p.closed !== undefined) return { value: p.closed ? 'closed' : 'open', unit: 'state' };
  return { value: '', unit: '' };
}

/**
 * 1. Export SPICE netlist (.cir)
 */
export function exportSpiceNetlist(circuit: CircuitModel): string {
  if (circuit.spiceNetlist && circuit.spiceNetlist.trim().length > 0) {
    return circuit.spiceNetlist;
  }
  if (circuit.netlist) {
    return netlistToSpice(circuit.netlist);
  }

  // Fallback SPICE serialization if netlist was constructed manually in UI
  const lines: string[] = [`* ${circuit.name || 'CircuitAI Export'}`];
  for (const comp of circuit.components) {
    if (comp.type === 'ground') continue;
    const { value, unit } = formatComponentValue(comp);
    lines.push(`* ${comp.id} (${comp.type}) = ${value} ${unit}`.trim());
  }
  lines.push('.op');
  lines.push('.end');
  return lines.join('\n');
}

/**
 * 2. Export structured circuit JSON (.json)
 */
export function exportCircuitJson(circuit: CircuitModel): string {
  return JSON.stringify(
    {
      ...circuit,
      exportedAt: new Date().toISOString(),
      spiceNetlist: exportSpiceNetlist(circuit),
    },
    null,
    2
  );
}

function getPinOffset(pin: string): { dx: number; dy: number } {
  const p = pin.toLowerCase();
  if (p === 'left' || p === 'pin1' || p === 'in' || p === 'in-' || p === 'gate' || p === 'base') {
    return { dx: -36, dy: 0 };
  }
  if (p === 'right' || p === 'pin2' || p === 'out') {
    return { dx: 36, dy: 0 };
  }
  if (p === 'top' || p === 'collector' || p === 'drain' || p === 'vcc' || p === 'anode') {
    return { dx: 0, dy: -28 };
  }
  if (p === 'bottom' || p === 'emitter' || p === 'source' || p === 'gnd' || p === 'cathode') {
    return { dx: 0, dy: 28 };
  }
  if (p === 'in+') return { dx: -36, dy: 12 };
  if (p === 'in-') return { dx: -36, dy: -12 };
  return { dx: 0, dy: 0 };
}

function getCompColors(type: string): { fill: string; stroke: string; text: string } {
  if (type.includes('source') || type === 'battery') {
    return { fill: '#1e1b4b', stroke: '#818cf8', text: '#e0e7ff' };
  }
  if (type === 'ground') {
    return { fill: '#064e3b', stroke: '#34d399', text: '#d1fae5' };
  }
  if (type === 'led' || type === 'diode' || type === 'zener') {
    return { fill: '#451a03', stroke: '#fbbf24', text: '#fef3c7' };
  }
  if (['npn', 'pnp', 'nmos', 'pmos', 'opamp', 'timer555', 'regulator7805'].includes(type)) {
    return { fill: '#3b0764', stroke: '#c084fc', text: '#f3e8ff' };
  }
  return { fill: '#0f172a', stroke: '#38bdf8', text: '#e0f2fe' };
}

/**
 * 3. Export standalone vector schematic (.svg) drawn from CircuitModel coordinates and connections
 */
export function exportSchematicSvg(circuit: CircuitModel): string {
  const padding = 90;
  const xs = circuit.components.map((c) => c.position.x);
  const ys = circuit.components.map((c) => c.position.y);
  const minX = (xs.length ? Math.min(...xs) : 0) - padding;
  const maxX = (xs.length ? Math.max(...xs) : 400) + padding;
  const minY = (ys.length ? Math.min(...ys) : 0) - padding;
  const maxY = (ys.length ? Math.max(...ys) : 300) + padding;
  const width = Math.max(640, maxX - minX);
  const height = Math.max(420, maxY - minY);
  const offsetX = -minX;
  const offsetY = -minY + 24;

  const compMap = new Map(circuit.components.map((c) => [c.id, c]));
  const wiresSvg: string[] = [];

  for (const conn of circuit.connections) {
    const src = compMap.get(conn.source);
    const dst = compMap.get(conn.target);
    if (!src || !dst) continue;
    const sOff = getPinOffset(conn.sourcePin);
    const tOff = getPinOffset(conn.targetPin);
    const x1 = src.position.x + offsetX + sOff.dx;
    const y1 = src.position.y + offsetY + sOff.dy;
    const x2 = dst.position.x + offsetX + tOff.dx;
    const y2 = dst.position.y + offsetY + tOff.dy;
    const midX = Math.round((x1 + x2) / 2);

    wiresSvg.push(
      `<polyline points="${x1},${y1} ${midX},${y1} ${midX},${y2} ${x2},${y2}" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linejoin="round" opacity="0.9" />`,
      `<circle cx="${x1}" cy="${y1}" r="3.2" fill="#38bdf8" />`,
      `<circle cx="${x2}" cy="${y2}" r="3.2" fill="#38bdf8" />`
    );
  }

  const compsSvg: string[] = [];
  for (const comp of circuit.components) {
    const cx = comp.position.x + offsetX;
    const cy = comp.position.y + offsetY;
    const colors = getCompColors(comp.type);
    const title = escapeXml(comp.label || comp.id);
    const sub = escapeXml(comp.type.toUpperCase());

    if (comp.type === 'ground') {
      compsSvg.push(
        `<g transform="translate(${cx},${cy})">` +
          `<line x1="0" y1="-22" x2="0" y2="0" stroke="${colors.stroke}" stroke-width="2.2" />` +
          `<line x1="-18" y1="0" x2="18" y2="0" stroke="${colors.stroke}" stroke-width="2.5" />` +
          `<line x1="-11" y1="7" x2="11" y2="7" stroke="${colors.stroke}" stroke-width="2.2" />` +
          `<line x1="-5" y1="14" x2="5" y2="14" stroke="${colors.stroke}" stroke-width="2" />` +
          `<text x="0" y="30" text-anchor="middle" fill="${colors.text}" font-family="ui-monospace, monospace" font-size="11" font-weight="600">${escapeXml(comp.id)}</text>` +
          `</g>`
      );
      continue;
    }

    compsSvg.push(
      `<g transform="translate(${cx},${cy})">` +
        `<rect x="-36" y="-22" width="72" height="44" rx="8" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="2" />` +
        `<text x="0" y="-3" text-anchor="middle" fill="${colors.text}" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="700">${title}</text>` +
        `<text x="0" y="13" text-anchor="middle" fill="${colors.stroke}" font-family="ui-monospace, monospace" font-size="9">${sub}</text>` +
        `</g>`
    );
  }

  const headerTitle = escapeXml(circuit.name || 'CircuitAI Schematic');
  const analysisTag = escapeXml((circuit.analysisType || 'dc').toUpperCase());

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + 30}" viewBox="0 0 ${width} ${height + 30}">`,
    `  <rect width="100%" height="100%" fill="#020617" />`,
    `  <text x="20" y="26" fill="#f8fafc" font-family="Inter, system-ui, sans-serif" font-size="15" font-weight="700">${headerTitle}</text>`,
    `  <text x="20" y="44" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="11">Analysis: ${analysisTag} | Components: ${circuit.components.length} | Connections: ${circuit.connections.length}</text>`,
    `  <g id="wires">${wiresSvg.join('')}</g>`,
    `  <g id="components">${compsSvg.join('')}</g>`,
    `</svg>`,
  ].join('\n');
}

/**
 * 4. Export simulation operating points, net voltages, and waveform samples as CSV
 */
export function exportSimulationCsv(
  circuit: CircuitModel,
  sim: Record<string, any> | null | undefined
): string {
  const rows: string[] = [];
  rows.push(['Section', 'Name', 'Metric', 'Value', 'Unit'].map(escapeCsvCell).join(','));

  if (!sim || sim.status !== 'Success') {
    rows.push(['Summary', circuit.name || circuit.id, 'Status', sim?.error || 'Not simulated', 'text'].map(escapeCsvCell).join(','));
    return rows.join('\n');
  }

  rows.push(['Summary', 'Vin', 'Voltage', Number(sim.vin ?? 0).toFixed(4), 'V'].map(escapeCsvCell).join(','));
  rows.push(['Summary', 'Vout', 'Voltage', Number(sim.vout ?? 0).toFixed(4), 'V'].map(escapeCsvCell).join(','));
  rows.push(['Summary', 'TotalCurrent', 'Current', Number(sim.totalCurrentMa ?? 0).toFixed(4), 'mA'].map(escapeCsvCell).join(','));
  rows.push(['Summary', 'TotalPower', 'Power', Number(sim.totalPowerMw ?? 0).toFixed(4), 'mW'].map(escapeCsvCell).join(','));

  if (sim.netVoltages && typeof sim.netVoltages === 'object') {
    for (const [netName, voltage] of Object.entries(sim.netVoltages)) {
      rows.push(['NetVoltage', netName, 'DC Voltage', Number(voltage).toFixed(4), 'V'].map(escapeCsvCell).join(','));
    }
  } else if (sim.nodes && typeof sim.nodes === 'object') {
    for (const [nodeName, voltage] of Object.entries(sim.nodes)) {
      rows.push(['NodeVoltage', nodeName, 'Voltage', Number(voltage).toFixed(4), 'V'].map(escapeCsvCell).join(','));
    }
  }

  if (sim.components && typeof sim.components === 'object') {
    for (const comp of circuit.components) {
      const cMetrics = sim.components[comp.id];
      if (!cMetrics) continue;
      rows.push(
        ['Component', comp.id, 'VoltageDrop', Number(cMetrics.voltageDrop ?? 0).toFixed(4), 'V']
          .map(escapeCsvCell)
          .join(',')
      );
      rows.push(
        ['Component', comp.id, 'Current', (Number(cMetrics.current ?? 0) * 1000).toFixed(4), 'mA']
          .map(escapeCsvCell)
          .join(',')
      );
      rows.push(
        ['Component', comp.id, 'Power', (Number(cMetrics.power ?? 0) * 1000).toFixed(4), 'mW']
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  if (sim.waveforms && Array.isArray(sim.waveforms.labels)) {
    const labels: string[] = sim.waveforms.labels;
    const vinData: number[] = Array.isArray(sim.waveforms.vinData) ? sim.waveforms.vinData : [];
    const voutData: number[] = Array.isArray(sim.waveforms.voutData) ? sim.waveforms.voutData : [];
    for (let i = 0; i < labels.length; i++) {
      rows.push(
        ['Waveform', labels[i], 'Vin / Vout', `${vinData[i] ?? ''} / ${voutData[i] ?? ''}`, 'V']
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  return rows.join('\n');
}

/**
 * 6. Export Bill of Materials (BOM) grouped by component type + value
 */
export function exportBomCsv(circuit: CircuitModel): string {
  const rows: string[] = [];
  rows.push(['Item', 'Type', 'Value', 'Unit', 'Qty', 'Designators', 'Notes'].map(escapeCsvCell).join(','));

  const netlistMap = new Map(circuit.netlist?.components.map((c) => [c.id, c]) || []);
  const groups = new Map<
    string,
    { type: string; value: string; unit: string; ids: string[] }
  >();

  for (const comp of circuit.components) {
    if (comp.type === 'ground') continue;
    const netComp = netlistMap.get(comp.id);
    const formatted = netComp
      ? { value: netComp.value, unit: netComp.unit }
      : formatComponentValue(comp);
    const typeName = netComp ? netComp.type : comp.type;
    const key = `${typeName}::${formatted.value}::${formatted.unit}`;
    const existing = groups.get(key);
    if (existing) {
      existing.ids.push(comp.id);
    } else {
      groups.set(key, {
        type: typeName,
        value: formatted.value,
        unit: formatted.unit,
        ids: [comp.id],
      });
    }
  }

  let idx = 1;
  for (const g of groups.values()) {
    rows.push(
      [
        idx++,
        g.type,
        g.value || '-',
        g.unit || '-',
        g.ids.length,
        g.ids.join(' '),
        `${circuit.name || 'Circuit'} BOM`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return rows.join('\n');
}
