import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { searchComponents } from '../../database/componentsDb';
import type { ComponentCategory, ComponentDefinition } from '../../database/types';

const Sidebar: React.FC = () => {
  const { setPendingComponent, pendingComponent } = useAppContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ComponentCategory | 'All'>('All');

  const onDragStart = (event: React.DragEvent, compId: string) => {
    event.dataTransfer.setData('application/reactflow', compId);
    event.dataTransfer.effectAllowed = 'move';
  };

  const filteredComponents = useMemo(
    () => searchComponents(searchQuery, activeCategory),
    [searchQuery, activeCategory]
  );

  const groupedComponents = useMemo(() => {
    const groups: Record<string, ComponentDefinition[]> = {};
    for (const comp of filteredComponents) {
      if (!groups[comp.group]) groups[comp.group] = [];
      groups[comp.group].push(comp);
    }
    return Object.entries(groups);
  }, [filteredComponents]);

  const renderBadgeIcon = (comp: ComponentDefinition) => {
    if (comp.type.includes('resistor') || comp.type === 'ldr' || comp.type === 'thermistor') {
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 12h3l2-4 3 8 3-8 3 8 2-4h2" />
        </svg>
      );
    }
    if (comp.type.includes('capacitor')) {
      return (
        <div className="flex items-center space-x-0.5">
          <div className="w-2.5 h-px bg-current"></div>
          <div className="h-3.5 border-l-[1.5px] border-current"></div>
          <div className="h-3.5 border-l-[1.5px] border-current"></div>
          <div className="w-2.5 h-px bg-current"></div>
        </div>
      );
    }
    if (comp.type === 'led') {
      return <span className="text-[9px] font-bold text-red-500">LED</span>;
    }
    if (comp.type === 'ground') {
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 2v10M4 12h16M8 16h8M10 20h4" />
        </svg>
      );
    }
    return (
      <span className="text-[9px] font-bold text-gray-700 bg-gray-100 px-1.5 py-0.5 rounded">
        {comp.kicadRefPrefix}
      </span>
    );
  };

  return (
    <div className="w-[280px] bg-white border-r border-gray-200 flex flex-col h-full shrink-0">
      <div className="p-3 border-b border-gray-100">
        <h2 className="text-sm font-bold text-gray-800 mb-3 flex justify-between items-center">
          Component Library
          <span className="text-[10px] font-normal text-gray-400">{filteredComponents.length} parts</span>
        </h2>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search components..."
            className="w-full pl-8 pr-8 py-1.5 bg-gray-50 border border-gray-200 rounded text-[11px] focus:outline-none focus:ring-1 focus:ring-blue-500 placeholder-gray-400"
          />
          {searchQuery ? (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="w-3 h-3" />
            </button>
          ) : (
            <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-gray-400 font-bold bg-white px-1 border border-gray-200 rounded">
              ⌘K
            </div>
          )}
        </div>
      </div>

      <div className="flex px-3 py-2 space-x-1 overflow-x-auto border-b border-gray-100 scrollbar-hide shrink-0">
        {(['All', 'Basic', 'Passive', 'Active', 'IC'] as const).map((cat) => (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`px-3 py-1 text-[10px] font-medium rounded-full transition-colors ${
              activeCategory === cat
                ? 'bg-blue-500 text-white shadow-sm'
                : 'text-gray-500 hover:bg-gray-100'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-5 custom-scrollbar">
        {groupedComponents.map(([groupName, items]) => (
          <div key={groupName}>
            <h3 className="text-[10px] font-bold text-gray-800 flex justify-between items-center mb-2">
              {groupName}
              <span className="text-[9px] font-normal text-gray-400">{items.length}</span>
            </h3>
            <div className="grid grid-cols-3 gap-1.5">
              {items.map((comp) => (
                <div
                  key={comp.id}
                  title={`${comp.name} (${comp.kicadSymbol})`}
                  className={`border rounded-lg p-2 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    pendingComponent === comp.id
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-100 hover:border-blue-300 hover:bg-blue-50/50'
                  }`}
                  draggable
                  onDragStart={(e) => onDragStart(e, comp.id)}
                  onClick={() => setPendingComponent(comp.id)}
                >
                  <div className="w-7 h-7 flex items-center justify-center mb-1 text-gray-700">
                    {renderBadgeIcon(comp)}
                  </div>
                  <span className="text-[9px] font-medium text-gray-700 leading-tight text-center line-clamp-2">
                    {comp.name.split('(')[0].trim()}
                  </span>
                  <span className="text-[8px] text-gray-400 truncate max-w-full">{comp.shortValue}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Sidebar;
