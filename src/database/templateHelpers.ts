import type { CircuitComponent, CircuitConnection } from '../circuit/model/CircuitModel';
import type { CircuitTemplate } from './types';

export function comp(
  id: string,
  type: string,
  x: number,
  y: number,
  label: string,
  properties: Record<string, any> = {}
): CircuitComponent {
  return {
    id,
    type,
    position: { x: Math.round(x / 24) * 24, y: Math.round(y / 24) * 24 },
    label,
    properties,
  };
}

export function wire(
  source: string,
  sourcePin: string,
  target: string,
  targetPin: string
): CircuitConnection {
  return { source, sourcePin, target, targetPin };
}

export function makeTemplate(tpl: CircuitTemplate): CircuitTemplate {
  return tpl;
}

