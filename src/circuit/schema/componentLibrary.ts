import { z } from 'zod';
import rawComponentsJson from './components.json';

export type SupportedComponentType =
  | 'battery'
  | 'dc_source'
  | 'ac_source'
  | 'resistor'
  | 'capacitor'
  | 'electrolytic_capacitor'
  | 'inductor'
  | 'diode'
  | 'zener'
  | 'led'
  | 'switch'
  | 'npn'
  | 'pnp'
  | 'nmos'
  | 'pmos'
  | 'opamp'
  | 'timer555'
  | 'regulator7805'
  | 'and_gate'
  | 'or_gate'
  | 'not_gate'
  | 'nand_gate'
  | 'nor_gate'
  | 'xor_gate'
  | 'ground';

export const PinSpecSchema = z.object({
  number: z.number().int().positive(),
  name: z.string().min(1),
  label: z.string().min(1),
  handleId: z.string().min(1),
  electricalType: z.enum(['power', 'ground', 'input', 'output', 'bidirectional', 'passive']),
  side: z.enum(['left', 'right', 'top', 'bottom']),
  offsetRatio: z.number().min(0).max(1),
  required: z.boolean(),
});

export type PinSpec = z.infer<typeof PinSpecSchema>;

export const ComponentSpecSchema = z.object({
  type: z.enum([
    'battery',
    'dc_source',
    'ac_source',
    'resistor',
    'capacitor',
    'electrolytic_capacitor',
    'inductor',
    'diode',
    'zener',
    'led',
    'switch',
    'npn',
    'pnp',
    'nmos',
    'pmos',
    'opamp',
    'timer555',
    'regulator7805',
    'and_gate',
    'or_gate',
    'not_gate',
    'nand_gate',
    'nor_gate',
    'xor_gate',
    'ground',
  ]),
  category: z.enum(['source', 'passive', 'semiconductor', 'ic', 'reference']),
  dimensions: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
  }),
  pinSpecs: z.array(PinSpecSchema).min(1),
  pins: z.array(z.string().min(1)).min(1),
  schematicPinMap: z.record(z.string(), z.string()),
  schematicType: z.string().min(1),
  polarized: z.boolean(),
  polarityRule: z.string(),
  allowedUnits: z.array(z.string()),
  range: z
    .object({
      min: z.number(),
      max: z.number(),
      baseUnit: z.string(),
    })
    .nullable(),
  spicePrefix: z.string(),
  spiceModel: z.string(),
  maxRatings: z
    .object({
      maxVoltageV: z.number().positive(),
      maxCurrentA: z.number().positive(),
      maxPowerW: z.number().positive(),
    })
    .nullable(),
  supportParts: z.array(z.string()).default([]),
  defaultValue: z.string(),
  defaultUnit: z.string(),
  description: z.string(),
});

export type ComponentSpec = z.infer<typeof ComponentSpecSchema>;

export const ComponentCatalogSchema = z.array(ComponentSpecSchema).min(1);

export function loadComponentLibrary(input: unknown = rawComponentsJson): Record<SupportedComponentType, ComponentSpec> {
  const parsed = ComponentCatalogSchema.parse(input);
  const registry = {} as Record<SupportedComponentType, ComponentSpec>;
  for (const spec of parsed) {
    registry[spec.type] = spec;
  }
  return registry;
}

export const COMPONENT_LIBRARY: Record<SupportedComponentType, ComponentSpec> = loadComponentLibrary();

export const SUPPORTED_COMPONENT_TYPES = Object.keys(COMPONENT_LIBRARY) as [
  SupportedComponentType,
  ...SupportedComponentType[],
];

export function resolveSchematicPin(
  netlistType: SupportedComponentType,
  placedType: string,
  canonicalPin: string
): string {
  if (placedType === 'resistorVertical') {
    return canonicalPin === 'pin1' ? 'top' : canonicalPin === 'pin2' ? 'bottom' : canonicalPin;
  }
  return COMPONENT_LIBRARY[netlistType]?.schematicPinMap[canonicalPin] ?? canonicalPin;
}

const UNIT_MULTIPLIERS: Record<string, number> = {
  '': 1,
  v: 1,
  mv: 1e-3,
  kv: 1e3,
  ohm: 1,
  ohms: 1,
  'ω': 1,
  mohm: 1e-3,
  kohm: 1e3,
  'kω': 1e3,
  k: 1e3,
  meg: 1e6,
  f: 1,
  mf: 1e-3,
  uf: 1e-6,
  'μf': 1e-6,
  nf: 1e-9,
  pf: 1e-12,
  h: 1,
  mh: 1e-3,
  uh: 1e-6,
  'μh': 1e-6,
  nh: 1e-9,
  hz: 1,
  khz: 1e3,
  mhz: 1e6,
  beta: 1,
  gain: 1,
  'v/v': 1,
};

export function parseValueToSI(rawValue: string | number, unit: string): number | null {
  const str = String(rawValue).trim();
  const num = Number(str);
  if (!Number.isFinite(num)) return null;

  const trimmedUnit = unit.trim();
  if (trimmedUnit === 'Mohm' || trimmedUnit === 'MΩ' || trimmedUnit === 'MHz') {
    return num * 1e6;
  }
  const mult = UNIT_MULTIPLIERS[trimmedUnit.toLowerCase()];
  if (mult === undefined) return null;
  return num * mult;
}
