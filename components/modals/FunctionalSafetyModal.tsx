import React, { useEffect, useState, useMemo } from 'react';
import { ShieldAlert, ShieldCheck, AlertTriangle, Lock } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateFunctionalSafetyLimits } from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../utils/unitConversion';
import { ModalShell } from '../ui/ModalShell';

interface FunctionalSafetyModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const FunctionalSafetyModal: React.FC<FunctionalSafetyModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const lenUnit = getDefaultUnitForSystem('length', unitSystem);
  const fmtL = (mm: number) => Number(toDisplay(mm, 'length', lenUnit)).toFixed(unitSystem === 'imperial' ? 2 : 1);
  const { data, camTables } = useProjectStore();
  const p = selectedAxis?.parameters || {};
  const evalResult = useMemo(() => {
    if (!selectedAxis) return null;
    return evaluateAxisMotionProfile(selectedAxis, data, camTables);
  }, [selectedAxis, data, camTables]);

  const [operatingSpeed, setOperatingSpeed] = useState<number>(800.0);
  const [movingMass, setMovingMass] = useState<number>(Number(p.massLoad ?? p.loadMass ?? 45.0));
  const [emergencyDecel, setEmergencyDecel] = useState<number>(6000.0);
  const [frictionForce, setFrictionForce] = useState<number>(65.0);
  const [brakeHoldingTorque, setBrakeHoldingTorque] = useState<number>(Number(p.brakeTorque ?? 18.0));
  const [brakeDropTime, setBrakeDropTime] = useState<number>(Number(p.brakeEngagementTime ?? 40.0));
  const [slsLimit, setSlsLimit] = useState<number>(250.0);

  useEffect(() => {
    if (isOpen) {
      if (evalResult) {
        const dyn = evalResult.dynamics;
        const isLinear = p.axisUsage === 'Linear';
        const feedMm = dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : 10;
        const peakLoadRpm = evalResult.metrics.peakSpeed / Math.max(0.001, dyn.gearboxRatio);
        if (isLinear) {
          setOperatingSpeed(Number(Math.max(1, (peakLoadRpm / 60) * feedMm).toFixed(1)));
        }
        setMovingMass(Number(Number(dyn.totalMovingMassKg || p.massLoad || p.loadMass || 45.0).toFixed(2)));
        setFrictionForce(Number(Math.max(0, dyn.frictionForceN || 65.0).toFixed(1)));
      } else {
        setMovingMass(Number(p.massLoad ?? p.loadMass ?? 45.0));
      }
      setBrakeHoldingTorque(Number(p.brakeTorque ?? 18.0));
      setBrakeDropTime(Number(p.brakeEngagementTime ?? 40.0));
    }
  }, [isOpen, evalResult, p.massLoad, p.loadMass, p.axisUsage, p.brakeTorque, p.brakeEngagementTime]);

  const safety = useMemo(() => {
    const dyn = evalResult?.dynamics;
    const inclineAngleDeg = Number(p.inclineAngle || 0);
    const feedM = ((dyn?.linearFeedPerRevMm && dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : Number(p.feedConstant || 10)) / 1000);
    const ratio = Math.max(0.001, dyn?.gearboxRatio || 1);
    const effectiveRadiusM = Math.max(1e-4, feedM / (2 * Math.PI * ratio));
    const rotaryEquivalentMassKg = dyn
      ? Math.max(0, dyn.motorAndGearboxInertiaKgM2 / (effectiveRadiusM * effectiveRadiusM))
      : 0;
    return calculateFunctionalSafetyLimits(
      operatingSpeed,
      movingMass,
      emergencyDecel,
      frictionForce,
      brakeHoldingTorque,
      brakeDropTime,
      slsLimit,
      inclineAngleDeg,
      rotaryEquivalentMassKg,
      effectiveRadiusM
    );
  }, [
    evalResult,
    p.inclineAngle,
    p.feedConstant,
    operatingSpeed,
    movingMass,
    emergencyDecel,
    frictionForce,
    brakeHoldingTorque,
    brakeDropTime,
    slsLimit
  ]);

  const hasSufficientSafety =
    brakeHoldingTorque > 0 && safety.ss1StoppingDistanceMm < safety.stoCoastingDistanceMm;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('safety.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Axis_1'} • STO Coasting, SS1 Controlled Stop, SLS Speed Limit & Brake Energy`}
      icon={<ShieldAlert size={18} />}
      iconBgClass="bg-rose-600 text-white"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center space-x-2">
            {hasSufficientSafety ? (
              <ShieldCheck size={16} className="text-emerald-600" />
            ) : (
              <AlertTriangle size={16} className="text-amber-600" />
            )}
            <span>
              {hasSufficientSafety
                ? `SS1 braking envelope validated with buffer ≥ ${safety.recommendedSafetyZoneMm} mm (EN ISO 13849-1 PL e capable).`
                : 'Brake holding torque is zero or SS1 deceleration does not reduce stopping distance below unpowered coasting.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs shrink-0"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded">
          <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 uppercase block">
            STO Unpowered Coasting
          </span>
          <div className="text-2xl font-mono font-bold text-rose-950 dark:text-rose-100 mt-1">
            {fmtL(safety.stoCoastingDistanceMm)} <span className="text-xs font-normal">{lenUnit}</span>
          </div>
          <div className="text-[10px] text-rose-700 dark:text-rose-400 mt-0.5">
            Stop time: {safety.stoCoastingTimeSec} s (Friction only)
          </div>
        </div>

        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded">
          <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block">
            SS1 Active Controlled Stop
          </span>
          <div className="text-2xl font-mono font-bold text-emerald-950 dark:text-emerald-100 mt-1">
            {fmtL(safety.ss1StoppingDistanceMm)} <span className="text-xs font-normal">{lenUnit}</span>
          </div>
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5">
            Ramp time: {safety.ss1StoppingTimeSec} s
          </div>
        </div>

        <div className="p-3 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded">
          <span className="text-[10px] font-bold text-sky-800 dark:text-sky-300 uppercase block">
            Brake Delay Coasting
          </span>
          <div className="text-2xl font-mono font-bold text-sky-950 dark:text-sky-100 mt-1">
            {fmtL(safety.brakeDropDelayTravelMm)} <span className="text-xs font-normal">{lenUnit}</span>
          </div>
          <div className="text-[10px] text-sky-700 dark:text-sky-400 mt-0.5">
            During {brakeDropTime} ms engage delay
          </div>
        </div>

        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase block">
            Brake Thermal Energy
          </span>
          <div className="text-2xl font-mono font-bold text-amber-950 dark:text-amber-100 mt-1">
            {safety.brakeAbsorbedEnergyJoules} <span className="text-xs font-normal">J</span>
          </div>
          <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
            Absorbed per emergency arrest
          </div>
        </div>
      </div>

      {/* Interactive Parameters Input (all physics parameters exposed) */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 md:grid-cols-3 gap-3">
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Operating Speed (mm/s)
          </label>
          <input
            type="number"
            value={operatingSpeed}
            onChange={(e) => setOperatingSpeed(Math.max(1, Number(e.target.value) || 1))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Moving Mass (kg)
          </label>
          <input
            type="number"
            value={movingMass}
            onChange={(e) => setMovingMass(Math.max(0.1, Number(e.target.value) || 0.1))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            SS1 Emergency Decel (mm/s²)
          </label>
          <input
            type="number"
            value={emergencyDecel}
            onChange={(e) => setEmergencyDecel(Math.max(10, Number(e.target.value) || 10))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Guide Friction Force (N)
          </label>
          <input
            type="number"
            value={frictionForce}
            onChange={(e) => setFrictionForce(Math.max(0, Number(e.target.value) || 0))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Holding Brake Torque (Nm)
          </label>
          <input
            type="number"
            step="0.5"
            value={brakeHoldingTorque}
            onChange={(e) => setBrakeHoldingTorque(Math.max(0, Number(e.target.value) || 0))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
            Mechanical Brake Delay (ms)
          </label>
          <input
            type="number"
            value={brakeDropTime}
            onChange={(e) => setBrakeDropTime(Math.max(0, Number(e.target.value) || 0))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
      </div>

      {/* SLS Verification Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center space-x-2">
            <Lock size={15} className="text-sky-600" />
            <span>SLS (Safely-Limited Speed) Assessment</span>
            <span
              className={`px-2 py-0.5 rounded font-bold text-[9px] ${
                safety.isSlsCompliant ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              {safety.isSlsCompliant ? 'COMPLIANT' : 'EXCEEDS SLS LIMIT'}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            Operating Speed: <strong>{operatingSpeed} mm/s</strong> | Safe Reduced Speed Limit:{' '}
            <strong>{slsLimit} mm/s</strong>
          </div>
          <p className="text-[10px] text-slate-500">
            Under ISO 13849-1, personnel access during teach / setup mode requires drive velocity supervision strictly ≤ 250 mm/s.
          </p>
        </div>

        <div className="sm:text-right">
          <label className="text-[10px] font-bold text-slate-400 block uppercase mb-1">
            SLS Guard Threshold (mm/s)
          </label>
          <input
            type="number"
            value={slsLimit}
            onChange={(e) => setSlsLimit(Math.max(10, Number(e.target.value) || 10))}
            className="border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded p-1.5 text-xs font-mono w-28 text-right tabular-nums"
          />
        </div>
      </div>

      {/* Recommended Safety Buffer Zone */}
      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 rounded flex items-center justify-between gap-3">
        <div>
          <div className="font-bold text-xs text-slate-800 dark:text-slate-100">
            Recommended Safety Zone Buffer (Machine End-Stops / Bumper)
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
            Required overtravel clearance beyond limit switches:{' '}
            <strong className="text-rose-700 dark:text-rose-400 font-mono text-xs font-bold">
              ≥ {safety.recommendedSafetyZoneMm} mm
            </strong>
          </div>
        </div>
        <span className="px-3 py-1 bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-mono font-bold rounded text-xs shrink-0 tabular-nums">
          BUFFER: {safety.recommendedSafetyZoneMm} mm
        </span>
      </div>
    </ModalShell>
  );
};
