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
  const startMatch =
    Array.isArray(pts) &&
    pts.length >= 2 &&
    Math.hypot(pts[0].x - sourceX, pts[0].y - sourceY) <= 24 &&
    Math.hypot(pts[pts.length - 1].x - targetX, pts[pts.length - 1].y - targetY) <= 24;

  if (startMatch && pts) {
    // Preserve ELK orthogonal bend points while guaranteeing strict 90-degree H/V segments from exact handle coords
    const adjusted = pts.map((p) => ({ ...p }));
    adjusted[0] = { x: sourceX, y: sourceY };
    adjusted[adjusted.length - 1] = { x: targetX, y: targetY };

    if (adjusted.length >= 3) {
      const dx0 = Math.abs(pts[1].x - pts[0].x);
      const dy0 = Math.abs(pts[1].y - pts[0].y);
      if (dx0 >= dy0) adjusted[1].y = sourceY;
      else adjusted[1].x = sourceX;

      const last = adjusted.length - 1;
      const dxN = Math.abs(pts[last].x - pts[last - 1].x);
      const dyN = Math.abs(pts[last].y - pts[last - 1].y);
      if (dxN >= dyN) adjusted[last - 1].y = targetY;
      else adjusted[last - 1].x = targetX;
    }

    edgePath = adjusted.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
  } else {
    const [smoothPath] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition,
      targetX,
      targetY,
      targetPosition,
      borderRadius: 6,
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
