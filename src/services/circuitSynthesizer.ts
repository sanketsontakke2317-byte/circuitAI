import type { CircuitComponent, CircuitConnection, CircuitModel } from '../circuit/model/CircuitModel';
import { CIRCUIT_TEMPLATES } from '../database/circuitTemplates';
import { comp, wire } from '../database/templateHelpers';
import type { CircuitTemplate } from '../database/types';

interface ExtractedParams {
  voltages: number[];
  targetOutputVoltage?: number;
  resistances: number[];
  capacitances: number[];
  inductances: number[];
  frequencies: number[];
  gain?: number;
  ledColor?: string;
}

const SYNONYM_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\blpf\b/g, 'low pass filter'],
  [/\bhpf\b/g, 'high pass filter'],
  [/\bbpf\b/g, 'band pass filter'],
  [/\bhwr\b/g, 'half wave rectifier'],
  [/\bfwr\b/g, 'full wave rectifier'],
  [/\bop[-\s]?amp\b/g, 'opamp'],
  [/\bpot\b/g, 'potentiometer'],
  [/\bcap\b/g, 'capacitor'],
  [/\bres\b/g, 'resistor'],
  [/\bmux\b/g, 'multiplexer'],
  [/\btia\b/g, 'transimpedance amplifier'],
  [/\bbjt\b/g, 'transistor'],
  [/\bfet\b/g, 'mosfet'],
  [/\bpotential divider\b/g, 'voltage divider'],
  [/\bvoltage regulator\b/g, 'regulator'],
  [/\bvreg\b/g, 'regulator'],
  [/\bblinking led\b/g, 'led blinker'],
  [/\bflashing led\b/g, 'led blinker'],
  [/\bled flasher\b/g, 'led blinker'],
  [/\binverter gate\b/g, 'not gate'],
  [/\bdiff amp\b/g, 'differential amplifier'],
  [/\bone shot\b/g, 'monostable'],
  [/\bpower supply\b/g, 'regulator bridge rectifier'],
  [/\bac to dc\b/g, 'rectifier'],
];

