import { z } from 'zod';
import { NetlistComponentSchema } from './circuitSchema';

export const PatchOperationSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('modify_component'),
    id: z.string().min(1),
    value: z.union([z.string(), z.number()]).transform(String).optional(),
    unit: z.string().optional(),
    type: NetlistComponentSchema.shape.type.optional(),
    frequencyHz: z.number().positive().optional(),
    label: z.string().optional(),
  }),
  z.object({
    op: z.literal('add_component'),
    component: NetlistComponentSchema,
  }),
  z.object({
    op: z.literal('remove_component'),
    id: z.string().min(1),
  }),
  z.object({
    op: z.literal('replace_component'),
    id: z.string().min(1),
    newComponent: NetlistComponentSchema,
  }),
  z.object({
    op: z.literal('add_net'),
    name: z.string().min(1),
    connections: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    op: z.literal('remove_net'),
    name: z.string().min(1),
  }),
  z.object({
    op: z.literal('connect_pin'),
    netName: z.string().min(1),
    connection: z.string().min(1),
  }),
  z.object({
    op: z.literal('disconnect_pin'),
    netName: z.string().min(1),
    connection: z.string().min(1),
  }),
]);

export const CircuitPatchSchema = z.object({
  operations: z.array(PatchOperationSchema).min(1),
  summary: z.string().optional(),
  formulas: z.array(z.string()).optional(),
  explanation: z.string().optional(),
});

export type PatchOperation = z.infer<typeof PatchOperationSchema>;
export type CircuitPatch = z.infer<typeof CircuitPatchSchema>;

export const CIRCUIT_PATCH_LLM_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    operations: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          op: {
            type: 'string',
            enum: [
              'modify_component',
              'add_component',
              'remove_component',
              'replace_component',
              'add_net',
              'remove_net',
              'connect_pin',
              'disconnect_pin',
            ],
          },
          id: { type: 'string' },
          value: { type: 'string' },
          unit: { type: 'string' },
          type: { type: 'string' },
          frequencyHz: { type: 'number' },
          label: { type: 'string' },
          component: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              type: { type: 'string' },
              value: { type: 'string' },
              unit: { type: 'string' },
              frequencyHz: { type: 'number' },
              label: { type: 'string' },
            },
            required: ['id', 'type', 'value', 'unit'],
          },
          newComponent: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              type: { type: 'string' },
              value: { type: 'string' },
              unit: { type: 'string' },
              frequencyHz: { type: 'number' },
              label: { type: 'string' },
            },
            required: ['id', 'type', 'value', 'unit'],
          },
          name: { type: 'string' },
          connections: { type: 'array', items: { type: 'string' } },
          netName: { type: 'string' },
          connection: { type: 'string' },
        },
        required: ['op'],
      },
    },
    summary: { type: 'string' },
    formulas: { type: 'array', items: { type: 'string' } },
    explanation: { type: 'string' },
  },
  required: ['operations'],
};
