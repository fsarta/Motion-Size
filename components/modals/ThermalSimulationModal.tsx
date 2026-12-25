import React, { useEffect, useMemo, useState } from 'react';
import { Thermometer, ShieldCheck } from 'lucide-react';
import { TreeNode } from '../../types';
import { simulateDynamicThermalProfile } from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

interface ThermalSimulationModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const ThermalSimulationModal: React.FC<ThermalSimulationModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const { data, camTables } = useProjectStore();
  const p = selectedAxis?.parameters || {};
  const ratedTorque = parseFloat(String(p.ratedTorque || 7.5));
  const peakTorque = parseFloat(String(p.peakTorque || 18.0));
  const insClass = p.insulationClass || 'Class F (155°C)';

  const evalResult = useMemo(() => {
    if (!selectedAxis) return null;
    return evaluateAxisMotionProfile(selectedAxis, data, camTables);
  }, [selectedAxis, data, camTables]);

  const [ambientTemp, setAmbientTemp] = useState<number>(
    p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40
  );
  const [cycleTime, setCycleTime] = useState<number>(evalResult?.cycleTimeSec || 5.0);
  const [numCycles, setNumCycles] = useState<number>(6);

  useEffect(() => {
    if (isOpen) {
      setAmbientTemp(p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40);
      setCycleTime(evalResult?.cycleTimeSec || 5.0);
    }
  }, [isOpen, p.ambientTemp, evalResult?.cycleTimeSec]);

  const torqueProfilePoints = useMemo(() => {
    if (!evalResult || evalResult.timeSeries.length === 0) return [];
    const origT = Math.max(0.001, evalResult.cycleTimeSec);
    const scale = Math.max(0.1, cycleTime) / origT;
    return evalResult.timeSeries.map((pt) => ({ t: pt.t * scale, torqueNm: pt.torque }));
  }, [evalResult, cycleTime]);

  const thermal = useMemo(() => {
    return simulateDynamicThermalProfile(
      ratedTorque,
      peakTorque,
      ambientTemp,
      insClass,
      Math.max(0.1, cycleTime),
      torqueProfilePoints,
      Math.max(1, numCycles)
    );
  }, [ratedTorque, peakTorque, ambientTemp, insClass, cycleTime, torqueProfilePoints, numCycles]);

  const chartX = useMemo(() => thermal.timeSeries.map((pt) => pt.timeSec), [thermal.timeSeries]);
  const chartSeries = useMemo(
    () => [
      {
        id: 'winding',
        label: 'Copper Winding Temp Tw',
        color: '#dc2626',
        unit: '°C',
        values: thermal.timeSeries.map((pt) => pt.windingTempC),
        strokeWidth: 2.3
      },
      {
        id: 'frame',
        label: 'Stator Frame Temp Tf',
        color: '#2563eb',
        unit: '°C',
        values: thermal.timeSeries.map((pt) => pt.frameTempC),
        strokeWidth: 2.0
      }
    ],
    [thermal.timeSeries]
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('thermal.title')}
      subtitle={`Motor: ${p.motorVendor || ''} ${p.motorModel || 'Servo Motor'} • Axis: ${selectedAxis?.label || 'Axis_1'}`}
      icon={<Thermometer size={18} />}
      iconBgClass="bg-orange-600 text-white"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex items-center justify-between w-full text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            RMS Load Torque: <strong className="font-mono">{(evalResult?.metrics.rmsTorque ?? 0).toFixed(2)} Nm</strong>{' '}
            vs S1 Rated <strong className="font-mono">{ratedTorque.toFixed(2)} Nm</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            Max Winding Temp (Tw)
          </span>
          <div
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              thermal.maxWindingTempC < thermal.windingLimitTempC
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-rose-600'
            }`}
          >
            {thermal.maxWindingTempC} <span className="text-xs font-normal">°C</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
            Limit: {thermal.windingLimitTempC} °C | Steady-State: {thermal.steadyStateWindingTempC} °C
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            Max Frame Temp (Tf)
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {thermal.maxFrameTempC} <span className="text-xs font-normal">°C</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
            Outer surface equilibrium
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            Thermal Safety Margin
          </span>
          <div
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              thermal.tempMarginC > 15
                ? 'text-emerald-700 dark:text-emerald-400'
                : thermal.tempMarginC >= 0
                  ? 'text-amber-600'
                  : 'text-rose-600'
            }`}
          >
            {thermal.tempMarginC >= 0 ? `+${thermal.tempMarginC}` : thermal.tempMarginC}{' '}
            <span className="text-xs font-normal">°C</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
            Headroom to insulation limit
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            Drive I²t Accumulator
          </span>
          <div
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              thermal.maxI2tPercent < 80
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600'
            }`}
          >
            {thermal.maxI2tPercent}%
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
            Peak thermal duty cycle
          </div>
        </div>
      </div>

      {/* Interactive Parameters Bar */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Ambient Temperature (°C)
          </label>
          <input
            type="number"
            value={ambientTemp}
            onChange={(e) => setAmbientTemp(Number(e.target.value))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Motion Cycle Time (s)
          </label>
          <input
            type="number"
            step="0.25"
            min="0.1"
            value={cycleTime}
            onChange={(e) => setCycleTime(Math.max(0.1, Number(e.target.value) || 0.1))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Simulated Consecutive Cycles
          </label>
          <input
            type="number"
            min="1"
            max="50"
            value={numCycles}
            onChange={(e) => setNumCycles(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
      </div>

      {/* Interactive Dynamic Temperature Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4">
        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-2">
          Dynamic Thermal Transients across {numCycles} Consecutive Duty Cycles
        </div>
        <InteractiveChart
          xValues={chartX}
          series={chartSeries}
          xLabel="Time"
          xUnit="s"
          yLabel="Temperature"
          yUnit="°C"
          height={230}
          thresholds={[
            {
              value: thermal.windingLimitTempC,
              label: `Insulation Limit (${thermal.windingLimitTempC}°C)`,
              color: '#dc2626'
            }
          ]}
        />
      </div>

      {/* Status and explanation */}
      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded flex items-center justify-between gap-3">
        <div className="text-slate-700 dark:text-slate-200 text-xs flex items-center space-x-2">
          <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
          <span>{thermal.summaryMessage}</span>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
            thermal.status === 'safe'
              ? 'bg-emerald-100 text-emerald-800'
              : thermal.status === 'warning'
                ? 'bg-amber-100 text-amber-800'
                : 'bg-rose-100 text-rose-800'
          }`}
        >
          {thermal.status.toUpperCase()} STATUS
        </span>
      </div>
    </ModalShell>
  );
};
