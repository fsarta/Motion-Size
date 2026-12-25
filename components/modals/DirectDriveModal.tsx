import React, { useEffect, useState, useMemo } from 'react';
import { Cpu, Zap, ShieldCheck, Gauge } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateLinearMotorDynamics } from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

interface DirectDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const DirectDriveModal: React.FC<DirectDriveModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const { data, camTables } = useProjectStore();
  const [motorType, setMotorType] = useState<'linear' | 'torque'>('linear');

  const p = selectedAxis?.parameters || {};
  const evalResult = useMemo(() => {
    if (!selectedAxis) return null;
    return evaluateAxisMotionProfile(selectedAxis, data, camTables);
  }, [selectedAxis, data, camTables]);

  const defaultMass = Number(p.massLoad ?? p.loadMass ?? 25);
  const [loadMass, setLoadMass] = useState<number>(defaultMass);
  const [maxVelocity, setMaxVelocity] = useState<number>(3.0);
  const [maxAccel, setMaxAccel] = useState<number>(25.0);
  const [frictionForce, setFrictionForce] = useState<number>(40.0);
  const [inclineAngleDeg, setInclineAngleDeg] = useState<number>(Number(p.inclineAngle || 0));
  const [ironless, setIronless] = useState<boolean>(false);

  // Rotary Torque parameters
  const [tableInertia, setTableInertia] = useState<number>(1.2);
  const [tableRpm, setTableRpm] = useState<number>(250);
  const [rotaryAccel, setRotaryAccel] = useState<number>(150);

  useEffect(() => {
    if (isOpen) {
      if (evalResult) {
        const dyn = evalResult.dynamics;
        const isLinear = p.axisUsage === 'Linear';
        const feedM = (dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : 10) / 1000;
        const peakVelLoadRpm = evalResult.metrics.peakSpeed / Math.max(0.001, dyn.gearboxRatio);
        setLoadMass(Number(Number(dyn.totalMovingMassKg || p.massLoad || p.loadMass || 25).toFixed(2)));
        setMaxVelocity(Number((isLinear ? (peakVelLoadRpm / 60) * feedM : 3.0).toFixed(2)) || 3.0);
        setMaxAccel(Number((isLinear ? Math.max(0.1, (evalResult.peakAccelRadS2 * feedM) / (2 * Math.PI)) : 25.0).toFixed(2)) || 25.0);
        setFrictionForce(Number((Math.max(0, dyn.frictionForceN || 40)).toFixed(1)));
        setInclineAngleDeg(Number(p.inclineAngle || 0));
        setTableInertia(Number((Math.max(0.01, dyn.loadSideInertiaKgCm2 / 10000 || 1.2)).toFixed(4)));
        setTableRpm(Number(Math.max(1, Math.round(peakVelLoadRpm || 250))));
        setRotaryAccel(Number(Math.max(1, Math.round(evalResult.peakAccelRadS2 || 150))));
      } else {
        setLoadMass(Number(p.massLoad ?? p.loadMass ?? 25));
        setInclineAngleDeg(Number(p.inclineAngle || 0));
      }
    }
  }, [isOpen, evalResult, p.massLoad, p.loadMass, p.axisUsage, p.inclineAngle]);

  const linearResult = useMemo(() => {
    const ambientTemp = p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40;
    const mu = Number(p.frictionCoeff || 0.01);
    return calculateLinearMotorDynamics(
      loadMass,
      maxVelocity,
      maxAccel,
      frictionForce,
      ambientTemp,
      inclineAngleDeg,
      mu,
      ironless
    );
  }, [loadMass, maxVelocity, maxAccel, frictionForce, p.ambientTemp, p.frictionCoeff, inclineAngleDeg, ironless]);

  const torqueResult = useMemo(() => {
    const peakTorqueNm = tableInertia * rotaryAccel + 15;
    const contTorqueNm = peakTorqueNm * 0.65;
    const mechanicalPowerW = contTorqueNm * (tableRpm * (Math.PI / 30));
    return {
      continuousTorqueNm: parseFloat(contTorqueNm.toFixed(1)),
      peakTorqueNm: parseFloat(peakTorqueNm.toFixed(1)),
      mechanicalPowerKw: parseFloat((mechanicalPowerW / 1000).toFixed(2)),
      zeroBacklash: true
    };
  }, [tableInertia, rotaryAccel, tableRpm]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('directDrive.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Axis_1'} • Gearless Magnetic Thrust & Zero-Backlash Direct Motion`}
      icon={<Cpu size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center space-x-1.5">
            <ShieldCheck size={16} className="text-emerald-600" />
            <span>Direct-drive eliminates mechanical gearbox compliance, backlash hysteresis, and wear.</span>
          </div>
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
      {/* Tab Selector */}
      <div className="bg-slate-100 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 px-5 py-2 flex flex-wrap gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMotorType('linear')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            motorType === 'linear'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <Zap size={13} />
          <span>Synchronous Linear Motor (Ironcore / Ironless)</span>
        </button>

        <button
          type="button"
          onClick={() => setMotorType('torque')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            motorType === 'torque'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <Gauge size={13} />
          <span>Rotary Torque Motor (Direct-Drive Table)</span>
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {motorType === 'linear' ? (
          <>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Moving Payload Mass (kg)
                </label>
                <input
                  type="number"
                  value={loadMass}
                  onChange={(e) => setLoadMass(Math.max(0.1, Number(e.target.value) || 0.1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Max Velocity (m/s)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={maxVelocity}
                  onChange={(e) => setMaxVelocity(Math.max(0.1, Number(e.target.value) || 0.1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Peak Accel (m/s²)
                </label>
                <input
                  type="number"
                  step="5"
                  value={maxAccel}
                  onChange={(e) => setMaxAccel(Math.max(0.1, Number(e.target.value) || 0.1))}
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
                  Inclination Angle (°)
                </label>
                <input
                  type="number"
                  min={-90}
                  max={90}
                  value={inclineAngleDeg}
                  onChange={(e) => setInclineAngleDeg(Math.max(-90, Math.min(90, Number(e.target.value) || 0)))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={ironless}
                    onChange={(e) => setIronless(e.target.checked)}
                    className="rounded accent-sky-600"
                  />
                  <span>Ironless (0 N attraction)</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Continuous Thrust (Fn)
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {linearResult.continuousThrustN} <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Continuous thermal limit</div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Peak Acceleration Thrust
                </span>
                <div className="text-2xl font-mono font-bold text-sky-900 dark:text-sky-300 mt-1">
                  {linearResult.peakThrustN} <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  At {(maxAccel / 9.81).toFixed(1)} g acceleration
                </div>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
                <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase block">
                  Magnetic Normal Attraction
                </span>
                <div className="text-2xl font-mono font-bold text-amber-950 dark:text-amber-100 mt-1">
                  {linearResult.magneticAttractionForceN}{' '}
                  <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                  Static pull toward magnet track
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Guide Extra Load</span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  +{linearResult.linearGuideExtraLoadPercent}%
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Guide block rating factor</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4 space-y-2">
              <div className="font-bold text-slate-800 dark:text-slate-100 text-xs">
                Direct-Drive Advantages vs Screw / Belt
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded border border-slate-200 dark:border-slate-700">
                  <strong className="text-slate-800 dark:text-slate-100 block mb-1">
                    Zero Mechanical Backlash
                  </strong>
                  Direct electromagnetic coupling eliminates torsional play, reversing backlash, and timing belt stretch.
                </div>
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded border border-slate-200 dark:border-slate-700">
                  <strong className="text-slate-800 dark:text-slate-100 block mb-1">
                    Ultra-High Acceleration
                  </strong>
                  Accelerations up to 40 m/s² (4g) without pitch degradation or backlash growth over millions of cycles.
                </div>
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded border border-slate-200 dark:border-slate-700">
                  <strong className="text-slate-800 dark:text-slate-100 block mb-1">
                    Linear Guide Sizing Notice
                  </strong>
                  Linear rails must be sized for combined gravity load plus magnetic attraction ({linearResult.magneticAttractionForceN} N).
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Rotary Table Inertia (kg·m²)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={tableInertia}
                  onChange={(e) => setTableInertia(Math.max(0.01, Number(e.target.value) || 0.01))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Operating Speed (RPM)
                </label>
                <input
                  type="number"
                  value={tableRpm}
                  onChange={(e) => setTableRpm(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Angular Acceleration (rad/s²)
                </label>
                <input
                  type="number"
                  value={rotaryAccel}
                  onChange={(e) => setRotaryAccel(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Continuous Torque (T₀)
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {torqueResult.continuousTorqueNm} <span className="text-xs font-normal">Nm</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">High pole count direct coupling</div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Peak Dynamic Torque
                </span>
                <div className="text-2xl font-mono font-bold text-sky-900 dark:text-sky-300 mt-1">
                  {torqueResult.peakTorqueNm} <span className="text-xs font-normal">Nm</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Instantaneous index acceleration</div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Mechanical Shaft Power
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {torqueResult.mechanicalPowerKw} <span className="text-xs font-normal">kW</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">At {tableRpm} RPM</div>
              </div>
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
};
