import React from 'react';
import { BaseEdge, getSmoothStepPath, type EdgeProps } from '@xyflow/react';

export interface OrthogonalWireData {
  routedPoints?: Array<{ x: number; y: number }>;
  junctionPoints?: Array<{ x: number; y: number }>;
  netName?: string;
}

export const OrthogonalWireEdge: React.FC<EdgeProps> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  data,
}) => {
  const wireData = (data || {}) as OrthogonalWireData;
  const pts = wireData.routedPoints;

  let edgePath: string;
  if (Array.isArray(pts) && pts.length >= 2) {
    // Anchor exact endpoints to React Flow handle coordinates while preserving ELK orthogonal bend points
    const middle = pts.slice(1, -1);
    const full = [{ x: sourceX, y: sourceY }, ...middle, { x: targetX, y: targetY }];
    edgePath = full.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
  } else {
    const [smoothPath] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 0,
    });
    edgePath = smoothPath;
  }

  const junctions = Array.isArray(wireData.junctionPoints) ? wireData.junctionPoints : [];

  return (
    <g>
      <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} style={style} />
      {junctions.map((jp, idx) => (
        <circle key={`${id}-jp-${idx}`} cx={jp.x} cy={jp.y} r={3.5} fill="#0f172a" />
      ))}
    </g>
  );
};

export const SchematicEdgeTypes = {
  orthogonalWire: OrthogonalWireEdge,
};
