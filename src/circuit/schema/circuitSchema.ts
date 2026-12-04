import { z } from 'zod';
import { COMPONENT_LIBRARY, parseValueToSI, SUPPORTED_COMPONENT_TYPES } from './componentLibrary';

export const NetlistComponentSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'Component id must start with a letter and use only letters, numbers, or _'),
  type: z.enum(SUPPORTED_COMPONENT_TYPES),
  value: z.union([z.string().trim().min(1), z.number().finite()]).transform((v) => String(v)),
  unit: z.string().trim(),
  frequencyHz: z.number().positive().optional(),
  label: z.string().trim().optional(),
});

export const NetlistNetSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .regex(/^[A-Za-z0-9_]+$/, 'Net name must contain only letters, numbers, or _'),
  connections: z
    .array(
      z
        .string()
        .trim()
        .regex(/^[A-Za-z][A-Za-z0-9_]*\.[A-Za-z0-9_]+$/, 'Each connection must be formatted as ComponentId.pinName')
    )
    .min(1),
});

export const CalculationRequestSchema = z.object({
  kind: z.enum([
    'led_resistor',
    'voltage_divider',
    'rc_cutoff',
    'rl_cutoff',
    'lc_resonance',
    'opamp_gain',
    'timer555',
    'bjt_base',
    'zener_resistor',
  ]),
  targetComponentIds: z.array(z.string()).optional(),
  params: z.record(z.string(), z.union([z.number(), z.string()])),
});

export const CircuitNetlistSchema = z
  .object({
    name: z.string().trim().optional(),
    analysisType: z.enum(['dc', 'transient', 'ac']).optional(),
    frequencyHz: z.number().positive().optional(),
    components: z.array(NetlistComponentSchema).min(1),
    nets: z.array(NetlistNetSchema).min(1),
    ground: z.string().trim().min(1),
    calculationRequests: z.array(CalculationRequestSchema).optional(),
    formulas: z.array(z.string()).optional(),
    explanation: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const ids = new Set<string>();
    data.components.forEach((comp, idx) => {
      if (ids.has(comp.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', idx, 'id'],
          message: `Duplicate component id "${comp.id}"`,
        });
      }
      ids.add(comp.id);

      const spec = COMPONENT_LIBRARY[comp.type];
      if (comp.type === 'switch') {
        const lower = comp.value.toLowerCase();
        if (!['open', 'closed', '0', '1', 'true', 'false'].includes(lower)) {
          ctx.addIssue({
            code: 'custom',
            path: ['components', idx, 'value'],
            message: `Switch ${comp.id} value must be "open" or "closed" (got "${comp.value}")`,
          });
        }
        return;
      }

      if (comp.type === 'ground') return;

      const si = parseValueToSI(comp.value, comp.unit);
      if (si === null) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', idx, 'unit'],
          message: `Invalid value/unit "${comp.value} ${comp.unit}" for ${comp.type} ${comp.id}. Allowed units: ${spec.allowedUnits.join(', ')}`,
        });
        return;
      }

      if (spec.range && (si < spec.range.min || si > spec.range.max)) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', idx, 'value'],
          message: `Component ${comp.id} (${comp.type}) value ${comp.value} ${comp.unit} (${si} ${spec.range.baseUnit}) is outside allowed range [${spec.range.min}, ${spec.range.max}] ${spec.range.baseUnit}`,
        });
      }

      if ((comp.type === 'dc_source' || comp.type === 'battery') && si === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['components', idx, 'value'],
          message: `Voltage source ${comp.id} cannot be 0V`,
        });
      }
    });
  });

export type NetlistComponent = z.infer<typeof NetlistComponentSchema>;
export type NetlistNet = z.infer<typeof NetlistNetSchema>;
export type CircuitNetlist = z.infer<typeof CircuitNetlistSchema>;

/**
 * Gemini responseJsonSchema-compatible JSON Schema representing CircuitNetlist.
 * Kept explicitly flat (no transforms/top-level $schema) for strict provider support.
 */
export const CIRCUIT_NETLIST_LLM_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    unsupported: { type: 'boolean', description: 'Set to true ONLY if the requested circuit requires parts outside the supported library' },
    reason: { type: 'string', description: 'Clear explanation if unsupported=true' },
    name: { type: 'string', description: 'Short descriptive circuit title' },
    analysisType: { type: 'string', enum: ['dc', 'transient', 'ac'] },
    frequencyHz: { type: 'number', description: 'Primary signal frequency in Hz when applicable' },
    components: {
      type: 'array',
      minItems: 2,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Unique component designator such as V1, R1, C1, D1, Q1, U1, GND1' },
          type: { type: 'string', enum: [...SUPPORTED_COMPONENT_TYPES] },
          value: { type: 'string', description: 'Numeric value as a string (e.g. "330", "4.7", "100"), or "closed"/"open" for switch' },
          unit: { type: 'string', description: 'Engineering unit (e.g. "V", "ohm", "kohm", "uF", "nF", "mH", "beta", "gain", "state")' },
          frequencyHz: { type: 'number', description: 'Frequency in Hz for ac_source' },
          label: { type: 'string', description: 'Optional human-readable label' },
        },
        required: ['id', 'type', 'value', 'unit'],
        additionalProperties: false,
      },
    },
    nets: {
      type: 'array',
      minItems: 2,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Unique net name (use the ground net name for 0V reference)' },
          connections: {
            type: 'array',
            minItems: 2,
            items: { type: 'string', description: 'Pin connection in ComponentId.pinName format' },
          },
        },
        required: ['name', 'connections'],
        additionalProperties: false,
      },
    },
    ground: { type: 'string', description: 'Name of the 0V reference net in nets (typically "GND")' },
    calculationRequests: {
      type: 'array',
      description: 'Delegate component sizing math to the backend engineering calculator',
      items: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: [
              'led_resistor',
              'voltage_divider',
              'rc_cutoff',
              'rl_cutoff',
              'lc_resonance',
              'opamp_gain',
              'timer555',
              'bjt_base',
              'zener_resistor',
            ],
          },
          targetComponentIds: { type: 'array', items: { type: 'string' } },
          params: {
            type: 'object',
            properties: {
              supplyV: { type: 'number' },
              forwardV: { type: 'number' },
              targetCurrentA: { type: 'number' },
              vin: { type: 'number' },
              voutTarget: { type: 'number' },
              r1: { type: 'number' },
              r2: { type: 'number' },
              r: { type: 'number' },
              c: { type: 'number' },
              l: { type: 'number' },
              targetCutoffHz: { type: 'number' },
              targetFreqHz: { type: 'number' },
              mode: { type: 'string' },
              gain: { type: 'number' },
              rin: { type: 'number' },
              vDrive: { type: 'number' },
              loadCurrentA: { type: 'number' },
              beta: { type: 'number' },
              vinMin: { type: 'number' },
              vz: { type: 'number' },
              iLoadA: { type: 'number' },
            },
          },
        },
        required: ['kind', 'params'],
      },
    },
    formulas: {
      type: 'array',
      items: { type: 'string' },
      description: 'Design calculation formulas with substituted values',
    },
    explanation: { type: 'string', description: 'Concise engineering explanation of the circuit' },
  },
  required: ['components', 'nets', 'ground'],
  additionalProperties: false,
};
