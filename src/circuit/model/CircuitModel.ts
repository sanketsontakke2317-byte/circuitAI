import type { CircuitNetlist } from '../schema/circuitSchema';

export interface CircuitComponent {
  id: string;
  type: string;
  properties: Record<string, any>;
  position: { x: number; y: number };
  label?: string;
}

export interface CircuitConnection {
  source: string;
  sourcePin: string;
  target: string;
  targetPin: string;
}

export interface CircuitModel {
  id: string;
  name: string;
  components: CircuitComponent[];
  connections: CircuitConnection[];
  category?: 'Basic' | 'Intermediate' | 'Advanced' | 'Custom';
  description?: string;
  analysisType?: 'dc' | 'transient' | 'ac';
  formulas?: string[];
  explanation?: string;
  sourceReference?: string;
  templateId?: string;
  netlist?: CircuitNetlist;
  spiceNetlist?: string;
  createdAt?: string;
  updatedAt?: string;
}
