import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Activity, ArrowRight } from 'lucide-react';
import { TreeNode } from '../../types';
import {
  calculateThermalDerating,
  calculateVoltageSpeedEnvelope,
  calculateDriveCurrentVerification,
  calculateHoldingBrakeVerification,
  calculatePwmAndCableEffects,
  calculateEquivalentBearingLife,
  calculateTwoMassResonance,
  simulateDynamicThermalProfile,
  calculateBallScrewFatigue,
  calculateSharedDcBusEnergy,
  resolveAxisBusVoltage,
  ScrewBearingSupport
} from '../../utils/physics';
import { evaluateAxisMotionProfile, evaluatePowerGroupBus } from '../../utils/motionSimulation';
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
  const groups: TreeNode[] = [];
  const collectGroups = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === 'group') groups.push(node);
      if (node.children) collectGroups(node.children);
    }
  };
  collectGroups(data);

  // Group-level shared DC bus braking resistor single-pulse overload check
  groups.forEach((grp) => {
    const busEval = evaluatePowerGroupBus(grp, data, camTables);
    if (busEval.evaluations.length === 0) return;
    const gp = grp.parameters || {};
    const busV = Number(gp.nominalBusVoltage) || Math.round((Number(gp.supplyVoltage) || 400) * 1.35);
    const chopperV = Math.round(busV * 1.25);
    const totalCapUf =
      busEval.axes.reduce((s, a) => s + (Number(a.parameters?.driveInternalBusCapacitance) || 1100), 0) +
      Math.max(0, Number(gp.externalBusCapacitance) || 0);
    const busSim = calculateSharedDcBusEnergy(
      busEval.evaluations.map((ev, idx) => ({
        axisName: ev.axisLabel,
        timePoints: ev.electricalPower.timePoints,
        powerWatts: ev.electricalPower.powerWatts,
        phaseOffsetSec: Number(busEval.axes[idx]?.parameters?.phaseOffsetSec || 0)
      })),
      Math.max(0.5, Number(gp.cycleTime) || busEval.cycleTimeSec || 4),
      busV,
      chopperV,
      Math.max(1, Number(gp.operatingHoursPerYear) || 4000),
      Math.max(0, Number(gp.electricityCostPerKwh) || 0.22),
      totalCapUf
    );
    if (!busSim.isPulseThermalSafe) {
      issues.push({
        type: 'warning',
        axisLabel: grp.label || 'Power Group',
        axisId: grp.id,
        message: `Braking resistor single-pulse overload (${busSim.peakPulseEnergyJoules} J > ${busSim.resistorPulseCapacityJoules} J, ${busSim.pulseThermalUtilizationPercent}%).`,
        recommendation: 'Add external DC bus capacitance or upgrade the braking resistor energy rating.'
      });
    }
  });

  axes.forEach((axis) => {
    const p = axis.parameters || {};
    const label = axis.label || 'Axis';
    const parentGroup = groups.find((g) => g.children?.some((c) => c.id === axis.id));
    const gp = parentGroup?.parameters || {};
    const busV = resolveAxisBusVoltage(p, gp);
    const ambientTemp = p.ambientTemp !== undefined ? parseFloat(String(p.ambientTemp)) : 40;
    const altitude = parseFloat(String(p.altitude || 1000));
    const pwmKhz = Number(p.pwmFrequency) || 8;
    const cableLengthM = Number(p.cableLength) || 25;
    const cableSectionMm2 = Number(p.cableCrossSection) || 2.5;
    const evalRes = evaluateAxisMotionProfile(axis, data, camTables);
    const dyn = evalRes.dynamics;
    const metrics = evalRes.metrics;
    const pwmEffects = calculatePwmAndCableEffects(
      parseFloat(String(p.driveRatedCurrent || p.driveMaxCurrent || 10)),
      pwmKhz,
      cableLengthM,
      cableSectionMm2,
      busV
    );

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
        ambientTemp,
        altitude,
        String(p.insulationClass || 'Class F (155°C)')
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

      // Voltage-Speed Envelope (resolved bus voltage + real cable resistance)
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
        metrics.peakTorque,
        pwmEffects.cableResistanceOhm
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

    // 6. Gearbox max input speed & torque checks (T2B peak + T2N nominal)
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
      if (p.gearboxNominalTorque && evalRes.gearboxEqTorqueNm > parseFloat(String(p.gearboxNominalTorque))) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Gearbox cubic-mean torque T2m (${evalRes.gearboxEqTorqueNm.toFixed(1)} Nm) exceeds nominal rating T2N (${p.gearboxNominalTorque} Nm).`,
          recommendation: 'Select a gearbox with higher T2N rating to achieve design service life.'
        });
      }
    }

    // 7. Inclination holding brake check (|angle| > 5° or significant gravity torque, both static & thermal)
    const absIncline = Math.abs(parseFloat(String(p.inclineAngle || 0)));
    if ((absIncline > 5 || Math.abs(dyn.gravityTorqueNm) > 0.5) && Math.abs(dyn.gravityTorqueNm) > 0.2) {
      const brakeT = p.hasBrakeOption ? parseFloat(String(p.brakeTorque || 0)) : 0;
      const brakeCheck = calculateHoldingBrakeVerification(
        Math.abs(dyn.gravityTorqueNm),
        brakeT,
        metrics.peakSpeed,
        dyn.totalInertiaKgM2,
        dyn.linearFeedPerRevMm || parseFloat(String(p.feedConstant || 10)),
        dyn.gearboxRatio,
        1500,
        Number(p.brakeEngagementTime) || 40,
        p.axisUsage === 'Linear'
      );
      if (!p.hasBrakeOption || !brakeCheck.isBrakeSafe || !brakeCheck.isThermalSafe) {
        issues.push({
          type: !p.hasBrakeOption || !brakeCheck.isThermalSafe ? 'error' : 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Gravity torque ${Math.abs(dyn.gravityTorqueNm).toFixed(2)} Nm on ${p.inclineAngle || 0}° incline — brake safety factor S = ${brakeCheck.safetyFactor}${!brakeCheck.isThermalSafe ? ', thermal energy exceeded' : ''}.`,
          recommendation: 'Equip motor with a certified failsafe holding brake (S ≥ 2.0) or add mechanical counterweight.'
        });
      }
    }

    // 8. Drive vs Power Group supply voltage mismatch
    if (p.driveSupplyVoltage && gp.supplyVoltage && Math.abs(Number(p.driveSupplyVoltage) - Number(gp.supplyVoltage)) > 80) {
      issues.push({
        type: 'error',
        axisLabel: label,
        axisId: axis.id,
        message: `Drive rated voltage (${p.driveSupplyVoltage} Vac) mismatches power group supply (${gp.supplyVoltage} Vac).`,
        recommendation: 'Select a servo drive matching the power group mains voltage or adjust supply configuration.'
      });
    }

    // 9. Motor & Gearbox ISO 281 Bearing Life (< 10,000 h)
    if (p.motorModel) {
      const diaM = Math.max(0.01, (parseFloat(String(p.driverDiameter || p.pinionPCD || p.pinionDiameter || 40))) / 1000);
      const radialMotorN = Math.max(10, (2 * metrics.rmsTorque) / diaM);
      const mLife = calculateEquivalentBearingLife(
        20000,
        Number(p.maxRadialForce) || 750,
        Number(p.ratedSpeed) || 3000,
        radialMotorN,
        Math.max(10, metrics.rmsSpeed || 1000),
        'ball',
        Math.max(0, Math.abs(dyn.gravityForceN)) * 0.25
      );
      if (mLife.lifeHours < 10000) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Motor bearing life L10h is critical (${mLife.lifeHours.toLocaleString()} h < 10,000 h).`,
          recommendation: 'Increase pulley/pinion diameter, reduce belt tension, or choose a larger motor frame.'
        });
      }
      if (p.gearboxModel) {
        const gLife = calculateEquivalentBearingLife(
          20000,
          Number(p.gearboxMaxRadialForce) || 1650,
          Math.max(100, (Number(p.gearboxMaxInputSpeed) || 5000) / dyn.gearboxRatio),
          radialMotorN * dyn.gearboxRatio,
          Math.max(5, evalRes.avgOutputSpeedRpm || 200),
          'ball',
          Math.max(0, Math.abs(dyn.gravityForceN))
        );
        if (gLife.lifeHours < 10000) {
          issues.push({
            type: 'warning',
            axisLabel: label,
            axisId: axis.id,
            message: `Gearbox output bearing life L10h is critical (${gLife.lifeHours.toLocaleString()} h < 10,000 h).`,
            recommendation: 'Upgrade to a gearbox with higher permissible radial force Fr2.'
          });
        }
      }
    }

    // 10. Cable voltage drop (> 3%) & PWM reflection peak (> 1100 V)
    if (p.driveModel) {
      if (!pwmEffects.isVoltageDropAcceptable) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Motor cable voltage drop (${pwmEffects.voltageDropPercent}%) exceeds IEC 60204-1 limit (3.0%).`,
          recommendation: `Increase cable cross-section above ${cableSectionMm2} mm² or shorten the ${cableLengthM} m run.`
        });
      }
      if (!pwmEffects.isPeakVoltageSafe) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `PWM reflection terminal peak (${pwmEffects.reflectionPeakVoltageV} V) exceeds insulation limit (1100 V).`,
          recommendation: pwmEffects.filterRecommendation
        });
      }
    }

    // 11. 2-Mass Torsional Resonance (< 80 Hz)
    if (p.motorModel && p.gearboxModel && dyn.motorInertiaKgCm2 > 0 && dyn.reflectedLoadInertiaKgCm2 > 0) {
      const res = calculateTwoMassResonance(
        dyn.motorInertiaKgCm2,
        dyn.reflectedLoadInertiaKgCm2,
        Number(p.gearboxTorsionalRigidity) || 6.5,
        0.05,
        dyn.gearboxRatio
      );
      if (res.resonanceFreqHz < 80) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Low 2-mass torsional resonance frequency (${res.resonanceFreqHz} Hz < 80 Hz).`,
          recommendation: 'Increase coupling/gearbox torsional stiffness, raise ratio, or enable notch filter / input shaping.'
        });
      }
    }

    // 12. 2-Body Dynamic Thermal Trip
    if (p.motorModel && p.ratedTorque && evalRes.timeSeries.length > 0) {
      const therm = simulateDynamicThermalProfile(
        parseFloat(String(p.ratedTorque)),
        parseFloat(String(p.peakTorque || Number(p.ratedTorque) * 2.5)),
        ambientTemp,
        String(p.insulationClass || 'Class F (155°C)'),
        evalRes.cycleTimeSec,
        evalRes.timeSeries.map((pt) => ({ t: pt.t, torqueNm: pt.torque })),
        4,
        Number(p.thermalTimeConstant) || undefined
      );
      if (therm.status === 'trip') {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Dynamic thermal trip: winding temperature ${therm.maxWindingTempC}°C reaches limit ${therm.windingLimitTempC}°C.`,
          recommendation: 'Select a larger motor frame, improve cooling, or increase cycle dwell time.'
        });
      }
    }

    // 13. Ball Screw Whirling, Buckling & DN checks
    if (p.mechanismType === 'Ball Screw') {
      const screwRpm = metrics.peakSpeed / Math.max(0.1, dyn.gearboxRatio);
      const screwRes = calculateBallScrewFatigue(
        Number(p.screwDiameter) || 25,
        Number(p.screwLead) || Number(p.feedConstant) || 10,
        Number(p.screwLength) || 800,
        (p.screwSupport as ScrewBearingSupport) || 'fixed-simple',
        Math.max(100, Math.abs(dyn.gravityForceN) + (Number(p.externalForce) || 0) + dyn.totalMovingMassKg * 10),
        Math.max(50, Math.abs(dyn.gravityForceN) + (Number(p.externalForce) || 0)),
        screwRpm,
        18500
      );
      if (!screwRes.isSpeedSafe || !screwRes.isBucklingSafe || !screwRes.isDnSafe) {
        issues.push({
          type: !screwRes.isBucklingSafe ? 'error' : 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Ball screw mechanical limit: ${!screwRes.isSpeedSafe ? `whirling (${screwRpm.toFixed(0)} > ${screwRes.permissibleSpeedRpm} RPM) ` : ''}${!screwRes.isBucklingSafe ? `buckling SF=${screwRes.bucklingSafetyFactor} ` : ''}${!screwRes.isDnSafe ? `DN=${screwRes.dnValue}` : ''}`.trim(),
          recommendation: 'Increase screw diameter, use fixed-fixed end bearings, or lower operating speed.'
        });
      }
    }

    // 14. Broken Master Axis or Cam Table link
    if (p.profileType === 'Master/Follower' && p.masterAxis && p.masterAxis !== 'Virtual Master') {
      const mLabel = String(p.masterAxis).includes('>') ? String(p.masterAxis).split('>')[1].trim() : String(p.masterAxis);
      if (!axes.some((a) => a.label === mLabel)) {
        issues.push({
          type: 'error',
          axisLabel: label,
          axisId: axis.id,
          message: `Broken Master/Follower link: master axis "${p.masterAxis}" not found in project.`,
          recommendation: 'Re-assign an existing master axis or switch to Virtual Master.'
        });
      }
    }
    if (p.profileType === 'Camming') {
      const camTarget = String(p.camTableName || p.camTableId || '');
      if (!camTables.some((c) => c.name === camTarget || c.id === camTarget)) {
        issues.push({
          type: 'warning',
          axisLabel: label,
          axisId: axis.id,
          message: `Cam table "${camTarget || '(none)'}" not found in project CamTables.`,
          recommendation: 'Select a valid cam table or export one from Synchronism / OPTIMUS-CAM.'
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
                ? t('check.allClear')
                : `${t('check.errors')}: ${errorCount} · ${t('check.warnings')}: ${issues.filter((i) => i.type === 'warning').length}`}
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
