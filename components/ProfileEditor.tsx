import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Lock,
  Unlock,
  CheckSquare,
  Square,
  Activity,
  Timer,
  Gauge as GaugeIcon,
  Info,
  Download
} from 'lucide-react';
import { UnitInput, InputGroup, Select, SectionHeader } from './Common';
import { UnitType, getDefaultUnitForSystem, toDisplay } from '../utils/unitConversion';
import { useUnitSystem } from '../utils/unitSystem';
import { MotionSegment, TimePoint, SegmentType, ProfileType, SizingMetrics, NodeParameters } from '../types';
import { exportMotionProfileToCSV, downloadCSV } from '../utils/exportUtils';
import { simulateMotion } from '../utils/motionSimulation';
import { useProjectStore } from '../store/useProjectStore';
import { useI18n } from '../i18n/I18nContext';
import { InteractiveChart, ChartSeries } from './ui/InteractiveChart';

type TraceType = 'pos' | 'vel' | 'acc' | 'jerk' | 'torque' | 'masterPos';

interface TraceConfig {
  key: TraceType;
  label: string;
  color: string;
  unitType: UnitType;
  active: boolean;
}

const DEFAULT_SEGMENTS: MotionSegment[] = [
  {
    id: '1',
    type: 'Dwell/Traverse',
    duration: 1.0,
    distance: 0,
    velocity: 0,
    accel: 1000,
    decel: 1000,
    jerk: 0,
    payload: 0,
    calcTarget: 'velocity'
  }
];

const computeTimeWeightedRms = (timeSeries: TimePoint[], extractor: (p: TimePoint) => number): number => {
  if (timeSeries.length === 0) return 0;
  if (timeSeries.length === 1) return Math.abs(extractor(timeSeries[0]));
  let accumSqDt = 0;
  let totalDt = 0;
  for (let i = 0; i < timeSeries.length - 1; i++) {
    const dt = Math.max(0, timeSeries[i + 1].t - timeSeries[i].t);
    const v0 = extractor(timeSeries[i]);
    const v1 = extractor(timeSeries[i + 1]);
    accumSqDt += 0.5 * (v0 * v0 + v1 * v1) * dt;
    totalDt += dt;
  }
  if (totalDt <= 1e-12) {
    const sumSq = timeSeries.reduce((acc, p) => {
      const v = extractor(p);
      return acc + v * v;
    }, 0);
    return Math.sqrt(sumSq / timeSeries.length);
  }
  return Math.sqrt(accumSqDt / totalDt);
};

