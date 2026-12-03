import { ADVANCED_TEMPLATES } from './templatesAdvanced';
import { BASIC_TEMPLATES } from './templatesBasic';
import { INTERMEDIATE_TEMPLATES } from './templatesIntermediate';
import type { CircuitTemplate } from './types';

export const CIRCUIT_TEMPLATES: CircuitTemplate[] = [
  ...BASIC_TEMPLATES,
  ...INTERMEDIATE_TEMPLATES,
  ...ADVANCED_TEMPLATES,
];

export function getTemplateById(id: string): CircuitTemplate | undefined {
  return CIRCUIT_TEMPLATES.find((t) => t.id === id);
}

export function getTemplatesByCategory(
  category: 'All' | 'Basic' | 'Intermediate' | 'Advanced' = 'All'
): CircuitTemplate[] {
  if (category === 'All') return CIRCUIT_TEMPLATES;
  return CIRCUIT_TEMPLATES.filter((t) => t.category === category);
}

