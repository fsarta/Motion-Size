import React, { useEffect, useMemo, useState } from 'react';
import { BatteryCharging, Zap, Leaf, DollarSign, ShieldCheck, Sparkles, RotateCcw, Check } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateSharedDcBusEnergy } from '../../utils/physics';
import { evaluatePowerGroupBus } from '../../utils/motionSimulation';
import { optimizeDcBusKinematicPhases } from '../../utils/dcBusPhaseOptimizer';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { useToast } from '../ui/Toast';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

interface SharedDcBusModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

function findActiveGroup(nodes: TreeNode[], selectedId?: string | null): TreeNode | undefined {
  if (selectedId) {
    for (const n of nodes) {
      if (n.type === 'group' && (n.id === selectedId || n.children?.some((c) => c.id === selectedId))) {
        return n;
      }
      if (n.children) {
        const hit = findActiveGroup(n.children, selectedId);
        if (hit) return hit;
      }
    }
  }
  for (const n of nodes) {
    if (n.type === 'group') return n;
    if (n.children) {
      const hit = findActiveGroup(n.children, null);
      if (hit) return hit;
    }
  }
  return undefined;
}

const GANTT_SLOTS = 60;

export const SharedDcBusModal: React.FC<SharedDcBusModalProps> = ({ isOpen, onClose, data }) => {
  const { t } = useI18n();
  const toast = useToast();
  const { camTables, selectedNodeId, updateNode } = useProjectStore();
  const groupNode = useMemo(() => findActiveGroup(data, selectedNodeId), [data, selectedNodeId]);

  const groupNominalV = Number(groupNode?.parameters?.nominalBusVoltage) || 540;
  const [busVoltage, setBusVoltage] = useState<number>(groupNominalV);
  const [chopperVoltage, setChopperVoltage] = useState<number>(Math.round(groupNominalV * 1.25));
  const [hoursPerYear, setHoursPerYear] = useState<number>(
    Number(groupNode?.parameters?.operatingHoursPerYear) || 4000
  );
  const [energyRateEur, setEnergyRateEur] = useState<number>(
    Number(groupNode?.parameters?.electricityCostPerKwh) || 0.22
  );
  const [phaseOffsets, setPhaseOffsets] = useState<Record<string, number>>({});

  const busEval = useMemo(() => {
    if (!groupNode) {
      return { axes: [], evaluations: [], cycleTimeSec: 4 };
    }
    return evaluatePowerGroupBus(groupNode, data, camTables);
  }, [groupNode, data, camTables]);

  const axes = busEval.axes;
  const cycleTime = Math.max(0.5, Number(groupNode?.parameters?.cycleTime || busEval.cycleTimeSec || 4));
  const installedCapUf =
    axes.reduce((sum, a) => sum + (Number(a.parameters?.driveInternalBusCapacitance) || 1100), 0) +
    Math.max(0, Number(groupNode?.parameters?.externalBusCapacitance) || 0);

  const storedOffsetsKey = axes
    .map((a) => `${a.id}:${Number(a.parameters?.phaseOffsetSec || 0)}`)
    .join('|');

  useEffect(() => {
    const v = Number(groupNode?.parameters?.nominalBusVoltage) || 540;
    setBusVoltage(v);
    setChopperVoltage(Math.round(v * 1.25));
    setHoursPerYear(Number(groupNode?.parameters?.operatingHoursPerYear) || 4000);
    setEnergyRateEur(Number(groupNode?.parameters?.electricityCostPerKwh) || 0.22);
    const initial: Record<string, number> = {};
    if (storedOffsetsKey) {
      for (const pair of storedOffsetsKey.split('|')) {
        const sep = pair.lastIndexOf(':');
        if (sep > 0) {
          initial[pair.slice(0, sep)] = Number(pair.slice(sep + 1)) || 0;
        }
      }
    }
    setPhaseOffsets(initial);
  }, [isOpen, groupNode?.id, groupNode?.parameters?.nominalBusVoltage, groupNode?.parameters?.operatingHoursPerYear, groupNode?.parameters?.electricityCostPerKwh, storedOffsetsKey]);

  const hasActiveShift = useMemo(
    () => axes.some((a) => Math.abs(phaseOffsets[a.id] || 0) > 0.001),
    [axes, phaseOffsets]
  );

  const baselineCurves = useMemo(
    () =>
      busEval.evaluations.map((ev) => ({
        axisName: ev.axisLabel,
        timePoints: ev.electricalPower.timePoints,
        powerWatts: ev.electricalPower.powerWatts,
        phaseOffsetSec: 0
      })),
    [busEval.evaluations]
  );

  const shiftedCurves = useMemo(
    () =>
      busEval.evaluations.map((ev, idx) => ({
        axisName: ev.axisLabel,
        timePoints: ev.electricalPower.timePoints,
        powerWatts: ev.electricalPower.powerWatts,
        phaseOffsetSec: phaseOffsets[axes[idx]?.id] || 0
      })),
    [busEval.evaluations, axes, phaseOffsets]
  );

  const baselineResult = useMemo(
    () =>
      calculateSharedDcBusEnergy(
        baselineCurves,
        cycleTime,
        busVoltage,
        chopperVoltage,
        hoursPerYear,
        energyRateEur,
        installedCapUf
      ),
    [baselineCurves, cycleTime, busVoltage, chopperVoltage, hoursPerYear, energyRateEur, installedCapUf]
  );

  const busResult = useMemo(
    () =>
      calculateSharedDcBusEnergy(
        shiftedCurves,
        cycleTime,
        busVoltage,
        chopperVoltage,
        hoursPerYear,
        energyRateEur,
        installedCapUf
      ),
    [shiftedCurves, cycleTime, busVoltage, chopperVoltage, hoursPerYear, energyRateEur, installedCapUf]
  );

  const peakInfeedBaseKw = useMemo(
    () => baselineResult.timeSeries.reduce((m, pt) => Math.max(m, pt.netBusPowerKw), 0),
    [baselineResult.timeSeries]
  );
  const peakInfeedShiftedKw = useMemo(
    () => busResult.timeSeries.reduce((m, pt) => Math.max(m, pt.netBusPowerKw), 0),
    [busResult.timeSeries]
  );
  const peakReductionPct =
    peakInfeedBaseKw > 0.01 ? ((peakInfeedBaseKw - peakInfeedShiftedKw) / peakInfeedBaseKw) * 100 : 0;

  const handleAutoOptimize = () => {
    if (busEval.evaluations.length < 2) return;
    const summary = optimizeDcBusKinematicPhases(
      busEval.evaluations.map((ev, idx) => ({
        axisId: axes[idx]?.id || ev.axisId,
        axisName: ev.axisLabel,
        timeSec: ev.electricalPower.timePoints,
        powerKw: ev.electricalPower.powerWatts.map((w) => w / 1000)
      })),
      cycleTime,
      hoursPerYear,
      installedCapUf,
      busVoltage,
      chopperVoltage
    );
    const next: Record<string, number> = {};
    for (const r of summary.optimizedPhases) {
      next[r.axisId] = r.optimalPhaseShiftSec;
    }
    setPhaseOffsets(next);
    toast.success(
      `${t('dcBus.optimizedToast')} (-${summary.peakPowerReductionPercent}% peak infeed)`
    );
  };

  const handleResetOffsets = () => {
    const next: Record<string, number> = {};
    for (const a of axes) next[a.id] = 0;
    setPhaseOffsets(next);
  };

  const handleApplyOffsets = () => {
    for (const a of axes) {
      updateNode(a.id, { phaseOffsetSec: parseFloat((phaseOffsets[a.id] || 0).toFixed(3)) });
    }
    toast.success(t('dcBus.appliedToast'));
  };

  const sampleSlotPower = (timePoints: number[], powerWatts: number[], tSec: number, shiftSec: number) => {
    if (!powerWatts.length) return 0;
    const tMod = (((tSec - shiftSec) % cycleTime) + cycleTime) % cycleTime;
    if (timePoints.length !== powerWatts.length || timePoints.length < 2) {
      return powerWatts[Math.min(powerWatts.length - 1, Math.floor((tMod / cycleTime) * powerWatts.length))] || 0;
    }
    const span = timePoints[timePoints.length - 1] - timePoints[0];
    if (span <= 0 || tMod > span) return 0;
    const tQuery = timePoints[0] + tMod;
    let lo = 0;
    let hi = timePoints.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (timePoints[mid] <= tQuery) lo = mid;
      else hi = mid;
    }
    return powerWatts[lo] || 0;
  };

  const xValues = useMemo(() => busResult.timeSeries.map((pt) => pt.timeSec), [busResult.timeSeries]);
  const chartSeries = useMemo(() => {
    const list = [
      {
        id: 'motoring',
        label: t('dcBus.motoringPower'),
        color: '#2563eb',
        unit: 'kW',
        values: busResult.timeSeries.map((pt) => pt.motoringPowerKw)
      },
      {
        id: 'regen',
        label: t('dcBus.regenPower'),
        color: '#f59e0b',
        unit: 'kW',
        values: busResult.timeSeries.map((pt) => -pt.regenerativePowerKw)
      },
      {
        id: 'net',
        label: t('dcBus.netDraw'),
        color: '#059669',
        unit: 'kW',
        values: busResult.timeSeries.map((pt) => pt.netBusPowerKw),
        strokeWidth: 2.5
      }
    ];
    if (hasActiveShift && baselineResult.timeSeries.length === busResult.timeSeries.length) {
      list.push({
        id: 'baselineNet',
        label: t('dcBus.baselineNet'),
        color: '#94a3b8',
        unit: 'kW',
        values: baselineResult.timeSeries.map((pt) => pt.netBusPowerKw),
        strokeWidth: 1.5
      });
    }
    return list;
  }, [busResult.timeSeries, baselineResult.timeSeries, hasActiveShift, t]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('dcBus.title')}
      subtitle={`${t('dcBus.subtitle')} (${axes.length} ${t('dcBus.axes')})`}
      icon={<BatteryCharging size={18} />}
      iconBgClass="bg-emerald-600 text-white"
      maxWidthClass="max-w-5xl"
      footer={
        <div className="flex justify-between items-center w-full gap-3">
          <div className="text-slate-600 dark:text-slate-300 text-xs flex items-center min-w-0">
            <ShieldCheck size={16} className="text-emerald-600 mr-2 shrink-0" />
            <span className="truncate">{busResult.summaryMessage}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs shrink-0"
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase">
              {t('dcBus.directSharing')}
            </span>
            <Zap size={15} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-emerald-950 dark:text-emerald-100 mt-1 tabular-nums">
            {busResult.directExchangePercent}%
          </div>
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
            {busResult.sharedReusedEnergyKj} kJ / cycle
          </div>
        </div>

        <div className="p-3 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-sky-800 dark:text-sky-300 uppercase">
              {t('dcBus.extraCap')}
            </span>
            <BatteryCharging size={15} className="text-sky-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-sky-950 dark:text-sky-100 mt-1 tabular-nums">
            {busResult.requiredCapacitorModuleUf.toLocaleString()}{' '}
            <span className="text-xs font-normal">µF</span>
          </div>
          <div className="text-[10px] text-sky-700 dark:text-sky-400 mt-0.5 tabular-nums">
            {t('dcBus.installedBank')}: {installedCapUf.toLocaleString()} µF
          </div>
        </div>

        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase">
              {t('dcBus.annualSavings')}
            </span>
            <DollarSign size={15} className="text-amber-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-amber-950 dark:text-amber-100 mt-1 tabular-nums">
            € {busResult.annualCostSavedEur.toLocaleString()}
          </div>
          <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
            {busResult.annualEnergySavedKwh.toLocaleString()} kWh/yr
          </div>
        </div>

        <div className="p-3 bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-teal-800 dark:text-teal-300 uppercase">
              {t('dcBus.co2Avoided')}
            </span>
            <Leaf size={15} className="text-teal-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-teal-950 dark:text-teal-100 mt-1 tabular-nums">
            {busResult.annualCo2AvoidedKg.toLocaleString()}{' '}
            <span className="text-xs font-normal">kg/yr</span>
          </div>
          <div className="text-[10px] text-teal-700 dark:text-teal-400 mt-0.5">
            Green Motion
          </div>
        </div>
      </div>

      {/* Phase-Shift Comparison Banner */}
      {hasActiveShift && (
        <div className="p-2.5 rounded border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
          <span className="font-bold text-violet-900 dark:text-violet-200">
            {t('dcBus.beforeAfterTitle')}
          </span>
          <div className="flex flex-wrap gap-4 font-mono text-[11px] text-violet-900 dark:text-violet-100">
            <span>
              Peak Grid: {peakInfeedBaseKw.toFixed(2)} → <strong>{peakInfeedShiftedKw.toFixed(2)} kW</strong>{' '}
              <span className={peakReductionPct >= 0 ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-rose-600'}>
                ({peakReductionPct >= 0 ? '-' : '+'}{Math.abs(peakReductionPct).toFixed(1)}%)
              </span>
            </span>
            <span>
              Sharing: {baselineResult.directExchangePercent}% → <strong>{busResult.directExchangePercent}%</strong>
            </span>
            <span>
              €/yr: {baselineResult.annualCostSavedEur} → <strong>{busResult.annualCostSavedEur}</strong>
            </span>
          </div>
        </div>
      )}

      {/* Multi-Axis Cycle Timing Gantt & Phase Optimizer */}
      {axes.length > 0 && (
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">
              {t('dcBus.ganttTitle')} ({cycleTime.toFixed(2)} s)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoOptimize}
                disabled={axes.length < 2}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white font-bold text-[11px] shadow-xs"
              >
                <Sparkles size={13} />
                <span>{t('dcBus.autoOptimize')}</span>
              </button>
              <button
                type="button"
                onClick={handleResetOffsets}
                className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-[11px]"
              >
                <RotateCcw size={12} />
                <span>{t('dcBus.resetOffsets')}</span>
              </button>
              <button
                type="button"
                onClick={handleApplyOffsets}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs"
              >
                <Check size={12} />
                <span>{t('dcBus.applyShifts')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {busEval.evaluations.map((ev, idx) => {
              const axis = axes[idx];
              const shift = phaseOffsets[axis.id] || 0;
              const deg = Math.round((shift / cycleTime) * 360);
              const maxAbsP = Math.max(
                200,
                ev.electricalPower.powerWatts.reduce((m, w) => Math.max(m, Math.abs(w)), 0)
              );

              return (
                <div
                  key={axis.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-2 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                >
                  <div className="md:col-span-3 min-w-0">
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                      {axis.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      φ +{shift.toFixed(2)} s ({deg}°)
                    </div>
                  </div>

                  {/* Gantt Power Bar */}
                  <div className="md:col-span-6 h-6 rounded overflow-hidden flex border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
                    {Array.from({ length: GANTT_SLOTS }).map((_, sIdx) => {
                      const tSlot = ((sIdx + 0.5) / GANTT_SLOTS) * cycleTime;
                      const pw = sampleSlotPower(ev.electricalPower.timePoints, ev.electricalPower.powerWatts, tSlot, shift);
                      const intensity = Math.min(1, Math.abs(pw) / maxAbsP);
                      const bg =
                        Math.abs(pw) < 20
                          ? 'transparent'
                          : pw > 0
                            ? `rgba(37, 99, 235, ${(0.25 + 0.7 * intensity).toFixed(2)})`
                            : `rgba(245, 158, 11, ${(0.28 + 0.7 * intensity).toFixed(2)})`;
                      return (
                        <div
                          key={sIdx}
                          className="flex-1 h-full"
                          style={{ backgroundColor: bg }}
                          title={`t=${tSlot.toFixed(2)}s: ${(pw / 1000).toFixed(2)} kW`}
                        />
                      );
                    })}
                  </div>

                  <div className="md:col-span-3 flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={cycleTime}
                      step={0.05}
                      value={shift}
                      aria-label={`${axis.label} phase offset`}
                      onChange={(e) =>
                        setPhaseOffsets((prev) => ({
                          ...prev,
                          [axis.id]: parseFloat(e.target.value)
                        }))
                      }
                      className="w-full accent-violet-600 cursor-pointer"
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 text-[10px] text-slate-500 dark:text-slate-400">
            <span className="flex items-center"><span className="w-2.5 h-2.5 rounded-sm bg-blue-600 mr-1" /> {t('dcBus.motoringPower')}</span>
            <span className="flex items-center"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500 mr-1" /> {t('dcBus.regenPower')}</span>
            <span className="flex items-center"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-700 mr-1" /> Dwell / Idle</span>
          </div>
        </div>
      )}

      {/* Braking Resistor Single-Pulse Overload Card */}
      <div
        className={`p-3 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${
          busResult.isPulseThermalSafe
            ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
            : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
        }`}
      >
        <div>
          <span className="font-bold block">{t('dcBus.pulseCheckTitle')} (E_pulse)</span>
          <span className="text-[11px] opacity-80 font-mono tabular-nums">
            Max Pulse: {busResult.peakPulseEnergyJoules} J • Capacity: {busResult.resistorPulseCapacityJoules} J • Cont.: {busResult.continuousBrakingPowerW} W
          </span>
        </div>
        <span
          className={`px-2.5 py-1 rounded font-bold text-[10px] font-mono ${
            busResult.isPulseThermalSafe
              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-100'
          }`}
        >
          {busResult.pulseThermalUtilizationPercent}% • {busResult.isPulseThermalSafe ? 'SAFE' : 'OVERLOAD'}
        </span>
      </div>

      {/* Interactive Parameters Bar */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-4 gap-4 items-center">
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            {t('pg.nominalBus')} (V)
          </label>
          <input
            type="number"
            value={busVoltage}
            onChange={(e) => setBusVoltage(Number(e.target.value))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            {t('pg.chopperThreshold')} (V)
          </label>
          <input
            type="number"
            value={chopperVoltage}
            onChange={(e) => setChopperVoltage(Number(e.target.value))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            {t('dcBus.hoursPerYear')}
          </label>
          <input
            type="number"
            value={hoursPerYear}
            onChange={(e) => setHoursPerYear(Number(e.target.value))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            {t('dcBus.energyTariff')} (€/kWh)
          </label>
          <input
            type="number"
            step="0.01"
            value={energyRateEur}
            onChange={(e) => setEnergyRateEur(Number(e.target.value))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
      </div>

      {/* Aggregate Power Plot */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4">
        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-2">
          {t('dcBus.chartTitle')} (Peak Motoring {busResult.peakMotoringPowerKw} kW | Peak Regen {busResult.peakRegenerativePowerKw} kW)
        </div>
        <InteractiveChart
          xValues={xValues}
          series={chartSeries}
          xLabel={t('pg.cycleTime')}
          xUnit="s"
          yLabel="Power"
          yUnit="kW"
          height={220}
        />
      </div>
    </ModalShell>
  );
};
