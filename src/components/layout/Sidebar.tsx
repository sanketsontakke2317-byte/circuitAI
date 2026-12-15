import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { getComponentDefinition, searchComponents } from '../../database/componentsDb';
import type { ComponentCategory, ComponentDefinition } from '../../database/types';

const Sidebar: React.FC = () => {
  const { setPendingComponent, pendingComponent } = useAppContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<ComponentCategory | 'All'>('All');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape' && pendingComponent) {
        setPendingComponent(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingComponent, setPendingComponent]);

  const onDragStart = (event: React.DragEvent, compId: string) => {
    event.dataTransfer.setData('application/reactflow', compId);
    event.dataTransfer.effectAllowed = 'move';
  };

  const filteredComponents = useMemo(
    () => searchComponents(searchQuery, activeCategory, verifiedOnly),
    [searchQuery, activeCategory, verifiedOnly]
  );

  const groupedComponents = useMemo(() => {
    const groups: Record<string, ComponentDefinition[]> = {};
    for (const comp of filteredComponents) {
      if (!groups[comp.group]) groups[comp.group] = [];
      groups[comp.group].push(comp);
    }
    return Object.entries(groups);
  }, [filteredComponents]);

  const pendingDef = pendingComponent ? getComponentDefinition(pendingComponent) : undefined;

  const renderBadgeIcon = (comp: ComponentDefinition) => {
    if (comp.type.includes('resistor') || comp.type === 'ldr' || comp.type === 'thermistor') {
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12h3l2-4 3 8 3-8 3 8 2-4h4" />
        </svg>
      );
    }
    if (comp.type.includes('capacitor')) {
      return (
        <div className="flex items-center space-x-0.5">
          <div className="w-2.5 h-[1.5px] bg-current" />
          <div className="h-3.5 border-l-[1.5px] border-current" />
          <div className="h-3.5 border-l-[1.5px] border-current" />
          <div className="w-2.5 h-[1.5px] bg-current" />
        </div>
      );
    }
    if (comp.type === 'inductor') {
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M2 13h2a2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0h3" />
        </svg>
      );
    }
    if (comp.type === 'led') {
      return <span className="text-[9px] font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">LED</span>;
    }
    if (['diode', 'rectifierDiode', 'zener', 'schottky', 'photodiode', 'varactor'].includes(comp.type)) {
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M3 12h6M15 12h6M9 7v10l6-5zM15 7v10" />
        </svg>
      );
    }
    if (['dcSource', 'battery', 'acSource', 'pulseSource', 'currentSource'].includes(comp.type)) {
      return (
        <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
          {comp.type === 'acSource' ? 'AC~' : comp.type === 'pulseSource' ? 'PWM' : comp.kicadRefPrefix}
        </span>
      );
    }
    if (comp.type === 'ground') {
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 2v10M4 12h16M8 16h8M10 20h4" />
        </svg>
      );
    }
    return (
      <span className="text-[9px] font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
        {comp.kicadRefPrefix}
      </span>
    );
  };

  return (
    <aside className="w-[244px] bg-white border-r border-slate-200 flex flex-col h-full shrink-0">
      <div className="p-3 border-b border-slate-100">
        <div className="flex justify-between items-center mb-2.5">
          <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Components</h2>
          <span className="text-[10px] font-medium text-slate-400">{filteredComponents.length} parts</span>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search components..."
            className="w-full pl-8 pr-11 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 placeholder-slate-400"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-400 font-semibold bg-white px-1.5 py-0.5 border border-slate-200 rounded">
              Ctrl K
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 px-3 py-2 border-b border-slate-100 shrink-0">
        {(['All', 'Basic', 'Passive', 'Active', 'IC'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`px-2.5 py-1 text-[10px] font-semibold rounded-full transition-colors whitespace-nowrap ${
              activeCategory === cat
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
            }`}
          >
            {cat}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setVerifiedOnly((v) => !v)}
          title="Show only SPICE & ERC verified parts from the canonical 25-part library"
          className={`px-2 py-1 text-[10px] font-semibold rounded-full transition-colors whitespace-nowrap border ${
            verifiedOnly
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
              : 'text-emerald-700 border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100'
          }`}
        >
          SPICE
        </button>
      </div>

      {pendingDef && (
        <div className="mx-3 mt-2.5 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between text-[10px] text-blue-800">
          <span className="truncate font-medium">
            Place: <strong>{pendingDef.name.split('(')[0].trim()}</strong>
          </span>
          <button
            type="button"
            onClick={() => setPendingComponent(null)}
            className="ml-2 text-blue-600 hover:text-blue-800 font-semibold shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-5 custom-scrollbar">
        {groupedComponents.length === 0 ? (
          <div className="text-center py-10 text-xs text-slate-400">
            No components match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          groupedComponents.map(([groupName, items]) => (
            <div key={groupName}>
              <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex justify-between items-center mb-2">
                {groupName}
                <span className="text-[9px] font-semibold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-full">
                  {items.length}
                </span>
              </h3>
              <div className="grid grid-cols-3 gap-1.5">
                {items.map((comp) => {
                  const isPending = pendingComponent === comp.id;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      title={`${comp.name} (${comp.kicadSymbol})${comp.spiceVerified ? ' • SPICE & ERC verified' : ''} — Drag or click to place`}
                      className={`relative border rounded-lg p-2 flex flex-col items-center justify-center cursor-pointer transition-all text-center ${
                        isPending
                          ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-500/20 shadow-sm'
                          : 'border-slate-100 bg-white hover:border-blue-300 hover:bg-blue-50/40 hover:shadow-sm'
                      }`}
                      draggable
                      onDragStart={(e) => onDragStart(e, comp.id)}
                      onClick={() => setPendingComponent(isPending ? null : comp.id)}
                    >
                      {comp.spiceVerified && (
                        <span
                          title="SPICE & ERC verified"
                          className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500"
                        />
                      )}
                      <div className="w-7 h-7 flex items-center justify-center mb-1 text-slate-700">
                        {renderBadgeIcon(comp)}
                      </div>
                      <span className="text-[9px] font-semibold text-slate-700 leading-tight line-clamp-2">
                        {comp.name.split('(')[0].trim()}
                      </span>
                      <span className="text-[8px] text-slate-400 truncate max-w-full mt-0.5">{comp.shortValue}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
