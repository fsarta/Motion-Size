import React, { useState, useMemo } from 'react';
import { BatteryCharging, Zap, Leaf, DollarSign, ShieldCheck } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateSharedDcBusEnergy } from '../../utils/physics';
import { evaluatePowerGroupBus } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

interface SharedDcBusModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

function findFirstGroup(nodes: TreeNode[]): TreeNode | undefined {
  for (const n of nodes) {
    if (n.type === 'group') return n;
    if (n.children) {
      const hit = findFirstGroup(n.children);
      if (hit) return hit;
    }
  }
  return undefined;
}

export const SharedDcBusModal: React.FC<SharedDcBusModalProps> = ({ isOpen, onClose, data }) => {
  const { camTables } = useProjectStore();
  const groupNode = useMemo(() => findFirstGroup(data), [data]);

  const [busVoltage, setBusVoltage] = useState<number>(
    Number(groupNode?.parameters?.nominalBusVoltage) || 540
  );
  const [chopperVoltage, setChopperVoltage] = useState<number>(
    Math.round((Number(groupNode?.parameters?.nominalBusVoltage) || 540) * 1.25)
  );
  const [hoursPerYear, setHoursPerYear] = useState<number>(4000);
  const [energyRateEur, setEnergyRateEur] = useState<number>(0.22);

  const busEval = useMemo(() => {
    if (!groupNode) {
      return { axes: [], evaluations: [], cycleTimeSec: 4 };
    }
    return evaluatePowerGroupBus(groupNode, data, camTables);
  }, [groupNode, data, camTables]);

  const axes = busEval.axes;
  const cycleTime = Math.max(0.5, Number(groupNode?.parameters?.cycleTime || busEval.cycleTimeSec || 4));
  const installedCapUf = axes.reduce(
    (sum, a) => sum + (Number(a.parameters?.driveInternalBusCapacitance) || 1100),
    0
  );

  const axisPowerCurves = useMemo(() => {
    return busEval.evaluations.map((ev) => ({
      axisName: ev.axisLabel,
      timePoints: ev.electricalPower.timePoints,
      powerWatts: ev.electricalPower.powerWatts
    }));
  }, [busEval.evaluations]);

  const busResult = useMemo(() => {
    return calculateSharedDcBusEnergy(
      axisPowerCurves,
      cycleTime,
      busVoltage,
      chopperVoltage,
      hoursPerYear,
      energyRateEur,
      installedCapUf
    );
  }, [axisPowerCurves, cycleTime, busVoltage, chopperVoltage, hoursPerYear, energyRateEur, installedCapUf]);

  const xValues = useMemo(() => busResult.timeSeries.map((pt) => pt.timeSec), [busResult.timeSeries]);
  const chartSeries = useMemo(
    () => [
      {
        id: 'motoring',
        label: 'Motoring Power',
        color: '#2563eb',
        unit: 'kW',
        values: busResult.timeSeries.map((pt) => pt.motoringPowerKw)
      },
      {
        id: 'regen',
        label: 'Regenerative Power',
        color: '#f59e0b',
        unit: 'kW',
        values: busResult.timeSeries.map((pt) => -pt.regenerativePowerKw)
      },
      {
        id: 'net',
        label: 'Net DC Bus Draw',
        color: '#059669',
        unit: 'kW',
        values: busResult.timeSeries.map((pt) => pt.netBusPowerKw),
        strokeWidth: 2.5
      }
    ],
    [busResult.timeSeries]
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Shared DC Bus Multi-Axis Energy & Capacitor Sizer"
      subtitle={`Active Energy Sharing & Regeneration Balance for ${axes.length} Axes • Green Motion Assessment`}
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
            Done
          </button>
        </div>
      }
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase">
              Direct Energy Sharing
            </span>
            <Zap size={15} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-emerald-950 dark:text-emerald-100 mt-1 tabular-nums">
            {busResult.directExchangePercent}%
          </div>
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
            {busResult.sharedReusedEnergyKj} kJ shared per cycle
          </div>
        </div>

        <div className="p-3 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-sky-800 dark:text-sky-300 uppercase">
              Extra Capacitor Module
            </span>
            <BatteryCharging size={15} className="text-sky-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-sky-950 dark:text-sky-100 mt-1 tabular-nums">
            {busResult.requiredCapacitorModuleUf.toLocaleString()}{' '}
            <span className="text-xs font-normal">µF</span>
          </div>
          <div className="text-[10px] text-sky-700 dark:text-sky-400 mt-0.5 tabular-nums">
            Installed drive bank: {installedCapUf.toLocaleString()} µF
          </div>
        </div>

        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase">
              Annual Cost Savings
            </span>
            <DollarSign size={15} className="text-amber-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-amber-950 dark:text-amber-100 mt-1 tabular-nums">
            € {busResult.annualCostSavedEur.toLocaleString()}
          </div>
          <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5 tabular-nums">
            {busResult.annualEnergySavedKwh.toLocaleString()} kWh/yr saved
          </div>
        </div>

        <div className="p-3 bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-teal-800 dark:text-teal-300 uppercase">
              CO₂ Footprint Avoided
            </span>
            <Leaf size={15} className="text-teal-600" />
          </div>
          <div className="text-2xl font-mono font-bold text-teal-950 dark:text-teal-100 mt-1 tabular-nums">
            {busResult.annualCo2AvoidedKg.toLocaleString()}{' '}
            <span className="text-xs font-normal">kg/yr</span>
          </div>
          <div className="text-[10px] text-teal-700 dark:text-teal-400 mt-0.5">
            Green Motion environmental credit
          </div>
        </div>
      </div>

      {/* Braking Resistor Single-Pulse Overload Card */}
      <div
        className={`p-3 rounded border text-xs flex flex-wrap items-center justify-between gap-2 ${
          busResult.isPulseThermalSafe
            ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
            : 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
        }`}
      >
        <div>
          <span className="font-bold block">Braking Resistor Single-Pulse Overload Check (E_pulse)</span>
          <span className="text-[11px] opacity-80 font-mono tabular-nums">
            Max Surplus Pulse: {busResult.peakPulseEnergyJoules} J • Resistor Pulse Capacity: {busResult.resistorPulseCapacityJoules} J • Continuous: {busResult.continuousBrakingPowerW} W
          </span>
        </div>
        <span
          className={`px-2.5 py-1 rounded font-bold text-[10px] font-mono ${
            busResult.isPulseThermalSafe
              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-100'
          }`}
        >
          {busResult.pulseThermalUtilizationPercent}% PULSE LOAD • {busResult.isPulseThermalSafe ? 'SAFE' : 'OVERLOAD'}
        </span>
      </div>

      {/* Interactive Parameters Bar */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-4 gap-4 items-center">
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Nominal DC Bus (V)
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
            Braking Chopper Level (V)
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
            Operating Hours / Year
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
            Energy Tariff (€/kWh)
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
          Multi-Axis Power Profile & Net DC Bus Balance (Peak Motoring {busResult.peakMotoringPowerKw} kW | Peak Regen{' '}
          {busResult.peakRegenerativePowerKw} kW)
        </div>
        <InteractiveChart
          xValues={xValues}
          series={chartSeries}
          xLabel="Cycle Time"
          xUnit="s"
          yLabel="Power"
          yUnit="kW"
          height={220}
        />
      </div>

      {/* Axes Contribution Breakdown */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded p-3">
        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-2">
          Connected Servo Axes on Shared DC Bus
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {axes.map((axis) => (
            <div
              key={axis.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-2 flex justify-between items-center text-[11px]"
            >
              <div className="min-w-0 pr-2">
                <div className="font-bold text-slate-800 dark:text-slate-100 truncate">{axis.label}</div>
                <div className="text-[10px] text-slate-500 font-mono truncate">
                  {axis.parameters?.motorModel || 'Servo Motor'}
                </div>
              </div>
              <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 rounded font-bold text-[10px] shrink-0">
                DC Shared
              </span>
            </div>
          ))}
        </div>
      </div>
    </ModalShell>
  );
};
