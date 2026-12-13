import React, { useRef, useState, useEffect, useMemo } from 'react';
import { Zap, Activity, Play, Pause, RotateCcw, Box, Layers, Gauge, Cpu } from 'lucide-react';
import { TreeNode } from '../types';

const EfficiencyBar = React.memo(({ value }: { value: number }) => (
  <div className="flex flex-col items-center">
    <div className="bg-green-600 text-white text-[9px] font-bold px-1.5 rounded-sm mb-1 border border-green-700 shadow-sm">
      {value}%
    </div>
    <div className="h-4 w-px bg-gray-400"></div>
  </div>
));

const DriveUnit = React.memo(({ 
  axis, 
  isSelected, 
  onClick 
}: { 
  axis: TreeNode; 
  isSelected: boolean; 
  onClick?: () => void;
}) => {
  const p = axis.parameters || {};
  const isConfigured = !!p.motorModel && !!p.driveModel;
  const label = axis.label || 'Axis';
  const motorModel = p.motorModel || 'Pending Motor';
  const driveModel = p.driveModel || 'Pending Drive';

  return (
    <div 
      onClick={onClick}
      className={`flex flex-col items-center mx-2 relative group w-20 shrink-0 cursor-pointer transition-all ${isSelected ? 'scale-105' : 'hover:scale-102'}`}
      title={`${label} - ${isConfigured ? 'Fully Configured' : 'Needs Selection'}\nMotor: ${motorModel}\nDrive: ${driveModel}`}
    >
      {/* Connection line top */}
      <div className="absolute -top-4 left-1/2 w-px h-4 bg-gray-400"></div>
      
      {/* Inverter Box */}
      <div className={`w-20 h-24 bg-gradient-to-b from-gray-50 to-gray-200 border rounded-sm shadow relative flex flex-col items-center justify-between p-1 transition-colors ${
        isSelected ? 'border-blue-600 ring-2 ring-blue-400 bg-blue-50/40' : 'border-gray-400 hover:border-blue-400'
      }`}>
        <div className="w-full h-4 bg-gray-800 text-red-500 font-mono text-[8px] flex items-center justify-between px-1">
          <span>{isConfigured ? 'RDY' : 'CFG'}</span>
          <span className="text-gray-400 text-[7px]">{p.driveMaxCurrent ? `${p.driveMaxCurrent}A` : ''}</span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center">
          <Zap size={16} className={isConfigured ? "text-amber-500" : "text-gray-400"} />
          <span className="text-[7px] font-mono text-gray-500 text-center truncate w-full px-0.5">
            {p.driveModel ? p.driveModel.split('-')[0] : 'Inverter'}
          </span>
        </div>
        <div className="w-full flex justify-around items-center pt-0.5 border-t border-gray-300">
          <div className={`w-2 h-2 rounded-full ${isConfigured ? 'bg-green-500' : 'bg-amber-400'}`}></div>
          <div className="w-1.5 h-1.5 bg-gray-400 rounded-full"></div>
        </div>
      </div>

      {/* Cable */}
      <div className="h-5 w-1 bg-emerald-700 my-0.5"></div>

      {/* Motor */}
      <div className={`w-18 h-10 bg-slate-800 rounded-sm border relative flex items-center justify-center shadow-md transition-colors ${
        isSelected ? 'border-blue-600 ring-2 ring-blue-400' : 'border-black'
      }`}>
        <div className="absolute -left-2 w-4 h-6 bg-slate-700 rounded-l-sm border-l border-t border-b border-black"></div>
        <div className="w-10 h-0.5 bg-slate-600 opacity-40"></div>
        <div className="w-10 h-0.5 bg-slate-600 opacity-40 mt-1"></div>
        <span className="absolute text-[7px] font-bold text-slate-300 tracking-tighter truncate max-w-[50px]">
          {p.ratedTorque ? `${p.ratedTorque}Nm` : ''}
        </span>
      </div>
      
      <div className="mt-1 text-[11px] font-bold text-gray-700 truncate w-full text-center group-hover:text-blue-700">
        {label}
      </div>
    </div>
  );
});

/**
 * Evaluates instantaneous position, velocity, and torque at time t
 */
