import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  addEdge,
  BackgroundVariant,
  ReactFlowProvider,
  ConnectionMode,
  type ReactFlowInstance,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  MousePointer,
  Hand,
  Trash2,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Maximize2,
  Minimize2,
  Sparkles,
  Check,
  X,
} from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { getComponentDefinition } from '../../database/componentsDb';
import { getTemplateById } from '../../database/circuitTemplates';
import { instantiateTemplate } from '../../services/circuitSynthesizer';
import { SchematicNodeTypes, SchematicEdgeTypes } from './schematicTypes';

const STARTER_TEMPLATE_IDS = [
  'basic-voltage-divider',
  'basic-led-5v',
  'int-full-wave-bridge',
  'adv-opamp-inverting',
  'adv-555-astable-led-blinker',
];

const EMPTY_PARAMS = {
  voltages: [],
  resistances: [],
  capacitances: [],
  inductances: [],
  frequencies: [],
};

const snapToGrid = (val: number) => Math.round(val / 24) * 24;

const SchematicEditorInner = () => {
  const {
    circuit,
    setCircuit,
    updateCircuitPositions,
    simulationResults,
    selectedComponent,
    setSelectedComponent,
    validationErrors,
    pendingComponent,
    setPendingComponent,
    loadValidateAndSimulate,
  } = useAppContext();

  const containerRef = useRef<HTMLDivElement>(null);
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<ReactFlowInstance | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [zoomLevel, setZoomLevel] = useState(1);
  const [toolMode, setToolMode] = useState<'select' | 'pan'>('select');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(true);

  const isSyncingFromScrollRef = useRef(false);
  const isSyncingFromViewportRef = useRef(false);
  const extraOffsetRef = useRef({ x: 0, y: 0 });

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (circuit) {
      const newNodes = circuit.components.map((comp) => {
        let valueStr = '';
        if (comp.type.includes('resistor') || comp.type === 'potentiometer' || comp.type === 'ldr' || comp.type === 'thermistor') {
          const r = Number(comp.properties.resistance || 0);
          if (r >= 1e6) valueStr = `${+(r / 1e6).toFixed(2)}MΩ`;
          else if (r >= 1e3) valueStr = `${+(r / 1000).toFixed(2)}kΩ`;
          else if (r > 0) valueStr = `${r}Ω`;
        } else if (['dcSource', 'battery', 'acSource', 'pulseSource'].includes(comp.type)) {
          valueStr = `${comp.properties.voltage || 0}V`;
        } else if (comp.type.includes('capacitor')) {
          const c = Number(comp.properties.capacitance || 0);
          if (c >= 1e-6) valueStr = `${+(c * 1e6).toFixed(2)}μF`;
          else if (c >= 1e-9) valueStr = `${+(c * 1e9).toFixed(2)}nF`;
          else if (c > 0) valueStr = `${+(c * 1e12).toFixed(1)}pF`;
        } else if (comp.type === 'inductor') {
          const l = Number(comp.properties.inductance || 0);
          valueStr = l >= 1e-3 ? `${+(l * 1000).toFixed(1)}mH` : `${+(l * 1e6).toFixed(0)}μH`;
        } else if (comp.type === 'zener' && comp.properties.zenerVoltage) {
          valueStr = `${comp.properties.zenerVoltage}V`;
        }

        const hasError = validationErrors.some((err) => err.componentId === comp.id);

        return {
          id: comp.id,
          type: comp.type in SchematicNodeTypes ? comp.type : 'resistor',
          position: comp.position,
          data: {
            label: comp.label,
            value: valueStr,
            hasError,
            isSelected: selectedComponent === comp.id,
            closed: comp.properties.closed,
            position: comp.properties.position,
          },
        };
      });

      const newEdges = circuit.connections.map((conn, idx) => ({
        id: `e-${conn.source}-${conn.target}-${idx}`,
        source: conn.source,
        sourceHandle: conn.sourcePin,
        target: conn.target,
        targetHandle: conn.targetPin,
        type: 'orthogonalWire',
        data: {
          routedPoints: conn.routedPoints,
          junctionPoints: conn.junctionPoints,
          netName: conn.netName,
        },
        style: { strokeWidth: 2, stroke: '#1e293b' },
      }));

      setNodes(newNodes);
      setEdges(newEdges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [circuit, setNodes, setEdges, validationErrors, selectedComponent]);

  // Auto-center & zoom schematic whenever a new circuit ID is loaded or generated
  const lastFittedCircuitIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!reactFlowInstance || !circuit?.id || circuit.components.length === 0) return;
    if (lastFittedCircuitIdRef.current === circuit.id) return;
    lastFittedCircuitIdRef.current = circuit.id;
    const t = window.setTimeout(() => {
      reactFlowInstance.fitView({ padding: 0.25, duration: 220 });
    }, 40);
    return () => window.clearTimeout(t);
  }, [reactFlowInstance, circuit?.id, circuit?.components.length]);

  const placeComponentAt = useCallback(
    (typeOrId: string, clientX: number, clientY: number) => {
      if (!reactFlowInstance) return;
      const def = getComponentDefinition(typeOrId);
      const compType = def?.type || typeOrId;

      const position = reactFlowInstance.screenToFlowPosition({ x: clientX, y: clientY });
      const snappedPosition = { x: snapToGrid(position.x), y: snapToGrid(position.y) };

      const existingCount = circuit?.components.filter((c) => c.type === compType).length || 0;
      const prefix = def?.kicadRefPrefix || compType.slice(0, 1).toUpperCase();
      const label = compType === 'ground' ? 'GND' : `${prefix}${existingCount + 1}`;
      const newId = `${compType}_${Date.now()}_${existingCount + 1}`;

      const newComponent = {
        id: newId,
        type: compType,
        position: snappedPosition,
        label,
        properties: def
          ? { ...def.defaultProperties }
          : compType === 'resistor'
          ? { resistance: 1000 }
          : compType === 'dcSource'
          ? { voltage: 5 }
          : {},
      };

      if (circuit) {
        setCircuit({
          ...circuit,
          components: [...circuit.components, newComponent],
        });
      } else {
        setCircuit({
          id: `circuit_${Date.now()}`,
          name: 'New Circuit',
          components: [newComponent],
          connections: [],
        });
      }
      setSelectedComponent(newId);
    },
    [circuit, reactFlowInstance, setCircuit, setSelectedComponent]
  );

  const onConnect = useCallback(
    (params: any) => {
      const sourceHandle = params.sourceHandle?.replace('-t', '') || 'right';
      const targetHandle = params.targetHandle?.replace('-t', '') || 'left';

      const newEdge = { ...params, sourceHandle, targetHandle, type: 'step', style: { strokeWidth: 2, stroke: '#1e293b' } };
      setEdges((eds) => addEdge(newEdge, eds));
      if (circuit) {
        setCircuit({
          ...circuit,
          connections: [
            ...circuit.connections,
            {
              source: params.source,
              sourcePin: sourceHandle,
              target: params.target,
              targetPin: targetHandle,
            },
          ],
        });
      }
    },
    [setEdges, circuit, setCircuit]
  );

  const onEdgesDelete = useCallback(
    (edgesToDelete: any[]) => {
      if (circuit) {
        const edgeIds = edgesToDelete.map((e) => e.id);
        const newConnections = circuit.connections.filter((conn, idx) => {
          const id = `e-${conn.source}-${conn.target}-${idx}`;
          return !edgeIds.includes(id);
        });
        setCircuit({
          ...circuit,
          connections: newConnections,
        });
      }
    },
    [circuit, setCircuit]
  );

  const onNodesDelete = useCallback(
    (nodesToDelete: any[]) => {
      if (circuit) {
        const nodeIds = nodesToDelete.map((n) => n.id);
        setCircuit({
          ...circuit,
          components: circuit.components.filter((c) => !nodeIds.includes(c.id)),
          connections: circuit.connections.filter((conn) => !nodeIds.includes(conn.source) && !nodeIds.includes(conn.target)),
        });
        setSelectedComponent(null);
      }
    },
    [circuit, setCircuit, setSelectedComponent]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!circuit || !selectedComponent) return;
    setCircuit({
      ...circuit,
      components: circuit.components.filter((c) => c.id !== selectedComponent),
      connections: circuit.connections.filter(
        (conn) => conn.source !== selectedComponent && conn.target !== selectedComponent
      ),
    });
    setSelectedComponent(null);
  }, [circuit, selectedComponent, setCircuit, setSelectedComponent]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const rawData = event.dataTransfer.getData('application/reactflow');
      if (!rawData || !reactFlowWrapper.current) return;
      placeComponentAt(rawData, event.clientX, event.clientY);
    },
    [placeComponentAt]
  );

  const onNodeClick = useCallback(
    (_: any, node: any) => {
      setSelectedComponent(node.id);
    },
    [setSelectedComponent]
  );

  const onPaneClick = useCallback(
    (event: React.MouseEvent) => {
      setSelectedComponent(null);
      if (pendingComponent) {
        placeComponentAt(pendingComponent, event.clientX, event.clientY);
        setPendingComponent(null);
      }
    },
    [setSelectedComponent, pendingComponent, placeComponentAt, setPendingComponent]
  );

  const onNodeDragStop = useCallback(
    (_: any, node: any) => {
      updateCircuitPositions(node.id, node.position);
    },
    [updateCircuitPositions]
  );

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const workspaceBounds = useMemo(() => {
    const PADDING = 400;
    const MIN_WIDTH = 2400;
    const MIN_HEIGHT = 1600;

    if (nodes.length === 0) {
      return { originX: 0, originY: 0, width: MIN_WIDTH, height: MIN_HEIGHT };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of nodes) {
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + 160);
      maxY = Math.max(maxY, node.position.y + 120);
    }

    const originX = Math.min(0, minX - PADDING);
    const originY = Math.min(0, minY - PADDING);
    const width = Math.max(MIN_WIDTH, maxX + PADDING - originX);
    const height = Math.max(MIN_HEIGHT, maxY + PADDING - originY);

    return { originX, originY, width, height };
  }, [nodes]);

  const virtualWidth = Math.max(viewportSize.width + 400, workspaceBounds.width * zoomLevel);
  const virtualHeight = Math.max(viewportSize.height + 400, workspaceBounds.height * zoomLevel);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !reactFlowInstance || isSyncingFromScrollRef.current) return;

    const viewport = reactFlowInstance.getViewport();
    const rawScrollLeft = -workspaceBounds.originX * viewport.zoom - viewport.x;
    const rawScrollTop = -workspaceBounds.originY * viewport.zoom - viewport.y;

    extraOffsetRef.current = {
      x: rawScrollLeft < 0 ? -rawScrollLeft : 0,
      y: rawScrollTop < 0 ? -rawScrollTop : 0,
    };

    const targetScrollLeft = Math.max(0, rawScrollLeft);
    const targetScrollTop = Math.max(0, rawScrollTop);

    if (Math.abs(el.scrollLeft - targetScrollLeft) >= 1 || Math.abs(el.scrollTop - targetScrollTop) >= 1) {
      isSyncingFromViewportRef.current = true;
      el.scrollLeft = targetScrollLeft;
      el.scrollTop = targetScrollTop;
      requestAnimationFrame(() => {
        isSyncingFromViewportRef.current = false;
      });
    }
  }, [workspaceBounds.originX, workspaceBounds.originY, reactFlowInstance]);

  const handleScroll = useCallback(() => {
    if (isSyncingFromViewportRef.current) return;
    const el = scrollContainerRef.current;
    if (!el || !reactFlowInstance) return;

    const currentViewport = reactFlowInstance.getViewport();
    const nextX = -workspaceBounds.originX * currentViewport.zoom - el.scrollLeft + extraOffsetRef.current.x;
    const nextY = -workspaceBounds.originY * currentViewport.zoom - el.scrollTop + extraOffsetRef.current.y;

    if (Math.abs(currentViewport.x - nextX) < 0.5 && Math.abs(currentViewport.y - nextY) < 0.5) {
      return;
    }

    isSyncingFromScrollRef.current = true;
    reactFlowInstance.setViewport({ x: nextX, y: nextY, zoom: currentViewport.zoom });
    requestAnimationFrame(() => {
      isSyncingFromScrollRef.current = false;
    });
  }, [reactFlowInstance, workspaceBounds]);

  const handleMove = useCallback(
    (_: any, viewport: { x: number; y: number; zoom: number }) => {
      setZoomLevel(viewport.zoom);
      if (isSyncingFromScrollRef.current) return;

      const el = scrollContainerRef.current;
      if (!el) return;

      const rawScrollLeft = -workspaceBounds.originX * viewport.zoom - viewport.x;
      const rawScrollTop = -workspaceBounds.originY * viewport.zoom - viewport.y;

      extraOffsetRef.current = {
        x: rawScrollLeft < 0 ? -rawScrollLeft : 0,
        y: rawScrollTop < 0 ? -rawScrollTop : 0,
      };

      const targetScrollLeft = Math.max(0, rawScrollLeft);
      const targetScrollTop = Math.max(0, rawScrollTop);

      if (Math.abs(el.scrollLeft - targetScrollLeft) >= 1 || Math.abs(el.scrollTop - targetScrollTop) >= 1) {
        isSyncingFromViewportRef.current = true;
        el.scrollLeft = targetScrollLeft;
        el.scrollTop = targetScrollTop;
        requestAnimationFrame(() => {
          isSyncingFromViewportRef.current = false;
        });
      }
    },
    [workspaceBounds]
  );

  const pendingDef = pendingComponent ? getComponentDefinition(pendingComponent) : undefined;
  const starterTemplates = useMemo(
    () => STARTER_TEMPLATE_IDS.map((id) => getTemplateById(id)).filter((t): t is NonNullable<typeof t> => Boolean(t)),
    []
  );

  return (
    <div ref={containerRef} className="w-full h-full relative overflow-hidden bg-white">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`w-full h-full overflow-auto relative ${pendingComponent ? 'cursor-crosshair' : ''}`}
      >
        <div style={{ width: `${virtualWidth}px`, height: `${virtualHeight}px`, position: 'relative' }}>
          <div
            ref={reactFlowWrapper}
            className="sticky top-0 left-0"
            style={{
              width: viewportSize.width ? `${viewportSize.width}px` : '100%',
              height: viewportSize.height ? `${viewportSize.height}px` : '100%',
            }}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onEdgesDelete={onEdgesDelete}
              onNodesDelete={onNodesDelete}
              connectionMode={ConnectionMode.Loose}
              snapToGrid={true}
              snapGrid={[24, 24]}
              onInit={setReactFlowInstance}
              onDrop={onDrop}
              onDragOver={onDragOver}
              onNodeClick={onNodeClick}
              onPaneClick={onPaneClick}
              onNodeDragStop={onNodeDragStop}
              onMove={handleMove}
              nodeTypes={SchematicNodeTypes}
              edgeTypes={SchematicEdgeTypes}
              panOnScroll={false}
              zoomOnScroll={false}
              preventScrolling={false}
              panOnDrag={toolMode === 'pan' ? true : [1, 2]}
              selectionOnDrag={toolMode === 'select'}
              minZoom={0.25}
              maxZoom={3}
              defaultViewport={{ x: 0, y: 0, zoom: 1 }}
            >
              <Background variant={BackgroundVariant.Lines} gap={24} lineWidth={0.6} color="#e2e8f0" />
              <Controls
                position="bottom-left"
                showInteractive={false}
                className="bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md rounded-xl overflow-hidden"
              />
            </ReactFlow>
          </div>
        </div>
      </div>

      {/* Empty-state starter card */}
      {showWelcome && (!circuit || circuit.components.length === 0) && !pendingComponent && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 p-6">
          <div className="relative bg-white/95 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-xl p-6 max-w-md w-full text-center pointer-events-auto">
            <button
              type="button"
              onClick={() => setShowWelcome(false)}
              aria-label="Close welcome panel"
              title="Close"
              className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 shadow-md shadow-blue-500/20 flex items-center justify-center mx-auto mb-3.5">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight">Start Building Your Circuit</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Describe any circuit in the AI bar above, drag parts from the left palette, or launch a verified starter:
            </p>
            <div className="flex flex-wrap justify-center gap-2 mt-4">
              {starterTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => loadValidateAndSimulate(instantiateTemplate(tpl, EMPTY_PARAMS))}
                  className="px-3 py-1.5 text-[11px] font-semibold bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-300 rounded-full shadow-2xs transition-all"
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Active placement pill */}
      {pendingDef && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-blue-600 text-white px-3.5 py-1.5 rounded-full shadow-lg flex items-center gap-2 text-xs font-medium z-20">
          <span>
            Click canvas to place <strong>{pendingDef.name.split('(')[0].trim()}</strong>
          </span>
          <button
            type="button"
            onClick={() => setPendingComponent(null)}
            className="text-blue-100 hover:text-white text-[11px] font-bold underline"
          >
            Esc
          </button>
        </div>
      )}

      {/* Floating Left Toolbar */}
      <div className="absolute left-3.5 top-3.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-sm flex flex-col p-1 z-10 gap-0.5">
        <button
          type="button"
          onClick={() => setToolMode('select')}
          title="Select & Wire mode"
          className={`p-1.5 rounded-lg flex justify-center transition-colors ${
            toolMode === 'select' ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-50'
          }`}
        >
          <MousePointer className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setToolMode('pan')}
          title="Pan canvas mode"
          className={`p-1.5 rounded-lg flex justify-center transition-colors ${
            toolMode === 'pan' ? 'bg-blue-50 text-blue-600' : 'text-slate-500 hover:bg-slate-50'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
        </button>
        <div className="w-4 h-px bg-slate-200 mx-auto my-0.5" />
        <button
          type="button"
          onClick={handleDeleteSelected}
          disabled={!selectedComponent}
          title="Delete selected component"
          className="p-1.5 rounded-lg flex justify-center text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <div className="w-4 h-px bg-slate-200 mx-auto my-0.5" />
        <button
          type="button"
          onClick={() => reactFlowInstance?.zoomIn()}
          title="Zoom in"
          className="p-1.5 rounded-lg flex justify-center text-slate-500 hover:bg-slate-50 transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => reactFlowInstance?.zoomOut()}
          title="Zoom out"
          className="p-1.5 rounded-lg flex justify-center text-slate-500 hover:bg-slate-50 transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => reactFlowInstance?.fitView({ padding: 0.2 })}
          title="Fit circuit to view"
          className="p-1.5 rounded-lg flex justify-center text-slate-500 hover:bg-slate-50 transition-colors"
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
        <div className="text-[9px] font-mono font-bold text-slate-400 text-center py-0.5">
          {Math.round(zoomLevel * 100)}%
        </div>
        <div className="w-4 h-px bg-slate-200 mx-auto my-0.5" />
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen schematic'}
          className="p-1.5 rounded-lg flex justify-center text-slate-500 hover:bg-slate-50 transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Validation Status Pill */}
      {circuit && circuit.components.length > 0 && validationErrors.length === 0 && (
        <div className="absolute top-3.5 right-4 bg-emerald-50/95 backdrop-blur-sm border border-emerald-200 rounded-xl px-3 py-2 flex items-center space-x-2 shadow-sm z-10 pointer-events-none">
          <div className="w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 text-white stroke-[3]" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-emerald-800 leading-tight">Circuit Valid</div>
            <div className="text-[10px] text-emerald-600">All connections verified</div>
          </div>
        </div>
      )}

      {circuit && circuit.components.length > 0 && validationErrors.length > 0 && (
        <div className="absolute top-3.5 right-4 bg-red-50/95 backdrop-blur-sm border border-red-200 rounded-xl px-3 py-2 flex items-start space-x-2 shadow-sm z-10 pointer-events-none max-w-xs">
          <div className="w-5 h-5 bg-red-500 rounded-full flex items-center justify-center mt-0.5 shrink-0">
            <X className="w-3 h-3 text-white stroke-[3]" />
          </div>
          <div>
            <div className="text-[11px] font-bold text-red-800 leading-tight">Validation Issues</div>
            <div className="text-[10px] text-red-600 mt-0.5 space-y-0.5">
              {validationErrors.map((err, i) => (
                <div key={i}>• {err.message}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Docked Live Telemetry Readout */}
      {simulationResults && simulationResults.vout !== undefined && !simulationResults.error && (
        <div className="absolute bottom-3.5 right-4 bg-slate-900/90 backdrop-blur-sm text-white text-[11px] font-mono px-3 py-1.5 rounded-lg shadow-lg z-10 pointer-events-none flex items-center gap-3">
          <span>
            <span className="text-slate-400">Vin </span>
            <strong>{(simulationResults.vin ?? 0).toFixed(2)}V</strong>
          </span>
          <span className="text-slate-600">|</span>
          <span>
            <span className="text-blue-300">Vout </span>
            <strong>{simulationResults.vout.toFixed(2)}V</strong>
          </span>
          <span className="text-slate-600">|</span>
          <span>
            <span className="text-purple-300">I </span>
            <strong>{(simulationResults.totalCurrentMa ?? 0).toFixed(2)}mA</strong>
          </span>
        </div>
      )}
    </div>
  );
};

const SchematicEditor = () => (
  <ReactFlowProvider>
    <SchematicEditorInner />
  </ReactFlowProvider>
);

export default SchematicEditor;
