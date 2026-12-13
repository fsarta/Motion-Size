import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Activity, ArrowRight } from 'lucide-react';
import { TreeNode } from '../../types';
import {
  calculateThermalDerating,
  calculateVoltageSpeedEnvelope,
  calculateDriveCurrentVerification,
  calculateHoldingBrakeVerification
} from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

interface SystemCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
  onSelectAxis?: (id: string) => void;
}

interface Issue {
  type: 'error' | 'warning' | 'info';
  axisLabel: string;
  axisId: string;
  message: string;
  recommendation: string;
}

export const SystemCheckModal: React.FC<SystemCheckModalProps> = ({
  isOpen,
  onClose,
  data,
  onSelectAxis
}) => {
  const { t } = useI18n();
  const { camTables } = useProjectStore();

  const axes: TreeNode[] = [];
  const traverse = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === 'axis') axes.push(node);
      if (node.children) traverse(node.children);
    }
  };
  traverse(data);

  const issues: Issue[] = [];

  axes.forEach((axis) => {
    const p = axis.parameters || {};
    const label = axis.label || 'Axis';
    const evalRes = evaluateAxisMotionProfile(axis, data, camTables);
    const dyn = evalRes.dynamics;
    const metrics = evalRes.metrics;

    // 1. Missing Motor
    if (!p.motorModel) {
      issues.push({
        type: 'error',
        axisLabel: label,
        axisId: axis.id,
        message: 'No servomotor has been selected for this axis.',
        recommendation: 'Go to the Motor tab and choose a motor matching your torque and speed requirements.'
      });
    }

    // 2. Missing Drive
    if (!p.driveModel) {
      issues.push({
        type: 'error',
        axisLabel: label,
        axisId: axis.id,
        message: 'No servo drive / inverter has been selected for this axis.',
        recommendation: 'Go to the Drive tab and select a drive with sufficient rated current.'
      });
    }

    // 3. Thermal S1 Torque & Peak Torque / Speed checks
    if (p.motorModel && p.ratedTorque) {
      const derating = calculateThermalDerating(
        p.ambientTemp !== undefined ? parseFloat(String(p.ambientTemp)) : 40,
        parseFloat(String(p.altitude || 1000))
      );
      const effRatedT = parseFloat(String(p.ratedTorque)) * derating;
      const peakT = parseFloat(String(p.peakTorque || effRatedT * 2.5));
      const peakN = parseFloat(String(p.peakSpeed || 5000));

      if (metrics.rmsTorque > effRatedT) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `RMS demand torque (${metrics.rmsTorque.toFixed(2)} Nm) exceeds derated S1 continuous torque (${effRatedT.toFixed(2)} Nm).`,
          recommendation: 'Choose a higher-torque motor, increase gearbox ratio, or lengthen dwell/move times.'
        });
      }

      if (metrics.peakTorque > peakT) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Peak demand torque (${metrics.peakTorque.toFixed(2)} Nm) exceeds motor S3 peak torque (${peakT.toFixed(1)} Nm).`,
          recommendation: 'Reduce acceleration/jerk, increase gearbox reduction ratio, or select a larger motor.'
        });
      }

      if (metrics.peakSpeed > peakN) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Required motor speed (${metrics.peakSpeed.toFixed(0)} RPM) exceeds motor max speed (${peakN} RPM).`,
          recommendation: 'Lower gearbox ratio or reduce linear/rotary velocity.'
        });
      }

      // Voltage-Speed Envelope
      const busV = Number(p.nominalBusVoltage || p.busVoltage) || 540;
      const env = calculateVoltageSpeedEnvelope(
        {
          ratedTorque: parseFloat(String(p.ratedTorque)),
          peakTorque: peakT,
          ratedSpeed: parseFloat(String(p.ratedSpeed || 3000)),
          peakSpeed: peakN,
          ratedCurrent: parseFloat(String(p.ratedCurrent || 4)),
          voltageConstant: p.voltageConstant,
          windingResistance: p.windingResistance,
          windingInductance: p.windingInductance,
          torqueConstant: p.torqueConstant,
          polePairs: p.polePairs
        },
        busV,
        metrics.peakSpeed,
        metrics.peakTorque
      );
      if (!env.isVoltageCompliant) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Voltage saturation at ${metrics.peakSpeed.toFixed(0)} RPM on ${busV}V DC bus (available ${env.maxTorqueAtPeakSpeedNm} Nm < req ${metrics.peakTorque.toFixed(1)} Nm).`,
          recommendation: 'Increase DC bus supply voltage (400V 3-Ph -> 540Vdc) or select a motor with lower Ke.'
        });
      }
    }

    // 4. Drive Current Verification (continuous RMS + peak)
    if (p.motorModel && p.driveModel) {
      const driveCheck = calculateDriveCurrentVerification(
        {
          ratedTorque: parseFloat(String(p.ratedTorque || 5)),
          ratedCurrent: parseFloat(String(p.ratedCurrent || 4)),
          torqueConstant: p.torqueConstant
        },
        {
          ratedOutputCurrent: p.driveRatedCurrent,
          maxCurrent: parseFloat(String(p.driveMaxCurrent || 10)),
          pwmFrequency: p.pwmFrequency
        },
        metrics.rmsTorque,
        metrics.peakTorque,
        p.pwmFrequency,
        p.ambientTemp !== undefined ? parseFloat(String(p.ambientTemp)) : 40
      );
      if (!driveCheck.isContinuousPass) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Motor RMS current (${driveCheck.rmsCurrentA} A) exceeds PWM/temp derated drive continuous rating (${driveCheck.deratedContinuousCurrentA} A).`,
          recommendation: 'Select a higher-current inverter or lower the PWM carrier frequency.'
        });
      }
      if (!driveCheck.isPeakPass) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Motor peak current (${driveCheck.peakCurrentA} A) exceeds drive peak current (${driveCheck.driveMaxCurrentA} A).`,
          recommendation: 'Upgrade servo drive frame or reduce peak acceleration demand.'
        });
      }
    }

    // 5. Inertia Ratio Check
    if (p.motorModel && p.motorInertia) {
      const allowedRatio = parseFloat(String(p.allowableInertiaRatio || 10));
      const currentRatio = dyn.inertiaRatio;
      if (currentRatio > allowedRatio) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Inertia ratio (${currentRatio.toFixed(1)}:1) exceeds recommended limit (${allowedRatio}:1).`,
          recommendation: 'Increase gearbox reduction ratio, choose a higher-inertia motor rotor, or reduce load mass.'
        });
      }
    }

    // 6. Gearbox max input speed & torque check
    if (p.gearboxModel) {
      if (p.gearboxMaxInputSpeed && metrics.peakSpeed > parseFloat(String(p.gearboxMaxInputSpeed))) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Peak motor speed (${metrics.peakSpeed.toFixed(0)} RPM) exceeds gearbox max input speed (${p.gearboxMaxInputSpeed} RPM).`,
          recommendation: 'Choose a gearbox model rated for higher input speeds or limit profile velocity.'
        });
      }
      if (p.gearboxMaxTorque) {
        const gbEff = parseFloat(String(p.gearboxEfficiency || 97)) / 100;
        const outPeak = metrics.peakTorque * dyn.gearboxRatio * gbEff;
        if (outPeak > parseFloat(String(p.gearboxMaxTorque))) {
          issues.push({
            type: 'error',
            axisLabel: label,
            axisId: axis.id,
            message: `Gearbox output peak torque (${outPeak.toFixed(1)} Nm) exceeds gearbox T2B limit (${p.gearboxMaxTorque} Nm).`,
            recommendation: 'Upgrade to a larger gearbox frame size.'
          });
        }
      }
    }

    // 7. Inclination holding brake check
    if (Math.abs(parseFloat(String(p.inclineAngle || 0))) > 20 && dyn.gravityTorqueNm > 0.5) {
      const brakeT = p.hasBrakeOption ? parseFloat(String(p.brakeTorque || 0)) : 0;
      const brakeCheck = calculateHoldingBrakeVerification(
        dyn.gravityTorqueNm,
        brakeT,
        metrics.peakSpeed,
        dyn.totalInertiaKgM2,
        parseFloat(String(p.feedConstant || 10)),
        dyn.gearboxRatio
      );
      if (!p.hasBrakeOption || !brakeCheck.isBrakeSafe) {
        issues.push({
          type: p.hasBrakeOption ? 'warning' : 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Gravity torque ${dyn.gravityTorqueNm.toFixed(2)} Nm on ${p.inclineAngle}° incline — holding brake safety factor S = ${brakeCheck.safetyFactor} (min 2.0).`,
          recommendation: 'Equip motor with a certified failsafe holding brake (S ≥ 2.0) or add mechanical counterweight.'
        });
      }
    }
  });

  const errorCount = issues.filter((i) => i.type === 'error').length;
  const warningCount = issues.filter((i) => i.type === 'warning').length;
  const isHealthy = errorCount === 0 && warningCount === 0;

  const summaryHeading = isHealthy
    ? 'All Systems Validated & Compliant'
    : `${errorCount} Critical ${errorCount === 1 ? 'Error' : 'Errors'}, ${warningCount} Engineering ${warningCount === 1 ? 'Warning' : 'Warnings'} Detected`;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('check.title')}
      subtitle={`${axes.length} ${axes.length === 1 ? 'Axis' : 'Axes'} Checked • Dynamic, Thermal, Voltage, Drive & Safety Verification`}
      icon={<Activity size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded text-xs shadow-xs"
          >
            {t('check.close')}
          </button>
        </div>
      }
    >
      {/* Status Banner */}
      <div
        className={`p-4 border-b flex items-center justify-between ${
          isHealthy
            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
            : errorCount > 0
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
        }`}
      >
        <div className="flex items-center space-x-3">
          {isHealthy ? (
            <CheckCircle2 size={24} className="text-emerald-600 shrink-0" />
          ) : errorCount > 0 ? (
            <XCircle size={24} className="text-rose-600 shrink-0" />
          ) : (
            <AlertTriangle size={24} className="text-amber-600 shrink-0" />
          )}
          <div>
            <div className="font-bold text-sm">{summaryHeading}</div>
            <div className="text-xs opacity-85">
              {isHealthy
                ? 'All axes conform to dynamic torque/speed, DC bus voltage, thermal, drive current, and inertia constraints.'
                : 'Review each flagged item below and click Fix Axis to jump directly to the affected axis.'}
            </div>
          </div>
        </div>

        <span className="px-2.5 py-1 bg-white dark:bg-slate-800 rounded border border-slate-300 dark:border-slate-600 font-bold text-slate-800 dark:text-slate-100 shrink-0">
          {axes.length} {axes.length === 1 ? 'Axis' : 'Axes'}
        </span>
      </div>

      {/* Issues List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {issues.length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <CheckCircle2 size={40} className="mx-auto mb-2 text-emerald-500 opacity-60" />
            <p className="font-bold text-slate-700 dark:text-slate-200">No issues found!</p>
            <p className="text-xs text-slate-500">
              All electromechanical sizing checks passed without errors or warnings.
            </p>
          </div>
        ) : (
          issues.map((issue, idx) => (
            <div
              key={`${issue.axisId}-${idx}`}
              className={`p-3 rounded border text-xs flex items-start space-x-3 ${
                issue.type === 'error'
                  ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800'
                  : issue.type === 'warning'
                    ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800'
                    : 'bg-sky-50/50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800'
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {issue.type === 'error' ? (
                  <XCircle size={16} className="text-rose-600" />
                ) : issue.type === 'warning' ? (
                  <AlertTriangle size={16} className="text-amber-600" />
                ) : (
                  <Activity size={16} className="text-sky-600" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-slate-800 dark:text-slate-100">{issue.axisLabel}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      issue.type === 'error'
                        ? 'bg-rose-100 text-rose-700'
                        : issue.type === 'warning'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-sky-100 text-sky-700'
                    }`}
                  >
                    {issue.type}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-200 font-medium mb-1">{issue.message}</p>
                <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                  <strong>Recommendation:</strong> {issue.recommendation}
                </p>
              </div>
              {onSelectAxis && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectAxis(issue.axisId);
                    onClose();
                  }}
                  className="flex items-center text-[10px] font-bold text-sky-700 dark:text-sky-300 hover:text-sky-900 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-2.5 py-1 rounded shadow-xs shrink-0"
                >
                  Fix Axis <ArrowRight size={10} className="ml-1" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </ModalShell>
  );
};
