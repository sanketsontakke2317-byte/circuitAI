import React from 'react';
import { useAppContext } from '../../context/AppContext';

const Layout2D: React.FC = () => {
  const { circuit } = useAppContext();

  if (!circuit || circuit.components.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-gray-400 bg-[#f8fafc]">
        No circuit components to display in 2D Layout.
      </div>
    );
  }

  let maxX = 0;
  let maxY = 0;
  circuit.components.forEach(c => {
    if (c.position.x > maxX) maxX = c.position.x;
    if (c.position.y > maxY) maxY = c.position.y;
  });

  const boardWidth = Math.max(800, maxX + 200);
  const boardHeight = Math.max(600, maxY + 200);

  return (
    <div className="w-full h-full overflow-auto overscroll-contain relative bg-[#0f172a]" style={{ backgroundImage: 'radial-gradient(#334155 1px, transparent 1px)', backgroundSize: '20px 20px' }}>
      <div className="p-8" style={{ width: boardWidth, height: boardHeight }}>
        <div className="w-full h-full bg-[#1e293b]/80 border border-[#334155] rounded-lg shadow-inner relative overflow-hidden">
          
          {/* Connections as PCB traces */}
          <svg className="absolute inset-0 pointer-events-none" style={{ width: '100%', height: '100%' }}>
            {circuit.connections.map((conn, idx) => {
              const source = circuit.components.find(c => c.id === conn.source);
              const target = circuit.components.find(c => c.id === conn.target);
              if (!source || !target) return null;
              
              const x1 = source.position.x + 20;
              const y1 = source.position.y + 20;
              const x2 = target.position.x + 20;
              const y2 = target.position.y + 20;
              
              return (
                <g key={idx}>
                  <line 
                    x1={x1} y1={y1} x2={x2} y2={y2}
                    stroke="#fbbf24" // gold trace
                    strokeWidth="4"
                    strokeLinecap="round"
                    opacity="0.8"
                  />
                  <line 
                    x1={x1} y1={y1} x2={x2} y2={y2}
                    stroke="#fef3c7" // light gold highlight
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    opacity="0.9"
                  />
                </g>
              );
            })}
          </svg>
          
          {/* Components as PCB Footprints */}
          {circuit.components.map(comp => (
            <div 
              key={comp.id}
              className="absolute flex items-center justify-center transition-all duration-300 hover:scale-110"
              style={{
                left: comp.position.x,
                top: comp.position.y,
                width: 40,
                height: 40,
                transform: 'translate(-20px, -20px)' // Center footprint on coordinate
              }}
              title={comp.label || comp.type}
            >
              <div className="w-[32px] h-[32px] bg-[#334155] border-2 border-[#94a3b8] rounded shadow-lg flex flex-col items-center justify-between py-1 relative">
                {/* Surface mount pads */}
                <div className="w-4 h-1.5 bg-[#fbbf24] rounded-sm absolute -top-1"></div>
                <div className="w-4 h-1.5 bg-[#fbbf24] rounded-sm absolute -bottom-1"></div>
                
                <span className="text-[7px] font-bold text-[#e2e8f0] uppercase truncate w-full text-center px-1">
                  {comp.type.replace('Source', '').substring(0, 4)}
                </span>
                <span className="text-[6px] text-[#94a3b8] truncate">
                  {comp.label || comp.id.substring(0,4)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
      
      {/* Legend / Overlay */}
      <div className="absolute bottom-4 left-4 bg-gray-900/90 text-[#f8fafc] px-4 py-2.5 rounded-lg text-xs shadow-xl border border-gray-700/50 flex items-center space-x-3 backdrop-blur-sm">
        <div className="flex items-center">
          <div className="w-3 h-3 bg-[#334155] border border-[#94a3b8] rounded mr-1.5"></div>
          <span>Footprint</span>
        </div>
        <div className="flex items-center">
          <div className="w-4 h-1 bg-[#fbbf24] rounded-full mr-1.5"></div>
          <span>Trace</span>
        </div>
      </div>
    </div>
  );
};

export default Layout2D;
