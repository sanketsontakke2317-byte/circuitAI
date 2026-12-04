import React from 'react';
import { Handle, Position } from '@xyflow/react';

const PinHandles = ({
  id,
  position,
  hasError,
  style,
}: {
  id: string;
  position: Position;
  hasError?: boolean;
  style?: React.CSSProperties;
}) => (
  <>
    <Handle
      type="source"
      id={id}
      position={position}
      style={style}
      className={`w-2.5 h-2.5 border-2 border-white rounded-full z-10 ${
        hasError ? 'bg-red-500' : 'bg-blue-500'
      }`}
    />
    <Handle
      type="target"
      id={`${id}-t`}
      position={position}
      style={style}
      className="w-2.5 h-2.5 bg-blue-500 border-2 border-white rounded-full z-10 opacity-0"
    />
  </>
);

const nodeShellClass = (data: any) =>
  `rounded-md transition-all ${
    data?.hasError
      ? 'bg-red-50 outline outline-2 outline-red-500'
      : data?.isSelected
      ? 'bg-blue-50/60 outline outline-2 outline-blue-500 shadow-sm'
      : 'hover:bg-slate-50/80'
  }`;

const HorizontalNode = ({ data, children, width, height }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    {data.value && <div className="text-[9px] text-slate-500 mb-0.5 whitespace-nowrap font-mono">{data.value}</div>}
    <div className="relative flex items-center justify-center" style={{ width, height }}>
      <PinHandles id="left" position={Position.Left} hasError={data.hasError} />
      <div className={data.hasError ? 'text-red-500' : ''}>{children}</div>
      <PinHandles id="right" position={Position.Right} hasError={data.hasError} />
    </div>
  </div>
);

const VerticalNode = ({ data, children, width, height }: any) => (
  <div className={`flex flex-row items-center justify-center p-1 ${nodeShellClass(data)}`}>
    <div className="flex flex-col items-end mr-2">
      <div className="text-[10px] font-bold text-slate-800 whitespace-nowrap">{data.label}</div>
      {data.value && <div className="text-[9px] text-slate-500 whitespace-nowrap font-mono">{data.value}</div>}
    </div>
    <div className="relative flex flex-col items-center justify-center" style={{ width, height }}>
      <PinHandles id="top" position={Position.Top} hasError={data.hasError} />
      <div className={data.hasError ? 'text-red-500' : ''}>{children}</div>
      <PinHandles id="bottom" position={Position.Bottom} hasError={data.hasError} />
    </div>
  </div>
);

const ResistorNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={20}>
    <svg width="60" height="20" viewBox="0 0 60 20" fill="none">
      <path d="M0 10H10L13 2L19 18L25 2L31 18L37 2L43 18L47 10H60" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  </HorizontalNode>
);

const ResistorVerticalNode = ({ data }: any) => (
  <VerticalNode data={data} width={20} height={60}>
    <svg width="20" height="60" viewBox="0 0 20 60" fill="none">
      <path d="M10 0V10L18 13L2 19L18 25L2 31L18 37L2 43L10 47V60" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  </VerticalNode>
);

const LdrNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={26}>
    <svg width="60" height="26" viewBox="0 0 60 26" fill="none">
      <path d="M0 16H10L13 8L19 24L25 8L31 24L37 8L43 24L47 16H60" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M18 2L24 7M26 2L32 7" stroke="#f59e0b" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  </HorizontalNode>
);

const ThermistorNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H10L13 4L19 20L25 4L31 20L37 4L43 20L47 12H60" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M14 21L44 3H50" stroke="#ef4444" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  </HorizontalNode>
);

const CrystalNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M20 4V20M40 4V20" stroke="#0f172a" strokeWidth="1.6" />
      <rect x="25" y="4" width="10" height="16" stroke="#0f172a" strokeWidth="1.5" fill="white" />
    </svg>
  </HorizontalNode>
);

const PotentiometerNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative flex items-center justify-center" style={{ width: 64, height: 28 }}>
      <PinHandles id="left" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="top" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="right" position={Position.Right} hasError={data.hasError} />
      <svg width="64" height="28" viewBox="0 0 64 28" fill="none">
        <path d="M0 18H12L15 10L21 26L27 10L33 26L39 10L45 26L49 18H64" stroke="#0f172a" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M32 0V9M28 6L32 10L36 6" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  </div>
);

const DCSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V25" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M0 25H30" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M9 32H21" stroke="#0f172a" strokeWidth="2.5" />
      <path d="M15 32V60" stroke="#0f172a" strokeWidth="1.5" />
      <text x="20" y="20" fontSize="12" fill="#0f172a">+</text>
    </svg>
  </VerticalNode>
);

const BatteryNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M2 20H28" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M9 26H21" stroke="#0f172a" strokeWidth="2.3" />
      <path d="M2 33H28" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M9 39H21" stroke="#0f172a" strokeWidth="2.3" />
      <path d="M15 39V60" stroke="#0f172a" strokeWidth="1.5" />
      <text x="21" y="16" fontSize="11" fill="#0f172a">+</text>
    </svg>
  </VerticalNode>
);

const ACSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M10 30 Q 12.5 25, 15 30 T 20 30" stroke="#0f172a" strokeWidth="1.5" fill="none" />
      <path d="M15 40V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const CurrentSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M15 36V24M11 28L15 24L19 28" stroke="#0f172a" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M15 40V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const PulseSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M9 33H12V27H18V33H21" stroke="#0f172a" strokeWidth="1.4" fill="none" />
      <path d="M15 40V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const CapacitorNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V26" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M0 26H30" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M0 34H30" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M15 34V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const PolarizedCapacitorNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V26" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M0 26H30" stroke="#0f172a" strokeWidth="2" />
      <path d="M2 36 Q15 31 28 36" stroke="#0f172a" strokeWidth="1.5" fill="none" />
      <path d="M15 34V60" stroke="#0f172a" strokeWidth="1.5" />
      <text x="21" y="22" fontSize="10" fill="#0f172a">+</text>
    </svg>
  </VerticalNode>
);

const InductorNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={20}>
    <svg width="60" height="20" viewBox="0 0 60 20" fill="none">
      <path d="M0 10H10" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M10 10 A 5 5 0 0 1 20 10 A 5 5 0 0 1 30 10 A 5 5 0 0 1 40 10 A 5 5 0 0 1 50 10" stroke="#0f172a" strokeWidth="1.5" fill="none" />
      <path d="M50 10H60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const DiodeNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60M20 4V20L40 12Z" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M40 4V20" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const PhotodiodeNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={26}>
    <svg width="60" height="26" viewBox="0 0 60 26" fill="none">
      <path d="M0 15H20M40 15H60M20 7V23L40 15Z" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M40 7V23" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M18 1L24 6M25 1L31 6" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  </HorizontalNode>
);

const VaractorNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M44 12H60M20 4V20L38 12Z" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M39 4V20M44 4V20" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const LedNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={26}>
    <svg width="60" height="26" viewBox="0 0 60 26" fill="none">
      <path d="M0 15H20M40 15H60M20 7V23L40 15Z" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M40 7V23" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M32 6L38 1M39 8L45 3" stroke="#ef4444" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  </HorizontalNode>
);

const ZenerNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60M20 4V20L40 12Z" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M36 4H40V20H44" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const SchottkyNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60M20 4V20L40 12Z" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M37 6V4H40V20H43V18" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const BridgeRectifierNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative bg-white border-2 border-slate-800 rounded w-16 h-14 flex items-center justify-center">
      <PinHandles id="ac1" position={Position.Left} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="ac2" position={Position.Left} style={{ top: '75%' }} hasError={data.hasError} />
      <PinHandles id="pos" position={Position.Right} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="neg" position={Position.Right} style={{ top: '75%' }} hasError={data.hasError} />
      <div className="text-[9px] font-bold text-slate-700 leading-tight text-center">
        <div>~ +</div>
        <div>~ -</div>
      </div>
    </div>
  </div>
);

