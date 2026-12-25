import React, { useMemo, useState } from 'react';
import { Columns, CheckCircle2, XCircle, Check } from 'lucide-react';
import { CamTable, MotorSpec, TreeNode } from '../../types';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import {
  calculateVoltageSpeedEnvelope,
  calculateDriveCurrentVerification,
  calculateEquivalentBearingLife,
  calculateMotorLifeCycleCost,
  calculateThermalDerating,
  resolveAxisBusVoltage
} from '../../utils/physics';
import { useCatalogs } from '../../utils/catalogLoader';
import { ModalShell } from '../ui/ModalShell';
import { useToast } from '../ui/Toast';
import { useI18n } from '../../i18n/I18nContext';

interface ScenarioDraft {
  id: string;
  label: string;
  gearboxRatio: number;
  gearboxEfficiency: number;
  motorModel: string;
}

interface ScenarioCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
  data: TreeNode[];
  camTables: CamTable[];
  onApplyScenario?: (axisId: string, patch: Record<string, unknown>) => void;
}

export const ScenarioCompareModal: React.FC<ScenarioCompareModalProps> = ({
  isOpen,
  onClose,
  selectedAxis,
  data,
  camTables,
  onApplyScenario
}) => {
  const { t } = useI18n();
  const toast = useToast();
  const { catalogs } = useCatalogs();
  const baseParams = useMemo(() => selectedAxis?.parameters ?? {}, [selectedAxis?.parameters]);
  const baseRatio = Math.max(0.1, Number(baseParams.gearboxRatio) || 1);
  const baseEff = Math.max(10, Math.min(100, Number(baseParams.gearboxEfficiency) || 95));
  const baseMotorModel = String(baseParams.motorModel || catalogs.motors[0]?.model || '');

  const [scenarios, setScenarios] = useState<ScenarioDraft[]>(() => [
    {
      id: 'current',
      label: 'A: Current Axis Config',
      gearboxRatio: baseRatio,
      gearboxEfficiency: baseEff,
      motorModel: baseMotorModel
    },
    {
      id: 'direct',
      label: 'B: Direct-Drive (i = 1)',
      gearboxRatio: 1,
      gearboxEfficiency: 100,
      motorModel: baseMotorModel
    },
    {
      id: 'geared',
      label: 'C: High-Ratio Geared (i = 10)',
      gearboxRatio: 10,
      gearboxEfficiency: 94,
      motorModel: baseMotorModel
    }
  ]);

  const updateScenario = (id: string, patch: Partial<ScenarioDraft>) => {
    setScenarios((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const evaluated = useMemo(() => {
    const motors = catalogs.motors;
    const drives = catalogs.drives;
    const parentGroup = data.find((g) => g.children?.some((c) => c.id === selectedAxis?.id));
    const busV = resolveAxisBusVoltage(baseParams, parentGroup?.parameters);
    const ambientTemp = baseParams.ambientTemp != null ? Number(baseParams.ambientTemp) : 40;
    const altitude = Number(baseParams.altitude) || 1000;
    const derating = calculateThermalDerating(ambientTemp, altitude);
    const pwmKhz = Number(baseParams.pwmFrequency) || 8;
    const matchedDrive =
      drives.find((d) => d.model === baseParams.driveModel) || drives[0];

    return scenarios.map((sc) => {
      const motor: MotorSpec | undefined =
        motors.find((m) => m.model === sc.motorModel) || motors[0];

      const mergedParams: Record<string, unknown> = {
        ...baseParams,
        gearboxRatio: sc.gearboxRatio,
        gearboxEfficiency: sc.gearboxEfficiency,
        ...(motor
          ? {
              motorVendor: motor.vendor,
              motorModel: motor.model,
              ratedSpeed: motor.ratedSpeed,
              ratedTorque: motor.ratedTorque,
              ratedPower: motor.ratedPower,
              ratedCurrent: motor.ratedCurrent,
              motorEfficiency: motor.efficiency,
              motorInertia: motor.inertia,
              peakTorque: motor.peakTorque,
              peakSpeed: motor.peakSpeed,
              torqueConstant: motor.torqueConstant,
              voltageConstant: motor.voltageConstant,
              windingResistance: motor.windingResistance,
              windingInductance: motor.windingInductance,
              polePairs: motor.polePairs,
              maxRadialForce: motor.maxRadialForce,
              maxAxialForce: motor.maxAxialForce,
              allowableInertiaRatio: motor.allowableInertiaRatio
            }
          : {})
      };

      const synthNode: TreeNode = {
        id: `${selectedAxis?.id || 'axis'}_${sc.id}`,
        label: selectedAxis?.label || 'Axis',
        icon: 'axis',
        type: 'axis',
        parameters: mergedParams as TreeNode['parameters']
      };

      const sim = evaluateAxisMotionProfile(synthNode, data, camTables);
      const effRatedT = (motor?.ratedTorque || 5) * derating;
      const rmsUtilPct = effRatedT > 0 ? (sim.metrics.rmsTorque / effRatedT) * 100 : 0;
      const peakUtilPct = motor && motor.peakTorque > 0 ? (sim.metrics.peakTorque / motor.peakTorque) * 100 : 0;

      const env = motor
        ? calculateVoltageSpeedEnvelope(motor, busV, sim.metrics.peakSpeed, sim.metrics.peakTorque)
        : null;

      const driveCheck =
        motor && matchedDrive
          ? calculateDriveCurrentVerification(
              motor,
              matchedDrive,
              sim.metrics.rmsTorque,
              sim.metrics.peakTorque,
              pwmKhz,
              ambientTemp
            )
          : null;

      const radialN = Math.max(80, Number(baseParams.externalForce) || 0, (Number(baseParams.massLoad) || 10) * 9.80665 * 0.5);
      const bearingLife = calculateEquivalentBearingLife(
        20000,
        motor?.maxRadialForce || 750,
        motor?.ratedSpeed || 3000,
        radialN,
        Math.max(100, sim.metrics.rmsSpeed),
        'ball',
        0
      );

      const lcc = calculateMotorLifeCycleCost(
        motor?.ratedPower || 2.0,
        motor?.efficiency || 92,
        4000,
        10,
        0.22
      );

      const regenEnergyJ = sim.electricalPower.powerWatts.reduce((sum, pw, idx) => {
        if (pw >= 0) return sum;
        const dt =
          idx > 0
            ? Math.max(0.001, sim.electricalPower.timePoints[idx] - sim.electricalPower.timePoints[idx - 1])
            : sim.cycleTimeSec / Math.max(1, sim.electricalPower.powerWatts.length);
        return sum + Math.abs(pw) * dt;
      }, 0);

      return {
        scenario: sc,
        motor,
        mergedParams,
        sim,
        rmsUtilPct: parseFloat(rmsUtilPct.toFixed(1)),
        peakUtilPct: parseFloat(peakUtilPct.toFixed(1)),
        voltageOk: env ? env.isVoltageCompliant : true,
        voltageMarginPct: env ? env.voltageMarginPercent : 0,
        drivePass: driveCheck ? driveCheck.isContinuousPass && driveCheck.isPeakPass : true,
        bearingHours: bearingLife.lifeHours,
        lcc10YrEur: lcc.totalLccEuro,
        regenEnergyJ: parseFloat(regenEnergyJ.toFixed(1))
      };
    });
  }, [scenarios, baseParams, selectedAxis, data, camTables, catalogs.motors, catalogs.drives]);

  const bestInertia = Math.min(...evaluated.map((e) => e.sim.dynamics.inertiaRatio));
  const bestRmsUtil = Math.min(...evaluated.map((e) => e.rmsUtilPct));
  const bestLcc = Math.min(...evaluated.map((e) => e.lcc10YrEur));
  const bestBearing = Math.max(...evaluated.map((e) => e.bearingHours));

  const handleApply = (item: (typeof evaluated)[number]) => {
    if (!selectedAxis || !onApplyScenario) return;
    onApplyScenario(selectedAxis.id, item.mergedParams);
    toast.success(`Applied "${item.scenario.label}" (${item.motor?.model || ''}, i=${item.scenario.gearboxRatio}:1) to ${selectedAxis.label}`);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('scenario.title')}
      subtitle={`Compare gearbox ratios & servomotors side-by-side for ${selectedAxis?.label || 'Active Axis'}`}
      icon={<Columns size={18} />}
      iconBgClass="bg-indigo-600 text-white"
      maxWidthClass="max-w-5xl"
      bodyClassName="flex-1 overflow-y-auto p-5 space-y-4"
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <span>Green highlights identify the optimal scenario for each engineering metric.</span>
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
      {/* Editable Scenario Header Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {scenarios.map((sc, idx) => (
          <div
            key={sc.id}
            className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between">
              <input
                type="text"
                value={sc.label}
                aria-label={`Scenario ${idx + 1} label`}
                onChange={(e) => updateScenario(sc.id, { label: e.target.value })}
                className="font-bold text-slate-800 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-sky-500 outline-none w-full mr-2"
              />
              {selectedAxis && onApplyScenario && (
                <button
                  type="button"
                  onClick={() => handleApply(evaluated[idx])}
                  className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white font-bold text-[10px] shrink-0 flex items-center space-x-1"
                >
                  <Check size={11} />
                  <span>Apply</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-0.5">
                Servomotor
              </label>
              <select
                value={sc.motorModel}
                onChange={(e) => updateScenario(sc.id, { motorModel: e.target.value })}
                className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs"
              >
                {catalogs.motors.map((m) => (
                  <option key={`${m.vendor}-${m.model}`} value={m.model}>
                    {m.vendor} {m.model} ({m.ratedTorque} Nm)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-0.5">
                  Ratio (i:1)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={sc.gearboxRatio}
                  onChange={(e) =>
                    updateScenario(sc.id, { gearboxRatio: Math.max(0.5, Number(e.target.value) || 1) })
                  }
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-0.5">
                  Efficiency (%)
                </label>
                <input
                  type="number"
                  min="50"
                  max="100"
                  value={sc.gearboxEfficiency}
                  onChange={(e) =>
                    updateScenario(sc.id, {
                      gearboxEfficiency: Math.max(50, Math.min(100, Number(e.target.value) || 95))
                    })
                  }
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-mono"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Comparison Matrix Table */}
      <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 uppercase text-[10px]">
            <tr>
              <th className="p-2.5 border-b border-slate-200 dark:border-slate-700">Engineering Metric</th>
              {evaluated.map((e) => (
                <th key={e.scenario.id} className="p-2.5 border-b border-l border-slate-200 dark:border-slate-700">
                  {e.scenario.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                Inertia Ratio (Jₗ / Jₘ)
              </td>
              {evaluated.map((e) => {
                const win = e.sim.dynamics.inertiaRatio === bestInertia;
                return (
                  <td
                    key={e.scenario.id}
                    className={`p-2.5 border-l border-slate-200 dark:border-slate-700 ${
                      win ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-bold text-emerald-700 dark:text-emerald-300' : ''
                    }`}
                  >
                    {e.sim.dynamics.inertiaRatio.toFixed(2)} : 1
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                RMS Torque & Thermal Margin
              </td>
              {evaluated.map((e) => {
                const win = e.rmsUtilPct === bestRmsUtil;
                return (
                  <td
                    key={e.scenario.id}
                    className={`p-2.5 border-l border-slate-200 dark:border-slate-700 ${
                      win ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-bold text-emerald-700 dark:text-emerald-300' : ''
                    }`}
                  >
                    {e.sim.metrics.rmsTorque.toFixed(2)} Nm ({e.rmsUtilPct}%)
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                Peak Torque & Utilization
              </td>
              {evaluated.map((e) => (
                <td key={e.scenario.id} className="p-2.5 border-l border-slate-200 dark:border-slate-700">
                  {e.sim.metrics.peakTorque.toFixed(2)} Nm ({e.peakUtilPct}%)
                </td>
              ))}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                Peak Speed & Bus Voltage Boundary
              </td>
              {evaluated.map((e) => (
                <td key={e.scenario.id} className="p-2.5 border-l border-slate-200 dark:border-slate-700">
                  <div className="flex items-center space-x-1.5">
                    {e.voltageOk ? (
                      <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle size={13} className="text-rose-600 dark:text-rose-400 shrink-0" />
                    )}
                    <span>
                      {e.sim.metrics.peakSpeed.toFixed(0)} RPM ({e.voltageOk ? `+${e.voltageMarginPct}% V` : 'SAT'})
                    </span>
                  </div>
                </td>
              ))}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                Drive Continuous & Peak Check
              </td>
              {evaluated.map((e) => (
                <td key={e.scenario.id} className="p-2.5 border-l border-slate-200 dark:border-slate-700">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      e.drivePass
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    {e.drivePass ? 'PASS' : 'OVERLOAD'}
                  </span>
                </td>
              ))}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                Bearing Fatigue Life (ISO 281 L₁₀ₕ)
              </td>
              {evaluated.map((e) => {
                const win = e.bearingHours === bestBearing;
                return (
                  <td
                    key={e.scenario.id}
                    className={`p-2.5 border-l border-slate-200 dark:border-slate-700 ${
                      win ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-bold text-emerald-700 dark:text-emerald-300' : ''
                    }`}
                  >
                    {e.bearingHours.toLocaleString()} hrs
                  </td>
                );
              })}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                Regen Energy / Cycle
              </td>
              {evaluated.map((e) => (
                <td key={e.scenario.id} className="p-2.5 border-l border-slate-200 dark:border-slate-700">
                  {e.regenEnergyJ} J
                </td>
              ))}
            </tr>

            <tr>
              <td className="p-2.5 font-sans font-semibold text-slate-700 dark:text-slate-200">
                10-Year Energy LCC Cost
              </td>
              {evaluated.map((e) => {
                const win = e.lcc10YrEur === bestLcc;
                return (
                  <td
                    key={e.scenario.id}
                    className={`p-2.5 border-l border-slate-200 dark:border-slate-700 ${
                      win ? 'bg-emerald-50/70 dark:bg-emerald-950/30 font-bold text-emerald-700 dark:text-emerald-300' : ''
                    }`}
                  >
                    € {e.lcc10YrEur.toLocaleString()}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </ModalShell>
  );
};
