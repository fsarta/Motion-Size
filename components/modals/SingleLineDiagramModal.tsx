import React, { useEffect, useState, useMemo } from 'react';
import { GitBranch, ShieldCheck, AlertCircle, Zap, Cpu, Cog } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateMotorCableSizing } from '../../utils/physics';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

interface SingleLineDiagramModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const SingleLineDiagramModal: React.FC<SingleLineDiagramModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const p = selectedAxis?.parameters || {};
  const ratedCurrent = parseFloat(String(p.ratedCurrent || 8.5));
  const peakCurrent = parseFloat(String(p.peakCurrent || 22.0));
  const supplyVoltage = parseFloat(String(p.driveSupplyVoltage || p.supplyVoltage || 400));
  const nominalBusV = parseFloat(
    String(p.driveNominalBusVoltage || p.nominalBusVoltage || Math.round(supplyVoltage * 1.35))
  );
  const supplyPhase = Number(p.supplyPhase || (supplyVoltage <= 240 ? 1 : 3));
  const pwmFreq = parseFloat(String(p.pwmFrequency || 8.0));

  const [cableLengthM, setCableLengthM] = useState<number>(Number(p.cableLength || 15.0));
  const [ambientTempC, setAmbientTempC] = useState<number>(
    p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40.0
  );
  const [cableType, setCableType] = useState<'PUR_FLEX' | 'PVC'>('PUR_FLEX');

  useEffect(() => {
    if (isOpen) {
      setCableLengthM(Number(p.cableLength || 15.0));
      setAmbientTempC(p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40.0);
    }
  }, [isOpen, p.cableLength, p.ambientTemp]);

  const cableResult = useMemo(() => {
    return calculateMotorCableSizing(
      ratedCurrent,
      peakCurrent,
      cableLengthM,
      supplyVoltage,
      pwmFreq,
      ambientTempC,
      cableType
    );
  }, [ratedCurrent, peakCurrent, cableLengthM, supplyVoltage, pwmFreq, ambientTempC, cableType]);

  // Next standard IEC breaker curve C/D >= 1.25 * ratedCurrent
  const standardBreakers = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400];
  const recommendedBreakerA = standardBreakers.find((b) => b >= ratedCurrent * 1.25) ?? 400;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('singleLine.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Axis_1'} • IEC 60204-1 / IEC 60364-5-52 Voltage Drop & PWM Shielded Cable`}
      icon={<GitBranch size={18} />}
      iconBgClass="bg-cyan-600 text-white"
      maxWidthClass="max-w-5xl"
      footer={
        <div className="flex justify-end w-full">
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
      {/* Interactive Single-Line Vector Schematic */}
      <div className="bg-slate-900 border border-slate-700 rounded-lg p-5 text-white overflow-x-auto">
        <div className="text-[10px] uppercase font-bold text-slate-400 mb-3 tracking-wider flex items-center justify-between">
          <span>Electromechanical Power Train Architecture</span>
          <span className="text-cyan-400 font-mono">
            {supplyVoltage}V {supplyPhase}-Phase AC Distribution
          </span>
        </div>

        <div className="flex items-center justify-between text-center relative py-2 min-w-[640px]">
          <div className="flex flex-col items-center w-36 shrink-0">
            <div className="w-12 h-12 bg-slate-800 border-2 border-slate-600 rounded flex items-center justify-center shadow">
              <Zap size={22} className="text-amber-400" />
            </div>
            <span className="font-bold text-xs mt-2 text-slate-200">AC Mains Grid</span>
            <span className="text-[10px] text-slate-400 font-mono">
              {supplyVoltage} Vac ({supplyPhase}~, 50Hz)
            </span>
          </div>

          <div className="h-0.5 flex-1 bg-slate-600 relative mx-1">
            <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] text-amber-300 font-mono whitespace-nowrap">
              MCB {recommendedBreakerA}A + EMC
            </div>
          </div>

          <div className="flex flex-col items-center w-40 shrink-0">
            <div className="w-12 h-12 bg-blue-900/60 border-2 border-blue-500 rounded flex items-center justify-center shadow">
              <Zap size={22} className="text-blue-300" />
            </div>
            <span className="font-bold text-xs mt-2 text-blue-200">
              {p.driveVendor || 'Servo'} {p.driveModel || 'Drive'}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              PWM: {pwmFreq} kHz | Bus: {nominalBusV}V
            </span>
          </div>

          <div className="h-0.5 flex-1 bg-cyan-500 relative mx-1">
            <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-cyan-950 border border-cyan-500/50 px-2 py-0.5 rounded text-[9px] text-cyan-300 font-mono whitespace-nowrap">
              {cableResult.recommendedSectionMm2} mm² • {cableLengthM} m (ΔU:{' '}
              {cableResult.voltageDropPercent}%)
            </div>
          </div>

          <div className="flex flex-col items-center w-36 shrink-0">
            <div className="w-12 h-12 bg-indigo-900/60 border-2 border-indigo-500 rounded flex items-center justify-center shadow">
              <Cpu size={22} className="text-indigo-300" />
            </div>
            <span className="font-bold text-xs mt-2 text-indigo-200">
              {p.motorModel || 'Servo Motor'}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              {ratedCurrent} Arms | {p.ratedTorque || 7.5} Nm
            </span>
          </div>

          <div className="h-0.5 flex-1 bg-slate-600 relative mx-1">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 text-[9px] text-slate-400 font-mono">
              Coupling
            </div>
          </div>

          <div className="flex flex-col items-center w-36 shrink-0">
            <div className="w-12 h-12 bg-emerald-900/60 border-2 border-emerald-500 rounded flex items-center justify-center shadow">
              <Cog size={22} className="text-emerald-300" />
            </div>
            <span className="font-bold text-xs mt-2 text-emerald-200">
              {p.gearboxModel || 'Direct Drive'}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">
              i = {p.gearboxRatio || 1}:1 • {p.mechanismType || 'Load'}
            </span>
          </div>
        </div>
      </div>

      {/* Cable Sizing Parameter Inputs */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Cable Route Length (m)
          </label>
          <input
            type="number"
            step="1"
            min="1"
            value={cableLengthM}
            onChange={(e) => setCableLengthM(Math.max(1, Number(e.target.value) || 1))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Ambient Temperature (°C)
          </label>
          <input
            type="number"
            value={ambientTempC}
            onChange={(e) => setAmbientTempC(Number(e.target.value))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Cable Installation Type
          </label>
          <select
            value={cableType}
            onChange={(e) => setCableType(e.target.value as 'PUR_FLEX' | 'PVC')}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs"
          >
            <option value="PUR_FLEX">Continuous Flex Energy Chain (PUR)</option>
            <option value="PVC">Fixed Tray / Conduit (PVC)</option>
          </select>
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Protective Breaker & PWM
          </label>
          <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-100 p-1.5 block">
            {recommendedBreakerA}A Type D | {pwmFreq} kHz
          </span>
        </div>
      </div>

      {/* Cable Sizing Engineering Results */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="p-3 bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800 rounded">
          <span className="text-[10px] font-bold text-cyan-800 dark:text-cyan-300 uppercase block">
            Recommended Conductor
          </span>
          <div className="text-2xl font-mono font-bold text-cyan-950 dark:text-cyan-100 mt-1">
            {cableResult.recommendedSectionMm2} <span className="text-xs font-normal">mm²</span>
          </div>
          <div className="text-[10px] text-cyan-700 dark:text-cyan-400 mt-0.5">
            4-core shielded copper servo cable
          </div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 uppercase block">
            Voltage Drop (ΔU)
          </span>
          <div
            className={`text-2xl font-mono font-bold mt-1 ${
              cableResult.isCompliant ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {cableResult.voltageDropPercent}%{' '}
            <span className="text-xs font-normal">({cableResult.voltageDropV} V)</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">IEC 60204-1 limit: ≤ 3.0%</div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 uppercase block">
            PWM Capacitive Charging
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
            {cableResult.capacitiveLeakageCurrentA}{' '}
            <span className="text-xs font-normal">Arms</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">High-frequency cable capacitance</div>
        </div>

        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 uppercase block">
            Copper Heat Losses
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
            {cableResult.copperHeatLossWatts} <span className="text-xs font-normal">W</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Conductor thermal dissipation</div>
        </div>
      </div>

      {/* Compliance Status */}
      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded flex items-center justify-between gap-3">
        <div className="text-slate-700 dark:text-slate-200 text-xs flex items-center space-x-2">
          {cableResult.isCompliant ? (
            <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle size={18} className="text-rose-600 shrink-0" />
          )}
          <span>
            {cableResult.statusText} Resistance: {cableResult.conductorResistanceOhm} Ω.
          </span>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
            cableResult.isCompliant
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-rose-100 text-rose-800'
          }`}
        >
          {cableResult.isCompliant ? 'IEC COMPLIANT' : 'EXCEEDS LIMIT'}
        </span>
      </div>
    </ModalShell>
  );
};
