import React, { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CircuitModel } from '../circuit/model/CircuitModel';
import { initializeCircuitDatabase, saveCircuitRecord } from '../database/circuitDatabase';
import { simulateCircuit } from '../simulation/adapters/simulator';

export type SimulationTabName =
  | 'Simulation Results'
  | 'Waveforms'
  | 'Analysis'
  | 'AI Explanation'
  | 'Calculation';

interface AppState {
  circuit: CircuitModel | null;
  setCircuit: (circuit: CircuitModel | null) => void;
  simulationResults: any | null;
  setSimulationResults: (results: any | null) => void;
  isSimulating: boolean;
  setIsSimulating: (isSimulating: boolean) => void;
  selectedComponent: string | null;
  setSelectedComponent: (id: string | null) => void;
  updateComponentProperty: (id: string, property: string, value: any) => void;
  validationErrors: Array<{ message: string; componentId?: string }>;
  setValidationErrors: React.Dispatch<React.SetStateAction<Array<{ message: string; componentId?: string }>>>;
  validateCircuit: (targetCircuit?: CircuitModel | null) => Array<{ message: string; componentId?: string }>;
  loadValidateAndSimulate: (newCircuit: CircuitModel) => void;
  pendingComponent: string | null;
  setPendingComponent: (type: string | null) => void;
  activeSimulationTab: SimulationTabName;
  setActiveSimulationTab: (tab: SimulationTabName) => void;
}

const AppContext = createContext<AppState | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [circuit, setCircuit] = useState<CircuitModel | null>(null);
  const [simulationResults, setSimulationResults] = useState<any | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [selectedComponent, setSelectedComponent] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Array<{ message: string; componentId?: string }>>([]);
  const [pendingComponent, setPendingComponent] = useState<string | null>(null);
  const [activeSimulationTab, setActiveSimulationTab] = useState<SimulationTabName>('Simulation Results');

  const skipAutoResetRef = useRef(false);

  useEffect(() => {
    void initializeCircuitDatabase();
  }, []);

  // Clear stale errors/results when user manually edits the schematic
  useEffect(() => {
    if (skipAutoResetRef.current) {
      skipAutoResetRef.current = false;
      return;
    }
    setValidationErrors([]);
    setSimulationResults(null);
  }, [circuit]);

  const validateCircuit = (
    targetCircuit?: CircuitModel | null
  ): Array<{ message: string; componentId?: string }> => {
    const activeCircuit = targetCircuit !== undefined ? targetCircuit : circuit;

    if (!activeCircuit || activeCircuit.components.length === 0) {
      setValidationErrors([{ message: 'Circuit is empty' }]);
      return [{ message: 'Circuit is empty' }];
    }

    const errors: Array<{ message: string; componentId?: string }> = [];
    let hasGround = false;

    const graph: Record<string, string[]> = {};
    activeCircuit.components.forEach((c) => {
      graph[c.id] = [];
    });
    activeCircuit.connections.forEach((conn) => {
      if (graph[conn.source]) graph[conn.source].push(conn.target);
      if (graph[conn.target]) graph[conn.target].push(conn.source);
    });

    activeCircuit.components.forEach((comp) => {
      if (comp.type === 'ground') hasGround = true;
      const compConns = activeCircuit.connections.filter(
        (c) => c.source === comp.id || c.target === comp.id
      );

      if (comp.type === 'ground' && compConns.length === 0) {
        errors.push({ message: 'Ground is unconnected', componentId: comp.id });
      } else if (comp.type !== 'ground' && compConns.length < 2) {
        errors.push({
          message: `${comp.label || comp.type} has unconnected terminals`,
          componentId: comp.id,
        });
      }
    });

    if (!hasGround) {
      errors.push({ message: 'Missing ground connection' });
    }

    if (activeCircuit.components.length > 0) {
      const visited = new Set<string>();
      const queue = [activeCircuit.components[0].id];
      while (queue.length > 0) {
        const curr = queue.shift()!;
        if (!visited.has(curr)) {
          visited.add(curr);
          (graph[curr] || []).forEach((n) => queue.push(n));
        }
      }
      if (visited.size < activeCircuit.components.length) {
        errors.push({ message: 'Open circuit detected (disconnected components)' });
      }
    }

    setValidationErrors(errors);
    return errors;
  };

  const loadValidateAndSimulate = (newCircuit: CircuitModel) => {
    skipAutoResetRef.current = true;
    setSelectedComponent(null);
    setCircuit(newCircuit);
    setIsSimulating(true);

    const errors = validateCircuit(newCircuit);
    if (errors.length > 0) {
      setSimulationResults({ error: errors[0].message, status: 'Error' });
      setIsSimulating(false);
      void saveCircuitRecord(newCircuit, { error: errors[0].message, status: 'Error' });
      return;
    }

    const results = simulateCircuit(newCircuit);
    setSimulationResults(results);
    setIsSimulating(false);

    void saveCircuitRecord(
      newCircuit,
      results,
      results?.calculations || [],
      results?.explanation || newCircuit.explanation
    );
  };

  const updateComponentProperty = (id: string, property: string, value: any) => {
    if (!circuit) return;
    const updatedComponents = circuit.components.map((comp) => {
      if (comp.id === id) {
        return {
          ...comp,
          properties: {
            ...comp.properties,
            [property]: value,
          },
        };
      }
      return comp;
    });

    setCircuit({
      ...circuit,
      components: updatedComponents,
    });
  };

  return (
    <AppContext.Provider
      value={{
        circuit,
        setCircuit,
        simulationResults,
        setSimulationResults,
        isSimulating,
        setIsSimulating,
        selectedComponent,
        setSelectedComponent,
        updateComponentProperty,
        validationErrors,
        setValidationErrors,
        validateCircuit,
        loadValidateAndSimulate,
        pendingComponent,
        setPendingComponent,
        activeSimulationTab,
        setActiveSimulationTab,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};
