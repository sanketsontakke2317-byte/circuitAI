import { describe, expect, it } from 'vitest';
import { COMPONENT_LIBRARY } from '../src/circuit/schema/componentLibrary';
import {
  ALL_LIBRARY_COMPONENTS,
  checkComponentRatings,
  getCanonicalSpecForUiType,
  getComponentDefinition,
  isSpiceVerifiedComponent,
  searchComponents,
} from '../src/database/componentsDb';
import type { CircuitModel } from '../src/circuit/model/CircuitModel';

describe('Library Integration: Canonical Component Library <-> UI DB <-> Rating Checker', () => {
  it('maps every canonical part in components.json to a SPICE-verified UI component', () => {
    const canonicalParts = Object.values(COMPONENT_LIBRARY);
    expect(canonicalParts.length).toBe(25);

    for (const spec of canonicalParts) {
      const uiDef = getComponentDefinition(spec.schematicType);
      expect(uiDef, `Missing UI component for ${spec.type} (${spec.schematicType})`).toBeDefined();
      expect(uiDef?.spiceVerified).toBe(true);
      expect(isSpiceVerifiedComponent(spec.schematicType)).toBe(true);
      expect(getCanonicalSpecForUiType(spec.schematicType)?.type).toBeTruthy();
    }
  });

  it('filters SPICE-verified components cleanly in searchComponents', () => {
    const verified = searchComponents('', 'All', true);
    expect(verified.length).toBeGreaterThanOrEqual(25);
    expect(verified.every((c) => c.spiceVerified === true)).toBe(true);
    expect(ALL_LIBRARY_COMPONENTS.length).toBeGreaterThan(verified.length);
  });

  it('flags overloaded LED current and resistor power dissipation against maxRatings', () => {
    const circuit: CircuitModel = {
      id: 'test_rating_1',
      name: 'Overloaded LED',
      analysisType: 'dc',
      components: [
        { id: 'R1', type: 'resistor', label: 'R1', position: { x: 0, y: 0 }, properties: { resistance: 100 } },
        { id: 'D1', type: 'led', label: 'LED1', position: { x: 100, y: 0 }, properties: { forwardVoltage: 2 } },
      ],
      connections: [],
    };

    const overloaded = checkComponentRatings(circuit, {
      components: {
        R1: { voltageDrop: 7, current: 0.07, power: 0.49 }, // exceeds 0.25W
        D1: { voltageDrop: 2, current: 0.035, power: 0.07 }, // exceeds 20mA
      },
    });

    expect(overloaded.some((w) => w.componentId === 'R1' && w.metric === 'power' && w.severity === 'exceeded')).toBe(
      true
    );
    expect(overloaded.some((w) => w.componentId === 'D1' && w.metric === 'current' && w.severity === 'exceeded')).toBe(
      true
    );

    const safe = checkComponentRatings(circuit, {
      components: {
        R1: { voltageDrop: 3, current: 0.01, power: 0.03 },
        D1: { voltageDrop: 2, current: 0.01, power: 0.02 },
      },
    });
    expect(safe.length).toBe(0);
  });
});