function evaluateAxisMotionAtTime(axis: TreeNode, tSec: number, cycleTimeSec: number) {
  const p = axis.parameters || {};
  const isLinear = p.axisUsage !== 'Rotary';
  const stroke = parseFloat(String(p.stroke || p.moveDistance || 250));
  const tNorm = cycleTimeSec > 0 ? (tSec % cycleTimeSec) / cycleTimeSec : 0;
  
  let sNorm = 0;
  let vNorm = 0;
  let aNorm = 0;

  if (tNorm < 0.4) {
    const tau = tNorm / 0.4;
    sNorm = tau - (Math.sin(2 * Math.PI * tau) / (2 * Math.PI));
    vNorm = (1 - Math.cos(2 * Math.PI * tau)) / 0.4;
    aNorm = (2 * Math.PI * Math.sin(2 * Math.PI * tau)) / (0.4 * 0.4);
  } else if (tNorm < 0.5) {
    sNorm = 1.0;
    vNorm = 0;
    aNorm = 0;
  } else if (tNorm < 0.9) {
    const tau = (tNorm - 0.5) / 0.4;
    sNorm = 1.0 - (tau - (Math.sin(2 * Math.PI * tau) / (2 * Math.PI)));
    vNorm = -(1 - Math.cos(2 * Math.PI * tau)) / 0.4;
    aNorm = -(2 * Math.PI * Math.sin(2 * Math.PI * tau)) / (0.4 * 0.4);
  } else {
    sNorm = 0;
    vNorm = 0;
    aNorm = 0;
  }

  const position = sNorm * stroke;
  const velocity = (vNorm * stroke) / cycleTimeSec;
  const torque = parseFloat(String(p.ratedTorque || 4.5)) * (0.35 + 0.65 * Math.abs(aNorm / 10));

  return {
    sNorm,
    position: parseFloat(position.toFixed(1)),
    velocity: parseFloat(velocity.toFixed(1)),
    torque: parseFloat(torque.toFixed(2)),
    isLinear,
    unit: isLinear ? 'mm' : '°'
  };
}

