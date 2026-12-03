import React from 'react';
import Header from './Header';
import Sidebar from './Sidebar';
import PropertiesPanel from './PropertiesPanel';
import SimulationPanel from './SimulationPanel';
import SchematicEditor from '../schematic/SchematicEditor';
import { useAppContext } from '../../context/AppContext';
import { saveCircuitRecord } from '../../database/circuitDatabase';
import { simulateCircuit } from '../../simulation/adapters/simulator';

const MainLayout: React.FC = () => {
  const { circuit, setCircuit, setSimulationResults, setIsSimulating, validateCircuit, setValidationErrors } = useAppContext();

  const handleSimulate = () => {
    if (!circuit) return;
    setIsSimulating(true);
    
    // Check validation first
    const errors = validateCircuit();
    
    setTimeout(() => {
      if (errors.length > 0) {
        setSimulationResults({ error: errors[0].message, status: 'Error' });
      } else {
        const results = simulateCircuit(circuit);
        setSimulationResults(results);
        void saveCircuitRecord(
          circuit,
          results,
          results?.calculations || [],
          results?.explanation || circuit.explanation
        );
      }
      setIsSimulating(false);
    }, 100);
  };

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-[#F8FAFC]">
      <Header />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        <div className="flex flex-col flex-1 min-w-0">
          <div className="flex-1 relative overflow-hidden bg-white m-4 mb-2 rounded-xl shadow-sm border border-gray-100 flex flex-col">
            <div className="h-14 border-b border-gray-100 flex items-center justify-between px-4 bg-white shrink-0">
              <div className="flex items-center space-x-4">
                <button className="text-gray-500 hover:text-gray-700 font-medium text-sm flex items-center">
                  <span className="mr-1">←</span> Back
                </button>
                <button 
                  onClick={() => {
                    setCircuit({ id: `circuit_${Date.now()}`, name: "Untitled Circuit", components: [], connections: [] });
                    setSimulationResults(null);
                    setValidationErrors([]);
                  }}
                  className="px-3 py-1.5 text-xs font-bold bg-blue-50 text-blue-600 rounded-md hover:bg-blue-100 transition-colors flex items-center shadow-sm border border-blue-100">
                  <span className="mr-1 text-lg leading-none">+</span> New Circuit
                </button>
                <div className="h-4 w-px bg-gray-200"></div>
                <div>
                  <h2 className="text-sm font-semibold text-gray-800 flex items-center">{circuit ? circuit.name : 'Voltage Divider Demo'} <svg className="w-3 h-3 ml-1 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></h2>
                  <p className="text-[10px] text-gray-400">Last saved 2 minutes ago</p>
                </div>
              </div>
              <div className="flex bg-gray-100 p-1 rounded-lg shrink-0">
                <button 
                  className="px-4 py-1.5 text-[11px] font-bold rounded-md transition-colors bg-blue-500 text-white shadow-sm">Schematic</button>
              </div>
              <div className="flex items-center space-x-2">
                <button className="w-8 h-8 flex items-center justify-center text-gray-400 border border-gray-200 rounded hover:bg-gray-50">
                   <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v6h6M21 17v-6h-6M21 3l-7 7M3 21l7-7"/></svg>
                </button>
                <button className="w-8 h-8 flex items-center justify-center text-gray-400 border border-gray-200 rounded hover:bg-gray-50">
                   <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 7v6h-6M3 17v-6h6M3 3l7 7M21 21l-7-7"/></svg>
                </button>
                <div className="w-px h-4 bg-gray-200 mx-1"></div>
                <button 
                  onClick={() => validateCircuit()}
                  className="px-3 py-1.5 text-[11px] font-bold border border-gray-200 rounded-md text-gray-700 flex items-center hover:bg-gray-50 shadow-sm">
                   <svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg> Validate
                </button>
                <button 
                  onClick={handleSimulate}
                  className="px-4 py-1.5 text-[11px] font-bold bg-blue-500 text-white rounded-md flex items-center shadow-sm hover:bg-blue-600 transition-colors">
                  <span className="mr-1.5">▶</span> Simulate
                </button>
              </div>
            </div>
            <div className="flex-1 relative min-h-0 min-w-0 overflow-hidden">
              <SchematicEditor />
            </div>
          </div>
          <SimulationPanel />
        </div>
        <PropertiesPanel />
      </div>
      
      {/* Footer bar */}
      <div className="h-10 bg-white border-t border-gray-100 shrink-0 flex items-center justify-between px-6 text-[10px] font-medium text-gray-500">
        <div className="flex items-center space-x-2">
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Ask AI</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Generate Circuit</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Edit Circuit</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Validate</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Simulate</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Analyze</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Understand</div>
           <span className="text-gray-300">→</span>
           <div className="flex items-center text-blue-600 font-bold"><svg className="w-3 h-3 mr-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg> Improve</div>
        </div>
        <div className="flex items-center">
           <svg className="w-3.5 h-3.5 mr-1.5 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM12 6v6l4 2"/></svg> Smarter Circuits. Better Learning.
        </div>
      </div>
    </div>
  );
};

export default MainLayout;
