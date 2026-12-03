import React from 'react';
import { useAppContext } from '../../context/AppContext';

const Layout2D: React.FC = () => {
  const { circuit } = useAppContext();

  if (!circuit || circuit.components.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 bg-slate-50">
        No circuit components to display in 2D PCB Layout.
      </div>
    );
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  circuit.components.forEach((c) => {
    minX = Math.min(minX, c.position.x);
    minY = Math.min(minY, c.position.y);
    maxX = Math.max(maxX, c.position.x);
    maxY = Math.max(maxY, c.position.y);
  });

  const offsetX = minX < 60 ? 60 - minX : 0;
  const offsetY = minY < 60 ? 60 - minY : 0;
  const boardWidth = Math.max(760, maxX + offsetX + 160);
  const boardHeight = Math.max(480, maxY + offsetY + 160);

  return (
    <div className="w-full h-full relative bg-[#0f172a]">
      <div
        className="w-full h-full overflow-auto overscroll-contain relative custom-scrollbar"
        style={{ backgroundImage: 'radial-gradient(#334155 1px, transparent 1px)', backgroundSize: '20px 20px' }}
      >
        <div className="p-6" style={{ width: boardWidth, height: boardHeight }}>
          <div className="w-full h-full bg-[#1e293b]/85 border border-[#334155] rounded-xl shadow-inner relative overflow-hidden">
            <svg className="absolute inset-0 pointer-events-none" style={{ width: '100%', height: '100%' }}>
              {circuit.connections.map((conn, idx) => {
                const source = circuit.components.find((c) => c.id === conn.source);
                const target = circuit.components.find((c) => c.id === conn.target);
                if (!source || !target) return null;

                const x1 = source.position.x + offsetX;
                const y1 = source.position.y + offsetY;
                const x2 = target.position.x + offsetX;
                const y2 = target.position.y + offsetY;

                return (
                  <g key={idx}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fbbf24" strokeWidth="4" strokeLinecap="round" opacity="0.8" />
                    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fef3c7" strokeWidth="1.5" strokeLinecap="round" opacity="0.9" />
                  </g>
                );
              })}
            </svg>

            {circuit.components.map((comp) => (
              <div
                key={comp.id}
                className="absolute flex items-center justify-center transition-transform duration-200 hover:scale-110"
                style={{
                  left: comp.position.x + offsetX,
                  top: comp.position.y + offsetY,
                  width: 44,
                  height: 44,
                  transform: 'translate(-22px, -22px)',
                }}
                title={comp.label || comp.type}
              >
                <div className="w-9 h-9 bg-[#334155] border-2 border-[#94a3b8] rounded shadow-lg flex flex-col items-center justify-between py-1 relative">
                  <div className="w-4 h-1.5 bg-[#fbbf24] rounded-sm absolute -top-1" />
                  <div className="w-4 h-1.5 bg-[#fbbf24] rounded-sm absolute -bottom-1" />
                  <span className="text-[7px] font-bold text-[#e2e8f0] uppercase truncate w-full text-center px-0.5">
                    {comp.type.replace('Source', '').substring(0, 4)}
                  </span>
                  <span className="text-[6px] text-[#cbd5e1] truncate max-w-full px-0.5">
                    {comp.label || comp.id.substring(0, 4)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="absolute bottom-3.5 left-3.5 bg-slate-900/90 text-slate-100 px-3.5 py-2 rounded-lg text-[11px] shadow-xl border border-slate-700/70 flex items-center space-x-3 backdrop-blur-sm pointer-events-none">
        <div className="flex items-center">
          <div className="w-3 h-3 bg-[#334155] border border-[#94a3b8] rounded mr-1.5" />
          <span>Footprint</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-1 bg-[#fbbf24] rounded-full mr-1.5" />
          <span>Copper Trace</span>
        </div>
      </div>
    </div>
  );
};

export default Layout2D;
