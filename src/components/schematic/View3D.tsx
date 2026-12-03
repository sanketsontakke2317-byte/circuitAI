import React, { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Box, Cylinder, Text, Grid } from '@react-three/drei';
import { useAppContext } from '../../context/AppContext';

const Component3D = ({ type, position, label }: { type: string, position: [number, number, number], label?: string }) => {
  const compType = type.toLowerCase();
  
  if (compType.includes('resistor')) {
    return (
      <group position={position}>
        <Cylinder args={[0.15, 0.15, 1.2]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <meshStandardMaterial color="#d97706" />
        </Cylinder>
        <Cylinder args={[0.04, 0.04, 2.2]} rotation={[0, 0, Math.PI / 2]} position={[0, 0, 0]} castShadow>
          <meshStandardMaterial color="#94a3b8" />
        </Cylinder>
        <Text position={[0, 0.4, 0]} fontSize={0.25} color="#1e293b" anchorX="center" anchorY="middle">
          {label || 'R'}
        </Text>
      </group>
    );
  }
  
  if (compType.includes('capacitor')) {
    return (
      <group position={position}>
        <Cylinder args={[0.3, 0.3, 0.8]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.4, 0]} castShadow>
          <meshStandardMaterial color="#2563eb" />
        </Cylinder>
        <Cylinder args={[0.04, 0.04, 0.8]} rotation={[Math.PI / 2, 0, 0]} position={[0.15, -0.2, 0]} castShadow>
          <meshStandardMaterial color="#94a3b8" />
        </Cylinder>
        <Cylinder args={[0.04, 0.04, 0.8]} rotation={[Math.PI / 2, 0, 0]} position={[-0.15, -0.2, 0]} castShadow>
          <meshStandardMaterial color="#94a3b8" />
        </Cylinder>
        <Text position={[0, 1.0, 0]} fontSize={0.25} color="#1e293b" anchorX="center" anchorY="middle">
          {label || 'C'}
        </Text>
      </group>
    );
  }

  if (compType.includes('source') || compType.includes('battery')) {
    return (
      <group position={position}>
        <Cylinder args={[0.5, 0.5, 1.5]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <meshStandardMaterial color="#ef4444" />
        </Cylinder>
        <Text position={[0, 0.7, 0]} fontSize={0.25} color="#1e293b" anchorX="center" anchorY="middle">
          {label || 'V'}
        </Text>
      </group>
    );
  }

  // Default block
  return (
    <group position={position}>
      <Box args={[0.8, 0.4, 0.8]} position={[0, 0.2, 0]} castShadow>
        <meshStandardMaterial color="#475569" />
      </Box>
      <Text position={[0, 0.6, 0]} fontSize={0.25} color="#1e293b" anchorX="center" anchorY="middle">
        {label || type}
      </Text>
    </group>
  );
};

const View3D: React.FC = () => {
  const { circuit } = useAppContext();

  if (!circuit || circuit.components.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center text-gray-400 bg-gray-50">
        No circuit components to display in 3D.
      </div>
    );
  }

  // Find center of components to center the camera roughly
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  if (circuit.components.length > 0) {
    minX = Math.min(...circuit.components.map(c => c.position.x));
    maxX = Math.max(...circuit.components.map(c => c.position.x));
    minY = Math.min(...circuit.components.map(c => c.position.y));
    maxY = Math.max(...circuit.components.map(c => c.position.y));
  }

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  // Scale coordinates from pixel workspace to 3D space
  const scale = 0.02;

  return (
    <div className="w-full h-full bg-[#f8fafc] relative">
      <Canvas shadows camera={{ position: [0, 8, 8], fov: 45 }}>
        <color attach="background" args={['#f8fafc']} />
        <ambientLight intensity={0.6} />
        <directionalLight position={[10, 15, 10]} castShadow intensity={1.2} shadow-mapSize={[2048, 2048]} />
        <directionalLight position={[-10, 5, -5]} intensity={0.3} />
        
        <Suspense fallback={null}>
          <group position={[-(centerX * scale), 0, -(centerY * scale)]}>
            {/* PCB Board Base */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[centerX * scale, -0.2, centerY * scale]} receiveShadow>
              <planeGeometry args={[30, 30]} />
              <meshStandardMaterial color="#064e3b" roughness={0.8} /> {/* Dark green board */}
            </mesh>
            
            <Grid args={[30, 30]} position={[centerX * scale, -0.19, centerY * scale]} cellColor="#10b981" sectionColor="#059669" sectionSize={1} fadeDistance={25} />

            {/* Traces */}
            {circuit.connections.map((conn, idx) => {
              const source = circuit.components.find(c => c.id === conn.source);
              const target = circuit.components.find(c => c.id === conn.target);
              if (!source || !target) return null;
              
              const dx = (target.position.x - source.position.x) * scale;
              const dz = (target.position.y - source.position.y) * scale;
              const distance = Math.sqrt(dx*dx + dz*dz);
              const angle = Math.atan2(dz, dx);
              
              const midX = (source.position.x + target.position.x) / 2 * scale;
              const midZ = (source.position.y + target.position.y) / 2 * scale;
              
              return (
                <mesh key={idx} position={[midX, -0.18, midZ]} rotation={[0, -angle, 0]} receiveShadow>
                  <planeGeometry args={[distance, 0.1]} />
                  <meshStandardMaterial color="#fbbf24" emissive="#d97706" emissiveIntensity={0.2} />
                </mesh>
              );
            })}

            {/* Render Components */}
            {circuit.components.map(comp => (
              <Component3D 
                key={comp.id} 
                type={comp.type} 
                position={[comp.position.x * scale, 0.2, comp.position.y * scale]} 
                label={comp.label || comp.type}
              />
            ))}
          </group>
        </Suspense>

        <OrbitControls makeDefault minPolarAngle={0} maxPolarAngle={Math.PI / 2 - 0.1} />
      </Canvas>
      <div className="absolute bottom-4 left-4 bg-white/90 px-4 py-2.5 rounded-lg text-xs shadow-xl border border-gray-200 text-gray-700 font-medium flex items-center space-x-2 backdrop-blur-sm">
        <svg className="w-4 h-4 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
        <span>Interactive 3D View — Drag to rotate, scroll to zoom</span>
      </div>
    </div>
  );
};

export default View3D;
