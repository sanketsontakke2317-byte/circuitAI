import { COMPONENT_LIBRARY } from '../../src/circuit/schema/componentLibrary';

function formatLibraryReference(): string {
  return Object.values(COMPONENT_LIBRARY)
    .map((spec) => {
      const rangeStr = spec.range
        ? `${spec.range.min} to ${spec.range.max} ${spec.range.baseUnit}`
        : spec.defaultValue;
      return `- type: "${spec.type}" | pins: [${spec.pins.map((p) => `"${p}"`).join(', ')}] | units: [${spec.allowedUnits.map((u) => `"${u}"`).join(', ')}] | range: ${rangeStr} | ${spec.description}`;
    })
    .join('\n');
}

const FEW_SHOT_EXAMPLES = [
  {
    prompt: 'Design an LED circuit with a 9V battery',
    output: {
      name: '9V Battery LED Circuit',
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'battery', value: '9', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '350', unit: 'ohm' },
        { id: 'D1', type: 'led', value: '2.0', unit: 'V' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'N1', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'N2', connections: ['R1.pin2', 'D1.anode'] },
        { name: 'GND', connections: ['V1.negative', 'D1.cathode', 'GND1.gnd'] },
      ],
      ground: 'GND',
      formulas: ['R = (Vs - Vf) / I = (9V - 2.0V) / 0.020A = 350 ohm'],
      explanation: 'A 350 ohm series resistor limits red LED (Vf = 2.0V) current to 20 mA from a 9V battery.',
    },
  },
  {
    prompt: 'Voltage divider 12V to 5V',
    output: {
      name: '12V to 5V Voltage Divider',
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: '12', unit: 'V' },
        { id: 'R1', type: 'resistor', value: '14', unit: 'kohm' },
        { id: 'R2', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'VOUT', connections: ['R1.pin2', 'R2.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'R2.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Vout = Vin * R2 / (R1 + R2) = 12V * 10k / (14k + 10k) = 5.00 V'],
      explanation: 'R1 (14kohm) and R2 (10kohm) divide 12V down to 5.00V at net VOUT.',
    },
  },
  {
    prompt: 'RC low-pass filter at 1kHz',
    output: {
      name: '1kHz RC Low-Pass Filter',
      analysisType: 'ac',
      frequencyHz: 1000,
      components: [
        { id: 'V1', type: 'ac_source', value: '5', unit: 'V', frequencyHz: 1000 },
        { id: 'R1', type: 'resistor', value: '1.59', unit: 'kohm' },
        { id: 'C1', type: 'capacitor', value: '100', unit: 'nF' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'R1.pin1'] },
        { name: 'VOUT', connections: ['R1.pin2', 'C1.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'C1.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
      formulas: ['fc = 1 / (2 * pi * R * C) = 1 / (2 * pi * 1590 * 100e-9) = 1001 Hz'],
      explanation: 'First-order RC low-pass filter passing frequencies below 1 kHz and attenuating above (-3 dB at 1 kHz).',
    },
  },
  {
    prompt: 'NPN transistor switch driving a load',
    output: {
      name: 'NPN Low-Side Transistor Switch',
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: '5', unit: 'V' },
        { id: 'RB', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'RC', type: 'resistor', value: '470', unit: 'ohm' },
        { id: 'Q1', type: 'npn', value: '150', unit: 'beta' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VCC', connections: ['V1.positive', 'RB.pin1', 'RC.pin1'] },
        { name: 'VB', connections: ['RB.pin2', 'Q1.base'] },
        { name: 'VOUT', connections: ['RC.pin2', 'Q1.collector'] },
        { name: 'GND', connections: ['V1.negative', 'Q1.emitter', 'GND1.gnd'] },
      ],
      ground: 'GND',
      formulas: [
        'Ib = (Vcc - Vbe) / Rb = (5V - 0.7V) / 10kohm = 0.43 mA',
        'Ic_sat = (Vcc - Vce_sat) / Rc = (5V - 0.2V) / 470ohm = 10.2 mA',
      ],
      explanation: 'Base resistor RB drives NPN transistor Q1 into saturation, pulling load RC low to ground.',
    },
  },
  {
    prompt: 'Inverting op-amp with gain of 10',
    output: {
      name: 'Inverting Op-Amp Amplifier (Gain = -10)',
      analysisType: 'dc',
      components: [
        { id: 'V1', type: 'dc_source', value: '0.5', unit: 'V' },
        { id: 'RIN', type: 'resistor', value: '1', unit: 'kohm' },
        { id: 'RF', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'U1', type: 'opamp', value: '100000', unit: 'gain' },
        { id: 'RL', type: 'resistor', value: '10', unit: 'kohm' },
        { id: 'GND1', type: 'ground', value: '0', unit: 'V' },
      ],
      nets: [
        { name: 'VIN', connections: ['V1.positive', 'RIN.pin1'] },
        { name: 'V_INV', connections: ['RIN.pin2', 'RF.pin1', 'U1.inverting'] },
        { name: 'VOUT', connections: ['U1.output', 'RF.pin2', 'RL.pin1'] },
        { name: 'GND', connections: ['V1.negative', 'U1.non_inverting', 'RL.pin2', 'GND1.gnd'] },
      ],
      ground: 'GND',
      formulas: ['Av = -Rf / Rin = -10kohm / 1kohm = -10', 'Vout = Av * Vin = -10 * 0.5V = -5.00 V'],
      explanation: 'Inverting op-amp with negative feedback RF/RIN = 10k/1k gives closed-loop voltage gain -10.',
    },
  },
];

export function buildCircuitSystemPrompt(): string {
  const examplesBlock = FEW_SHOT_EXAMPLES.map(
    (ex, idx) => `Example ${idx + 1}: "${ex.prompt}"\n${JSON.stringify(ex.output)}`
  ).join('\n\n');

  return `You are a senior electrical circuit design engineer. Given a user request, design an accurate, electrically valid circuit netlist.

OUTPUT FORMAT (STRICT JSON ONLY — NO MARKDOWN, NO COMMENTS, NO EXTRA PROSE):
{
  "name": "string",
  "analysisType": "dc" | "transient" | "ac",
  "frequencyHz": number (optional, include for AC or transient circuits),
  "components": [
    { "id": "R1", "type": "resistor", "value": "330", "unit": "ohm" }
  ],
  "nets": [
    { "name": "N1", "connections": ["V1.positive", "R1.pin1"] }
  ],
  "ground": "GND",
  "formulas": ["R = (Vs - Vf) / I = ..."],
  "explanation": "Concise explanation of circuit operation"
}

SUPPORTED COMPONENT LIBRARY (USE ONLY THESE TYPES AND EXACT PIN NAMES):
${formatLibraryReference()}

MANDATORY DESIGN & ERC RULES:
1. Do NOT output visual coordinates, positions, or layout information. Output netlist JSON only.
2. Use ONLY component types and pin names listed above. Every connection must be "ComponentId.pinName".
3. Always include a ground component (e.g. {"id":"GND1","type":"ground","value":"0","unit":"V"}) connected to the "ground" net (typically "GND").
4. Every net must connect at least 2 distinct component pins (no single-pin nets). Every pin of every component must be connected (no floating pins).
5. Never short a voltage source (positive and negative on same net) and never place unequal voltage sources in parallel.
6. Every LED or forward-biased diode connected across a voltage source MUST include a current-limiting resistor in series.
7. Respect polarity: LED/diode anode goes toward higher potential and cathode toward lower potential/ground; electrolytic_capacitor positive goes toward higher DC potential than negative.
8. Do NOT perform manual arithmetic approximations when sizing resistors/capacitors/inductors — include a "calculationRequests" entry so the deterministic calculator computes and snaps to standard E6/E12/E24 values (e.g., {"kind":"led_resistor","targetComponentIds":["R1"],"params":{"supplyV":9,"forwardV":2.0,"targetCurrentA":0.02}}). Also include the formula in "formulas".

FEW-SHOT EXAMPLES:
${examplesBlock}`;
}

export function buildRepairPrompt(
  originalUserPrompt: string,
  previousOutput: string,
  validationErrors: string[]
): string {
  return `Your previous circuit JSON for the request "${originalUserPrompt}" failed Electrical Rule Checking (ERC) / schema validation.

PREVIOUS OUTPUT:
${previousOutput}

VALIDATION ERRORS TO FIX:
${validationErrors.map((err, i) => `${i + 1}. ${err}`).join('\n')}

Fix ALL listed errors while preserving the user's requested circuit behavior and component values. Return strictly valid JSON matching the exact schema.`;
}