const NpnNode = ({ data }: any) => (
  <div className={`flex flex-row items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mr-1.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-12 h-14 flex items-center justify-center">
      <PinHandles id="base" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="collector" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="emitter" position={Position.Bottom} hasError={data.hasError} />
      <svg width="48" height="56" viewBox="0 0 48 56" fill="none">
        <circle cx="24" cy="28" r="16" stroke="#0f172a" strokeWidth="1.3" fill="white" />
        <path d="M0 28H18M18 18V38" stroke="#0f172a" strokeWidth="2" />
        <path d="M18 23L28 14V0" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M18 33L28 42V56" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M23 40L28 42L26 36" stroke="#0f172a" strokeWidth="1.4" fill="none" />
      </svg>
    </div>
  </div>
);

const PnpNode = ({ data }: any) => (
  <div className={`flex flex-row items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mr-1.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-12 h-14 flex items-center justify-center">
      <PinHandles id="base" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="emitter" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="collector" position={Position.Bottom} hasError={data.hasError} />
      <svg width="48" height="56" viewBox="0 0 48 56" fill="none">
        <circle cx="24" cy="28" r="16" stroke="#0f172a" strokeWidth="1.3" fill="white" />
        <path d="M0 28H18M18 18V38" stroke="#0f172a" strokeWidth="2" />
        <path d="M28 0V14L18 23" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M18 33L28 42V56" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M20 17L18 23L24 21" stroke="#0f172a" strokeWidth="1.4" fill="none" />
      </svg>
    </div>
  </div>
);

const MosfetNode = ({ data, isPmos = false }: { data: any; isPmos?: boolean }) => (
  <div className={`flex flex-row items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mr-1.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-12 h-14 flex items-center justify-center">
      <PinHandles id="gate" position={Position.Left} hasError={data.hasError} />
      <PinHandles id={isPmos ? 'source' : 'drain'} position={Position.Top} hasError={data.hasError} />
      <PinHandles id={isPmos ? 'drain' : 'source'} position={Position.Bottom} hasError={data.hasError} />
      <svg width="48" height="56" viewBox="0 0 48 56" fill="none">
        <circle cx="24" cy="28" r="16" stroke="#0f172a" strokeWidth="1.3" fill="white" />
        <path d="M0 28H14M14 18V38" stroke="#0f172a" strokeWidth="1.6" />
        <path d="M19 16V22M19 25V31M19 34V40" stroke="#0f172a" strokeWidth="1.8" />
        <path d="M19 19H28V0" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M19 28H28V56" stroke="#0f172a" strokeWidth="1.5" />
      </svg>
    </div>
  </div>
);

const OpAmpNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-16 h-14 flex items-center justify-center">
      <PinHandles id="nonInv" position={Position.Left} style={{ top: '30%' }} hasError={data.hasError} />
      <PinHandles id="inv" position={Position.Left} style={{ top: '70%' }} hasError={data.hasError} />
      <PinHandles id="out" position={Position.Right} hasError={data.hasError} />
      <PinHandles id="vcc" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="vee" position={Position.Bottom} hasError={data.hasError} />
      <svg width="64" height="56" viewBox="0 0 64 56" fill="none">
        <polygon points="8,4 56,28 8,52" stroke="#0f172a" strokeWidth="1.6" fill="white" />
        <line x1="0" y1="17" x2="8" y2="17" stroke="#0f172a" strokeWidth="1.5" />
        <line x1="0" y1="39" x2="8" y2="39" stroke="#0f172a" strokeWidth="1.5" />
        <line x1="56" y1="28" x2="64" y2="28" stroke="#0f172a" strokeWidth="1.5" />
        <text x="12" y="21" fontSize="11" fontWeight="bold" fill="#0f172a">+</text>
        <text x="13" y="42" fontSize="12" fontWeight="bold" fill="#0f172a">−</text>
      </svg>
    </div>
  </div>
);

const Timer555Node = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-[136px] h-[128px] bg-white border-2 border-slate-800 rounded-md px-2 py-1.5 text-[8px] font-mono select-none">
      {/* Top pins: 8 VCC (28%), 4 RST (72%) */}
      <PinHandles id="vcc" position={Position.Top} style={{ left: '28%' }} hasError={data.hasError} />
      <PinHandles id="reset" position={Position.Top} style={{ left: '72%' }} hasError={data.hasError} />
      {/* Bottom pins: 1 GND (30%), 5 CTRL (72%) */}
      <PinHandles id="gnd" position={Position.Bottom} style={{ left: '30%' }} hasError={data.hasError} />
      <PinHandles id="ctrl" position={Position.Bottom} style={{ left: '72%' }} hasError={data.hasError} />
      {/* Left pins: 2 TRG (25%), 6 THR (52%), 7 DIS (78%) */}
      <PinHandles id="trig" position={Position.Left} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="thresh" position={Position.Left} style={{ top: '52%' }} hasError={data.hasError} />
      <PinHandles id="disch" position={Position.Left} style={{ top: '78%' }} hasError={data.hasError} />
      {/* Right pin: 3 OUT (50%) */}
      <PinHandles id="out" position={Position.Right} style={{ top: '50%' }} hasError={data.hasError} />

      <div className="flex justify-between px-2 font-bold text-slate-700 text-[8px]">
        <span>8 VCC</span>
        <span>4 RST</span>
      </div>

      <div className="relative h-[80px] flex items-center justify-center">
        <div className="absolute left-0 top-[14%] font-bold text-slate-800">2 TRG</div>
        <div className="absolute left-0 top-[44%] font-bold text-slate-800">6 THR</div>
        <div className="absolute left-0 top-[74%] font-bold text-slate-800">7 DIS</div>
        <span className="text-[11px] font-extrabold text-blue-600 tracking-tight">NE555</span>
        <div className="absolute right-0 top-[44%] font-bold text-slate-800">3 OUT</div>
      </div>

      <div className="flex justify-between px-2 font-bold text-slate-700 text-[8px]">
        <span>1 GND</span>
        <span>5 CTRL</span>
      </div>
    </div>
  </div>
);

const RegulatorNode = ({ data, chipLabel }: { data: any; chipLabel: string }) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-[108px] h-[72px] bg-white border-2 border-slate-800 rounded flex flex-col justify-between p-1.5 text-[8px] font-mono">
      <PinHandles id="in" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="out" position={Position.Right} hasError={data.hasError} />
      <PinHandles id="gnd" position={Position.Bottom} hasError={data.hasError} />
      <div className="h-2" />
      <div className="flex items-center justify-between">
        <span className="font-bold">1 IN</span>
        <span className="font-bold text-blue-600 text-[10px]">{chipLabel}</span>
        <span className="font-bold">3 OUT</span>
      </div>
      <div className="text-center font-bold text-slate-700">2 GND</div>
    </div>
  </div>
);

const LogicGateNode = ({ data, gate }: { data: any; gate: string }) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-[96px] h-[72px] bg-white border-2 border-slate-800 rounded-r-full flex items-center justify-center text-[10px] font-bold text-slate-800">
      {gate === 'NOT' ? (
        <PinHandles id="a" position={Position.Left} hasError={data.hasError} />
      ) : (
        <>
          <PinHandles id="a" position={Position.Left} style={{ top: '30%' }} hasError={data.hasError} />
          <PinHandles id="b" position={Position.Left} style={{ top: '70%' }} hasError={data.hasError} />
        </>
      )}
      <PinHandles id="y" position={Position.Right} hasError={data.hasError} />
      <PinHandles id="vcc" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="gnd" position={Position.Bottom} hasError={data.hasError} />
      <span className="text-[8px] font-mono absolute left-1.5 top-[22%] text-slate-500">{gate === 'NOT' ? '' : 'A'}</span>
      {gate !== 'NOT' && <span className="text-[8px] font-mono absolute left-1.5 top-[62%] text-slate-500">B</span>}
      <span>{gate}</span>
      <span className="text-[8px] font-mono absolute right-2 text-slate-500">Y</span>
    </div>
  </div>
);

const SwitchSpstNode = ({ data }: any) => {
  const isClosed = data.closed !== false;
  return (
    <HorizontalNode data={data} width={56} height={24}>
      <svg width="56" height="24" viewBox="0 0 56 24" fill="none">
        <path d="M0 16H14M42 16H56" stroke="#0f172a" strokeWidth="1.5" />
        <circle cx="14" cy="16" r="2.5" fill="#0f172a" />
        <circle cx="42" cy="16" r="2.5" fill="#0f172a" />
        <path
          d={isClosed ? 'M14 16H42' : 'M16 15L40 6'}
          stroke={isClosed ? '#16a34a' : '#0f172a'}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    </HorizontalNode>
  );
};

const SwitchSpdtNode = ({ data }: any) => {
  const isBottom = data.position === 'bottom';
  return (
    <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
      <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
      <div className="relative w-16 h-12 flex items-center justify-center">
        <PinHandles id="left" position={Position.Left} hasError={data.hasError} />
        <PinHandles id="rightTop" position={Position.Right} style={{ top: '25%' }} hasError={data.hasError} />
        <PinHandles id="rightBot" position={Position.Right} style={{ top: '75%' }} hasError={data.hasError} />
        <svg width="64" height="48" viewBox="0 0 64 48" fill="none">
          <path d="M0 24H16M48 12H64M48 36H64" stroke="#0f172a" strokeWidth="1.5" />
          <circle cx="16" cy="24" r="2.5" fill="#0f172a" />
          <circle cx="48" cy="12" r="2.5" fill="#0f172a" />
          <circle cx="48" cy="36" r="2.5" fill="#0f172a" />
          <path d={isBottom ? 'M18 25L46 35' : 'M18 23L46 13'} stroke="#2563eb" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
};

const TransformerNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-16 h-14 flex items-center justify-center bg-white border border-slate-300 rounded">
      <PinHandles id="priTop" position={Position.Left} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="priBot" position={Position.Left} style={{ top: '75%' }} hasError={data.hasError} />
      <PinHandles id="secTop" position={Position.Right} style={{ top: '20%' }} hasError={data.hasError} />
      <PinHandles id="secCt" position={Position.Right} style={{ top: '50%' }} hasError={data.hasError} />
      <PinHandles id="secBot" position={Position.Right} style={{ top: '80%' }} hasError={data.hasError} />
      <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
        <path d="M14 8 C 20 8, 20 16, 14 16 C 20 16, 20 24, 14 24 C 20 24, 20 32, 14 32 C 20 32, 20 40, 14 40" stroke="#0f172a" strokeWidth="1.4" />
        <line x1="26" y1="8" x2="26" y2="40" stroke="#0f172a" strokeWidth="1.5" />
        <line x1="30" y1="8" x2="30" y2="40" stroke="#0f172a" strokeWidth="1.5" />
        <path d="M42 8 C 36 8, 36 16, 42 16 C 36 16, 36 24, 42 24 C 36 24, 36 32, 42 32 C 36 32, 36 40, 42 40" stroke="#0f172a" strokeWidth="1.4" />
      </svg>
    </div>
  </div>
);

const RelayNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 ${nodeShellClass(data)}`}>
    <div className="text-[10px] font-bold text-slate-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-20 h-14 bg-white border-2 border-slate-800 rounded flex items-center justify-between px-1.5 text-[8px] font-mono">
      <PinHandles id="coilTop" position={Position.Left} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="coilBot" position={Position.Left} style={{ top: '75%' }} hasError={data.hasError} />
      <PinHandles id="com" position={Position.Right} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="no" position={Position.Right} style={{ top: '75%' }} hasError={data.hasError} />
      <div className="flex flex-col justify-between h-9">
        <span>C+</span>
        <span>C-</span>
      </div>
      <span className="font-bold text-blue-600">RLY</span>
      <div className="flex flex-col justify-between h-9">
        <span>COM</span>
        <span>NO</span>
      </div>
    </div>
  </div>
);

const FuseNode = ({ data }: any) => (
  <HorizontalNode data={data} width={56} height={20}>
    <svg width="56" height="20" viewBox="0 0 56 20" fill="none">
      <path d="M0 10H12M44 10H56" stroke="#0f172a" strokeWidth="1.5" />
      <rect x="12" y="4" width="32" height="12" rx="2" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M12 10 Q20 5 28 10 T44 10" stroke="#0f172a" strokeWidth="1.3" fill="none" />
    </svg>
  </HorizontalNode>
);

const CircleLoadNode = ({ data, symbol }: { data: any; symbol: string }) => (
  <HorizontalNode data={data} width={56} height={28}>
    <svg width="56" height="28" viewBox="0 0 56 28" fill="none">
      <path d="M0 14H15M41 14H56" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="28" cy="14" r="13" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <text x="28" y="18" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0f172a">
        {symbol}
      </text>
    </svg>
  </HorizontalNode>
);

const VoltmeterNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <text x="11" y="34" fontSize="10" fill="#0f172a" fontWeight="bold">V</text>
      <path d="M15 40V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const AmmeterNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <text x="11" y="34" fontSize="10" fill="#0f172a" fontWeight="bold">A</text>
      <path d="M15 40V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const OscilloscopeNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="#0f172a" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="#0f172a" strokeWidth="1.5" fill="white" />
      <path d="M9 32L12 26L15 34L18 27L21 30" stroke="#2563eb" strokeWidth="1.3" fill="none" />
      <path d="M15 40V60" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const GroundNode = ({ data }: any) => (
  <div className={`relative flex flex-col items-center justify-center w-10 h-10 ${nodeShellClass(data)}`}>
    <PinHandles id="top" position={Position.Top} hasError={data?.hasError} />
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <path d="M12 0V10" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M4 10H20" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M8 14H16" stroke="#0f172a" strokeWidth="1.5" />
      <path d="M11 18H13" stroke="#0f172a" strokeWidth="1.5" />
    </svg>
  </div>
);

export const SchematicNodeTypes = {
  resistor: ResistorNode,
  resistorVertical: ResistorVerticalNode,
  potentiometer: PotentiometerNode,
  dcSource: DCSourceNode,
  battery: BatteryNode,
  acSource: ACSourceNode,
  currentSource: CurrentSourceNode,
  pulseSource: PulseSourceNode,
  capacitor: CapacitorNode,
  electrolyticCapacitor: PolarizedCapacitorNode,
  inductor: InductorNode,
  transformer: TransformerNode,
  crystal: CrystalNode,
  ldr: LdrNode,
  thermistor: ThermistorNode,
  fuse: FuseNode,
  diode: DiodeNode,
  rectifierDiode: DiodeNode,
  led: LedNode,
  zener: ZenerNode,
  schottky: SchottkyNode,
  photodiode: PhotodiodeNode,
  varactor: VaractorNode,
  bridgeRectifier: BridgeRectifierNode,
  npn: NpnNode,
  pnp: PnpNode,
  nmos: (props: any) => <MosfetNode {...props} isPmos={false} />,
  pmos: (props: any) => <MosfetNode {...props} isPmos={true} />,
  jfet: (props: any) => <MosfetNode {...props} isPmos={false} />,
  opamp: OpAmpNode,
  comparator: OpAmpNode,
  timer555: Timer555Node,
  regulator7805: (props: any) => <RegulatorNode {...props} chipLabel="7805" />,
  regulator7812: (props: any) => <RegulatorNode {...props} chipLabel="7812" />,
  lm317: (props: any) => <RegulatorNode {...props} chipLabel="LM317" />,
  andGate: (props: any) => <LogicGateNode {...props} gate="AND" />,
  orGate: (props: any) => <LogicGateNode {...props} gate="OR" />,
  notGate: (props: any) => <LogicGateNode {...props} gate="NOT" />,
  nandGate: (props: any) => <LogicGateNode {...props} gate="NAND" />,
  norGate: (props: any) => <LogicGateNode {...props} gate="NOR" />,
  xorGate: (props: any) => <LogicGateNode {...props} gate="XOR" />,
  switchSpst: SwitchSpstNode,
  pushButton: SwitchSpstNode,
  switchSpdt: SwitchSpdtNode,
  relay: RelayNode,
  lamp: (props: any) => <CircleLoadNode {...props} symbol="⊗" />,
  buzzer: (props: any) => <CircleLoadNode {...props} symbol="BZ" />,
  motor: (props: any) => <CircleLoadNode {...props} symbol="M" />,
  voltmeter: VoltmeterNode,
  ammeter: AmmeterNode,
  oscilloscope: OscilloscopeNode,
  ground: GroundNode,
};
