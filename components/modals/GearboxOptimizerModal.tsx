import React, { useMemo } from 'react';
import { Sparkles, ArrowRight, AlertTriangle } from 'lucide-react';
import { TreeNode } from '../../types';
import { findOptimalGearboxRatios, GearboxOptimizationOption } from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useCatalogs } from '../../utils/catalogLoader';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../utils/unitConversion';
import { ModalShell } from '../ui/ModalShell';

interface GearboxOptimizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
  onApplyGearbox: (option: GearboxOptimizationOption) => void;
}

export const GearboxOptimizerModal: React.FC<GearboxOptimizerModalProps> = ({
  isOpen,
  onClose,
  selectedAxis,
  onApplyGearbox
}) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const fmtT = (nm: number, d = 2) => `${Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(d)} ${torqueUnit}`;
  const { data, camTables } = useProjectStore();
  const { catalogs } = useCatalogs();
  const p = selectedAxis?.parameters || {};
  const catalog = catalogs.gearboxes;

  const evalResult = useMemo(() => {
    if (!selectedAxis) return null;
    return evaluateAxisMotionProfile(selectedAxis, data, camTables);
  }, [selectedAxis, data, camTables]);

  const dyn = evalResult?.dynamics;

  const optimalOptions = useMemo(() => {
    if (!evalResult || !dyn) return [];
    const currentRatio = Math.max(0.1, dyn.gearboxRatio || 1);
    const loadRmsSpeedRpm = evalResult.avgOutputSpeedRpm;
    const loadPeakSpeedRpm = evalResult.metrics.peakSpeed / currentRatio;
    // Pure load-side torque excluding motor+gearbox rotor inertia acceleration
    const jMotorGb = dyn.motorAndGearboxInertiaKgM2;
    const pureLoadPeakTorqueNm = Math.max(
      0.5,
      evalResult.timeSeries.reduce((maxT, pt) => {
        const feed = dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : (p.axisUsage === 'Linear' ? 10 : 360);
        const alphaMotor = pt.acc * (p.axisUsage === 'Linear' ? (2 * Math.PI * currentRatio) / feed : (Math.PI * currentRatio) / 180);
        const loadT = Math.abs(pt.torque - jMotorGb * alphaMotor) * currentRatio;
        return Math.max(maxT, loadT);
      }, 0)
    );
    const pureLoadRmsTorqueNm = Math.max(
      0.1,
      Math.sqrt(
        evalResult.timeSeries.reduce((acc, pt) => {
          const feed = dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : (p.axisUsage === 'Linear' ? 10 : 360);
          const alphaMotor = pt.acc * (p.axisUsage === 'Linear' ? (2 * Math.PI * currentRatio) / feed : (Math.PI * currentRatio) / 180);
          const loadT = (pt.torque - jMotorGb * alphaMotor) * currentRatio;
          return acc + loadT * loadT;
        }, 0) / Math.max(1, evalResult.timeSeries.length)
      )
    );
    const loadPeakAccelRadS2 = evalResult.peakAccelRadS2;
    const motorPeakSpeedLimitRpm = parseFloat(String(p.peakSpeed || 6000));

    return findOptimalGearboxRatios(
      catalog,
      dyn.loadSideInertiaKgCm2 || 20,
      dyn.motorInertiaKgCm2 || parseFloat(String(p.motorInertia || 2.5)),
      loadRmsSpeedRpm,
      loadPeakSpeedRpm,
      pureLoadPeakTorqueNm,
      loadPeakAccelRadS2,
      motorPeakSpeedLimitRpm,
      pureLoadRmsTorqueNm
    );
  }, [catalog, evalResult, dyn, p.motorInertia, p.peakSpeed, p.axisUsage]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('iOpt.title')}
      subtitle={`Multi-Criteria Analysis across ${catalog.length} Planetary Gearboxes • Load-Side Inertia Matching & Energy Optimization`}
      icon={<Sparkles size={18} />}
      iconBgClass="bg-violet-600 text-white"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <div>
            Optimization balances reflected inertia matching (ideal 1:1 to 4:1) with minimum RMS copper losses and full peak speed compliance.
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
      {/* Current Axis Setup Banner */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase block font-bold">
            Selected Axis
          </span>
          <strong className="text-slate-900 dark:text-slate-100">{selectedAxis?.label || 'No Axis'}</strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase block font-bold">
            Current Ratio
          </span>
          <strong className="font-mono tabular-nums">
            {dyn?.gearboxRatio || 1} : 1 ({p.gearboxModel || 'Direct'})
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase block font-bold">
            Current Inertia Ratio
          </span>
          <strong className="font-mono text-sky-800 dark:text-sky-300 tabular-nums">
            {(dyn?.inertiaRatio ?? 0).toFixed(1)} : 1
          </strong>
        </div>
        <div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase block font-bold">
            Load-Side Inertia (J_L)
          </span>
          <strong className="font-mono tabular-nums">
            {(dyn?.loadSideInertiaKgCm2 ?? 0).toFixed(2)} kg·cm²
          </strong>
        </div>
      </div>

      {/* Ranking Cards */}
      <div className="space-y-3">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Top Ranked Transmission Solutions
        </div>

        {optimalOptions.length === 0 ? (
          <div className="p-8 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded text-center space-y-2">
            <AlertTriangle size={28} className="mx-auto text-amber-600" />
            <div className="font-bold text-amber-900 dark:text-amber-200 text-sm">
              No catalog gearbox satisfies all speed & torque limits for this motion profile
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300 max-w-lg mx-auto">
              The required peak output torque ({((evalResult?.metrics.peakTorque ?? 0) * (dyn?.gearboxRatio ?? 1)).toFixed(1)} Nm) or required speed exceeds the catalog gearbox envelope at the motor speed limit. Consider selecting a higher-speed motor or reducing peak acceleration.
            </p>
          </div>
        ) : (
          optimalOptions.map((opt, idx) => (
            <div
              key={`${opt.vendor}-${opt.model}-${opt.ratio}`}
              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-violet-400 rounded-md p-4 transition-all shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-slate-800 text-white text-[10px] font-mono px-2 py-0.5 rounded font-bold">
                    #{idx + 1}
                  </span>
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {opt.vendor} {opt.model} (Ratio i = {opt.ratio}:1)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      opt.badge === 'Best Overall'
                        ? 'bg-violet-100 text-violet-800 border border-violet-200'
                        : opt.badge === 'Most Dynamic'
                          ? 'bg-sky-100 text-sky-800 border border-sky-200'
                          : opt.badge === 'Lowest Energy'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    ★ {opt.badge.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-1 text-slate-600 dark:text-slate-300 tabular-nums">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Inertia Ratio</span>
                    <strong className={`font-mono ${opt.inertiaRatio <= 5 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-800 dark:text-slate-100'}`}>
                      {opt.inertiaRatio} : 1
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Motor RMS Torque</span>
                    <strong className="font-mono text-emerald-800 dark:text-emerald-400">
                      {fmtT(opt.requiredRmsTorqueNm)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Max Input Speed</span>
                    <strong className="font-mono">{opt.maxMotorSpeedRpm} RPM</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Gearbox Efficiency</span>
                    <strong className="font-mono text-sky-800 dark:text-sky-300">{opt.efficiencyPercent}%</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Torque Headroom</span>
                    <strong className="font-mono text-slate-800 dark:text-slate-100">
                      +{opt.torqueMarginPercent}%
                    </strong>
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-3 shrink-0">
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block">Optimization Score</span>
                  <div className="text-xl font-mono font-black text-violet-800 dark:text-violet-300 tabular-nums">
                    {opt.overallScore}
                    <span className="text-xs font-normal">/100</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onApplyGearbox(opt);
                    onClose();
                  }}
                  className="flex items-center space-x-1.5 px-3 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded font-bold text-xs shadow-xs transition-colors"
                >
                  <span>Apply to Axis</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </ModalShell>
  );
};