const LockButton = ({
  locked,
  onClick,
  disabled
}: {
  locked: boolean;
  onClick: () => void;
  disabled?: boolean;
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    title={locked ? 'Calculated automatically from other parameters' : 'Click to auto-calculate this field'}
    className={`mr-1.5 p-1 rounded border transition-colors ${
      disabled ? 'opacity-30 cursor-not-allowed' : ''
    } ${
      locked
        ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-600 dark:text-sky-400 shadow-inner'
        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
    }`}
  >
    {locked ? <Lock size={12} /> : <Unlock size={12} />}
  </button>
);

const ModeToggle = ({ mode, onToggle }: { mode: 'value' | 'time'; onToggle: () => void }) => (
  <button
    type="button"
    onClick={onToggle}
    className="mr-1.5 p-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded hover:bg-sky-50 dark:hover:bg-slate-700 text-sky-600 dark:text-sky-400 transition-colors flex items-center justify-center shadow-xs"
    title={mode === 'value' ? 'Switch to Ramp Time input (s)' : 'Switch to Physical Value input'}
  >
    {mode === 'value' ? <GaugeIcon size={12} /> : <Timer size={12} />}
  </button>
);

export interface ProfileEditorProps {
  profileType?: ProfileType;
  masterAxisName?: string;
  gearRatio?: number;
  mechanicalGearboxRatio?: number;
  loadReflectedInertiaKgM2?: number;
  motorAndGearboxInertiaKgM2?: number;
  savedProfileData?: string | null;
  masterProfileData?: string | null;
  posUnitType?: UnitType;
  isReadOnly?: boolean;
  onProfileChange?: (json: string) => void;
  totalInertia?: number;
  onSizingMetricsChange?: (metrics: SizingMetrics) => void;
  friction?: number;
  efficiency?: number;
  gravityForce?: number;
  params?: NodeParameters;
}

export const ProfileEditor = ({
  profileType = 'Time Based',
  gearRatio = 1,
  mechanicalGearboxRatio,
  loadReflectedInertiaKgM2,
  motorAndGearboxInertiaKgM2,
  savedProfileData,
  masterProfileData = null,
  posUnitType = 'angle',
  isReadOnly = false,
  onProfileChange,
  totalInertia,
  onSizingMetricsChange,
  friction = 0,
  efficiency = 1,
  gravityForce = 0,
  params
}: ProfileEditorProps) => {
  const { camTables } = useProjectStore();
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();

  const camTable = useMemo(() => {
    if (profileType === 'Camming') {
      const targetName = params?.camTableName || params?.camTableId;
      if (targetName) {
        return camTables.find((tb) => tb.name === targetName || tb.id === targetName);
      }
      return camTables[0];
    }
    return undefined;
  }, [profileType, params?.camTableName, params?.camTableId, camTables]);

  const [segments, setSegments] = useState<MotionSegment[]>(DEFAULT_SEGMENTS);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_SEGMENTS[0].id);
  const [cursorTime, setCursorTime] = useState<number | null>(null);
  const [chartHeight, setChartHeight] = useState(240);
  const [accelModes, setAccelModes] = useState<Record<string, 'value' | 'time'>>({
    acc: 'value',
    dec: 'value',
    jerk: 'value'
  });
  const chartContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;
    const updateH = (h: number) => {
      const next = Math.max(145, Math.floor(h - 82));
      setChartHeight(next);
    };
    if (typeof ResizeObserver === 'undefined') {
      updateH(chartContainerRef.current.clientHeight || 260);
      return;
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 120) updateH(entry.contentRect.height);
      }
    });
    observer.observe(chartContainerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (savedProfileData && savedProfileData !== 'undefined') {
      try {
        const parsed = JSON.parse(savedProfileData);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSegments(parsed);
          setSelectedId((prev) => (parsed.some((p: MotionSegment) => p.id === prev) ? prev : parsed[0].id));
          return;
        }
      } catch {
        // Ignore invalid JSON; fall back to default
      }
    }
    setSegments(DEFAULT_SEGMENTS);
    setSelectedId(DEFAULT_SEGMENTS[0].id);
  }, [savedProfileData]);

  const [timeSeries, setTimeSeries] = useState<TimePoint[]>([]);

  const workerRef = useRef<Worker | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const axisUsageVal = params?.axisUsage || (posUnitType === 'length' ? 'Linear' : 'Rotary');
  const feedConstantVal = params?.feedConstant || (posUnitType === 'length' ? 10 : 360);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(new URL('../engines/motionWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        if (Array.isArray(e.data)) setTimeSeries(e.data);
      };
      worker.onerror = () => {
        // Fallback to synchronous simulation when worker fails
        workerRef.current = null;
      };
      workerRef.current = worker;
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      workerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const simOptions = {
        mechanicalGearboxRatio: mechanicalGearboxRatio ?? 1,
        loadReflectedInertiaKgM2,
        motorAndGearboxInertiaKgM2
      };
      if (workerRef.current) {
        workerRef.current.postMessage({
          segments,
          totalInertia: totalInertia ?? 0.015,
          profileType,
          gearRatio,
          masterProfileData,
          friction,
          efficiency,
          gravityForce,
          camTable,
          axisUsage: axisUsageVal,
          feedConstant: feedConstantVal,
          ...simOptions
        });
      } else {
        const result = simulateMotion(
          segments,
          totalInertia ?? 0.015,
          profileType,
          gearRatio,
          masterProfileData,
          friction,
          efficiency,
          gravityForce,
          camTable,
          axisUsageVal,
          feedConstantVal,
          simOptions
        );
        setTimeSeries(result);
      }
    }, 180);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [
    segments,
    totalInertia,
    profileType,
    gearRatio,
    mechanicalGearboxRatio,
    loadReflectedInertiaKgM2,
    motorAndGearboxInertiaKgM2,
    masterProfileData,
    friction,
    efficiency,
    gravityForce,
    camTable,
    axisUsageVal,
    feedConstantVal
  ]);

  const onMetricsRef = useRef(onSizingMetricsChange);
  onMetricsRef.current = onSizingMetricsChange;

  useEffect(() => {
    if (timeSeries.length === 0) return;
    const mechRatio = mechanicalGearboxRatio ?? (profileType === 'Time Based' ? gearRatio : 1);
    const rmsT = computeTimeWeightedRms(timeSeries, (p) => p.torque);
    const peakT = timeSeries.reduce((m, p) => Math.max(m, Math.abs(p.torque)), 0);

    const speedAtMotorRpm = (vel: number) =>
      posUnitType === 'length'
        ? (Math.abs(vel) / Math.max(1e-6, feedConstantVal)) * 60 * mechRatio
        : (Math.abs(vel) / 6) * mechRatio;

    const rmsSpeedRpm = computeTimeWeightedRms(timeSeries, (p) => speedAtMotorRpm(p.vel));
    const maxSpeedRpm = timeSeries.reduce((m, p) => Math.max(m, speedAtMotorRpm(p.vel)), 0);

    onMetricsRef.current?.({
      rmsTorque: rmsT,
      peakTorque: peakT,
      rmsSpeed: rmsSpeedRpm,
      peakSpeed: maxSpeedRpm
    });
  }, [timeSeries, posUnitType, gearRatio, mechanicalGearboxRatio, profileType, feedConstantVal]);

  const [traces, setTraces] = useState<TraceConfig[]>([
    { key: 'pos', label: 'Position', color: '#10b981', unitType: posUnitType, active: true },
    { key: 'vel', label: 'Velocity', color: '#2563eb', unitType: posUnitType === 'length' ? 'linearSpeed' : 'speed', active: true },
    { key: 'acc', label: 'Accel', color: '#ef4444', unitType: posUnitType === 'length' ? 'linearAcceleration' : 'acceleration', active: false },
    { key: 'jerk', label: 'Jerk', color: '#f97316', unitType: posUnitType === 'length' ? 'linearJerk' : 'jerk', active: false },
    { key: 'torque', label: 'Torque', color: '#7c3aed', unitType: 'torque', active: true },
    { key: 'masterPos', label: 'Master Pos', color: '#4f46e5', unitType: 'angle', active: false }
  ]);

  const updateSegment = (
    id: string,
    field: keyof MotionSegment,
    value: string | number,
    entryMode: 'value' | 'time' = 'value'
  ) => {
    if (isReadOnly) return;
    const numVal = typeof value === 'string' ? parseFloat(value) : value;
    if (typeof numVal === 'number' && !Number.isFinite(numVal) && field !== 'type' && field !== 'calcTarget') {
      return;
    }

    const newSegments = segments.map((s, idx) => {
      if (s.id !== id) return s;

      const updated = { ...s, [field]: value };
      const v0 = idx > 0 ? (segments[idx - 1].type === 'Accel/Decel' ? segments[idx - 1].velocity : 0) : 0;
      const dv = Math.abs(updated.velocity - v0);

      if (entryMode === 'time') {
        if (field === 'accel' || field === 'decel') {
          const timeVal = Number(value);
          updated[field] = timeVal > 0 ? dv / timeVal : updated[field];
        } else if (field === 'jerk') {
          const timeVal = Number(value);
          updated.jerk = timeVal > 0 ? updated.accel / timeVal : updated.jerk;
        }
      }

      if (updated.type === 'Accel/Decel') {
        if (updated.calcTarget === 'velocity') updated.velocity = (2 * updated.distance) / (updated.duration || 1) - v0;
        else if (updated.calcTarget === 'duration')
          updated.duration = (2 * updated.distance) / (Math.abs(updated.velocity + v0) || 1);
        else if (updated.calcTarget === 'distance')
          updated.distance = 0.5 * (updated.velocity + v0) * updated.duration;
        updated.accel = Math.abs((updated.velocity - v0) / (updated.duration || 1));
      } else {
        if (updated.calcTarget === 'velocity') updated.velocity = updated.distance / (updated.duration || 1);
        else if (updated.calcTarget === 'duration')
          updated.duration = Math.abs(updated.distance / (Math.abs(updated.velocity) || 1));
        else if (updated.calcTarget === 'distance') updated.distance = updated.velocity * updated.duration;
      }
      return updated;
    });
    setSegments(newSegments);
    onProfileChange?.(JSON.stringify(newSegments));
  };

  const selectedSeg = segments.find((s) => s.id === selectedId) || null;

  const getTimeValue = (val: number, field: 'accel' | 'decel' | 'jerk') => {
    if (val === 0) return 0;
    const idx = segments.findIndex((s) => s.id === selectedId);
    const v0 = idx > 0 ? (segments[idx - 1].type === 'Accel/Decel' ? segments[idx - 1].velocity : 0) : 0;
    const dv = Math.abs((selectedSeg?.velocity || 0) - v0);
    if (field === 'jerk') return (selectedSeg?.accel || 0) / val;
    return dv / val;
  };

  const getUnitLabel = (key: TraceType): string => {
    if (key === 'pos') return getDefaultUnitForSystem(posUnitType, unitSystem);
    if (key === 'vel') return getDefaultUnitForSystem(posUnitType === 'length' ? 'linearSpeed' : 'speed', unitSystem);
    if (key === 'acc') return getDefaultUnitForSystem(posUnitType === 'length' ? 'linearAcceleration' : 'acceleration', unitSystem);
    if (key === 'jerk') return getDefaultUnitForSystem(posUnitType === 'length' ? 'linearJerk' : 'jerk', unitSystem);
    if (key === 'torque') return getDefaultUnitForSystem('torque', unitSystem);
    return getDefaultUnitForSystem('angle', unitSystem);
  };

  const speedUnits = posUnitType === 'angle' ? ['deg/s', 'rpm', 'rad/s'] : ['mm/s', 'm/s', 'in/s'];
  const accUnits = posUnitType === 'angle' ? ['deg/s²', 'rad/s²'] : ['mm/s²', 'm/s²', 'G'];
  const jerkUnits = posUnitType === 'angle' ? ['deg/s³', 'rad/s³'] : ['mm/s³', 'm/s³', 'in/s³'];

  const xValues = useMemo(() => timeSeries.map((p) => p.t), [timeSeries]);
  const activeTraceList = useMemo(
    () => traces.filter((tr) => tr.active && (tr.key !== 'masterPos' || profileType !== 'Time Based')),
    [traces, profileType]
  );

  const chartSeries = useMemo<ChartSeries[]>(() => {
    const primaryKey =
      activeTraceList.find((tr) => tr.key === 'torque')?.key ?? activeTraceList[0]?.key ?? 'torque';
    return activeTraceList.map((tr) => ({
      id: tr.key,
      label: tr.label,
      unit: getUnitLabel(tr.key),
      color: tr.color,
      values: timeSeries.map((p) => p[tr.key] as number),
      strokeWidth: tr.key === 'torque' ? 2.2 : 1.9,
      independentScale: activeTraceList.length > 1 && tr.key !== primaryKey
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTraceList, timeSeries, posUnitType]);

  const primaryUnitLabel = useMemo(() => {
    if (activeTraceList.length === 0) return '';
    const primary = activeTraceList.find((tr) => tr.key === 'torque') ?? activeTraceList[0];
    return `${primary.label} (${getUnitLabel(primary.key)})`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTraceList, posUnitType]);

  return (
    <div className="flex flex-col md:flex-row h-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-sans text-xs select-none overflow-hidden rounded-md">
      {/* Left Sequence & Parameter Editor */}
      <div className="w-full md:w-[360px] xl:w-[405px] border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-700 flex flex-col bg-slate-50 dark:bg-slate-900/60 overflow-hidden shrink-0 max-h-[45%] md:max-h-full">
        <div className="px-3 py-2 bg-slate-800 text-white font-bold flex justify-between items-center shrink-0">
          <span className="uppercase text-[10px] tracking-widest">Sequence Editor</span>
          {!isReadOnly && (
            <button
              type="button"
              onClick={() => {
                const newId = Date.now().toString();
                const newSeg = { ...DEFAULT_SEGMENTS[0], id: newId };
                const newS = [...segments, newSeg];
                setSegments(newS);
                setSelectedId(newId);
                onProfileChange?.(JSON.stringify(newS));
              }}
              className="flex items-center space-x-1 px-2.5 py-1 bg-emerald-600 text-white rounded hover:bg-emerald-500 text-[10px] font-semibold transition-colors"
            >
              <Plus size={12} /> <span>New Step</span>
            </button>
          )}
        </div>

        <div className="flex-1 flex flex-col overflow-hidden min-h-0">
          <div className="h-[34%] min-h-[110px] overflow-y-auto border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 relative">
            {isReadOnly && (
              <div className="absolute inset-0 bg-slate-50/70 dark:bg-slate-900/70 backdrop-blur-[1px] z-20 flex items-center justify-center p-4 text-center">
                <div className="bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 px-3 py-1.5 shadow-sm rounded text-sky-800 dark:text-sky-200 flex items-center space-x-2">
                  <Info size={14} /> <span>Follower profile (Locked)</span>
                </div>
              </div>
            )}
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold sticky top-0 z-10">
                <tr>
                  <th className="p-2 border-b border-slate-200 dark:border-slate-700 w-7">#</th>
                  <th className="p-2 border-b border-slate-200 dark:border-slate-700">Law</th>
                  <th className="p-2 border-b border-slate-200 dark:border-slate-700">t (s)</th>
                  <th className="p-2 border-b border-slate-200 dark:border-slate-700">
                    d ({getDefaultUnitForSystem(posUnitType, unitSystem)})
                  </th>
                  {!isReadOnly && <th className="p-2 border-b border-slate-200 dark:border-slate-700 w-7"></th>}
                </tr>
              </thead>
              <tbody>
                {segments
                  .reduce<Array<MotionSegment & { absT: number; absD: number }>>((acc, s, i) => {
                    const prev = acc[i - 1] || { absT: 0, absD: 0 };
                    acc.push({ ...s, absT: prev.absT + s.duration, absD: prev.absD + s.distance });
                    return acc;
                  }, [])
                  .map((s, i) => (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`cursor-pointer border-b border-slate-100 dark:border-slate-800 transition-colors group ${
                        selectedId === s.id
                          ? 'bg-sky-50 dark:bg-sky-950/60 font-semibold'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <td className="p-2 text-slate-400 tabular-nums">{i + 1}</td>
                      <td className="p-2 text-sky-700 dark:text-sky-400 truncate max-w-[115px]">{s.type}</td>
                      <td className="p-2 font-mono tabular-nums">{s.absT.toFixed(3)}</td>
                      <td className="p-2 font-mono tabular-nums">{toDisplay(s.absD, posUnitType, getDefaultUnitForSystem(posUnitType, unitSystem))}</td>
                      {!isReadOnly && (
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const filtered = segments.filter((seg) => seg.id !== s.id);
                              setSegments(filtered);
                              if (filtered.length > 0) setSelectedId(filtered[0].id);
                              onProfileChange?.(JSON.stringify(filtered));
                            }}
                            title="Delete step"
                            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 transition-all"
                          >
                            <Trash2 size={12} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="flex-1 p-3.5 overflow-y-auto bg-white dark:bg-slate-900">
            {selectedSeg ? (
              <div className={`space-y-1 ${isReadOnly ? 'pointer-events-none opacity-60' : ''}`}>
                <SectionHeader title="Segment Detail (Relative Values)" />
                <InputGroup label="Motion Law">
                  <Select
                    value={selectedSeg.type}
                    options={[
                      'Accel/Decel',
                      'Trapezoid',
                      'Triangle',
                      'S-Curve',
                      '7-Segment S-Curve',
                      'Poly7',
                      'Sine',
                      'Dwell/Traverse'
                    ]}
                    onChange={(e) => updateSegment(selectedSeg.id, 'type', e.target.value as SegmentType)}
                  />
                </InputGroup>
                <InputGroup label="Rel. Duration">
                  <LockButton
                    disabled={isReadOnly}
                    locked={selectedSeg.calcTarget === 'duration'}
                    onClick={() => updateSegment(selectedSeg.id, 'calcTarget', 'duration')}
                  />
                  <UnitInput
                    type="time"
                    value={selectedSeg.duration}
                    onChange={(val) => updateSegment(selectedSeg.id, 'duration', parseFloat(val))}
                    readOnly={isReadOnly}
                  />
                </InputGroup>
                <InputGroup label={`Rel. Distance`}>
                  <LockButton
                    disabled={isReadOnly}
                    locked={selectedSeg.calcTarget === 'distance'}
                    onClick={() => updateSegment(selectedSeg.id, 'calcTarget', 'distance')}
                  />
                  <UnitInput
                    type={posUnitType}
                    value={selectedSeg.distance}
                    onChange={(val) => updateSegment(selectedSeg.id, 'distance', parseFloat(val))}
                    readOnly={isReadOnly}
                  />
                </InputGroup>
                <InputGroup label="End Velocity">
                  <LockButton
                    disabled={isReadOnly}
                    locked={selectedSeg.calcTarget === 'velocity'}
                    onClick={() => updateSegment(selectedSeg.id, 'calcTarget', 'velocity')}
                  />
                  {posUnitType === 'length' ? (
                    <UnitInput
                      type="linearSpeed"
                      unitFilter={speedUnits}
                      value={selectedSeg.velocity}
                      onChange={(val) => updateSegment(selectedSeg.id, 'velocity', parseFloat(val))}
                      readOnly={isReadOnly}
                    />
                  ) : (
                    <UnitInput
                      type="speed"
                      unitFilter={speedUnits}
                      value={(selectedSeg.velocity || 0) / 6}
                      onChange={(val) => updateSegment(selectedSeg.id, 'velocity', (parseFloat(val) || 0) * 6)}
                      readOnly={isReadOnly}
                    />
                  )}
                </InputGroup>

                <SectionHeader title="Dynamic Limits" />

                <InputGroup label="Acceleration">
                  <ModeToggle
                    mode={accelModes.acc}
                    onToggle={() =>
                      setAccelModes({ ...accelModes, acc: accelModes.acc === 'value' ? 'time' : 'value' })
                    }
                  />
                  {accelModes.acc === 'value' ? (
                    <UnitInput
                      type={posUnitType === 'length' ? 'linearAcceleration' : 'acceleration'}
                      unitFilter={accUnits}
                      value={selectedSeg.accel}
                      onChange={(val) => updateSegment(selectedSeg.id, 'accel', parseFloat(val))}
                      readOnly={isReadOnly}
                    />
                  ) : (
                    <UnitInput
                      type="time"
                      value={getTimeValue(selectedSeg.accel, 'accel')}
                      onChange={(val) => updateSegment(selectedSeg.id, 'accel', parseFloat(val), 'time')}
                      readOnly={isReadOnly}
                    />
                  )}
                </InputGroup>

                <InputGroup label="Deceleration">
                  <ModeToggle
                    mode={accelModes.dec}
                    onToggle={() =>
                      setAccelModes({ ...accelModes, dec: accelModes.dec === 'value' ? 'time' : 'value' })
                    }
                  />
                  {accelModes.dec === 'value' ? (
                    <UnitInput
                      type={posUnitType === 'length' ? 'linearAcceleration' : 'acceleration'}
                      unitFilter={accUnits}
                      value={selectedSeg.decel}
                      onChange={(val) => updateSegment(selectedSeg.id, 'decel', parseFloat(val))}
                      readOnly={isReadOnly}
                    />
                  ) : (
                    <UnitInput
                      type="time"
                      value={getTimeValue(selectedSeg.decel, 'decel')}
                      onChange={(val) => updateSegment(selectedSeg.id, 'decel', parseFloat(val), 'time')}
                      readOnly={isReadOnly}
                    />
                  )}
                </InputGroup>

                <InputGroup label="Jerk">
                  <ModeToggle
                    mode={accelModes.jerk}
                    onToggle={() =>
                      setAccelModes({ ...accelModes, jerk: accelModes.jerk === 'value' ? 'time' : 'value' })
                    }
                  />
                  {accelModes.jerk === 'value' ? (
                    <UnitInput
                      type={posUnitType === 'length' ? 'linearJerk' : 'jerk'}
                      unitFilter={jerkUnits}
                      value={selectedSeg.jerk}
                      onChange={(val) => updateSegment(selectedSeg.id, 'jerk', parseFloat(val))}
                      readOnly={isReadOnly}
                    />
                  ) : (
                    <UnitInput
                      type="time"
                      value={getTimeValue(selectedSeg.jerk, 'jerk')}
                      onChange={(val) => updateSegment(selectedSeg.id, 'jerk', parseFloat(val), 'time')}
                      readOnly={isReadOnly}
                    />
                  )}
                </InputGroup>

                <InputGroup label="Additional Torque">
                  <UnitInput
                    type="torque"
                    value={selectedSeg.payload}
                    onChange={(val) => updateSegment(selectedSeg.id, 'payload', parseFloat(val))}
                    readOnly={isReadOnly}
                  />
                </InputGroup>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 italic">
                <p>Select a step to edit parameters</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right Interactive Graph + System Dynamics Analysis */}
      <div className="flex-1 flex flex-col overflow-hidden bg-white dark:bg-slate-900 min-w-0">
        {/* Trace Toggles Header */}
        <div className="min-h-9 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1 px-3 shrink-0">
          {traces
            .filter((tr) => tr.key !== 'masterPos' || profileType !== 'Time Based')
            .map((tr) => (
              <button
                key={tr.key}
                type="button"
                className="flex items-center space-x-1.5 cursor-pointer shrink-0 rounded px-1.5 py-0.5 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
                onClick={() =>
                  setTraces(traces.map((x) => (x.key === tr.key ? { ...x, active: !x.active } : x)))
                }
              >
                {tr.active ? (
                  <CheckSquare size={14} className="text-sky-600 dark:text-sky-400" />
                ) : (
                  <Square size={14} className="text-slate-300 dark:text-slate-600" />
                )}
                <span className="w-3.5 h-1 rounded-full" style={{ backgroundColor: tr.color }} />
                <span
                  className={`text-[10px] font-bold uppercase tracking-tight ${
                    tr.active ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {tr.label}
                </span>
              </button>
            ))}
        </div>

        {/* Interactive Chart Area */}
        <div ref={chartContainerRef} className="flex-1 min-h-[190px] px-3 py-2 bg-white dark:bg-slate-900 overflow-y-auto overflow-x-hidden">
          <InteractiveChart
            xValues={xValues}
            series={chartSeries}
            xLabel={t('profile.timeSec')}
            xUnit="s"
            yLabel={primaryUnitLabel}
            height={chartHeight}
            showLegend={false}
            emptyText="Configure at least one motion segment to generate traces"
            onHoverX={setCursorTime}
          />
        </div>

        {/* Bottom System Dynamics Analysis */}
        <div className="min-h-[168px] max-h-[220px] bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 p-2.5 flex flex-col overflow-hidden shrink-0">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5 px-1 shrink-0">
            <div className="flex items-center space-x-2">
              <Activity size={14} className="text-sky-600 dark:text-sky-400" />
              <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-widest">
                System Dynamics Analysis
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => {
                  if (timeSeries.length > 0) {
                    const csv = exportMotionProfileToCSV(timeSeries, params?.axisName || 'Axis', {
                      pos: getUnitLabel('pos'),
                      vel: getUnitLabel('vel'),
                      acc: getUnitLabel('acc'),
                      jerk: getUnitLabel('jerk'),
                      torque: getUnitLabel('torque')
                    });
                    downloadCSV(
                      csv,
                      `${(params?.axisName || 'MotionProfile').replace(/[^a-zA-Z0-9_]/g, '_')}_timeseries.csv`
                    );
                  }
                }}
                disabled={timeSeries.length === 0}
                className="flex items-center space-x-1 px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 rounded text-[10px] font-bold shadow-xs"
                title="Export High-Resolution Time Series to CSV"
              >
                <Download size={11} className="text-emerald-600" />
                <span>{t('profile.exportCsv')}</span>
              </button>
              <div className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-2.5 py-0.5 rounded flex items-center space-x-2 shadow-xs">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">
                  Cursor:
                </span>
                <span className="font-mono text-sky-600 dark:text-sky-400 font-bold text-xs tabular-nums">
                  {cursorTime !== null ? cursorTime.toFixed(4) : '0.0000'} s
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 uppercase font-bold text-[9px] border-b border-slate-200 dark:border-slate-700 sticky top-0">
                <tr>
                  <th className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700">Trace</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700">Cursor Val</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700">Unit</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700">Min</th>
                  <th className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700">Max</th>
                  <th className="py-1.5 px-2 text-sky-600 dark:text-sky-400">RMS (Time-Wtd)</th>
                </tr>
              </thead>
              <tbody>
                {timeSeries.length > 0 && activeTraceList.length > 0 ? (
                  activeTraceList.map((tr) => {
                    const currentVal =
                      timeSeries.find((p) => p.t >= (cursorTime || 0))?.[tr.key] ?? 0;
                    const vals = timeSeries.map((p) => p[tr.key] as number);
                    const rms = computeTimeWeightedRms(timeSeries, (p) => p[tr.key] as number);
                    const unitLabel = getUnitLabel(tr.key);
                    return (
                      <tr
                        key={tr.key}
                        className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors font-mono tabular-nums"
                      >
                        <td className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700 font-sans font-semibold flex items-center">
                          <span
                            className="w-2.5 h-2.5 rounded-sm mr-2 shrink-0"
                            style={{ backgroundColor: tr.color }}
                          />
                          {tr.label}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400 font-bold">
                          {(currentVal as number).toFixed(4)}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700 text-slate-400 font-sans">
                          {unitLabel}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          {Math.min(...vals).toFixed(3)}
                        </td>
                        <td className="py-1.5 px-2 border-r border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          {Math.max(...vals).toFixed(3)}
                        </td>
                        <td className="py-1.5 px-2 text-violet-700 dark:text-violet-400 font-bold bg-violet-50/30 dark:bg-violet-950/20">
                          {rms.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-400 italic uppercase">
                      No analytical data available
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
