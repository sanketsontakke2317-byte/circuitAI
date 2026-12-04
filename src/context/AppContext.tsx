import React, { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { CircuitModel } from '../circuit/model/CircuitModel';
import { validateCircuitNetlist } from '../circuit/erc/validateNetlist';
import { initializeCircuitDatabase, saveCircuitRecord } from '../database/circuitDatabase';
import { simulateCircuitAsync } from '../simulation/adapters/simulator';

export type SimulationTabName =
  | 'Simulation Results'
  | 'Waveforms'
  | 'Analysis'
  | 'AI Explanation'
  | 'Calculation';

export interface CircuitVersionEntry {
  id: string;
  label: string;
  timestamp: string;
  circuit: CircuitModel;
}

interface AppState {
  circuit: CircuitModel | null;
  setCircuit: (circuit: CircuitModel | null) => void;
  updateCircuitPositions: (id: string, position: { x: number; y: number }) => void;
  renameCircuit: (name: string) => void;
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
  loadValidateAndSimulate: (
    newCircuit: CircuitModel,
    options?: { versionLabel?: string; skipHistory?: boolean }
  ) => void;
  versions: CircuitVersionEntry[];
  historyIndex: number;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  jumpToVersion: (index: number) => void;
  pendingComponent: string | null;
  setPendingComponent: (type: string | null) => void;
  activeSimulationTab: SimulationTabName;
  setActiveSimulationTab: (tab: SimulationTabName) => void;
  lastSavedAt: string | null;
  markSaved: (isoTimestamp?: string) => void;
  hasUnsavedChanges: boolean;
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
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [versions, setVersions] = useState<CircuitVersionEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const skipAutoResetRef = useRef(false);

  useEffect(() => {
    void initializeCircuitDatabase();
  }, []);

  // Clear stale errors/results when user manually edits the electrical schematic
  useEffect(() => {
    if (skipAutoResetRef.current) {
      skipAutoResetRef.current = false;
      return;
    }
    setValidationErrors([]);
    setSimulationResults(null);
    if (circuit) {
      setHasUnsavedChanges(true);
    } else {
      setHasUnsavedChanges(false);
    }
  }, [circuit]);

  const markSaved = (isoTimestamp?: string) => {
    setLastSavedAt(isoTimestamp || new Date().toISOString());
    setHasUnsavedChanges(false);
  };

  const updateCircuitPositions = (id: string, position: { x: number; y: number }) => {
    if (!circuit) return;
    skipAutoResetRef.current = true;
    setHasUnsavedChanges(true);
    setCircuit({
      ...circuit,
      components: circuit.components.map((c) => (c.id === id ? { ...c, position } : c)),
    });
  };

  const renameCircuit = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || !circuit) return;
    skipAutoResetRef.current = true;
    setHasUnsavedChanges(true);
    setCircuit({ ...circuit, name: trimmed });
  };

  const validateCircuit = (
    targetCircuit?: CircuitModel | null
  ): Array<{ message: string; componentId?: string }> => {
    const activeCircuit = targetCircuit !== undefined ? targetCircuit : circuit;

    if (!activeCircuit || activeCircuit.components.length === 0) {
      setValidationErrors([{ message: 'Circuit is empty' }]);
      return [{ message: 'Circuit is empty' }];
    }

    const errors: Array<{ message: string; componentId?: string }> = [];

    if (activeCircuit.netlist) {
      const erc = validateCircuitNetlist(activeCircuit.netlist);
      if (!erc.valid) {
        for (const issue of erc.errors) {
          errors.push({ message: issue.message, componentId: issue.componentId });
        }
        setValidationErrors(errors);
        return errors;
      }
    }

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
      // All ground symbols are electrically connected to the 0V reference node
      const gndIds = activeCircuit.components.filter((c) => c.type === 'ground').map((c) => c.id);
      for (let i = 1; i < gndIds.length; i++) {
        graph[gndIds[0]]?.push(gndIds[i]);
        graph[gndIds[i]]?.push(gndIds[0]);
      }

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

  const loadValidateAndSimulate = (
    newCircuit: CircuitModel,
    options?: { versionLabel?: string; skipHistory?: boolean }
  ) => {
    skipAutoResetRef.current = true;
    setSelectedComponent(null);
    setPendingComponent(null);
    setCircuit(newCircuit);
    setIsSimulating(true);

    if (!options?.skipHistory) {
      const entry: CircuitVersionEntry = {
        id: `v_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: options?.versionLabel || newCircuit.name || 'Circuit',
        timestamp: new Date().toISOString(),
        circuit: newCircuit,
      };
      setVersions((prev) => {
        const sliced = historyIndex >= 0 ? prev.slice(0, historyIndex + 1) : prev;
        const next = [...sliced, entry].slice(-25);
        setHistoryIndex(next.length - 1);
        return next;
      });
    }

    const errors = validateCircuit(newCircuit);
    if (errors.length > 0) {
      setSimulationResults({ error: errors[0].message, status: 'Error' });
      setIsSimulating(false);
      void saveCircuitRecord(newCircuit, { error: errors[0].message, status: 'Error' }).then((rec) => {
        markSaved(rec.savedAt);
      });
      return;
    }

    void simulateCircuitAsync(newCircuit).then((results) => {
      setSimulationResults(results);
      setIsSimulating(false);

      void saveCircuitRecord(
        newCircuit,
        results,
        results && 'calculations' in results ? results.calculations : [],
        (results && 'explanation' in results ? results.explanation : undefined) || newCircuit.explanation
      ).then((rec) => {
        markSaved(rec.savedAt);
      });
    });
  };

  const jumpToVersion = (index: number) => {
    if (index < 0 || index >= versions.length) return;
    setHistoryIndex(index);
    loadValidateAndSimulate(versions[index].circuit, { skipHistory: true });
  };

  const undo = () => {
    if (historyIndex > 0) {
      jumpToVersion(historyIndex - 1);
    }
  };

  const redo = () => {
    if (historyIndex >= 0 && historyIndex < versions.length - 1) {
      jumpToVersion(historyIndex + 1);
    }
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
        updateCircuitPositions,
        renameCircuit,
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
        versions,
        historyIndex,
        canUndo: historyIndex > 0,
        canRedo: historyIndex >= 0 && historyIndex < versions.length - 1,
        undo,
        redo,
        jumpToVersion,
        pendingComponent,
        setPendingComponent,
        activeSimulationTab,
        setActiveSimulationTab,
        lastSavedAt,
        markSaved,
        hasUnsavedChanges,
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