function normalizeText(raw: string): string {
  let text = raw
    .toLowerCase()
    .replace(/μ/g, 'u')
    .replace(/ω/g, 'ohm')
    .replace(/[^\w\s.+/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of SYNONYM_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function fuzzyTokenMatch(token: string, targetTokens: string[]): number {
  if (targetTokens.includes(token)) return 1.0;
  let best = 0;
  for (const t of targetTokens) {
    if (t.includes(token) || token.includes(t)) {
      best = Math.max(best, 0.85);
    } else if (token.length >= 4 && t.length >= 4) {
      const dist = levenshtein(token, t);
      const maxLen = Math.max(token.length, t.length);
      const sim = 1 - dist / maxLen;
      if (sim >= 0.72) {
        best = Math.max(best, sim * 0.8);
      }
    }
  }
  return best;
}

export function extractPromptParameters(prompt: string): ExtractedParams {
  const lower = prompt.toLowerCase().replace(/μ/g, 'u').replace(/ω/g, 'ohm');
  const params: ExtractedParams = {
    voltages: [],
    resistances: [],
    capacitances: [],
    inductances: [],
    frequencies: [],
  };

  // Detect target output voltage (e.g. "giving 5V output", "output 3.3V", "to 5V")
  const outMatch = lower.match(/(?:giving|output|vout|to|=)\s*(\d+(?:\.\d+)?)\s*v(?:olts?)?\b/);
  if (outMatch) {
    params.targetOutputVoltage = parseFloat(outMatch[1]);
  }

  // Voltages
  const vRegex = /(\d+(?:\.\d+)?)\s*(?:v|volt|volts)\b/g;
  let m: RegExpExecArray | null;
  while ((m = vRegex.exec(lower)) !== null) {
    const val = parseFloat(m[1]);
    if (!Number.isNaN(val)) params.voltages.push(val);
  }

  // Resistances (e.g. 4.7k, 4.7kohm, 220 ohm, 1Mohm)
  const rRegex = /(\d+(?:\.\d+)?)\s*(k|m|meg)?\s*(?:ohm|ohms|r\b)/g;
  while ((m = rRegex.exec(lower)) !== null) {
    const base = parseFloat(m[1]);
    const mult = m[2] === 'k' ? 1000 : m[2] === 'm' || m[2] === 'meg' ? 1e6 : 1;
    params.resistances.push(base * mult);
  }
  // Also catch standalone "4.7k" or "10k" without "ohm"
  const kOnlyRegex = /(\d+(?:\.\d+)?)\s*k\b(?!hz)/g;
  while ((m = kOnlyRegex.exec(lower)) !== null) {
    const val = parseFloat(m[1]) * 1000;
    if (!params.resistances.includes(val)) params.resistances.push(val);
  }

  // Capacitances
  const cRegex = /(\d+(?:\.\d+)?)\s*(p|n|u|m)?\s*f\b/g;
  while ((m = cRegex.exec(lower)) !== null) {
    const base = parseFloat(m[1]);
    const unit = m[2];
    const mult = unit === 'p' ? 1e-12 : unit === 'n' ? 1e-9 : unit === 'u' ? 1e-6 : unit === 'm' ? 1e-3 : 1;
    params.capacitances.push(base * mult);
  }

  // Inductances
  const lRegex = /(\d+(?:\.\d+)?)\s*(u|m)?\s*h\b/g;
  while ((m = lRegex.exec(lower)) !== null) {
    const base = parseFloat(m[1]);
    const mult = m[2] === 'u' ? 1e-6 : m[2] === 'm' ? 1e-3 : 1;
    params.inductances.push(base * mult);
  }

  // Frequencies
  const fRegex = /(\d+(?:\.\d+)?)\s*(k|m)?\s*hz\b/g;
  while ((m = fRegex.exec(lower)) !== null) {
    const base = parseFloat(m[1]);
    const mult = m[2] === 'k' ? 1000 : m[2] === 'm' ? 1e6 : 1;
    params.frequencies.push(base * mult);
  }

  // Gain
  const gMatch = lower.match(/gain\s*(?:of|=|:)?\s*(-?\d+(?:\.\d+)?)/);
  if (gMatch) {
    params.gain = Math.abs(parseFloat(gMatch[1]));
  }

  if (lower.includes('green')) params.ledColor = 'Green';
  else if (lower.includes('blue')) params.ledColor = 'Blue';
  else if (lower.includes('yellow')) params.ledColor = 'Yellow';
  else if (lower.includes('white')) params.ledColor = 'White';

  return params;
}

function stripParameterWords(normalized: string): string {
  return normalized
    .replace(/\b(?:create|build|make|design|generate|draw|show|simulate|a|an|the|circuit|with|using|and|for|of|giving|output|source|battery|power|supply)\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:v|volt|volts|k|m|meg|ohm|ohms|uf|nf|pf|f|mh|uh|h|hz|khz|mhz)?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findBestTemplateMatch(prompt: string): { template: CircuitTemplate; score: number } | null {
  const normPrompt = normalizeText(prompt);
  const strippedPrompt = stripParameterWords(normPrompt);
  const queryTokens = (strippedPrompt || normPrompt).split(' ').filter((t) => t.length > 0);

  if (queryTokens.length === 0) return null;

  let bestTemplate: CircuitTemplate | null = null;
  let bestScore = 0;

  for (const tpl of CIRCUIT_TEMPLATES) {
    const normName = normalizeText(tpl.name);
    const normAliases = tpl.aliases.map(normalizeText);
    const normTags = tpl.tags.map(normalizeText);

    // 1. Exact full match against name or aliases
    if (normName === normPrompt || normName === strippedPrompt || normAliases.includes(normPrompt) || normAliases.includes(strippedPrompt)) {
      return { template: tpl, score: 100 };
    }

    let score = 0;

    // 2. Substring match on aliases & name
    for (const alias of [normName, ...normAliases]) {
      if (strippedPrompt.length >= 3 && (normPrompt.includes(alias) || alias.includes(strippedPrompt))) {
        score = Math.max(score, 85 - Math.abs(alias.length - strippedPrompt.length) * 0.2);
      }
    }

    // 3. Token-by-token fuzzy matching
    const targetWords = Array.from(
      new Set([
        ...normName.split(' '),
        ...normAliases.flatMap((a) => a.split(' ')),
        ...normTags,
      ])
    ).filter((w) => w.length > 1);

    let matchedSum = 0;
    for (const qt of queryTokens) {
      matchedSum += fuzzyTokenMatch(qt, targetWords);
    }
    const tokenCoverage = matchedSum / queryTokens.length;
    const nameTokens = normName.split(' ').filter((w) => w.length > 1);
    const nameCoverage =
      nameTokens.length > 0
        ? nameTokens.filter((nt) => fuzzyTokenMatch(nt, queryTokens) > 0.7).length / nameTokens.length
        : 0;

    const tokenScore = tokenCoverage * 60 + nameCoverage * 25;
    score = Math.max(score, tokenScore);

    if (score > bestScore) {
      bestScore = score;
      bestTemplate = tpl;
    }
  }

  if (bestTemplate && bestScore >= 42) {
    return { template: bestTemplate, score: bestScore };
  }
  return null;
}

function formatRLabel(r: number): string {
  if (r >= 1e6) return `${(r / 1e6).toFixed(1)}MΩ`;
  if (r >= 1e3) return `${+(r / 1000).toFixed(2)}kΩ`;
  return `${+r.toFixed(1)}Ω`;
}

function formatCLabel(c: number): string {
  if (c >= 1e-6) return `${+(c * 1e6).toFixed(2)}μF`;
  if (c >= 1e-9) return `${+(c * 1e9).toFixed(2)}nF`;
  return `${+(c * 1e12).toFixed(1)}pF`;
}

function applyExtractedParameters(
  model: CircuitModel,
  params: ExtractedParams
): CircuitModel {
  const components = model.components.map((c) => ({
    ...c,
    properties: { ...c.properties },
  }));

  // Apply input voltages (excluding targetOutputVoltage if both are present)
  const sources = components.filter((c) =>
    ['dcSource', 'battery', 'acSource', 'pulseSource'].includes(c.type)
  );
  const inputVoltages =
    params.targetOutputVoltage !== undefined && params.voltages.length > 1
      ? params.voltages.filter((v, idx) => !(v === params.targetOutputVoltage && idx === params.voltages.length - 1))
      : params.voltages;

  if (sources.length > 0 && inputVoltages.length > 0) {
    sources.forEach((src, i) => {
      const v = inputVoltages[Math.min(i, inputVoltages.length - 1)];
      src.properties.voltage = v;
      src.label = `${src.label?.split('(')[0].trim() || 'Vin'} (${v}V)`;
    });
  }

  // Apply explicit resistor values
  const resistors = components.filter((c) => c.type.includes('resistor'));
  if (resistors.length > 0 && params.resistances.length > 0) {
    params.resistances.forEach((rVal, i) => {
      if (resistors[i]) {
        resistors[i].properties.resistance = rVal;
        resistors[i].label = `R${i + 1} (${formatRLabel(rVal)})`;
      }
    });
  }

  // If voltage divider and user asked for "12V giving 5V output" without specifying R2
  if (
    model.templateId === 'basic-voltage-divider' &&
    params.targetOutputVoltage !== undefined &&
    resistors.length >= 2 &&
    params.resistances.length < 2
  ) {
    const vin = Number(sources[0]?.properties.voltage || 12);
    const voutTarget = params.targetOutputVoltage;
    if (vin > voutTarget && voutTarget > 0) {
      const r1 = Number(resistors[0].properties.resistance) || 10000;
      const r2Calc = Math.round((r1 * voutTarget) / (vin - voutTarget));
      resistors[1].properties.resistance = r2Calc;
      resistors[1].label = `R2 (${formatRLabel(r2Calc)})`;
    }
  }

  // If op-amp gain specified (e.g. "inverting amplifier gain 10")
  if (params.gain && params.gain > 0 && model.templateId?.includes('opamp')) {
    const rin = resistors[0];
    const rf = resistors.find((r) => r.label?.toLowerCase().includes('rf')) || resistors[1];
    if (rin && rf) {
      const rinVal = Number(rin.properties.resistance) || 1000;
      const isNonInv = model.templateId.includes('noninverting');
      const rfVal = isNonInv ? Math.max(100, (params.gain - 1) * rinVal) : params.gain * rinVal;
      rf.properties.resistance = rfVal;
      rf.label = `Rf (${formatRLabel(rfVal)})`;
    }
  }

  // Apply capacitance overrides
  const caps = components.filter((c) => c.type.includes('capacitor'));
  if (caps.length > 0 && params.capacitances.length > 0) {
    params.capacitances.forEach((cVal, i) => {
      if (caps[i]) {
        caps[i].properties.capacitance = cVal;
        caps[i].label = `C${i + 1} (${formatCLabel(cVal)})`;
      }
    });
  }

  // Apply inductance overrides
  const inds = components.filter((c) => c.type === 'inductor');
  if (inds.length > 0 && params.inductances.length > 0) {
    params.inductances.forEach((lVal, i) => {
      if (inds[i]) {
        inds[i].properties.inductance = lVal;
        inds[i].label = `L${i + 1} (${lVal >= 1e-3 ? `${(lVal * 1000).toFixed(1)}mH` : `${(lVal * 1e6).toFixed(0)}μH`})`;
      }
    });
  }

  // Apply frequency overrides
  const acSources = components.filter((c) => c.type === 'acSource' || c.type === 'pulseSource');
  if (acSources.length > 0 && params.frequencies.length > 0) {
    acSources[0].properties.frequency = params.frequencies[0];
  }

  // Apply LED color
  if (params.ledColor) {
    const vfMap: Record<string, number> = { Red: 2.0, Green: 2.2, Yellow: 2.1, Blue: 3.2, White: 3.3 };
    components
      .filter((c) => c.type === 'led')
      .forEach((led) => {
        led.properties.color = params.ledColor;
        led.properties.forwardVoltage = vfMap[params.ledColor!] || 2.0;
        led.label = `LED (${params.ledColor})`;
      });
  }

  return {
    ...model,
    components,
  };
}

export function instantiateTemplate(template: CircuitTemplate, params: ExtractedParams): CircuitModel {
  const baseModel: CircuitModel = {
    id: `circuit_${Date.now()}`,
    name: template.name,
    category: template.category,
    description: template.description,
    analysisType: template.analysisType,
    formulas: [...template.formulas],
    explanation: template.explanation,
    sourceReference: template.sourceReference,
    templateId: template.id,
    components: template.components.map((c) => ({
      ...c,
      position: { ...c.position },
      properties: { ...c.properties },
    })),
    connections: template.connections.map((conn) => ({ ...conn })),
    createdAt: new Date().toISOString(),
  };

  return applyExtractedParameters(baseModel, params);
}

/**
 * Rule-based procedural circuit synthesizer (Requirement 7):
 * When a prompt doesn't match a predefined template, infer required components,
 * power rails, load devices, and electrical wiring rules to produce a valid,
 * ground-referenced, simulatable schematic instead of failing.
 */
export function synthesizeCircuitFromPrompt(prompt: string): CircuitModel {
  const lower = normalizeText(prompt);
  const params = extractPromptParameters(prompt);
  const vin = params.voltages[0] ?? 9;
  const rDefault = params.resistances[0] ?? 1000;
  const cDefault = params.capacitances[0] ?? 1e-5;
  const lDefault = params.inductances[0] ?? 0.01;

  const components: CircuitComponent[] = [];
  const connections: CircuitConnection[] = [];

  const isAc = lower.includes('ac') || lower.includes('sine') || lower.includes('rectifier') || lower.includes('transformer');
  const isBattery = lower.includes('battery');
  const isParallel = lower.includes('parallel');
  const hasSwitch = lower.includes('switch') || lower.includes('button');
  const hasLed = lower.includes('led') || lower.includes('light');
  const hasDiode = lower.includes('diode');
  const hasZener = lower.includes('zener');
  const hasCap = lower.includes('capacitor');
  const hasInd = lower.includes('inductor') || lower.includes('coil');
  const hasBuzzer = lower.includes('buzzer') || lower.includes('alarm') || lower.includes('siren') || lower.includes('tone');
  const hasMotor = lower.includes('motor') || lower.includes('fan');
  const hasLamp = lower.includes('lamp') || lower.includes('bulb');
  const hasPot = lower.includes('potentiometer') || lower.includes('dimmer');
  const hasTransistor = lower.includes('transistor') || lower.includes('npn') || lower.includes('mosfet');
  const hasOpamp = lower.includes('opamp') || lower.includes('amplifier');

  // Detect resistor count if requested (e.g., "3 resistors", "4 resistors")
  const countMatch = lower.match(/(\d+)\s+resistors?/);
  const resistorCount = countMatch ? Math.min(6, Math.max(1, parseInt(countMatch[1], 10))) : 0;

  const srcType = isAc ? 'acSource' : isBattery ? 'battery' : 'dcSource';
  components.push(
    comp('v1', srcType, 96, 168, `${isBattery ? 'BT1' : isAc ? 'VAC' : 'Vin'} (${vin}V)`, {
      voltage: vin,
      frequency: params.frequencies[0] ?? 50,
    })
  );
  components.push(comp('gnd', 'ground', 264, 312, 'GND'));
  connections.push(wire('v1', 'bottom', 'gnd', 'top'));

  let curX = 216;
  let lastId = 'v1';
  let lastPin = 'top';

  if (hasSwitch) {
    const swType = lower.includes('button') ? 'pushButton' : 'switchSpst';
    components.push(comp('sw1', swType, curX, 96, 'SW1', { closed: true }));
    connections.push(wire(lastId, lastPin, 'sw1', 'left'));
    lastId = 'sw1';
    lastPin = 'right';
    curX += 144;
  }

  if (hasOpamp) {
    components.push(comp('r_in', 'resistor', curX, 168, `Rin (${formatRLabel(rDefault)})`, { resistance: rDefault }));
    connections.push(wire(lastId, lastPin, 'r_in', 'left'));
    const rfVal = (params.gain ?? 2) * rDefault;
    components.push(comp('rf', 'resistor', curX + 144, 72, `Rf (${formatRLabel(rfVal)})`, { resistance: rfVal }));
    components.push(comp('u1', 'opamp', curX + 144, 168, 'U1 (LM358)', { openLoopGain: 100000, railHigh: 15, railLow: -15 }));
    components.push(comp('r_load', 'resistorVertical', curX + 312, 216, 'R_load (10kΩ)', { resistance: 10000 }));
    connections.push(wire('r_in', 'right', 'u1', 'inv'));
    connections.push(wire('u1', 'inv', 'rf', 'left'));
    connections.push(wire('rf', 'right', 'u1', 'out'));
    connections.push(wire('u1', 'nonInv', 'gnd', 'top'));
    connections.push(wire('u1', 'out', 'r_load', 'top'));
    connections.push(wire('r_load', 'bottom', 'gnd', 'top'));

    return {
      id: `circuit_${Date.now()}`,
      name: `Synthesized: ${prompt.trim().slice(0, 48)}`,
      category: 'Custom',
      analysisType: isAc ? 'ac' : 'dc',
      description: `Rule-synthesized op-amp stage built from prompt "${prompt}".`,
      formulas: [`Av = -Rf / Rin = -${(rfVal / rDefault).toFixed(2)}`, `Vout = -Vin × (Rf / Rin)`],
      explanation: `No exact preset matched "${prompt}", so CircuitAI synthesized a closed-loop op-amp amplifier with Rin = ${formatRLabel(rDefault)} and Rf = ${formatRLabel(rfVal)}.`,
      components,
      connections,
    };
  }

  if (hasTransistor) {
    const useMosfet = lower.includes('mosfet');
    const rbVal = params.resistances[0] ?? 10000;
    const rcVal = params.resistances[1] ?? 470;
    components.push(comp('rb', 'resistor', curX, 192, `Rb (${formatRLabel(rbVal)})`, { resistance: rbVal }));
    connections.push(wire(lastId, lastPin, 'rb', 'left'));

    if (useMosfet) {
      components.push(comp('q1', 'nmos', curX + 144, 192, 'M1 (IRF540)', { vth: 2.0, rdsOn: 0.05 }));
      connections.push(wire('rb', 'right', 'q1', 'gate'));
      connections.push(wire('q1', 'source', 'gnd', 'top'));
    } else {
      components.push(comp('q1', 'npn', curX + 144, 192, 'Q1 (2N2222)', { beta: 150, vbe: 0.7 }));
      connections.push(wire('rb', 'right', 'q1', 'base'));
      connections.push(wire('q1', 'emitter', 'gnd', 'top'));
    }

    const loadId = hasLed ? 'd_load' : hasMotor ? 'm_load' : hasBuzzer ? 'bz_load' : 'r_load';
    if (hasLed) {
      components.push(comp('r_lim', 'resistor', curX + 48, 72, `R_lim (${formatRLabel(rcVal)})`, { resistance: rcVal }));
      components.push(comp(loadId, 'led', curX + 168, 72, `LED (${params.ledColor || 'Red'})`, { forwardVoltage: 2.0 }));
      connections.push(wire('v1', 'top', 'r_lim', 'left'));
      connections.push(wire('r_lim', 'right', loadId, 'left'));
      connections.push(wire(loadId, 'right', 'q1', useMosfet ? 'drain' : 'collector'));
    } else {
      const loadType = hasMotor ? 'motor' : hasBuzzer ? 'buzzer' : 'resistorVertical';
      components.push(comp(loadId, loadType, curX + 144, 96, hasMotor ? 'Motor' : hasBuzzer ? 'Buzzer' : `R_load (${formatRLabel(rcVal)})`, { resistance: rcVal }));
      connections.push(wire('v1', 'top', loadId, loadType === 'resistorVertical' ? 'top' : 'left'));
      connections.push(wire(loadId, loadType === 'resistorVertical' ? 'bottom' : 'right', 'q1', useMosfet ? 'drain' : 'collector'));
    }

    return {
      id: `circuit_${Date.now()}`,
      name: `Synthesized: ${prompt.trim().slice(0, 48)}`,
      category: 'Custom',
      analysisType: 'dc',
      description: `Rule-synthesized transistor driver built from "${prompt}".`,
      formulas: [`I_load ≈ (${vin}V) / ${formatRLabel(rcVal)}`],
      explanation: `Synthesized a low-side ${useMosfet ? 'MOSFET' : 'NPN BJT'} switch circuit driving the requested load safely to ground.`,
      components,
      connections,
    };
  }

  // Parallel resistors branch builder
  if (isParallel && (resistorCount >= 2 || params.resistances.length >= 2)) {
    const count = Math.max(2, resistorCount || params.resistances.length);
    for (let i = 0; i < count; i++) {
      const rVal = params.resistances[i] ?? rDefault;
      const id = `r${i + 1}`;
      components.push(comp(id, 'resistorVertical', curX + i * 120, 168, `R${i + 1} (${formatRLabel(rVal)})`, { resistance: rVal }));
      connections.push(wire(lastId, lastPin, id, 'top'));
      connections.push(wire(id, 'bottom', 'gnd', 'top'));
    }
    return {
      id: `circuit_${Date.now()}`,
      name: `Synthesized Parallel Network (${count} Branches)`,
      category: 'Custom',
      analysisType: 'dc',
      description: `Synthesized parallel circuit with ${count} branches at ${vin}V.`,
      formulas: ['1/R_eq = 1/R1 + 1/R2 + ...', 'I_total = I1 + I2 + ...'],
      explanation: `Constructed a ${count}-branch parallel network across a ${vin}V source with every branch referenced to ground.`,
      components,
      connections,
    };
  }

  // Series / modular chain builder from recognized components
  const chainItems: Array<{ id: string; type: string; label: string; props: Record<string, any>; pinIn: string; pinOut: string; y: number }> = [];

  if (hasPot) {
    chainItems.push({ id: 'pot1', type: 'potentiometer', label: `RV1 (${formatRLabel(params.resistances[0] ?? 10000)})`, props: { resistance: params.resistances[0] ?? 10000, wiperPosition: 0.5 }, pinIn: 'left', pinOut: 'top', y: 96 });
  }

  const numRes = resistorCount || (hasLed || hasDiode || hasZener || hasCap || hasInd ? 1 : Math.max(1, params.resistances.length));
  for (let i = 0; i < numRes; i++) {
    const defaultR = hasLed ? Math.max(100, Math.round(((vin - 2) / 0.015) / 10) * 10) : rDefault;
    const rVal = params.resistances[i] ?? defaultR;
    chainItems.push({
      id: `r${i + 1}`,
      type: 'resistor',
      label: `R${i + 1} (${formatRLabel(rVal)})`,
      props: { resistance: rVal },
      pinIn: 'left',
      pinOut: 'right',
      y: 96,
    });
  }

  if (hasInd) {
    chainItems.push({ id: 'l1', type: 'inductor', label: `L1 (${(lDefault * 1000).toFixed(1)}mH)`, props: { inductance: lDefault }, pinIn: 'left', pinOut: 'right', y: 96 });
  }
  if (hasDiode) {
    chainItems.push({ id: 'd1', type: 'diode', label: 'D1 (1N4148)', props: { forwardVoltage: 0.7 }, pinIn: 'left', pinOut: 'right', y: 96 });
  }
  if (hasZener) {
    chainItems.push({ id: 'dz1', type: 'zener', label: 'DZ1 (5.1V)', props: { forwardVoltage: 0.7, zenerVoltage: 5.1 }, pinIn: 'right', pinOut: 'left', y: 144 });
  }
  if (hasLed) {
    chainItems.push({ id: 'led1', type: 'led', label: `LED1 (${params.ledColor || 'Red'})`, props: { forwardVoltage: 2.0, color: params.ledColor || 'Red' }, pinIn: 'left', pinOut: 'right', y: 96 });
  }
  if (hasBuzzer) {
    chainItems.push({ id: 'bz1', type: 'buzzer', label: 'BZ1 (Buzzer)', props: { resistance: 1000, frequency: 2400 }, pinIn: 'left', pinOut: 'right', y: 96 });
  }
  if (hasMotor) {
    chainItems.push({ id: 'm1', type: 'motor', label: 'M1 (Motor)', props: { resistance: 24 }, pinIn: 'left', pinOut: 'right', y: 96 });
  }
  if (hasLamp) {
    chainItems.push({ id: 'lp1', type: 'lamp', label: 'LP1 (Lamp)', props: { resistance: 50 }, pinIn: 'left', pinOut: 'right', y: 96 });
  }
  if (hasCap) {
    chainItems.push({ id: 'c1', type: 'capacitor', label: `C1 (${formatCLabel(cDefault)})`, props: { capacitance: cDefault }, pinIn: 'top', pinOut: 'bottom', y: 168 });
  }

  // Always ensure at least a resistive load branch if only source/switch was found
  if (chainItems.length === 0) {
    chainItems.push({ id: 'r1', type: 'resistor', label: `R1 (${formatRLabel(rDefault)})`, props: { resistance: rDefault }, pinIn: 'left', pinOut: 'right', y: 96 });
  }

  for (const item of chainItems) {
    components.push(comp(item.id, item.type, curX, item.y, item.label, item.props));
    connections.push(wire(lastId, lastPin, item.id, item.pinIn));
    lastId = item.id;
    lastPin = item.pinOut;
    curX += 144;
  }

  // Close the loop to ground
  connections.push(wire(lastId, lastPin, 'gnd', 'top'));

  return {
    id: `circuit_${Date.now()}`,
    name: `Synthesized: ${prompt.trim().slice(0, 48)}`,
    category: 'Custom',
    analysisType: hasCap || hasInd ? 'transient' : isAc ? 'ac' : 'dc',
    description: `Rule-synthesized circuit for "${prompt}".`,
    formulas: ['V = I × R (Ohm’s Law)', '∑V_loop = 0 (KVL)'],
    explanation: `CircuitAI synthesized a complete, ground-referenced ${chainItems.length}-stage circuit matching "${prompt}" using standard component rules.`,
    components,
    connections,
  };
}

export type PromptResolution =
  | { status: 'matched'; circuit: CircuitModel }
  | { status: 'clarification'; message: string; suggestions: string[] };

const EXPLICIT_COMPONENT_KEYWORDS = [
  'resistor', 'capacitor', 'inductor', 'led', 'diode', 'zener', 'transistor',
  'npn', 'pnp', 'mosfet', 'opamp', '555', 'battery', 'switch', 'button',
  'relay', 'buzzer', 'motor', 'lamp', 'potentiometer', 'fuse',
];

export function resolveCircuitPrompt(prompt: string): PromptResolution {
  const norm = normalizeText(prompt);

  // 1. Detect contradictory / ambiguous rectifier prompts (e.g. "HALF WAVE BRIDGE RECTIFIER")
  if (norm.includes('half wave') && norm.includes('bridge')) {
    return {
      status: 'clarification',
      message:
        'A Half-Wave Rectifier uses 1 diode, while a Bridge Rectifier is Full-Wave and uses 4 diodes. Which circuit would you like?',
      suggestions: [
        'Half-Wave Rectifier',
        'Full-Wave Bridge Rectifier',
        'Full-Wave Center-Tapped Rectifier',
      ],
    };
  }

  // 2. Detect contradictory op-amp / filter prompts
  if (norm.includes('inverting') && norm.includes('non inverting')) {
    return {
      status: 'clarification',
      message: 'Please clarify whether you want an Inverting or Non-Inverting Op-Amp Amplifier.',
      suggestions: ['Inverting Op-Amp Amplifier', 'Non-Inverting Op-Amp Amplifier'],
    };
  }

  // 3. Strict template matching (never silently replace with an unrelated circuit)
  const params = extractPromptParameters(prompt);
  const match = findBestTemplateMatch(prompt);
  if (match && match.score >= 62) {
    return {
      status: 'matched',
      circuit: instantiateTemplate(match.template, params),
    };
  }

  // 4. Only synthesize procedurally if the user explicitly described valid electronic components
  const hasExplicitComponents = EXPLICIT_COMPONENT_KEYWORDS.some((kw) => norm.includes(kw));
  if (hasExplicitComponents) {
    return {
      status: 'matched',
      circuit: synthesizeCircuitFromPrompt(prompt),
    };
  }

  // 5. Otherwise ask for clarification instead of showing a wrong circuit
  const topSuggestions = match
    ? [match.template.name, 'Half-Wave Rectifier', 'Voltage Divider']
    : ['Half-Wave Rectifier', 'Full-Wave Bridge Rectifier', 'Voltage Divider', '555 Timer Astable LED Blinker'];

  return {
    status: 'clarification',
    message: `I couldn't uniquely identify "${prompt.trim()}". Please clarify the exact circuit name or components you want.`,
    suggestions: Array.from(new Set(topSuggestions)).slice(0, 4),
  };
}

export function resolveCircuitFromPrompt(prompt: string): CircuitModel | null {
  const res = resolveCircuitPrompt(prompt);
  return res.status === 'matched' ? res.circuit : null;
}