export const Visualizer = ({ 
  axes, 
  selectedAxisId, 
  onSelectAxis 
}: { 
  axes: TreeNode[]; 
  selectedAxisId?: string; 
  onSelectAxis?: (id: string) => void;
}) => {
  const [viewMode, setViewMode] = useState<'topology' | 'kinematics'>('topology');
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleRange, setVisibleRange] = useState({ start: 0, end: 10 });
  const [containerWidth, setContainerWidth] = useState(0);

  // Kinematic 3D animation state
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playSpeed, setPlaySpeed] = useState<number>(1.0);
  const cycleTimeSec = 6.0;

  const ITEM_WIDTH = 96; 
  const BUFFER = 4;

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Animation Loop for Kinematics
  useEffect(() => {
    if (!isPlaying || viewMode !== 'kinematics') return;
    const interval = setInterval(() => {
      setCurrentTimeSec(prev => {
        const next = prev + 0.05 * playSpeed;
        return next >= cycleTimeSec ? 0 : next;
      });
    }, 50);
    return () => clearInterval(interval);
  }, [isPlaying, playSpeed, viewMode, cycleTimeSec]);

  useEffect(() => {
    const handleScroll = () => {
      if (!containerRef.current) return;
      const scrollLeft = containerRef.current.scrollLeft;
      
      const startIndex = Math.max(0, Math.floor(scrollLeft / ITEM_WIDTH) - BUFFER);
      const visibleItemsCount = Math.ceil(containerWidth / ITEM_WIDTH);
      const endIndex = Math.min(axes.length, startIndex + visibleItemsCount + (2 * BUFFER));
      
      setVisibleRange(prev => {
        if (prev.start === startIndex && prev.end === endIndex) return prev;
        return { start: startIndex, end: endIndex };
      });
    };

    const element = containerRef.current;
    if (element) {
      handleScroll();
      element.addEventListener('scroll', handleScroll, { passive: true });
    }
    return () => element?.removeEventListener('scroll', handleScroll);
  }, [axes.length, containerWidth]);

  const { totalWidth, offsetLeft, visibleAxes } = useMemo(() => {
    const totalWidth = axes.length * ITEM_WIDTH;
    const offsetLeft = visibleRange.start * ITEM_WIDTH;
    const visibleAxes = axes.slice(visibleRange.start, visibleRange.end);
    return { totalWidth, offsetLeft, visibleAxes };
  }, [axes, visibleRange]);

  const activeAxis = useMemo(() => {
    return axes.find(a => a.id === selectedAxisId) || axes[0];
  }, [axes, selectedAxisId]);

  const activeAxisMotion = useMemo(() => {
    if (!activeAxis) return null;
    return evaluateAxisMotionAtTime(activeAxis, currentTimeSec, cycleTimeSec);
  }, [activeAxis, currentTimeSec, cycleTimeSec]);

  return (
    <div className="h-1/3 bg-white border-b border-gray-300 p-3 relative overflow-hidden flex flex-col shrink-0">
      {/* Title & Mode Switcher Toolbar */}
      <div className="absolute top-0 left-0 right-0 h-8 bg-slate-100 border-b border-slate-200 px-3 flex items-center justify-between z-20">
        <div className="flex items-center space-x-2">
          <div className="flex bg-slate-200 p-0.5 rounded border border-slate-300">
            <button
              onClick={() => setViewMode('topology')}
              className={`flex items-center space-x-1 px-2.5 py-0.5 rounded text-[11px] font-bold transition-all ${
                viewMode === 'topology' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-black'
              }`}
            >
              <Zap size={12} className={viewMode === 'topology' ? 'text-amber-500' : ''} />
              <span>DC Bus Topology</span>
            </button>
            <button
              onClick={() => setViewMode('kinematics')}
              className={`flex items-center space-x-1 px-2.5 py-0.5 rounded text-[11px] font-bold transition-all ${
                viewMode === 'kinematics' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-black'
              }`}
            >
              <Box size={12} className={viewMode === 'kinematics' ? 'text-blue-600' : ''} />
              <span>3D Kinematics & Motion Sync</span>
            </button>
          </div>
          <span className="text-[10px] text-gray-500">({axes.length} Multi-Axis Drives)</span>
        </div>

        {/* Kinematics Animation Controls in Header */}
        {viewMode === 'kinematics' && (
          <div className="flex items-center space-x-3 text-xs">
            <div className="flex items-center space-x-1">
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className="p-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-700"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              </button>
              <button
                onClick={() => setCurrentTimeSec(0)}
                className="p-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-700"
                title="Reset Time"
              >
                <RotateCcw size={12} />
              </button>
            </div>

            <div className="flex items-center space-x-1.5">
              <span className="text-[10px] text-gray-500 font-bold">t:</span>
              <input
                type="range"
                min="0"
                max={cycleTimeSec}
                step="0.05"
                value={currentTimeSec}
                onChange={(e) => {
                  setCurrentTimeSec(parseFloat(e.target.value));
                  setIsPlaying(false);
                }}
                className="w-28 h-1.5 bg-slate-300 rounded cursor-pointer accent-blue-600"
              />
              <span className="font-mono font-bold text-[11px] text-blue-700 w-10">
                {currentTimeSec.toFixed(2)}s
              </span>
            </div>

            <select
              value={playSpeed}
              onChange={(e) => setPlaySpeed(parseFloat(e.target.value))}
              className="text-[10px] font-bold bg-white border border-slate-300 rounded px-1 py-0.5"
            >
              <option value="0.5">0.5x</option>
              <option value="1.0">1.0x</option>
              <option value="2.0">2.0x</option>
            </select>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 mt-6 flex items-center overflow-hidden">
        {viewMode === 'topology' ? (
          /* View 1: DC Shared Bus Diagram */
          <div className="flex-1 flex items-center overflow-hidden h-full">
            {/* Mains Infeed Unit */}
            <div className="mr-8 flex flex-col items-center justify-end h-full pb-4 shrink-0 z-10 bg-white pl-2">
              <div className="text-[9px] font-bold text-gray-500 mb-1">Mains Infeed</div>
              <div className="w-14 h-28 bg-gradient-to-b from-slate-100 to-slate-200 border border-slate-400 shadow-md flex flex-col items-center justify-between p-1.5 rounded-sm">
                <div className="w-full h-3 bg-slate-800 text-green-400 font-mono text-[7px] flex items-center justify-center">
                  400V
                </div>
                <div className="w-8 h-8 rounded-full border-2 border-slate-500 flex items-center justify-center bg-white shadow-inner">
                  <Zap size={14} className="text-amber-500" />
                </div>
                <div className="text-[7px] font-mono text-slate-600 font-bold">ALM 16kW</div>
              </div>
            </div>

            {/* Virtualized Scroll Area */}
            <div 
              ref={containerRef}
              className="flex-1 h-full overflow-x-auto overflow-y-hidden relative scrollbar-thin"
            >
              {/* DC Bus Bar */}
              <div 
                className="absolute top-[38%] left-0 h-1.5 bg-slate-800 -z-10 rounded-full" 
                style={{ width: Math.max(containerWidth, totalWidth + 60) }}
              ></div>

              <div className="h-full flex items-end pb-2" style={{ width: totalWidth, position: 'relative' }}>
                <div style={{ width: offsetLeft, flexShrink: 0 }}></div>
                
                {visibleAxes.map((axis) => {
                  const efficiency = parseFloat(String(axis.parameters?.motorEfficiency || 92));
                  return (
                    <div key={axis.id} className="flex flex-col items-center -mt-16 shrink-0">
                      <EfficiencyBar value={efficiency} />
                      <DriveUnit 
                        axis={axis} 
                        isSelected={axis.id === selectedAxisId}
                        onClick={() => onSelectAxis?.(axis.id)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* View 2: Parametric 3D Isometric Kinematics */
          <div className="flex-1 h-full flex items-center justify-between bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 rounded border border-slate-700 relative overflow-hidden p-2">
            
            {/* SVG 3D Isometric Canvas */}
            <div className="flex-1 h-full relative">
              <svg viewBox="0 0 700 240" className="w-full h-full select-none">
                <defs>
                  <linearGradient id="isoRail" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#94a3b8" />
                    <stop offset="100%" stopColor="#475569" />
                  </linearGradient>
                  <linearGradient id="isoCar" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#0284c7" />
                  </linearGradient>
                  <linearGradient id="isoMotor" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#334155" />
                    <stop offset="100%" stopColor="#0f172a" />
                  </linearGradient>
                </defs>

                {/* Grid Floor */}
                <g opacity="0.25">
                  {[-100, -50, 0, 50, 100, 150, 200].map((offset, idx) => (
                    <line key={`g1_${idx}`} x1={150 + offset} y1="210" x2={450 + offset} y2="70" stroke="#94a3b8" strokeWidth="1" />
                  ))}
                  {[-100, -50, 0, 50, 100, 150, 200].map((offset, idx) => (
                    <line key={`g2_${idx}`} x1={300 + offset} y1="70" x2={600 + offset} y2="210" stroke="#94a3b8" strokeWidth="1" />
                  ))}
                </g>

                {/* Render All Machine Axes in Staggered Isometric Rows */}
                {axes.slice(0, 3).map((axis, aIdx) => {
                  const motion = evaluateAxisMotionAtTime(axis, currentTimeSec, cycleTimeSec);
                  const isSelected = axis.id === selectedAxisId;
                  const mech = axis.parameters?.mechanismType || 'Ball Screw';

                  // Isometric row offset
                  const baseOriginX = 140 + aIdx * 70;
                  const baseOriginY = 160 - aIdx * 35;
                  const strokePx = 220;
                  const travelX = baseOriginX + motion.sNorm * strokePx;
                  const travelY = baseOriginY - motion.sNorm * (strokePx * 0.45);

                  return (
                    <g 
                      key={axis.id} 
                      onClick={() => onSelectAxis?.(axis.id)} 
                      className="cursor-pointer group"
                    >
                      {/* Machine Guideway Rail */}
                      <path
                        d={`M ${baseOriginX - 30} ${baseOriginY + 15} L ${baseOriginX + strokePx + 50} ${baseOriginY - (strokePx * 0.45) - 20} L ${baseOriginX + strokePx + 50} ${baseOriginY - (strokePx * 0.45) - 8} L ${baseOriginX - 30} ${baseOriginY + 27} Z`}
                        fill="url(#isoRail)"
                        stroke="#334155"
                        strokeWidth="1.5"
                      />

                      {/* Rotating Screw or Belt */}
                      {mech === 'Belt' ? (
                        <g>
                          <circle cx={baseOriginX - 15} cy={baseOriginY + 8} r="14" fill="#64748b" stroke="#0f172a" />
                          <circle cx={baseOriginX + strokePx + 35} cy={baseOriginY - (strokePx * 0.45) - 15} r="14" fill="#64748b" stroke="#0f172a" />
                          <line x1={baseOriginX - 15} y1={baseOriginY - 6} x2={baseOriginX + strokePx + 35} y2={baseOriginY - (strokePx * 0.45) - 29} stroke="#1e293b" strokeWidth="3" />
                          <line x1={baseOriginX - 15} y1={baseOriginY + 22} x2={baseOriginX + strokePx + 35} y2={baseOriginY - (strokePx * 0.45) - 1} stroke="#1e293b" strokeWidth="3" />
                        </g>
                      ) : (
                        <line 
                          x1={baseOriginX - 20} 
                          y1={baseOriginY + 8} 
                          x2={baseOriginX + strokePx + 40} 
                          y2={baseOriginY - (strokePx * 0.45) - 15} 
                          stroke="#cbd5e1" 
                          strokeWidth="5" 
                          strokeDasharray="4 2" 
                        />
                      )}

                      {/* Flange & Servo Motor Housing */}
                      <rect 
                        x={baseOriginX - 60} 
                        y={baseOriginY - 5} 
                        width="36" 
                        height="26" 
                        rx="2"
                        fill="url(#isoMotor)" 
                        stroke={isSelected ? '#38bdf8' : '#64748b'} 
                        strokeWidth={isSelected ? '2' : '1.5'} 
                      />
                      <rect x={baseOriginX - 68} y={baseOriginY + 3} width="8" height="10" fill="#0284c7" />

                      {/* Moving Saddle / Workpiece Car */}
                      <g transform={`translate(${travelX}, ${travelY})`}>
                        <polygon 
                          points="-20,-12 25,-32 45,-20 0,0" 
                          fill="url(#isoCar)" 
                          stroke="#ffffff" 
                          strokeWidth="1.5" 
                        />
                        <polygon 
                          points="0,0 45,-20 45,-6 0,14" 
                          fill="#0369a1" 
                          stroke="#ffffff" 
                          strokeWidth="1" 
                        />
                        <polygon 
                          points="-20,-12 0,0 0,14 -20,2" 
                          fill="#075985" 
                          stroke="#ffffff" 
                          strokeWidth="1" 
                        />

                        {/* Workpiece on top */}
                        <polygon points="-5,-25 20,-36 30,-30 5,-19" fill="#f59e0b" stroke="#78350f" strokeWidth="1" />
                      </g>

                      {/* Label Pin */}
                      <text 
                        x={baseOriginX - 35} 
                        y={baseOriginY + 38} 
                        fontSize="10" 
                        fontWeight="bold" 
                        fill={isSelected ? '#38bdf8' : '#94a3b8'}
                      >
                        {axis.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Live Telemetry HUD Overlay */}
            {activeAxis && activeAxisMotion && (
              <div className="w-56 bg-slate-900/90 border border-slate-700 backdrop-blur rounded p-2.5 text-xs text-slate-200 shadow-xl shrink-0 flex flex-col justify-between h-full">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-700 pb-1 mb-2">
                    <span className="font-bold text-sky-400 truncate max-w-[130px]">{activeAxis.label}</span>
                    <span className="text-[9px] bg-sky-950 text-sky-300 border border-sky-800 px-1.5 py-0.2 rounded font-mono">
                      {activeAxis.parameters?.mechanismType || 'Ball Screw'}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Position s(t):</span>
                      <span className="font-mono font-bold text-white">
                        {activeAxisMotion.position} {activeAxisMotion.unit}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Velocity v(t):</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {activeAxisMotion.velocity} {activeAxisMotion.unit}/s
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Inst. Torque T(t):</span>
                      <span className="font-mono font-bold text-amber-400">
                        {activeAxisMotion.torque} Nm
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">Motor Model:</span>
                      <span className="font-mono text-[10px] text-slate-300 truncate max-w-[90px]">
                        {activeAxis.parameters?.motorModel?.split(' ')[0] || 'Unselected'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800 text-[9px] text-slate-400 italic">
                  Parametric 3D multi-axis kinematics synchronized in real time with the motion profile time base.
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
