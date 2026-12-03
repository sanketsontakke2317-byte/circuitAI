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
      className={`w-2.5 h-2.5 bg-blue-500 border-2 border-white rounded-full z-10 ${hasError ? 'bg-red-500' : ''}`}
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

const HorizontalNode = ({ data, children, width, height }: any) => (
  <div className={`flex flex-col items-center p-1 rounded transition-colors ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    {data.value && <div className="text-[10px] text-gray-600 mb-1 whitespace-nowrap">{data.value}</div>}
    <div className="relative flex items-center justify-center" style={{ width, height }}>
      <PinHandles id="left" position={Position.Left} hasError={data.hasError} />
      <div className={data.hasError ? 'text-red-500' : ''}>{children}</div>
      <PinHandles id="right" position={Position.Right} hasError={data.hasError} />
    </div>
  </div>
);

const VerticalNode = ({ data, children, width, height }: any) => (
  <div className={`flex flex-row items-center justify-center p-1 rounded transition-colors ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="flex flex-col items-end mr-2">
      <div className="text-[10px] font-bold text-gray-800 whitespace-nowrap">{data.label}</div>
      {data.value && <div className="text-[10px] text-gray-600 whitespace-nowrap">{data.value}</div>}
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
      <path d="M0 10H10L13 2L19 18L25 2L31 18L37 2L43 18L47 10H60" stroke="black" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  </HorizontalNode>
);

const ResistorVerticalNode = ({ data }: any) => (
  <VerticalNode data={data} width={20} height={60}>
    <svg width="20" height="60" viewBox="0 0 20 60" fill="none">
      <path d="M10 0V10L18 13L2 19L18 25L2 31L18 37L2 43L10 47V60" stroke="black" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  </VerticalNode>
);

const PotentiometerNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative flex items-center justify-center" style={{ width: 64, height: 28 }}>
      <PinHandles id="left" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="top" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="right" position={Position.Right} hasError={data.hasError} />
      <svg width="64" height="28" viewBox="0 0 64 28" fill="none">
        <path d="M0 18H12L15 10L21 26L27 10L33 26L39 10L45 26L49 18H64" stroke="black" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M32 0V9M28 6L32 10L36 6" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  </div>
);

const DCSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V25" stroke="black" strokeWidth="1.5" />
      <path d="M0 25H30" stroke="black" strokeWidth="1.5" />
      <path d="M10 32H20" stroke="black" strokeWidth="2.5" />
      <path d="M15 32V60" stroke="black" strokeWidth="1.5" />
      <text x="20" y="20" fontSize="12" fill="black">+</text>
    </svg>
  </VerticalNode>
);

const ACSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="black" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M10 30 Q 12.5 25, 15 30 T 20 30" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M15 40V60" stroke="black" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const CurrentSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="black" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M15 36V24M11 28L15 24L19 28" stroke="black" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M15 40V60" stroke="black" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const PulseSourceNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="black" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M9 33H12V27H18V33H21" stroke="black" strokeWidth="1.4" fill="none" />
      <path d="M15 40V60" stroke="black" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const CapacitorNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V26" stroke="black" strokeWidth="1.5" />
      <path d="M0 26H30" stroke="black" strokeWidth="1.5" />
      <path d="M0 34H30" stroke="black" strokeWidth="1.5" />
      <path d="M15 34V60" stroke="black" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const PolarizedCapacitorNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V26" stroke="black" strokeWidth="1.5" />
      <path d="M0 26H30" stroke="black" strokeWidth="2" />
      <path d="M2 36 Q15 31 28 36" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M15 34V60" stroke="black" strokeWidth="1.5" />
      <text x="21" y="22" fontSize="10" fill="black">+</text>
    </svg>
  </VerticalNode>
);

const InductorNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={20}>
    <svg width="60" height="20" viewBox="0 0 60 20" fill="none">
      <path d="M0 10H10" stroke="black" strokeWidth="1.5" />
      <path d="M10 10 A 5 5 0 0 1 20 10 A 5 5 0 0 1 30 10 A 5 5 0 0 1 40 10 A 5 5 0 0 1 50 10" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M50 10H60" stroke="black" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const DiodeNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60M20 4V20L40 12Z" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M40 4V20" stroke="black" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const LedNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={26}>
    <svg width="60" height="26" viewBox="0 0 60 26" fill="none">
      <path d="M0 15H20M40 15H60M20 7V23L40 15Z" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M40 7V23" stroke="black" strokeWidth="1.5" />
      <path d="M32 6L38 1M39 8L45 3" stroke="#ef4444" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  </HorizontalNode>
);

const ZenerNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60M20 4V20L40 12Z" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M36 4H40V20H44" stroke="black" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const SchottkyNode = ({ data }: any) => (
  <HorizontalNode data={data} width={60} height={24}>
    <svg width="60" height="24" viewBox="0 0 60 24" fill="none">
      <path d="M0 12H20M40 12H60M20 4V20L40 12Z" stroke="black" strokeWidth="1.5" fill="none" />
      <path d="M37 6V4H40V20H43V18" stroke="black" strokeWidth="1.5" />
    </svg>
  </HorizontalNode>
);

const BridgeRectifierNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative bg-white border border-gray-800 rounded w-16 h-14 flex items-center justify-center">
      <PinHandles id="ac1" position={Position.Left} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="ac2" position={Position.Left} style={{ top: '75%' }} hasError={data.hasError} />
      <PinHandles id="pos" position={Position.Right} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="neg" position={Position.Right} style={{ top: '75%' }} hasError={data.hasError} />
      <div className="text-[9px] font-bold text-gray-700 leading-tight text-center">
        <div>~ +</div>
        <div>~ -</div>
      </div>
    </div>
  </div>
);

const NpnNode = ({ data }: any) => (
  <div className={`flex flex-row items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mr-1.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-12 h-14 flex items-center justify-center">
      <PinHandles id="base" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="collector" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="emitter" position={Position.Bottom} hasError={data.hasError} />
      <svg width="48" height="56" viewBox="0 0 48 56" fill="none">
        <circle cx="24" cy="28" r="16" stroke="black" strokeWidth="1.3" fill="white" />
        <path d="M0 28H18M18 18V38" stroke="black" strokeWidth="2" />
        <path d="M18 23L28 14V0" stroke="black" strokeWidth="1.5" />
        <path d="M18 33L28 42V56" stroke="black" strokeWidth="1.5" />
        <path d="M23 40L28 42L26 36" stroke="black" strokeWidth="1.4" fill="none" />
      </svg>
    </div>
  </div>
);

const PnpNode = ({ data }: any) => (
  <div className={`flex flex-row items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mr-1.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-12 h-14 flex items-center justify-center">
      <PinHandles id="base" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="emitter" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="collector" position={Position.Bottom} hasError={data.hasError} />
      <svg width="48" height="56" viewBox="0 0 48 56" fill="none">
        <circle cx="24" cy="28" r="16" stroke="black" strokeWidth="1.3" fill="white" />
        <path d="M0 28H18M18 18V38" stroke="black" strokeWidth="2" />
        <path d="M28 0V14L18 23" stroke="black" strokeWidth="1.5" />
        <path d="M18 33L28 42V56" stroke="black" strokeWidth="1.5" />
        <path d="M20 17L18 23L24 21" stroke="black" strokeWidth="1.4" fill="none" />
      </svg>
    </div>
  </div>
);

const MosfetNode = ({ data, isPmos = false }: { data: any; isPmos?: boolean }) => (
  <div className={`flex flex-row items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mr-1.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-12 h-14 flex items-center justify-center">
      <PinHandles id="gate" position={Position.Left} hasError={data.hasError} />
      <PinHandles id={isPmos ? 'source' : 'drain'} position={Position.Top} hasError={data.hasError} />
      <PinHandles id={isPmos ? 'drain' : 'source'} position={Position.Bottom} hasError={data.hasError} />
      <svg width="48" height="56" viewBox="0 0 48 56" fill="none">
        <circle cx="24" cy="28" r="16" stroke="black" strokeWidth="1.3" fill="white" />
        <path d="M0 28H14M14 18V38" stroke="black" strokeWidth="1.6" />
        <path d="M19 16V22M19 25V31M19 34V40" stroke="black" strokeWidth="1.8" />
        <path d="M19 19H28V0" stroke="black" strokeWidth="1.5" />
        <path d="M19 28H28V56" stroke="black" strokeWidth="1.5" />
      </svg>
    </div>
  </div>
);

const OpAmpNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-16 h-14 flex items-center justify-center">
      <PinHandles id="nonInv" position={Position.Left} style={{ top: '30%' }} hasError={data.hasError} />
      <PinHandles id="inv" position={Position.Left} style={{ top: '70%' }} hasError={data.hasError} />
      <PinHandles id="out" position={Position.Right} hasError={data.hasError} />
      <PinHandles id="vcc" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="vee" position={Position.Bottom} hasError={data.hasError} />
      <svg width="64" height="56" viewBox="0 0 64 56" fill="none">
        <polygon points="8,4 56,28 8,52" stroke="black" strokeWidth="1.6" fill="white" />
        <line x1="0" y1="17" x2="8" y2="17" stroke="black" strokeWidth="1.5" />
        <line x1="0" y1="39" x2="8" y2="39" stroke="black" strokeWidth="1.5" />
        <line x1="56" y1="28" x2="64" y2="28" stroke="black" strokeWidth="1.5" />
        <text x="12" y="21" fontSize="11" fontWeight="bold" fill="black">+</text>
        <text x="13" y="42" fontSize="12" fontWeight="bold" fill="black">−</text>
      </svg>
    </div>
  </div>
);

const Timer555Node = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-20 h-20 bg-white border-2 border-gray-800 rounded flex flex-col justify-between p-1.5 text-[8px] font-mono">
      <PinHandles id="vcc" position={Position.Top} hasError={data.hasError} />
      <PinHandles id="gnd" position={Position.Bottom} hasError={data.hasError} />
      <PinHandles id="trig" position={Position.Left} style={{ top: '30%' }} hasError={data.hasError} />
      <PinHandles id="thresh" position={Position.Left} style={{ top: '60%' }} hasError={data.hasError} />
      <PinHandles id="disch" position={Position.Left} style={{ top: '85%' }} hasError={data.hasError} />
      <PinHandles id="out" position={Position.Right} hasError={data.hasError} />
      <div className="text-center font-bold text-gray-700">VCC</div>
      <div className="flex justify-between items-center font-bold text-gray-900">
        <div className="flex flex-col text-[7px] leading-tight">
          <span>TRG</span>
          <span>THR</span>
          <span>DIS</span>
        </div>
        <span className="text-[10px] font-bold text-blue-600">555</span>
        <span>OUT</span>
      </div>
      <div className="text-center font-bold text-gray-700">GND</div>
    </div>
  </div>
);

const RegulatorNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-20 h-12 bg-white border-2 border-gray-800 rounded flex items-center justify-between px-1.5 text-[8px] font-mono">
      <PinHandles id="in" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="out" position={Position.Right} hasError={data.hasError} />
      <PinHandles id="gnd" position={Position.Bottom} hasError={data.hasError} />
      <span>IN</span>
      <span className="font-bold text-blue-600">REG</span>
      <span>OUT</span>
    </div>
  </div>
);

const LogicGateNode = ({ data, gate }: { data: any; gate: string }) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-16 h-12 bg-white border-2 border-gray-800 rounded-r-full flex items-center justify-center text-[10px] font-bold text-gray-800">
      {gate === 'NOT' ? (
        <PinHandles id="a" position={Position.Left} hasError={data.hasError} />
      ) : (
        <>
          <PinHandles id="a" position={Position.Left} style={{ top: '30%' }} hasError={data.hasError} />
          <PinHandles id="b" position={Position.Left} style={{ top: '70%' }} hasError={data.hasError} />
        </>
      )}
      <PinHandles id="y" position={Position.Right} hasError={data.hasError} />
      <span>{gate}</span>
    </div>
  </div>
);

const SwitchSpstNode = ({ data }: any) => (
  <HorizontalNode data={data} width={56} height={24}>
    <svg width="56" height="24" viewBox="0 0 56 24" fill="none">
      <path d="M0 16H14M42 16H56" stroke="black" strokeWidth="1.5" />
      <circle cx="14" cy="16" r="2.5" fill="black" />
      <circle cx="42" cy="16" r="2.5" fill="black" />
      <path d="M16 15L40 6" stroke="black" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  </HorizontalNode>
);

const SwitchSpdtNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-16 h-12 flex items-center justify-center">
      <PinHandles id="left" position={Position.Left} hasError={data.hasError} />
      <PinHandles id="rightTop" position={Position.Right} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="rightBot" position={Position.Right} style={{ top: '75%' }} hasError={data.hasError} />
      <svg width="64" height="48" viewBox="0 0 64 48" fill="none">
        <path d="M0 24H16M48 12H64M48 36H64" stroke="black" strokeWidth="1.5" />
        <circle cx="16" cy="24" r="2.5" fill="black" />
        <circle cx="48" cy="12" r="2.5" fill="black" />
        <circle cx="48" cy="36" r="2.5" fill="black" />
        <path d="M18 23L46 13" stroke="black" strokeWidth="1.8" />
      </svg>
    </div>
  </div>
);

const TransformerNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-16 h-14 flex items-center justify-center bg-white border border-gray-200 rounded">
      <PinHandles id="priTop" position={Position.Left} style={{ top: '25%' }} hasError={data.hasError} />
      <PinHandles id="priBot" position={Position.Left} style={{ top: '75%' }} hasError={data.hasError} />
      <PinHandles id="secTop" position={Position.Right} style={{ top: '20%' }} hasError={data.hasError} />
      <PinHandles id="secCt" position={Position.Right} style={{ top: '50%' }} hasError={data.hasError} />
      <PinHandles id="secBot" position={Position.Right} style={{ top: '80%' }} hasError={data.hasError} />
      <svg width="56" height="48" viewBox="0 0 56 48" fill="none">
        <path d="M14 8 C 20 8, 20 16, 14 16 C 20 16, 20 24, 14 24 C 20 24, 20 32, 14 32 C 20 32, 20 40, 14 40" stroke="black" strokeWidth="1.4" />
        <line x1="26" y1="8" x2="26" y2="40" stroke="black" strokeWidth="1.5" />
        <line x1="30" y1="8" x2="30" y2="40" stroke="black" strokeWidth="1.5" />
        <path d="M42 8 C 36 8, 36 16, 42 16 C 36 16, 36 24, 42 24 C 36 24, 36 32, 42 32 C 36 32, 36 40, 42 40" stroke="black" strokeWidth="1.4" />
      </svg>
    </div>
  </div>
);

const RelayNode = ({ data }: any) => (
  <div className={`flex flex-col items-center p-1 rounded ${data.hasError ? 'bg-red-50 outline outline-2 outline-red-500' : ''}`}>
    <div className="text-[10px] font-bold text-gray-800 mb-0.5 whitespace-nowrap">{data.label}</div>
    <div className="relative w-20 h-14 bg-white border-2 border-gray-800 rounded flex items-center justify-between px-1.5 text-[8px] font-mono">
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
      <path d="M0 10H12M44 10H56" stroke="black" strokeWidth="1.5" />
      <rect x="12" y="4" width="32" height="12" rx="2" stroke="black" strokeWidth="1.5" fill="white" />
      <path d="M12 10 Q20 5 28 10 T44 10" stroke="black" strokeWidth="1.3" fill="none" />
    </svg>
  </HorizontalNode>
);

const CircleLoadNode = ({ data, symbol }: { data: any; symbol: string }) => (
  <HorizontalNode data={data} width={56} height={28}>
    <svg width="56" height="28" viewBox="0 0 56 28" fill="none">
      <path d="M0 14H15M41 14H56" stroke="black" strokeWidth="1.5" />
      <circle cx="28" cy="14" r="13" stroke="black" strokeWidth="1.5" fill="white" />
      <text x="28" y="18" textAnchor="middle" fontSize="10" fontWeight="bold" fill="black">
        {symbol}
      </text>
    </svg>
  </HorizontalNode>
);

const VoltmeterNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="black" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="black" strokeWidth="1.5" fill="none" />
      <text x="11" y="34" fontSize="10" fill="black" fontWeight="bold">V</text>
      <path d="M15 40V60" stroke="black" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const AmmeterNode = ({ data }: any) => (
  <VerticalNode data={data} width={30} height={60}>
    <svg width="30" height="60" viewBox="0 0 30 60" fill="none">
      <path d="M15 0V20" stroke="black" strokeWidth="1.5" />
      <circle cx="15" cy="30" r="10" stroke="black" strokeWidth="1.5" fill="none" />
      <text x="11" y="34" fontSize="10" fill="black" fontWeight="bold">A</text>
      <path d="M15 40V60" stroke="black" strokeWidth="1.5" />
    </svg>
  </VerticalNode>
);

const GroundNode = () => (
  <div className="relative flex flex-col items-center justify-center w-10 h-10">
    <PinHandles id="top" position={Position.Top} />
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <path d="M12 0V10" stroke="black" strokeWidth="1.5" />
      <path d="M4 10H20" stroke="black" strokeWidth="1.5" />
      <path d="M8 14H16" stroke="black" strokeWidth="1.5" />
      <path d="M11 18H13" stroke="black" strokeWidth="1.5" />
    </svg>
  </div>
);

export const SchematicNodeTypes = {
  resistor: ResistorNode,
  resistorVertical: ResistorVerticalNode,
  potentiometer: PotentiometerNode,
  dcSource: DCSourceNode,
  battery: DCSourceNode,
  acSource: ACSourceNode,
  currentSource: CurrentSourceNode,
  pulseSource: PulseSourceNode,
  capacitor: CapacitorNode,
  electrolyticCapacitor: PolarizedCapacitorNode,
  inductor: InductorNode,
  transformer: TransformerNode,
  crystal: ResistorNode,
  ldr: ResistorNode,
  thermistor: ResistorNode,
  fuse: FuseNode,
  diode: DiodeNode,
  rectifierDiode: DiodeNode,
  led: LedNode,
  zener: ZenerNode,
  schottky: SchottkyNode,
  photodiode: DiodeNode,
  varactor: DiodeNode,
  bridgeRectifier: BridgeRectifierNode,
  npn: NpnNode,
  pnp: PnpNode,
  nmos: (props: any) => <MosfetNode {...props} isPmos={false} />,
  pmos: (props: any) => <MosfetNode {...props} isPmos={true} />,
  jfet: (props: any) => <MosfetNode {...props} isPmos={false} />,
  opamp: OpAmpNode,
  comparator: OpAmpNode,
  timer555: Timer555Node,
  regulator7805: RegulatorNode,
  regulator7812: RegulatorNode,
  lm317: RegulatorNode,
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
  oscilloscope: VoltmeterNode,
  ground: GroundNode,
};

