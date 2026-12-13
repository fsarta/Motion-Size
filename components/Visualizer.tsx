import React, { useRef, useState, useEffect, useMemo } from 'react';
import { Zap, Play, Pause, RotateCcw, Box, ZoomIn, ZoomOut } from 'lucide-react';
import { TreeNode, NodeParameters } from '../types';
import { evaluateAxisMotionProfile } from '../utils/motionSimulation';
import { useProjectStore } from '../store/useProjectStore';
import { useI18n } from '../i18n/I18nContext';

const EfficiencyBar = React.memo(({ value }: { value: number }) => (
  <div className="flex flex-col items-center">
    <div className="bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-sm mb-1 border border-emerald-700 shadow-xs tabular-nums">
      {value.toFixed(0)}%
    </div>
    <div className="h-3 w-px bg-slate-400" />
  </div>
));

const DriveUnit = React.memo(
  ({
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
        className={`flex flex-col items-center mx-2 relative group w-20 shrink-0 cursor-pointer transition-transform ${
          isSelected ? 'scale-[1.03]' : 'hover:scale-[1.02]'
        }`}
        title={`${label} - ${isConfigured ? 'Fully Configured' : 'Needs Selection'}\nMotor: ${motorModel}\nDrive: ${driveModel}`}
      >
        {/* Connection line top */}
        <div className="w-px h-2 bg-slate-400" />

        {/* Inverter Box */}
        <div
          className={`w-20 h-20 bg-gradient-to-b from-slate-50 to-slate-200 dark:from-slate-800 dark:to-slate-900 border rounded-sm shadow-xs relative flex flex-col items-center justify-between p-1 transition-colors ${
            isSelected
              ? 'border-sky-600 ring-2 ring-sky-400'
              : 'border-slate-400 dark:border-slate-600 hover:border-sky-400'
          }`}
        >
          <div className="w-full h-3.5 bg-slate-800 text-rose-400 font-mono text-[8px] flex items-center justify-between px-1 rounded-xs">
            <span>{isConfigured ? 'RDY' : 'CFG'}</span>
            <span className="text-slate-400 text-[7px]">
              {p.driveMaxCurrent ? `${p.driveMaxCurrent}A` : ''}
            </span>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center">
            <Zap size={14} className={isConfigured ? 'text-amber-500' : 'text-slate-400'} />
            <span className="text-[7px] font-mono text-slate-600 dark:text-slate-300 text-center truncate w-full px-0.5">
              {p.driveModel ? p.driveModel.split('-')[0] : 'Inverter'}
            </span>
          </div>
          <div className="w-full flex justify-around items-center pt-0.5 border-t border-slate-300 dark:border-slate-700">
            <div className={`w-1.5 h-1.5 rounded-full ${isConfigured ? 'bg-emerald-500' : 'bg-amber-400'}`} />
            <div className="w-1.5 h-1.5 bg-slate-400 rounded-full" />
          </div>
        </div>

        {/* Cable */}
        <div className="h-3 w-1 bg-emerald-700 my-0.5" />

        {/* Motor */}
        <div
          className={`w-16 h-8 bg-slate-800 rounded-sm border relative flex items-center justify-center shadow-sm transition-colors ${
            isSelected ? 'border-sky-500 ring-2 ring-sky-400' : 'border-slate-950'
          }`}
        >
          <div className="absolute -left-1.5 w-3 h-5 bg-slate-700 rounded-l-sm border-l border-t border-b border-slate-950" />
          <span className="text-[7px] font-bold text-slate-200 tracking-tight truncate max-w-[46px] tabular-nums">
            {p.ratedTorque ? `${p.ratedTorque} Nm` : ''}
          </span>
        </div>

        <div className="mt-1 text-[10px] font-bold text-slate-700 dark:text-slate-200 truncate w-full text-center group-hover:text-sky-600">
          {label}
        </div>
      </div>
    );
  }
);

