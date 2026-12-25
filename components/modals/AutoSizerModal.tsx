import React, { useMemo, useState } from 'react';
import { Sparkles, Check, AlertTriangle, Zap, Shield, Scale, Layers } from 'lucide-react';
import { CamTable, TreeNode } from '../../types';
import { useCatalogs } from '../../utils/catalogLoader';
import {
  AutoSizerCandidate,
  AutoSizerObjective,
  autoSizeDrivetrain
} from '../../utils/drivetrainAutoSizer';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../utils/unitConversion';
import { ModalShell } from '../ui/ModalShell';

interface AutoSizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
  data: TreeNode[];
  camTables: CamTable[];
  onApplyDrivetrain: (axisId: string, candidate: AutoSizerCandidate) => void;
}

export const AutoSizerModal: React.FC<AutoSizerModalProps> = ({
  isOpen,
  onClose,
  selectedAxis,
  data,
  camTables,
  onApplyDrivetrain
}) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const massUnit = getDefaultUnitForSystem('mass', unitSystem);
  const inertiaUnit = getDefaultUnitForSystem('inertia', unitSystem);
  const fmtT = (nm: number) => `${Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(2)} ${torqueUnit}`;
  const fmtM = (kg: number) => `${Number(toDisplay(kg, 'mass', massUnit)).toFixed(1)} ${massUnit}`;
  const fmtJ = (kgCm2: number) => `${Number(toDisplay(kgCm2, 'inertia', inertiaUnit)).toFixed(2)} ${inertiaUnit}`;

  const { catalogs } = useCatalogs();

  const [objective, setObjective] = useState<AutoSizerObjective>('balanced');
  const [motorVendor, setMotorVendor] = useState('All');
  const [gearboxVendor, setGearboxVendor] = useState('All');
  const [driveVendor, setDriveVendor] = useState('All');
  const [sameVendorMotorDrive, setSameVendorMotorDrive] = useState(false);
  const [includeDirectDrive, setIncludeDirectDrive] = useState(true);
  const [maxInertiaRatio, setMaxInertiaRatio] = useState(10);
  const [minThermalHeadroomPercent, setMinThermalHeadroomPercent] = useState(15);
  const [requireHoldingBrake, setRequireHoldingBrake] = useState(
    () => Math.abs(Number(selectedAxis?.parameters?.inclineAngle || 0)) >= 30
  );

  const motorVendors = useMemo(
    () => ['All', ...Array.from(new Set(catalogs.motors.map((m) => m.vendor))).sort()],
    [catalogs.motors]
  );
  const gearboxVendors = useMemo(
    () =>
      [
        'All',
        ...Array.from(new Set(catalogs.gearboxes.filter((g) => g.vendor !== 'Direct Drive').map((g) => g.vendor))).sort()
      ],
    [catalogs.gearboxes]
  );
  const driveVendors = useMemo(
    () => ['All', ...Array.from(new Set(catalogs.drives.map((d) => d.vendor))).sort()],
    [catalogs.drives]
  );

  const result = useMemo(() => {
    if (!selectedAxis || !isOpen) return null;
    return autoSizeDrivetrain(selectedAxis, data, camTables, catalogs, {
      objective,
      motorVendor,
      gearboxVendor,
      driveVendor,
      sameVendorMotorDrive,
      includeDirectDrive,
      maxInertiaRatio,
      minThermalHeadroomPercent,
      requireHoldingBrake,
      maxResults: 12
    });
  }, [
    selectedAxis,
    isOpen,
    data,
    camTables,
    catalogs,
    objective,
    motorVendor,
    gearboxVendor,
    driveVendor,
    sameVendorMotorDrive,
    includeDirectDrive,
    maxInertiaRatio,
    minThermalHeadroomPercent,
    requireHoldingBrake
  ]);

  const objectives: Array<{ id: AutoSizerObjective; label: string; icon: React.ReactNode }> = [
    { id: 'balanced', label: t('autosizer.objBalanced'), icon: <Scale size={13} /> },
    { id: 'energy', label: t('autosizer.objEnergy'), icon: <Zap size={13} /> },
    { id: 'compact', label: t('autosizer.objCompact'), icon: <Layers size={13} /> },
    { id: 'dynamics', label: t('autosizer.objDynamics'), icon: <Shield size={13} /> }
  ];

  const utilBarColor = (pct: number) =>
    pct <= 75 ? 'bg-emerald-500' : pct <= 90 ? 'bg-amber-500' : 'bg-rose-500';

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('autosizer.title')}
      subtitle={`${selectedAxis?.label || '—'} • ${t('autosizer.subtitle')}`}
      icon={<Sparkles size={18} />}
      iconBgClass="bg-indigo-600 text-white"
      maxWidthClass="max-w-6xl"
      footer={
        <div className="flex flex-wrap justify-between items-center w-full gap-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="tabular-nums">
            {result
              ? `${t('autosizer.evaluated')}: ${result.evaluatedCombinations.toLocaleString()} • ${t('autosizer.compliant')}: ${result.compliantCombinations.toLocaleString()}`
              : ''}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      {/* Load Summary Banner */}
      {result && (
        <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded p-3 grid grid-cols-2 md:grid-cols-5 gap-3 text-xs tabular-nums">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
              {t('autosizer.loadInertia')}
            </span>
            <strong className="font-mono text-slate-900 dark:text-slate-100">
              {fmtJ(result.loadSummary.loadSideInertiaKgCm2)}
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
              {t('autosizer.loadPeakSpeed')}
            </span>
            <strong className="font-mono text-slate-900 dark:text-slate-100">
              {result.loadSummary.loadPeakSpeedRpm} rpm
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
              {t('autosizer.loadPeakTorque')}
            </span>
            <strong className="font-mono text-slate-900 dark:text-slate-100">
              {fmtT(result.loadSummary.loadPeakTorqueNm)}
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
              {t('autosizer.staticHolding')}
            </span>
            <strong className="font-mono text-slate-900 dark:text-slate-100">
              {fmtT(result.loadSummary.staticHoldingTorqueNm)}
            </strong>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">
              {t('pg.cycleTime')}
            </span>
            <strong className="font-mono text-slate-900 dark:text-slate-100">
              {result.loadSummary.cycleTimeSec} s
            </strong>
          </div>
        </div>
      )}

      {/* Filter & Objective Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-3 space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 mr-1">
            {t('autosizer.objective')}:
          </span>
          {objectives.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setObjective(o.id)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full font-bold text-[11px] border transition-colors ${
                objective === o.id
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {o.icon}
              <span>{o.label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              {t('autosizer.motorVendor')}
            </label>
            <select
              value={motorVendor}
              onChange={(e) => setMotorVendor(e.target.value)}
              className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded p-1.5 text-xs"
            >
              {motorVendors.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              {t('autosizer.gearboxVendor')}
            </label>
            <select
              value={gearboxVendor}
              onChange={(e) => setGearboxVendor(e.target.value)}
              className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded p-1.5 text-xs"
            >
              {gearboxVendors.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              {t('autosizer.driveVendor')}
            </label>
            <select
              value={driveVendor}
              onChange={(e) => setDriveVendor(e.target.value)}
              className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded p-1.5 text-xs"
            >
              {driveVendors.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              {t('autosizer.maxInertia')}
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxInertiaRatio}
              onChange={(e) => setMaxInertiaRatio(Math.max(1, Number(e.target.value) || 10))}
              className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded p-1.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 block mb-1">
              {t('autosizer.minHeadroom')} (%)
            </label>
            <input
              type="number"
              min={0}
              max={60}
              value={minThermalHeadroomPercent}
              onChange={(e) => setMinThermalHeadroomPercent(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
              className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded p-1.5 text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1 text-[11px]">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sameVendorMotorDrive}
              onChange={(e) => setSameVendorMotorDrive(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>{t('autosizer.matchVendor')}</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeDirectDrive}
              onChange={(e) => setIncludeDirectDrive(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>{t('autosizer.includeDirect')}</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={requireHoldingBrake}
              onChange={(e) => setRequireHoldingBrake(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>{t('autosizer.requireBrake')}</span>
          </label>
        </div>
      </div>

      {/* Results Table or Empty Diagnostics */}
      {!selectedAxis ? (
        <div className="p-8 text-center text-xs text-slate-500">{t('health.selectNode')}</div>
      ) : result && result.candidates.length === 0 ? (
        <div className="p-5 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded text-xs space-y-2">
          <div className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-200">
            <AlertTriangle size={16} />
            <span>{t('autosizer.noMatchTitle')}</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-amber-800 dark:text-amber-300">
            {result.diagnostics.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <th className="p-2">{t('autosizer.colScore')}</th>
                <th className="p-2">{t('tab.gearbox')}</th>
                <th className="p-2">{t('tab.motor')}</th>
                <th className="p-2">{t('tab.drive')}</th>
                <th className="p-2 text-center">S1 %</th>
                <th className="p-2 text-center">JL/JM</th>
                <th className="p-2 text-center">V Margin</th>
                <th className="p-2 text-right">10y Energy</th>
                <th className="p-2 text-right">{t('autosizer.colMass')}</th>
                <th className="p-2 text-right">{t('autosizer.colAction')}</th>
              </tr>
            </thead>
            <tbody>
              {result?.candidates.map((cand, idx) => (
                <tr
                  key={cand.id}
                  className={`border-b border-slate-100 dark:border-slate-800 hover:bg-indigo-50/40 dark:hover:bg-slate-800/60 ${
                    idx === 0 ? 'bg-emerald-50/30 dark:bg-emerald-950/15' : ''
                  }`}
                >
                  <td className="p-2 font-mono font-bold">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[11px] ${
                        cand.score >= 80
                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                          : 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300'
                      }`}
                    >
                      {cand.score}
                    </span>
                  </td>
                  <td className="p-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {cand.gearbox ? cand.gearbox.model : 'Direct 1:1'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {cand.gearbox ? `${cand.gearbox.vendor} · i=${cand.ratio}:1` : 'Zero backlash'}
                    </div>
                  </td>
                  <td className="p-2">
                    <div className="font-semibold text-sky-900 dark:text-sky-300">{cand.motor.model}</div>
                    <div className="text-[10px] text-slate-500">
                      {cand.motor.vendor} · {fmtT(cand.motor.ratedTorque)}
                    </div>
                  </td>
                  <td className="p-2">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">{cand.drive.model}</div>
                    <div className="text-[10px] text-slate-500">
                      {cand.drive.vendor} · I_rms {cand.driveContinuousUtilPercent}%
                    </div>
                  </td>
                  <td className="p-2 text-center w-24">
                    <div className="text-[10px] font-mono font-bold">{cand.thermalUtilizationPercent}%</div>
                    <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded overflow-hidden mt-0.5">
                      <div
                        className={`h-full ${utilBarColor(cand.thermalUtilizationPercent)}`}
                        style={{ width: `${Math.min(100, cand.thermalUtilizationPercent)}%` }}
                      />
                    </div>
                  </td>
                  <td className="p-2 text-center font-mono font-bold">{cand.inertiaRatio}:1</td>
                  <td className="p-2 text-center font-mono text-purple-700 dark:text-purple-400">
                    +{cand.voltageMarginPercent}%
                  </td>
                  <td className="p-2 text-right font-mono">€ {cand.tenYearEnergyCostEur.toLocaleString()}</td>
                  <td className="p-2 text-right font-mono">{fmtM(cand.totalMassKg)}</td>
                  <td className="p-2 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyDrivetrain(selectedAxis.id, cand);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] whitespace-nowrap shadow-xs"
                    >
                      <Check size={12} />
                      <span>{t('autosizer.applyBtn')}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ModalShell>
  );
};
