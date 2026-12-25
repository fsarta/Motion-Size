import React, { useMemo } from 'react';
import { UnitInput, InputGroup, Select, SectionHeader } from '../Common';
import { TreeNode, NodeParameters } from '../../types';
import {
  Zap,
  BatteryCharging,
  ShieldCheck,
  Flame,
  ArrowDownRight,
  ArrowUpRight,
  Leaf,
  SlidersHorizontal
} from 'lucide-react';
import { calculateSharedDcBusEnergy } from '../../utils/physics';
import { evaluatePowerGroupBus } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';

export const PowerGroupForm = ({
  params,
  onUpdate,
  groupNode,
  onOpenBusModal
}: {
  params: NodeParameters;
  onUpdate: (p: Record<string, unknown>) => void;
  groupNode?: TreeNode;
  onOpenBusModal?: () => void;
}) => {
  const { data, camTables } = useProjectStore();
  const { t } = useI18n();

  const handleChange = (key: string, value: string | number) => {
    onUpdate({ [key]: value });
  };

  const axes = useMemo(() => groupNode?.children?.filter((c) => c.type === 'axis') || [], [groupNode]);
  const supplyVoltage = parseFloat(String(params.supplyVoltage || 400));
  const nominalBusVoltage = parseFloat(
    String(params.nominalBusVoltage || Math.round(supplyVoltage * 1.35))
  );

  const busEval = useMemo(
    () =>
      groupNode
        ? evaluatePowerGroupBus(groupNode, data, camTables)
        : { axes: [], evaluations: [], cycleTimeSec: Math.max(0.1, parseFloat(String(params.cycleTime || 4))) },
    [groupNode, data, camTables, params.cycleTime]
  );

  const cycleTimeSec = Math.max(
    0.1,
    parseFloat(String(params.cycleTime || busEval.cycleTimeSec || 4))
  );

  const axisDetails = useMemo(() => {
    return busEval.evaluations.map((ev, idx) => {
      const axis = axes[idx];
      const p = axis?.parameters || {};
      const ratedP = parseFloat(String(p.ratedPower || 1.5));
      const peakP = ev.electricalPower.powerWatts.reduce((m, w) => Math.max(m, w / 1000), 0);
      const regenP = ev.electricalPower.powerWatts.reduce(
        (m, w) => Math.max(m, w < 0 ? Math.abs(w) / 1000 : 0),
        0
      );
      const omegaMax = (ev.metrics.peakSpeed * 2 * Math.PI) / 60;
      const kineticJ = 0.5 * ev.dynamics.totalInertiaKgM2 * omegaMax * omegaMax;

      return {
        id: ev.axisId,
        label: ev.axisLabel,
        mech: p.mechanismType || 'Ball Screw',
        ratedPowerKw: ratedP,
        peakMotoringKw: parseFloat(peakP.toFixed(2)),
        peakRegenKw: parseFloat(regenP.toFixed(2)),
        kineticEnergyJ: Math.round(kineticJ),
        inertiaKgCm2: parseFloat(ev.dynamics.totalInertiaKgCm2.toFixed(2)),
        phaseOffsetSec: Number(p.phaseOffsetSec || 0)
      };
    });
  }, [busEval.evaluations, axes]);

  const powerMetrics = useMemo(() => {
    let totalRatedPowerKw = 0;
    let totalKineticEnergyJ = 0;
    axisDetails.forEach((item) => {
      totalRatedPowerKw += item.ratedPowerKw;
      totalKineticEnergyJ += item.kineticEnergyJ;
    });

    const isShared = params.configuration !== 'Independent';
    const internalCapUf = axes.reduce((s, a) => s + (Number(a.parameters?.driveInternalBusCapacitance) || 1100), 0);
    const externalCapUf = Math.max(0, Number(params.externalBusCapacitance) || 0);
    const totalCapacitanceUf = Math.max(0, internalCapUf + externalCapUf);
    const operatingHours = Math.max(1, Number(params.operatingHoursPerYear) || 4000);
    const energyRate = Math.max(0, Number(params.electricityCostPerKwh) || 0.22);
    const profiles = busEval.evaluations.map((ev, idx) => ({
      axisName: ev.axisLabel,
      timePoints: ev.electricalPower.timePoints,
      powerWatts: ev.electricalPower.powerWatts,
      phaseOffsetSec: Number(axes[idx]?.parameters?.phaseOffsetSec || 0)
    }));

    const chopperVoltage = Math.round(nominalBusVoltage * 1.25);
    const sim = calculateSharedDcBusEnergy(
      profiles,
      cycleTimeSec,
      nominalBusVoltage,
      chopperVoltage,
      operatingHours,
      energyRate,
      totalCapacitanceUf
    );

    const maxBusVoltage = chopperVoltage;
    const capStorageJoules = Math.max(
      0,
      0.5 * (totalCapacitanceUf * 1e-6) * (maxBusVoltage * maxBusVoltage - nominalBusVoltage * nominalBusVoltage)
    );

    const peakSharedInfeedKw = sim.timeSeries.reduce(
      (m, pt) => Math.max(m, Math.max(0, pt.netBusPowerKw)),
      0
    );
    const peakIndependentInfeedKw = Math.max(sim.peakMotoringPowerKw, peakSharedInfeedKw);
    const netPeakInfeedKw = isShared ? peakSharedInfeedKw : peakIndependentInfeedKw;
    const effectiveSharingKw = isShared
      ? Math.max(0, peakIndependentInfeedKw - netPeakInfeedKw)
      : 0;

    const brakingEnergyJ = Math.max(0, sim.totalBrakingEnergyKj * 1000);
    const sharedReusedJ = isShared ? Math.max(0, sim.sharedReusedEnergyKj * 1000) : 0;
    const excessEnergyJ = Math.max(0, brakingEnergyJ - sharedReusedJ - capStorageJoules);
    const continuousResistorWatts = Math.round(excessEnergyJ / Math.max(0.1, cycleTimeSec));
    const peakResistorWatts = Math.round(sim.peakRegenerativePowerKw * 1000);
    const minResistanceOhm =
      peakResistorWatts > 500
        ? Math.max(10, Math.round((chopperVoltage * chopperVoltage) / peakResistorWatts))
        : 50;

    const annualEnergySavedKwh = isShared ? Math.max(0, Math.round(sim.annualEnergySavedKwh)) : 0;
    const annualCo2SavedKg = isShared ? Math.max(0, Math.round(sim.annualCo2AvoidedKg)) : 0;
    const peakBusVoltageV = Math.min(
      chopperVoltage,
      Math.round(
        nominalBusVoltage +
          Math.max(0, brakingEnergyJ - sharedReusedJ) /
            Math.max(0.1, totalCapacitanceUf * 1e-6 * nominalBusVoltage * 2)
      )
    );

    return {
      totalRatedPowerKw: parseFloat(totalRatedPowerKw.toFixed(2)),
      netPeakInfeedKw: parseFloat(netPeakInfeedKw.toFixed(2)),
      totalKineticEnergyJ: Math.round(totalKineticEnergyJ),
      capStorageJoules: Math.round(capStorageJoules),
      excessEnergyJ: Math.round(excessEnergyJ),
      continuousResistorWatts,
      peakResistorWatts,
      chopperVoltage,
      minResistanceOhm,
      peakPulseEnergyJoules: sim.peakPulseEnergyJoules,
      resistorPulseCapacityJoules: sim.resistorPulseCapacityJoules,
      pulseThermalUtilizationPercent: sim.pulseThermalUtilizationPercent,
      isPulseThermalSafe: sim.isPulseThermalSafe,
      annualEnergySavedKwh,
      annualCo2SavedKg,
      sharingAbsorptionKw: parseFloat(effectiveSharingKw.toFixed(2)),
      peakBusVoltageV
    };
  }, [axisDetails, axes, busEval.evaluations, cycleTimeSec, nominalBusVoltage, params.configuration, params.externalBusCapacitance, params.operatingHoursPerYear, params.electricityCostPerKwh]);

  return (
    <div className="space-y-6">
      {/* Top Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-3 shadow-xs flex items-center space-x-3">
          <div className="p-2 bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 rounded shrink-0">
            <Zap size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase truncate">
              {t('pg.contPower')}
            </div>
            <div className="text-base font-bold text-slate-800 dark:text-slate-100 tabular-nums">
              {powerMetrics.totalRatedPowerKw} kW
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-3 shadow-xs flex items-center space-x-3">
          <div className="p-2 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded shrink-0">
            <Flame size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase truncate">
              {t('pg.netPeakInfeed')}
            </div>
            <div className="text-base font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {powerMetrics.netPeakInfeedKw} kW
              {params.configuration !== 'Independent' && powerMetrics.sharingAbsorptionKw > 0 && (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400 ml-1.5 font-normal">
                  (-{powerMetrics.sharingAbsorptionKw} kW shared)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-3 shadow-xs flex items-center space-x-3">
          <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded shrink-0">
            <BatteryCharging size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase truncate">
              {t('pg.kineticBuffer')}
            </div>
            <div className="text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {powerMetrics.totalKineticEnergyJ} J
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-3 shadow-xs flex items-center space-x-3">
          <div className="p-2 bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 rounded shrink-0">
            <ShieldCheck size={19} />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase truncate">
              {t('pg.capBuffer')}
            </div>
            <div className="text-base font-bold text-violet-700 dark:text-violet-400 tabular-nums">
              {powerMetrics.capStorageJoules} J{' '}
              <span className="text-[10px] font-normal text-slate-400">
                ({powerMetrics.peakBusVoltageV} V)
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-4">
        {/* Left Column: Grid Supply & DC Bus */}
        <div className="space-y-3">
          <SectionHeader title={t('pg.mainsSection')} />

          <InputGroup label={t('pg.supplyVoltage')}>
            <div className="flex w-full space-x-1.5 items-center">
              <Select
                value={String(params.supplyVoltage || 400)}
                options={['230', '400', '480']}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdate({
                    supplyVoltage: v,
                    nominalBusVoltage: Math.round(v * 1.35)
                  });
                }}
              />
              <span className="text-xs text-slate-500 shrink-0">Vac</span>
              <Select
                value={String(params.supplyPhase || 3)}
                options={['1', '3']}
                onChange={(e) => handleChange('supplyPhase', Number(e.target.value))}
              />
              <span className="text-xs text-slate-500 shrink-0">Ph</span>
            </div>
          </InputGroup>

          <InputGroup label={t('pg.nominalBus')}>
            <div className="flex w-full items-center">
              <div className="flex-1">
                <UnitInput
                  value={params.nominalBusVoltage || Math.round(supplyVoltage * 1.35)}
                  onChange={(v) => handleChange('nominalBusVoltage', v)}
                  type="voltage"
                />
              </div>
              <div className="ml-2 flex items-center shrink-0 text-xs text-slate-500">
                <span>(Vdc)</span>
              </div>
            </div>
          </InputGroup>

          <InputGroup label={t('pg.cycleTime')}>
            <UnitInput
              value={params.cycleTime || 4}
              onChange={(v) => handleChange('cycleTime', v)}
              type="time"
            />
          </InputGroup>

          <InputGroup label={t('pg.busConfig')}>
            <Select
              value={params.configuration || 'Multi-Axis'}
              options={['Multi-Axis', 'Independent', 'Robotic']}
              onChange={(e) => handleChange('configuration', e.target.value)}
            />
          </InputGroup>

          <InputGroup label={t('pg.externalCap')}>
            <input
              type="number"
              min={0}
              step={100}
              value={params.externalBusCapacitance ?? 0}
              onChange={(e) => handleChange('externalBusCapacitance', Math.max(0, Number(e.target.value) || 0))}
              className="w-full h-7 border border-slate-300 dark:border-slate-600 rounded-sm px-2 text-right text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </InputGroup>

          <InputGroup label={t('pg.dutyTariff')}>
            <div className="flex w-full space-x-1.5">
              <input
                type="number"
                min={1}
                step={100}
                value={params.operatingHoursPerYear ?? 4000}
                onChange={(e) => handleChange('operatingHoursPerYear', Math.max(1, Number(e.target.value) || 4000))}
                className="w-1/2 h-7 border border-slate-300 dark:border-slate-600 rounded-sm px-2 text-right text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
              />
              <input
                type="number"
                min={0}
                step={0.01}
                value={params.electricityCostPerKwh ?? 0.22}
                onChange={(e) => handleChange('electricityCostPerKwh', Math.max(0, Number(e.target.value) || 0))}
                className="w-1/2 h-7 border border-slate-300 dark:border-slate-600 rounded-sm px-2 text-right text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </InputGroup>
        </div>

        {/* Right Column: Braking Resistor & Energy Sharing */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <SectionHeader title={t('pg.regenSection')} />
            {onOpenBusModal && (
              <button
                type="button"
                onClick={onOpenBusModal}
                className="flex items-center space-x-1 px-2.5 py-1 bg-violet-50 dark:bg-violet-950/50 hover:bg-violet-100 dark:hover:bg-violet-900/50 border border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-200 text-[11px] font-bold rounded shadow-xs transition-colors shrink-0"
              >
                <SlidersHorizontal size={12} />
                <span>{t('pg.fullBusSim')}</span>
              </button>
            )}
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md p-3 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-300">{t('pg.chopperThreshold')}:</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                {powerMetrics.chopperVoltage} Vdc
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-300">{t('pg.peakBraking')}:</span>
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {(powerMetrics.peakResistorWatts / 1000).toFixed(2)} kW
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-600 dark:text-slate-300">{t('pg.contResistor')}:</span>
              <span className="font-mono font-bold text-sky-700 dark:text-sky-400 tabular-nums">
                {powerMetrics.continuousResistorWatts} W
              </span>
            </div>

            <div className="flex justify-between items-center border-t border-slate-200 dark:border-slate-700 pt-2">
              <span className="text-slate-600 dark:text-slate-300">Single-Pulse Energy (E_pulse / Cap):</span>
              <span className={`font-mono font-bold tabular-nums ${powerMetrics.isPulseThermalSafe ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {powerMetrics.peakPulseEnergyJoules} J / {powerMetrics.resistorPulseCapacityJoules} J ({powerMetrics.pulseThermalUtilizationPercent}%)
              </span>
            </div>

            <div className="flex justify-between items-center border-t border-slate-200 dark:border-slate-700 pt-2">
              <span className="text-slate-800 dark:text-slate-100 font-bold">
                {t('pg.minResistor')}:
              </span>
              <span className="font-mono font-black text-violet-700 dark:text-violet-400 text-sm tabular-nums">
                {powerMetrics.minResistanceOhm} Ω
              </span>
            </div>
          </div>

          <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-md text-[11px] text-emerald-900 dark:text-emerald-200 space-y-1">
            <div className="flex items-center justify-between font-bold">
              <span>{t('pg.sharingStatus')}:</span>
              <span className="text-[10px] bg-emerald-200 dark:bg-emerald-900 px-2 py-0.5 rounded text-emerald-950 dark:text-emerald-100">
                {params.configuration === 'Independent' ? 'DISABLED' : 'ACTIVE'}
              </span>
            </div>
            {params.configuration !== 'Independent' ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px]">
                <span className="flex items-center text-emerald-800 dark:text-emerald-300 font-medium tabular-nums">
                  <Leaf size={12} className="mr-1 text-emerald-600" />
                  {t('pg.annualSaved')}:{' '}
                  <strong className="ml-1">{powerMetrics.annualEnergySavedKwh.toLocaleString()} kWh/yr</strong>
                </span>
                <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                  {t('pg.co2Saved')}: <strong>{powerMetrics.annualCo2SavedKg.toLocaleString()} kg/yr</strong>
                </span>
              </div>
            ) : (
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                Independent configuration dissipates braking energy on individual axis chopper resistors.
                Switch to Multi-Axis to enable direct DC bus energy exchange.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Axis Energy Breakdown Table */}
      {axisDetails.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md shadow-xs overflow-x-auto">
          <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
            <span className="flex items-center space-x-1.5">
              <Zap size={14} className="text-sky-600" />
              <span>{t('pg.breakdownTitle')}</span>
            </span>
            <span className="text-[10px] font-normal text-slate-500">
              ({axisDetails.length} Connected Axes)
            </span>
          </div>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 text-[10px] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700 uppercase font-bold">
                <th className="p-2 pl-3">Axis Name</th>
                <th className="p-2">Mechanism</th>
                <th className="p-2 text-right">Inertia (kg·cm²)</th>
                <th className="p-2 text-right">Rated (kW)</th>
                <th className="p-2 text-right">Peak Motoring (kW)</th>
                <th className="p-2 text-right">Peak Regen (kW)</th>
                <th className="p-2 text-right pr-3">Kinetic Energy (J)</th>
              </tr>
            </thead>
            <tbody>
              {axisDetails.map((ax, idx) => (
                <tr
                  key={ax.id}
                  className={`border-b border-slate-100 dark:border-slate-800 hover:bg-sky-50/40 dark:hover:bg-slate-800/60 tabular-nums ${
                    idx % 2 === 1 ? 'bg-slate-50/50 dark:bg-slate-800/20' : ''
                  }`}
                >
                  <td className="p-2 pl-3 font-semibold text-slate-800 dark:text-slate-100">
                    <span>{ax.label}</span>
                    {Math.abs(ax.phaseOffsetSec) > 0.001 && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 font-mono text-[9px] font-bold">
                        φ +{ax.phaseOffsetSec.toFixed(2)}s
                      </span>
                    )}
                  </td>
                  <td className="p-2 text-slate-500 dark:text-slate-400">{ax.mech}</td>
                  <td className="p-2 text-right font-mono text-slate-600 dark:text-slate-300">
                    {ax.inertiaKgCm2}
                  </td>
                  <td className="p-2 text-right font-mono text-slate-600 dark:text-slate-300">
                    {ax.ratedPowerKw}
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-amber-700 dark:text-amber-400">
                    <span className="inline-flex items-center justify-end space-x-0.5">
                      <ArrowUpRight size={12} className="text-amber-500" />
                      <span>{ax.peakMotoringKw}</span>
                    </span>
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-sky-700 dark:text-sky-400">
                    <span className="inline-flex items-center justify-end space-x-0.5">
                      <ArrowDownRight size={12} className="text-sky-500" />
                      <span>{ax.peakRegenKw}</span>
                    </span>
                  </td>
                  <td className="p-2 text-right pr-3 font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                    {ax.kineticEnergyJ} J
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