function sampleTimeSeries(
  series: Array<{ t: number; pos: number; vel: number; torque: number }>,
  tQuery: number,
  axisCycleSec: number
) {
  if (series.length === 0) {
    return { pos: 0, vel: 0, torque: 0, sNorm: 0 };
  }
  const dur = Math.max(0.05, axisCycleSec);
  const tMod = tQuery % dur;

  let lo = 0;
  let hi = series.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= tMod) lo = mid;
    else hi = mid;
  }

  const p0 = series[lo];
  const p1 = series[hi];
  const span = p1.t - p0.t;
  const alpha = span > 1e-9 ? Math.max(0, Math.min(1, (tMod - p0.t) / span)) : 0;

  const pos = p0.pos + (p1.pos - p0.pos) * alpha;
  const vel = p0.vel + (p1.vel - p0.vel) * alpha;
  const torque = p0.torque + (p1.torque - p0.torque) * alpha;

  const minPos = series.reduce((m, pt) => Math.min(m, pt.pos), series[0].pos);
  const maxPos = series.reduce((m, pt) => Math.max(m, pt.pos), series[0].pos);
  const posSpan = maxPos - minPos;
  const sNorm = posSpan > 1e-6 ? (pos - minPos) / posSpan : 0;

  return { pos, vel, torque, sNorm };
}

