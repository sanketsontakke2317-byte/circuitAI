import type { CircuitComponent, CircuitConnection, CircuitModel } from '../circuit/model/CircuitModel';
import type { SupportedComponentType } from '../circuit/schema/componentLibrary';

export type ComponentCategory = 'Basic' | 'Passive' | 'Active' | 'IC';

export type PinSide = 'left' | 'right' | 'top' | 'bottom';

export interface PinDefinition {
  id: string;
  name: string;
  side: PinSide;
  offsetPercent?: number;
  electricalRole: 'power' | 'ground' | 'input' | 'output' | 'bidirectional' | 'passive';
}

export interface ComponentSimulationModel {
  engine: 'mna-linear' | 'mna-nonlinear' | 'vcvs' | 'switch' | 'source' | 'probe' | 'digital' | 'timer' | 'transformer' | 'ground';
  ngspiceModel?: string;
  circuitJsType?: string;
  parameters: Record<string, number | string>;
}

export interface ComponentDefinition {
  id: string;
  type: string;
  name: string;
  shortValue: string;
  category: ComponentCategory;
  group: string;
  kicadSymbol: string;
  kicadRefPrefix: string;
  symbolVariant:
    | 'resistor'
    | 'resistorVertical'
    | 'potentiometer'
    | 'capacitor'
    | 'capacitorPolarized'
    | 'inductor'
    | 'dcSource'
    | 'battery'
    | 'acSource'
    | 'currentSource'
    | 'diode'
    | 'led'
    | 'zener'
    | 'schottky'
    | 'varactor'
    | 'bridgeRectifier'
    | 'npn'
    | 'pnp'
    | 'nmos'
    | 'pmos'
    | 'jfet'
    | 'opamp'
    | 'comparator'
    | 'timer555'
    | 'regulator'
    | 'andGate'
    | 'orGate'
    | 'notGate'
    | 'nandGate'
    | 'norGate'
    | 'xorGate'
    | 'switchSpst'
    | 'switchSpdt'
    | 'pushButton'
    | 'relay'
    | 'fuse'
    | 'transformer'
    | 'crystal'
    | 'ldr'
    | 'thermistor'
    | 'photodiode'
    | 'lamp'
    | 'buzzer'
    | 'motor'
    | 'voltmeter'
    | 'ammeter'
    | 'oscilloscope'
    | 'ground';
  pins: PinDefinition[];
  defaultProperties: Record<string, any>;
  primaryProperty?: {
    key: string;
    label: string;
    unit: string;
  };
  commonValues?: Array<{ label: string; value: number | string }>;
  simulationModel: ComponentSimulationModel;
  description: string;
  canonicalType?: SupportedComponentType;
  spiceVerified?: boolean;
  maxRatings?: {
    maxVoltageV: number;
    maxCurrentA: number;
    maxPowerW: number;
  } | null;
  polarityRule?: string | null;
}

export interface CircuitTemplate {
  id: string;
  name: string;
  aliases: string[];
  category: 'Basic' | 'Intermediate' | 'Advanced';
  subcategory: string;
  description: string;
  sourceReference: string;
  analysisType: 'dc' | 'transient' | 'ac';
  tags: string[];
  components: CircuitComponent[];
  connections: CircuitConnection[];
  formulas: string[];
  explanation: string;
}

export interface CircuitCalculationRecord {
  formula: string;
  substituted: string;
  result: string;
}

export interface SavedCircuitRecord {
  id: string;
  name: string;
  circuit: CircuitModel;
  simulationResults?: any;
  calculations?: CircuitCalculationRecord[];
  explanation?: string;
  savedAt: string;
}

