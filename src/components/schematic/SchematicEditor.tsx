import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from 'react';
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
  type Edge
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useAppContext } from '../../context/AppContext';
import { getComponentDefinition } from '../../database/componentsDb';
import { SchematicNodeTypes } from './ComponentNodes';

const SchematicEditorInner = () => {
  const { circuit, setCircuit, simulationResults, setSelectedComponent, validationErrors, pendingComponent, setPendingComponent } = useAppContext();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<ReactFlowInstance | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [zoomLevel, setZoomLevel] = useState(1);
  const isSyncingFromScrollRef = useRef(false);
  const isSyncingFromViewportRef = useRef(false);
  const extraOffsetRef = useRef({ x: 0, y: 0 });
  
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  useEffect(() => {
    if (circuit) {
      const newNodes = circuit.components.map(comp => {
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
        
        const hasError = validationErrors.some(err => err.componentId === comp.id);
        
        return {
          id: comp.id,
          type: (comp.type in SchematicNodeTypes ? comp.type : 'resistor'),
          position: comp.position,
          data: { label: comp.label, value: valueStr, hasError }
        };
      });

      const newEdges = circuit.connections.map((conn, idx) => ({
        id: `e-${conn.source}-${conn.target}-${idx}`,
        source: conn.source,
        sourceHandle: conn.sourcePin,
        target: conn.target,
        targetHandle: conn.targetPin,
        type: 'step',
        style: { strokeWidth: 2, stroke: '#1f2937' }
      }));

      setNodes(newNodes);
      setEdges(newEdges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [circuit, setNodes, setEdges, validationErrors]);

  const onConnect = useCallback(
    (params: any) => {
      // Normalize handle IDs (remove -t suffix if they dragged to a target handle)
      const sourceHandle = params.sourceHandle?.replace('-t', '') || 'right';
      const targetHandle = params.targetHandle?.replace('-t', '') || 'left';
      
      const newEdge = { ...params, sourceHandle, targetHandle, type: 'step', style: { strokeWidth: 2, stroke: '#1f2937' } };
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
              targetPin: targetHandle
            }
          ]
        });
      }
    },
    [setEdges, circuit, setCircuit]
  );

  const onEdgesDelete = useCallback(
    (edgesToDelete: any[]) => {
      if (circuit) {
        const edgeIds = edgesToDelete.map(e => e.id);
        const newConnections = circuit.connections.filter((conn, idx) => {
           const id = `e-${conn.source}-${conn.target}-${idx}`;
           return !edgeIds.includes(id);
        });
        setCircuit({
          ...circuit,
          connections: newConnections
        });
      }
    },
    [circuit, setCircuit]
  );
  
  const onNodesDelete = useCallback(
    (nodesToDelete: any[]) => {
      if (circuit) {
        const nodeIds = nodesToDelete.map(n => n.id);
        setCircuit({
          ...circuit,
          components: circuit.components.filter(c => !nodeIds.includes(c.id)),
          connections: circuit.connections.filter(conn => 
            !nodeIds.includes(conn.source) && !nodeIds.includes(conn.target)
          )
        });
        setSelectedComponent(null);
      }
    },
    [circuit, setCircuit, setSelectedComponent]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const rawData = event.dataTransfer.getData('application/reactflow');
      if (typeof rawData === 'undefined' || !rawData || !reactFlowInstance || !reactFlowWrapper.current) {
        return;
      }

      const def = getComponentDefinition(rawData);
      const type = def?.type || rawData;

      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      // Snap to grid (24px)
      const snapToGrid = (val: number) => Math.round(val / 24) * 24;
      const snappedPosition = {
        x: snapToGrid(position.x),
        y: snapToGrid(position.y),
      };

      const newId = `${type}_${Date.now()}`;
      const newComponent = {
        id: newId,
        type: type,
        position: snappedPosition,
        label: def?.name.split('(')[0].trim() || (type.charAt(0).toUpperCase() + type.slice(1)),
        properties: def ? { ...def.defaultProperties } : type === 'resistor' ? { resistance: 1000 } : type === 'dcSource' ? { voltage: 5 } : {}
      };

      if (circuit) {
        setCircuit({
           ...circuit,
           components: [...circuit.components, newComponent]
        });
      } else {
        setCircuit({
           id: `circuit_${Date.now()}`,
           name: "New Circuit",
           components: [newComponent],
           connections: []
        });
      }
    },
    [circuit, setCircuit, reactFlowInstance]
  );

  const onNodeClick = useCallback((_: any, node: any) => {
    setSelectedComponent(node.id);
  }, [setSelectedComponent]);

  const onPaneClick = useCallback((event: React.MouseEvent) => {
    setSelectedComponent(null);

    if (pendingComponent && reactFlowInstance) {
      const def = getComponentDefinition(pendingComponent);
      const compType = def?.type || pendingComponent;
      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const snapToGrid = (val: number) => Math.round(val / 24) * 24;
      const snappedPosition = {
        x: snapToGrid(position.x),
        y: snapToGrid(position.y),
      };

      const newId = `${compType}_${Date.now()}`;
      const newComponent = {
        id: newId,
        type: compType,
        position: snappedPosition,
        label: def?.name.split('(')[0].trim() || (compType.charAt(0).toUpperCase() + compType.slice(1)),
        properties: def ? { ...def.defaultProperties } : compType === 'resistor' ? { resistance: 1000 } : compType === 'dcSource' ? { voltage: 5 } : {}
      };

      if (circuit) {
        setCircuit({
           ...circuit,
           components: [...circuit.components, newComponent]
        });
      } else {
        setCircuit({
           id: `circuit_${Date.now()}`,
           name: "New Circuit",
           components: [newComponent],
           connections: []
        });
      }
      
      setPendingComponent(null);
    }
  }, [setSelectedComponent, pendingComponent, reactFlowInstance, circuit, setCircuit, setPendingComponent]);

  const onNodeDragStop = useCallback((_: any, node: any) => {
    if (circuit) {
      setCircuit({
        ...circuit,
        components: circuit.components.map(c => 
          c.id === node.id ? { ...c, position: node.position } : c
        )
      });
    }
  }, [circuit, setCircuit]);

  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      setViewportSize({
        width: el.clientWidth,
        height: el.clientHeight,
      });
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
      return {
        originX: 0,
        originY: 0,
        width: MIN_WIDTH,
        height: MIN_HEIGHT,
      };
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

  // Keep native scrollbars aligned when circuit bounds expand past negative coordinates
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
    reactFlowInstance.setViewport({
      x: nextX,
      y: nextY,
      zoom: currentViewport.zoom,
    });
    requestAnimationFrame(() => {
      isSyncingFromScrollRef.current = false;
    });
  }, [reactFlowInstance, workspaceBounds]);

  const handleMove = useCallback((_: any, viewport: { x: number; y: number; zoom: number }) => {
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
  }, [workspaceBounds]);

  return (
    <div className="w-full h-full relative overflow-hidden">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="w-full h-full overflow-auto relative"
      >
        <div
          style={{
            width: `${virtualWidth}px`,
            height: `${virtualHeight}px`,
            position: 'relative',
          }}
        >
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
              panOnScroll={false}
              zoomOnScroll={false}
              preventScrolling={false}
              panOnDrag={[1, 2]}
              selectionOnDrag={true}
              minZoom={0.1}
              maxZoom={4}
              defaultViewport={{ x: 0, y: 0, zoom: 1 }}
            >
              <Background variant={BackgroundVariant.Dots} gap={24} size={1.5} color="#cbd5e1" />
              <Controls position="bottom-left" showInteractive={false} className="bg-white border-gray-200 shadow-sm rounded-md overflow-hidden" />
            </ReactFlow>
          </div>
        </div>
      </div>

      {/* Floating Toolbar (Left) */}
      <div className="absolute left-4 top-4 bg-white border border-gray-200 rounded-lg shadow-sm flex flex-col py-1 z-10 w-8">
         <button className="p-2 text-blue-500 hover:bg-gray-50 flex justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/><path d="M13 13l6 6"/></svg></button>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg></button>
         <div className="w-4 h-px bg-gray-200 mx-auto my-1"></div>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 8v8"/><path d="M8 12h8"/></svg></button>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg></button>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>
         <div className="w-4 h-px bg-gray-200 mx-auto my-1"></div>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center" onClick={() => reactFlowInstance?.zoomIn()}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg></button>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center" onClick={() => reactFlowInstance?.zoomOut()}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/></svg></button>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center" onClick={() => reactFlowInstance?.fitView()}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg></button>
         <div className="text-[8px] font-bold text-gray-400 text-center py-1">{Math.round(zoomLevel * 100)}%</div>
         <div className="w-4 h-px bg-gray-200 mx-auto my-1"></div>
         <button className="p-2 text-gray-500 hover:bg-gray-50 flex justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg></button>
      </div>
      
      {circuit && circuit.components.length > 0 && validationErrors && validationErrors.length === 0 && (
        <div className="absolute top-4 right-6 bg-green-50 border border-green-200 rounded-lg p-2.5 flex items-start space-x-2 shadow-sm z-10 pointer-events-none">
          <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center mt-0.5">
             <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
          </div>
          <div>
             <div className="text-xs font-bold text-green-700 leading-tight">Circuit Valid</div>
             <div className="text-[10px] text-green-600">No errors found</div>
          </div>
        </div>
      )}

      {circuit && circuit.components.length > 0 && validationErrors && validationErrors.length > 0 && (
        <div className="absolute top-4 right-6 bg-red-50 border border-red-200 rounded-lg p-2.5 flex items-start space-x-2 shadow-sm z-10 pointer-events-none max-w-xs">
          <div className="w-5 h-5 bg-red-500 rounded-full flex items-center justify-center mt-0.5 shrink-0">
             <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </div>
          <div>
             <div className="text-xs font-bold text-red-700 leading-tight">Validation Failed</div>
             <div className="text-[10px] text-red-600 mt-1 space-y-1">
               {validationErrors.map((err, i) => (
                 <div key={i}>• {err.message}</div>
               ))}
             </div>
          </div>
        </div>
      )}
      
      {simulationResults && simulationResults.vout !== undefined && !simulationResults.error && (
        <div className="absolute top-[30%] right-[30%] bg-blue-500 text-white text-[10px] font-bold px-2 py-1 rounded shadow-sm z-10 translate-x-12 -translate-y-8 pointer-events-none">
          Vout = {simulationResults.vout.toFixed(2)}V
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