export const Visualizer = ({
  axes,
  selectedAxisId,
  onSelectAxis,
  groupParams
}: {
  axes: TreeNode[];
  selectedAxisId?: string;
  onSelectAxis?: (id: string) => void;
  groupParams?: NodeParameters;
}) => {
  const { data, camTables } = useProjectStore();
  const [viewMode, setViewMode] = useState<'topology' | 'kinematics'>('topology');
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleRange, setVisibleRange] = useState({ start: 0, end: 12 });
  const [containerWidth, setContainerWidth] = useState(640);

  // Kinematic 3D animation state
  const { t } = useI18n();
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playSpeed, setPlaySpeed] = useState<number>(1.0);
  const [camZoom, setCamZoom] = useState<number>(1);
  const [camPan, setCamPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragPanRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const evaluations = useMemo(
    () => axes.map((ax) => evaluateAxisMotionProfile(ax, data, camTables)),
    [axes, data, camTables]
  );

  const cycleTimeSec = useMemo(() => {
    const groupCycle = Number(groupParams?.cycleTime);
    const maxAxisCycle = evaluations.reduce((m, ev) => Math.max(m, ev.cycleTimeSec), 0);
    return Math.max(1, Number.isFinite(groupCycle) && groupCycle > 0 ? groupCycle : maxAxisCycle || 4);
  }, [groupParams?.cycleTime, evaluations]);

  const supplyVoltage = parseFloat(String(groupParams?.supplyVoltage || 400));
  const totalInstalledKw = useMemo(
    () => axes.reduce((s, a) => s + (parseFloat(String(a.parameters?.ratedPower)) || 1.5), 0),
    [axes]
  );

  const ITEM_WIDTH = 96;
  const BUFFER = 4;

  useEffect(() => {
    if (!containerRef.current) return;
    if (typeof ResizeObserver === 'undefined') {
      setContainerWidth(containerRef.current.clientWidth || 640);
      return;
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) setContainerWidth(entry.contentRect.width);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Animation Loop for Kinematics
  useEffect(() => {
    if (!isPlaying || viewMode !== 'kinematics') return;
    const interval = setInterval(() => {
      setCurrentTimeSec((prev) => {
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
      const endIndex = Math.min(axes.length, startIndex + visibleItemsCount + 2 * BUFFER);

      setVisibleRange((prev) => {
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
    const tw = axes.length * ITEM_WIDTH;
    const ol = visibleRange.start * ITEM_WIDTH;
    const va = axes.slice(visibleRange.start, visibleRange.end);
    return { totalWidth: tw, offsetLeft: ol, visibleAxes: va };
  }, [axes, visibleRange]);

  const activeAxisIdx = useMemo(() => {
    const idx = axes.findIndex((a) => a.id === selectedAxisId);
    return idx >= 0 ? idx : 0;
  }, [axes, selectedAxisId]);

  const activeAxis = axes[activeAxisIdx];
  const activeEval = evaluations[activeAxisIdx];

  const activeAxisMotion = useMemo(() => {
    if (!activeAxis || !activeEval) return null;
    const sampled = sampleTimeSeries(activeEval.timeSeries, currentTimeSec, activeEval.cycleTimeSec);
    const isLinear = activeAxis.parameters?.axisUsage === 'Linear';
    return {
      ...sampled,
      position: parseFloat(sampled.pos.toFixed(1)),
      velocity: parseFloat(sampled.vel.toFixed(1)),
      torque: parseFloat(sampled.torque.toFixed(2)),
      isLinear,
      unit: isLinear ? 'mm' : '°'
    };
  }, [activeAxis, activeEval, currentTimeSec]);

  // Display up to 6 staggered rows in 3D view centered around selected axis
  const visibleKinematicsAxes = useMemo(() => {
    const maxVisible = 6;
    if (axes.length <= maxVisible) return axes.map((axis, idx) => ({ axis, ev: evaluations[idx] }));
    const half = Math.floor(maxVisible / 2);
    const start = Math.max(0, Math.min(axes.length - maxVisible, activeAxisIdx - half));
    return axes.slice(start, start + maxVisible).map((axis, i) => ({ axis, ev: evaluations[start + i] }));
  }, [axes, evaluations, activeAxisIdx]);

  return (
    <div className="h-[248px] min-h-[225px] bg-white dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700 p-3 pt-10 relative overflow-hidden flex flex-col shrink-0">
      {/* Title & Mode Switcher Toolbar */}
      <div className="absolute top-0 left-0 right-0 h-8 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-3 flex items-center justify-between z-20">
        <div className="flex items-center space-x-2">
          <div className="flex bg-slate-200 dark:bg-slate-900 p-0.5 rounded border border-slate-300 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('topology')}
              className={`flex items-center space-x-1 px-2.5 py-0.5 rounded text-[11px] font-bold transition-all ${
                viewMode === 'topology'
                  ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Zap size={12} className={viewMode === 'topology' ? 'text-amber-500' : ''} />
              <span>{t('viz.topology')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kinematics')}
              className={`flex items-center space-x-1 px-2.5 py-0.5 rounded text-[11px] font-bold transition-all ${
                viewMode === 'kinematics'
                  ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Box size={12} className={viewMode === 'kinematics' ? 'text-sky-600' : ''} />
              <span>{t('viz.kinematics')}</span>
            </button>
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">
            ({axes.length} {axes.length === 1 ? 'Drive' : t('viz.drivesCount')})
          </span>
        </div>

        {/* Kinematics Animation Controls in Header */}
        {viewMode === 'kinematics' && (
          <div className="flex items-center space-x-2 text-xs">
            <div className="flex items-center space-x-1">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                aria-label={isPlaying ? 'Pause simulation playback' : 'Play simulation playback'}
                className="p-1 rounded bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-100"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              </button>
              <button
                type="button"
                onClick={() => setCurrentTimeSec(0)}
                aria-label="Reset playback time"
                className="p-1 rounded bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-100"
                title="Reset Time"
              >
                <RotateCcw size={12} />
              </button>
            </div>

            <div className="flex items-center space-x-1.5">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">t:</span>
              <input
                type="range"
                aria-label="Simulation playback timeline"
                min="0"
                max={cycleTimeSec}
                step="0.05"
                value={currentTimeSec}
                onChange={(e) => {
                  setCurrentTimeSec(parseFloat(e.target.value));
                  setIsPlaying(false);
                }}
                className="w-24 h-1.5 bg-slate-300 rounded cursor-pointer accent-sky-600"
              />
              <span className="font-mono font-bold text-[11px] text-sky-700 dark:text-sky-300 w-11 tabular-nums">
                {currentTimeSec.toFixed(2)}s
              </span>
            </div>

            <select
              aria-label="Playback speed"
              value={playSpeed}
              onChange={(e) => setPlaySpeed(parseFloat(e.target.value))}
              className="text-[10px] font-bold bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded px-1 py-0.5"
            >
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1">1.0x</option>
              <option value="2">2.0x</option>
            </select>

            <div className="flex items-center space-x-0.5 pl-1 border-l border-slate-300 dark:border-slate-600">
              <button
                type="button"
                aria-label="Zoom out 3D scene"
                onClick={() => setCamZoom((z) => Math.max(0.5, parseFloat((z - 0.15).toFixed(2))))}
                className="p-1 rounded bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-100"
                title="Zoom Out"
              >
                <ZoomOut size={12} />
              </button>
              <button
                type="button"
                aria-label="Zoom in 3D scene"
                onClick={() => setCamZoom((z) => Math.min(2.5, parseFloat((z + 0.15).toFixed(2))))}
                className="p-1 rounded bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-100"
                title="Zoom In"
              >
                <ZoomIn size={12} />
              </button>
              {(camZoom !== 1 || camPan.x !== 0 || camPan.y !== 0) && (
                <button
                  type="button"
                  aria-label="Reset 3D camera"
                  onClick={() => { setCamZoom(1); setCamPan({ x: 0, y: 0 }); }}
                  className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-900/60 border border-sky-300 dark:border-sky-700 text-[9px] font-bold text-sky-700 dark:text-sky-200"
                >
                  1:1
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex items-center overflow-hidden min-h-0">
        {viewMode === 'topology' ? (
          /* View 1: DC Shared Bus Diagram */
          <div className="flex-1 flex items-center overflow-hidden h-full">
            {/* Mains Infeed Unit */}
            <div className="mr-6 flex flex-col items-center justify-center h-full shrink-0 z-10 pl-1">
              <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                Mains Infeed
              </div>
              <div className="w-16 h-28 bg-gradient-to-b from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 border border-slate-400 dark:border-slate-600 shadow-sm flex flex-col items-center justify-between p-1.5 rounded-sm">
                <div className="w-full h-3.5 bg-slate-800 text-emerald-400 font-mono text-[8px] flex items-center justify-center rounded-xs">
                  {supplyVoltage}V
                </div>
                <div className="w-8 h-8 rounded-full border-2 border-slate-500 flex items-center justify-center bg-white dark:bg-slate-800 shadow-inner">
                  <Zap size={14} className="text-amber-500" />
                </div>
                <div className="text-[8px] font-mono text-slate-700 dark:text-slate-200 font-bold tabular-nums">
                  ALM {totalInstalledKw.toFixed(1)}kW
                </div>
              </div>
            </div>

            {/* Virtualized Scroll Area */}
            <div ref={containerRef} className="flex-1 h-full overflow-x-auto overflow-y-hidden relative">
              {/* DC Bus Bar */}
              <div
                className="absolute top-[30px] left-0 h-1.5 bg-slate-800 dark:bg-sky-500/80 z-0 rounded-full"
                style={{ width: Math.max(containerWidth, totalWidth + 60) }}
              />

              <div className="h-full flex items-center relative z-10 pt-1" style={{ width: Math.max(totalWidth, 240) }}>
                <div style={{ width: offsetLeft, flexShrink: 0 }} />

                {visibleAxes.map((axis) => {
                  const efficiency = parseFloat(String(axis.parameters?.motorEfficiency || 92));
                  return (
                    <div key={axis.id} className="flex flex-col items-center shrink-0">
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
          <div className="flex-1 h-full flex items-center justify-between bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 rounded border border-slate-700 relative overflow-hidden p-2 gap-2">
            {/* SVG 3D Isometric Canvas (wheel zoom & drag pan) */}
            <div
              className="flex-1 h-full relative min-w-0 cursor-grab active:cursor-grabbing"
              onWheel={(e) => {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setCamZoom((z) => Math.max(0.5, Math.min(2.5, parseFloat((z + delta).toFixed(2)))));
              }}
              onMouseDown={(e) => {
                if ((e.target as HTMLElement).closest('g.cursor-pointer')) return;
                dragPanRef.current = { startX: e.clientX, startY: e.clientY, origX: camPan.x, origY: camPan.y };
              }}
              onMouseMove={(e) => {
                if (!dragPanRef.current) return;
                const dx = e.clientX - dragPanRef.current.startX;
                const dy = e.clientY - dragPanRef.current.startY;
                setCamPan({ x: dragPanRef.current.origX + dx, y: dragPanRef.current.origY + dy });
              }}
              onMouseUp={() => { dragPanRef.current = null; }}
              onMouseLeave={() => { dragPanRef.current = null; }}
            >
              <svg viewBox="0 0 700 220" className="w-full h-full select-none">
                <g transform={`translate(${camPan.x + 350 * (1 - camZoom)}, ${camPan.y + 110 * (1 - camZoom)}) scale(${camZoom})`}>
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
                <g opacity="0.22">
                  {[-100, -50, 0, 50, 100, 150, 200].map((offset, idx) => (
                    <line key={`g1_${idx}`} x1={150 + offset} y1="195" x2={450 + offset} y2="55" stroke="#94a3b8" strokeWidth="1" />
                  ))}
                  {[-100, -50, 0, 50, 100, 150, 200].map((offset, idx) => (
                    <line key={`g2_${idx}`} x1={300 + offset} y1="55" x2={600 + offset} y2="195" stroke="#94a3b8" strokeWidth="1" />
                  ))}
                </g>

                {visibleKinematicsAxes.map(({ axis, ev }, aIdx) => {
                  const motion = sampleTimeSeries(ev.timeSeries, currentTimeSec, ev.cycleTimeSec);
                  const isSelected = axis.id === activeAxis?.id;
                  const mech = axis.parameters?.mechanismType || 'Ball Screw';
                  const isRotary = axis.parameters?.axisUsage !== 'Linear';

                  const spacing = Math.min(70, 260 / Math.max(1, visibleKinematicsAxes.length));
                  const baseOriginX = 135 + aIdx * spacing;
                  const baseOriginY = 165 - aIdx * (spacing * 0.45);

                  if (isRotary) {
                    const angleRad = ((motion.pos % 360) * Math.PI) / 180;
                    const cx = baseOriginX + 75;
                    const cy = baseOriginY - 12;
                    const rPx = 28;
                    const tipX = cx + Math.cos(angleRad) * rPx * 0.85;
                    const tipY = cy + Math.sin(angleRad) * (rPx * 0.45) * 0.85;

                    return (
                      <g key={axis.id} onClick={() => onSelectAxis?.(axis.id)} className="cursor-pointer group">
                        {/* Rotary Pedestal & Motor */}
                        <ellipse cx={cx} cy={cy + 8} rx={rPx + 4} ry={rPx * 0.45 + 3} fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
                        <ellipse cx={cx} cy={cy} rx={rPx} ry={rPx * 0.45} fill="#0f172a" stroke={isSelected ? '#38bdf8' : '#94a3b8'} strokeWidth={isSelected ? '2' : '1.5'} />
                        {/* Rotating Index Needle + Workpiece Marker */}
                        <line x1={cx} y1={cy} x2={tipX} y2={tipY} stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
                        <circle cx={tipX} cy={tipY} r="4.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1" />
                        <circle cx={cx} cy={cy} r="4" fill="#cbd5e1" />
                        <text x={cx - 24} y={cy + 28} fontSize="10" fontWeight="bold" fill={isSelected ? '#38bdf8' : '#94a3b8'}>
                          {axis.label} ({motion.pos.toFixed(0)}°)
                        </text>
                      </g>
                    );
                  }

                  const strokePx = 210;
                  const travelX = baseOriginX + motion.sNorm * strokePx;
                  const travelY = baseOriginY - motion.sNorm * (strokePx * 0.45);

                  return (
                    <g key={axis.id} onClick={() => onSelectAxis?.(axis.id)} className="cursor-pointer group">
                      {/* Machine Guideway Rail */}
                      <path
                        d={`M ${baseOriginX - 30} ${baseOriginY + 15} L ${baseOriginX + strokePx + 50} ${baseOriginY - strokePx * 0.45 - 20} L ${baseOriginX + strokePx + 50} ${baseOriginY - strokePx * 0.45 - 8} L ${baseOriginX - 30} ${baseOriginY + 27} Z`}
                        fill="url(#isoRail)"
                        stroke="#334155"
                        strokeWidth="1.5"
                      />

                      {mech === 'Belt' ? (
                        <g>
                          <circle cx={baseOriginX - 15} cy={baseOriginY + 8} r="13" fill="#64748b" stroke="#0f172a" />
                          <circle cx={baseOriginX + strokePx + 35} cy={baseOriginY - strokePx * 0.45 - 15} r="13" fill="#64748b" stroke="#0f172a" />
                          <line x1={baseOriginX - 15} y1={baseOriginY - 5} x2={baseOriginX + strokePx + 35} y2={baseOriginY - strokePx * 0.45 - 28} stroke="#1e293b" strokeWidth="3" />
                          <line x1={baseOriginX - 15} y1={baseOriginY + 21} x2={baseOriginX + strokePx + 35} y2={baseOriginY - strokePx * 0.45 - 2} stroke="#1e293b" strokeWidth="3" />
                        </g>
                      ) : (
                        <line
                          x1={baseOriginX - 20}
                          y1={baseOriginY + 8}
                          x2={baseOriginX + strokePx + 40}
                          y2={baseOriginY - strokePx * 0.45 - 15}
                          stroke="#cbd5e1"
                          strokeWidth="4.5"
                          strokeDasharray="4 2"
                        />
                      )}

                      {/* Flange & Servo Motor Housing */}
                      <rect
                        x={baseOriginX - 58}
                        y={baseOriginY - 5}
                        width="34"
                        height="24"
                        rx="2"
                        fill="url(#isoMotor)"
                        stroke={isSelected ? '#38bdf8' : '#64748b'}
                        strokeWidth={isSelected ? '2' : '1.5'}
                      />
                      <rect x={baseOriginX - 66} y={baseOriginY + 2} width="8" height="10" fill="#0284c7" />

                      {/* Moving Saddle / Workpiece Car */}
                      <g transform={`translate(${travelX}, ${travelY})`}>
                        <polygon points="-20,-12 25,-32 45,-20 0,0" fill="url(#isoCar)" stroke="#ffffff" strokeWidth="1.5" />
                        <polygon points="0,0 45,-20 45,-6 0,14" fill="#0369a1" stroke="#ffffff" strokeWidth="1" />
                        <polygon points="-20,-12 0,0 0,14 -20,2" fill="#075985" stroke="#ffffff" strokeWidth="1" />
                        <polygon points="-5,-25 20,-36 30,-30 5,-19" fill="#f59e0b" stroke="#78350f" strokeWidth="1" />
                      </g>

                      <text
                        x={baseOriginX - 35}
                        y={baseOriginY + 36}
                        fontSize="10"
                        fontWeight="bold"
                        fill={isSelected ? '#38bdf8' : '#94a3b8'}
                      >
                        {axis.label}
                      </text>
                    </g>
                  );
                })}
                </g>
              </svg>
            </div>

            {/* Live Telemetry HUD Overlay */}
            {activeAxis && activeAxisMotion && (
              <div className="w-60 bg-slate-900/95 border border-slate-700 backdrop-blur rounded p-2.5 text-xs text-slate-200 shadow-xl shrink-0 flex flex-col justify-between h-full">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-700 pb-1.5 mb-2 gap-1.5">
                    {axes.length > 1 ? (
                      <select
                        value={activeAxis.id}
                        onChange={(e) => onSelectAxis?.(e.target.value)}
                        className="bg-slate-800 border border-slate-600 rounded px-1.5 py-0.5 text-[11px] font-bold text-sky-400 truncate max-w-[130px] outline-none"
                      >
                        {axes.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-bold text-sky-400 truncate max-w-[130px]">{activeAxis.label}</span>
                    )}
                    <span className="text-[9px] bg-sky-950 text-sky-300 border border-sky-800 px-1.5 py-0.5 rounded font-mono shrink-0">
                      {activeAxis.parameters?.mechanismType || 'Ball Screw'}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-[11px] tabular-nums">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('viz.position')}:</span>
                      <span className="font-mono font-bold text-white">
                        {activeAxisMotion.position} {activeAxisMotion.unit}
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('viz.velocity')}:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        {activeAxisMotion.velocity} {activeAxisMotion.unit}/s
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('viz.torque')}:</span>
                      <span className="font-mono font-bold text-amber-400">
                        {activeAxisMotion.torque} Nm
                      </span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('viz.motorModel')}:</span>
                      <span className="font-mono text-[10px] text-slate-300 truncate max-w-[105px]">
                        {activeAxis.parameters?.motorModel || 'Unselected'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-slate-800 text-[9px] text-slate-400 italic">
                  Synchronized multi-axis playback from axis motion profiles (cycle {cycleTimeSec.toFixed(2)}s).
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
