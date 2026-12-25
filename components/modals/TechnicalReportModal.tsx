import React, { useMemo } from 'react';
import { Printer, FileText, Cpu, Zap, Cog, Download } from 'lucide-react';
import { TreeNode } from '../../types';
import {
  calculateMaxStop,
  calculateEquivalentBearingLife,
  calculateVoltageSpeedEnvelope,
  calculateThermalDerating,
  calculateDriveCurrentVerification,
  calculatePwmAndCableEffects,
  calculateHoldingBrakeVerification,
  calculateTwoMassResonance,
  resolveAxisBusVoltage
} from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../utils/unitConversion';
import { downloadFile } from '../../utils/exportUtils';
import { useToast } from '../ui/Toast';
import { ModalShell } from '../ui/ModalShell';

interface TechnicalReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

const MiniMotionPlot = ({
  timeSeries
}: {
  timeSeries: Array<{ t: number; vel: number; torque: number }>;
}) => {
  if (timeSeries.length < 2) return null;
  const w = 320;
  const h = 88;
  const maxT = Math.max(0.1, timeSeries[timeSeries.length - 1].t);
  const maxAbsV = Math.max(1, ...timeSeries.map((p) => Math.abs(p.vel)));
  const maxAbsM = Math.max(0.5, ...timeSeries.map((p) => Math.abs(p.torque)));

  const velPath = timeSeries
    .map((pt, i) => {
      const x = 8 + (pt.t / maxT) * (w - 16);
      const y = h / 2 - (pt.vel / maxAbsV) * (h * 0.38);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const trqPath = timeSeries
    .map((pt, i) => {
      const x = 8 + (pt.t / maxT) * (w - 16);
      const y = h / 2 - (pt.torque / maxAbsM) * (h * 0.38);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[88px] bg-slate-50 border border-slate-200 rounded">
      <line x1="8" y1={h / 2} x2={w - 8} y2={h / 2} stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3,2" />
      <path d={velPath} fill="none" stroke="#2563eb" strokeWidth="1.5" />
      <path d={trqPath} fill="none" stroke="#7c3aed" strokeWidth="1.5" />
      <text x="10" y="12" fontSize="8" fill="#2563eb" fontWeight="bold">Vel</text>
      <text x="34" y="12" fontSize="8" fill="#7c3aed" fontWeight="bold">Torque</text>
    </svg>
  );
};

export const TechnicalReportModal: React.FC<TechnicalReportModalProps> = ({
  isOpen,
  onClose,
  data
}) => {
  const { t, lang } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const toast = useToast();
  const { camTables } = useProjectStore();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const massUnit = getDefaultUnitForSystem('mass', unitSystem);
  const inertiaUnit = getDefaultUnitForSystem('inertia', unitSystem);
  const forceUnit = getDefaultUnitForSystem('force', unitSystem);
  const fmtT = (nm: number, d = 2) => `${Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(d)} ${torqueUnit}`;
  const fmtM = (kg: number) => `${Number(toDisplay(kg, 'mass', massUnit)).toFixed(1)} ${massUnit}`;
  const fmtJ = (kgCm2: number) => `${Number(toDisplay(kgCm2, 'inertia', inertiaUnit)).toFixed(2)} ${inertiaUnit}`;
  const fmtF = (n: number) => `${Number(toDisplay(n, 'force', forceUnit)).toFixed(0)} ${forceUnit}`;

  const handleExportHtml = async () => {
    const { generateStandaloneReportHtml } = await import('../../utils/reportHtmlExport');
    const html = generateStandaloneReportHtml({ data, camTables, lang, unitSystem });
    downloadFile(html, 'Motion_Size_Technical_Report.html', 'text/html;charset=utf-8');
    toast.success(t('report.htmlExported'));
  };

  const rootNode = data[0];
  const rootParams = rootNode?.parameters || {};
  const projectTitle = rootParams.projectTitle || 'Electromechanical Sizing Technical Report';
  const author = rootParams.projectAuthor || 'Automation Engineering';
  const company = rootParams.projectCompany || 'Motion Engineering Department';
  const date = rootParams.projectDate || new Date().toISOString().split('T')[0];
  const notes = rootParams.projectNotes || '';

  const axes = useMemo(() => {
    const list: TreeNode[] = [];
    const traverse = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.type === 'axis') list.push(node);
        if (node.children) traverse(node.children);
      }
    };
    traverse(data);
    return list;
  }, [data]);

  const groups = useMemo(() => {
    const list: TreeNode[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const n of nodes) {
        if (n.type === 'group') list.push(n);
        if (n.children) walk(n.children);
      }
    };
    walk(data);
    return list;
  }, [data]);

  const axisEvaluations = useMemo(
    () => axes.map((axis) => ({ axis, evalRes: evaluateAxisMotionProfile(axis, data, camTables) })),
    [axes, data, camTables]
  );

  const bearingBadgeClass = (status: string) =>
    status === 'optimal'
      ? 'font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded'
      : status === 'acceptable'
        ? 'font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded'
        : 'font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded';

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('report.title')}
      subtitle={`${axes.length} ${lang === 'it' ? 'Assi' : 'Axes'} • ${unitSystem === 'imperial' ? 'US (Imperial)' : 'SI (Metric)'} • DIN / ISO 281 / IEC 60034`}
      icon={<FileText size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-5xl"
      printable={true}
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportHtml()}
            className="flex items-center px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 rounded text-xs font-bold text-white shadow-xs transition-colors"
          >
            <Download size={14} className="mr-1.5" /> {t('report.exportHtml')}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center px-3.5 py-1.5 bg-sky-600 hover:bg-sky-500 rounded text-xs font-bold text-white shadow-xs transition-colors"
          >
            <Printer size={14} className="mr-1.5" /> {t('report.print')}
          </button>
        </div>
      }
      bodyClassName="flex-1 overflow-y-auto p-6 sm:p-10 bg-white text-slate-900 print:p-0 print:overflow-visible"
    >
      {/* Document Header */}
      <div className="border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex justify-between items-start gap-4">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">
              {projectTitle}
            </h1>
            <p className="text-sm font-semibold text-slate-600">
              {t('report.sheetSubtitle')}
            </p>
          </div>
          <div className="text-right text-xs text-slate-600 space-y-0.5 shrink-0">
            <div>
              <strong>{t('report.docDate')}:</strong> {date}
            </div>
            <div>
              <strong>{t('report.company')}:</strong> {company}
            </div>
            <div>
              <strong>{t('report.leadEngineer')}:</strong> {author}
            </div>
          </div>
        </div>
      </div>

      {/* Project Engineering Notes */}
      {notes && (
        <div className="mb-6 p-3 bg-slate-50 border border-slate-200 rounded text-xs print-break-inside-avoid">
          <h3 className="font-bold text-slate-700 uppercase text-[10px] mb-1">
            {t('report.notesTitle')}
          </h3>
          <p className="text-slate-600 whitespace-pre-line leading-relaxed font-mono text-[11px]">
            {notes}
          </p>
        </div>
      )}

      {/* Power Groups Overview (ALL Groups) */}
      <div className="mb-6 print-break-inside-avoid space-y-2.5">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider border-b border-slate-300 pb-1 mb-3">
          {t('report.sec1Title')} ({groups.length})
        </h2>
        {(groups.length > 0 ? groups : [{ id: 'default', label: 'Power Group 1', icon: 'group', type: 'group' as const, parameters: rootParams }]).map((grp) => {
          const gp = grp.parameters || {};
          const busV = Number(gp.nominalBusVoltage) || Math.round((Number(gp.supplyVoltage) || 400) * 1.35);
          return (
            <div key={grp.id} className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 p-3 border border-slate-200 rounded text-xs">
              <div>
                <span className="text-slate-500 font-medium block text-[10px] uppercase">{lang === 'it' ? 'Gruppo' : 'Group'}</span>
                <span className="font-bold">{grp.label}</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px] uppercase">{lang === 'it' ? 'Alimentazione Rete' : 'Mains Supply'}</span>
                <span className="font-bold">
                  {gp.supplyVoltage || 400} Vac ({gp.supplyPhase || 3}-Ph)
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px] uppercase">{lang === 'it' ? 'Bus DC Nominale' : 'Nominal DC Bus'}</span>
                <span className="font-bold">{busV} Vdc</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px] uppercase">{lang === 'it' ? 'Configurazione' : 'Configuration'}</span>
                <span className="font-bold">{gp.configuration || 'Multi-Axis'}</span>
              </div>
              <div>
                <span className="text-slate-500 font-medium block text-[10px] uppercase">{t('pg.cycleTime')}</span>
                <span className="font-bold">{gp.cycleTime || 4} s</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Axis Sizing & Physical Verification Table */}
      <div className="mb-6 print-break-inside-avoid">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider border-b border-slate-300 pb-1 mb-3">
          {t('report.sec2Title')}
        </h2>
        <table className="w-full border-collapse border border-slate-300 text-xs tabular-nums">
          <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[9px]">
            <tr>
              <th className="p-2 border border-slate-300 text-left">Axis Name</th>
              <th className="p-2 border border-slate-300 text-left">Mechanism</th>
              <th className="p-2 border border-slate-300 text-center">Moving Mass</th>
              <th className="p-2 border border-slate-300 text-center">Gearbox</th>
              <th className="p-2 border border-slate-300 text-left">Motor Selected</th>
              <th className="p-2 border border-slate-300 text-center">RMS / Rated T</th>
              <th className="p-2 border border-slate-300 text-center">Peak / Max T</th>
              <th className="p-2 border border-slate-300 text-center">Inertia Ratio</th>
              <th className="p-2 border border-slate-300 text-left">Drive Selected</th>
              <th className="p-2 border border-slate-300 text-center">Compliance</th>
            </tr>
          </thead>
          <tbody>
            {axisEvaluations.map(({ axis, evalRes }) => {
              const p = axis.parameters || {};
              const parentGroup = groups.find((g) => g.children?.some((c) => c.id === axis.id));
              const dyn = evalRes.dynamics;
              const m = evalRes.metrics;
              const amb = p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40;
              const alt = Number(p.altitude || 1000);
              const derating = calculateThermalDerating(amb, alt);
              const effRatedT = Number(p.ratedTorque || 0) * derating;
              const busV = resolveAxisBusVoltage(p, parentGroup?.parameters);
              const pwmRes = calculatePwmAndCableEffects(
                Number(p.driveRatedCurrent || p.driveMaxCurrent || 10),
                Number(p.pwmFrequency) || 8,
                Number(p.cableLength) || 25,
                Number(p.cableCrossSection) || 2.5,
                busV
              );
              const envOk = !p.motorModel || calculateVoltageSpeedEnvelope(
                {
                  ratedTorque: Number(p.ratedTorque || 5),
                  peakTorque: Number(p.peakTorque || 15),
                  ratedSpeed: Number(p.ratedSpeed || 3000),
                  peakSpeed: Number(p.peakSpeed || 5000),
                  ratedCurrent: Number(p.ratedCurrent || 4),
                  voltageConstant: p.voltageConstant,
                  windingResistance: p.windingResistance,
                  windingInductance: p.windingInductance,
                  torqueConstant: p.torqueConstant,
                  polePairs: p.polePairs
                },
                busV,
                m.peakSpeed,
                m.peakTorque,
                pwmRes.cableResistanceOhm
              ).isVoltageCompliant;
              const driveOk = !p.motorModel || !p.driveModel || (() => {
                const chk = calculateDriveCurrentVerification(
                  { ratedTorque: Number(p.ratedTorque || 5), ratedCurrent: Number(p.ratedCurrent || 4), torqueConstant: p.torqueConstant },
                  { ratedOutputCurrent: p.driveRatedCurrent, maxCurrent: Number(p.driveMaxCurrent || 10), pwmFrequency: p.pwmFrequency },
                  m.rmsTorque,
                  m.peakTorque,
                  Number(p.pwmFrequency) || 8,
                  amb
                );
                return chk.isContinuousPass && chk.isPeakPass;
              })();
              const gbOk = !p.gearboxModel || (
                (!p.gearboxMaxTorque || m.peakTorque * dyn.gearboxRatio * (Number(p.gearboxEfficiency || 97) / 100) <= Number(p.gearboxMaxTorque)) &&
                (!p.gearboxNominalTorque || evalRes.gearboxEqTorqueNm <= Number(p.gearboxNominalTorque))
              );
              const isConfigured = !!p.motorModel && !!p.driveModel;
              const ratioPass = dyn.inertiaRatio <= parseFloat(String(p.allowableInertiaRatio || 10));
              const torquePass = !p.ratedTorque || (m.rmsTorque <= effRatedT && m.peakTorque <= Number(p.peakTorque || 999) && m.peakSpeed <= Number(p.peakSpeed || 99999));
              const allPassed = isConfigured && ratioPass && torquePass && envOk && driveOk && gbOk;

              return (
                <tr key={axis.id} className="border-b border-slate-200">
                  <td className="p-2 border border-slate-200 font-bold text-slate-800">{axis.label}</td>
                  <td className="p-2 border border-slate-200">
                    {p.mechanismType || 'Ball Screw'} ({p.axisUsage || 'Linear'})
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono">
                    {fmtM(dyn.totalMovingMassKg)}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono">
                    {p.gearboxModel || 'Direct'} ({dyn.gearboxRatio}:1)
                  </td>
                  <td className="p-2 border border-slate-200 font-semibold text-sky-900">
                    {p.motorModel || 'Not Configured'}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono">
                    {Number(toDisplay(m.rmsTorque, 'torque', torqueUnit)).toFixed(2)} / {p.ratedTorque ? `${fmtT(effRatedT)}` : '-'}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono">
                    {Number(toDisplay(m.peakTorque, 'torque', torqueUnit)).toFixed(1)} / {p.peakTorque ? fmtT(Number(p.peakTorque), 1) : '-'}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono font-bold">
                    {dyn.inertiaRatio.toFixed(1)} : 1
                  </td>
                  <td className="p-2 border border-slate-200 font-semibold text-slate-800">
                    {p.driveModel || 'Not Configured'}
                  </td>
                  <td className="p-2 border border-slate-200 text-center">
                    {allPassed ? (
                      <span className="text-emerald-700 font-bold">✓ PASSED</span>
                    ) : (
                      <span className="text-amber-600 font-bold">⚠ ATTENTION</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Emergency Braking Analysis */}
      <div className="mb-6 print-break-inside-avoid">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider border-b border-slate-300 pb-1 mb-3">
          {t('report.sec3StopTitle')}
        </h2>
        <table className="w-full border-collapse border border-slate-300 text-xs tabular-nums">
          <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[9px]">
            <tr>
              <th className="p-2 border border-slate-300 text-left">Axis</th>
              <th className="p-2 border border-slate-300 text-center">Profile Peak Speed</th>
              <th className="p-2 border border-slate-300 text-center">Reflected Inertia (J_total)</th>
              <th className="p-2 border border-slate-300 text-center">Decel Stop Time</th>
              <th className="p-2 border border-slate-300 text-center">Machine Stop Distance</th>
              <th className="p-2 border border-slate-300 text-center">Recommended Safety Overtravel</th>
            </tr>
          </thead>
          <tbody>
            {axisEvaluations.map(({ axis, evalRes }) => {
              const p = axis.parameters || {};
              const dyn = evalRes.dynamics;
              const isLinear = p.axisUsage === 'Linear';
              const maxSpeed = Math.max(100, Math.round(evalRes.metrics.peakSpeed || Number(p.peakSpeed || p.ratedSpeed || 3000)));
              const peakTorque = parseFloat(String(p.peakTorque || Math.max(10, evalRes.metrics.peakTorque)));
              const stop = calculateMaxStop(
                dyn.totalInertiaKgM2,
                maxSpeed,
                peakTorque,
                dyn.frictionTorqueNm,
                dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : parseFloat(String(p.feedConstant || 10)),
                dyn.gearboxRatio,
                isLinear,
                dyn.gravityTorqueNm
              );
              const lenUnit = getDefaultUnitForSystem('length', unitSystem);
              const unit = isLinear ? lenUnit : '°';
              const stopDistDisp = isLinear ? Number(toDisplay(stop.stopDistanceMm, 'length', lenUnit)) : stop.stopDistanceMm;
              const isRunaway = !Number.isFinite(stop.stopTimeSec) || !Number.isFinite(stop.stopDistanceMm);

              return (
                <tr key={axis.id} className="border-b border-slate-200">
                  <td className="p-2 border border-slate-200 font-bold">{axis.label}</td>
                  <td className="p-2 border border-slate-200 text-center font-mono">{maxSpeed} RPM</td>
                  <td className="p-2 border border-slate-200 text-center font-mono">
                    {fmtJ(dyn.totalInertiaKgCm2)}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono font-bold text-rose-700">
                    {isRunaway ? '∞ (RUNAWAY)' : `${stop.stopTimeSec} s`}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono font-bold">
                    {isRunaway ? '∞' : `${stopDistDisp.toFixed(isLinear && unitSystem === 'imperial' ? 1 : 1)} ${unit}`}
                  </td>
                  <td className="p-2 border border-slate-200 text-center font-mono font-semibold text-slate-600">
                    {isRunaway ? 'UNSAFE' : `≥ ${(stopDistDisp * 1.5).toFixed(isLinear && unitSystem === 'imperial' ? 1 : 0)} ${unit}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Detailed Certified Component Datasheets & Verification */}
      <div className="mb-6">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider border-b border-slate-300 pb-1 mb-4">
          {t('report.sec3Title')}
        </h2>

        <div className="space-y-6">
          {axisEvaluations.map(({ axis, evalRes }, idx) => {
            const p = axis.parameters || {};
            const dyn = evalRes.dynamics;
            const m = evalRes.metrics;
            const diaM = Math.max(0.01, (parseFloat(String(p.driverDiameter || p.pinionDiameter || 40))) / 1000);
            const actualMotorRadialN = (2 * m.rmsTorque) / diaM;
            const actualAxialN = Math.max(0, dyn.gravityForceN || 0) * 0.25;

            const motorBearing = calculateEquivalentBearingLife(
              20000,
              p.maxRadialForce || 750,
              p.ratedSpeed || 3000,
              Math.max(10, actualMotorRadialN),
              Math.max(10, m.rmsSpeed || 1500),
              'ball',
              actualAxialN
            );

            const gearboxRadialN = actualMotorRadialN * dyn.gearboxRatio;
            const gearboxBearing = calculateEquivalentBearingLife(
              20000,
              p.gearboxMaxRadialForce || 1650,
              Math.max(100, (p.gearboxMaxInputSpeed || 5000) / dyn.gearboxRatio),
              Math.max(20, gearboxRadialN),
              Math.max(5, evalRes.avgOutputSpeedRpm || 300),
              'ball',
              Math.max(0, dyn.gravityForceN || 0)
            );

            const parentGroup = groups.find((g) => g.children?.some((c) => c.id === axis.id));
            const busV = resolveAxisBusVoltage(p, parentGroup?.parameters);
            const pwmInfo = calculatePwmAndCableEffects(
              Number(p.driveRatedCurrent || p.driveMaxCurrent || 10),
              Number(p.pwmFrequency) || 8,
              Number(p.cableLength) || 25,
              Number(p.cableCrossSection) || 2.5,
              busV
            );
            const envCheck = p.motorModel
              ? calculateVoltageSpeedEnvelope(
                  {
                    ratedTorque: Number(p.ratedTorque || 5),
                    peakTorque: Number(p.peakTorque || 15),
                    ratedSpeed: Number(p.ratedSpeed || 3000),
                    peakSpeed: Number(p.peakSpeed || 5000),
                    ratedCurrent: Number(p.ratedCurrent || 4),
                    voltageConstant: p.voltageConstant,
                    windingResistance: p.windingResistance,
                    windingInductance: p.windingInductance,
                    torqueConstant: p.torqueConstant,
                    polePairs: p.polePairs
                  },
                  busV,
                  m.peakSpeed,
                  m.peakTorque,
                  pwmInfo.cableResistanceOhm
                )
              : null;
            const driveCheck = p.motorModel && p.driveModel
              ? calculateDriveCurrentVerification(
                  { ratedTorque: Number(p.ratedTorque || 5), ratedCurrent: Number(p.ratedCurrent || 4), torqueConstant: p.torqueConstant },
                  { ratedOutputCurrent: p.driveRatedCurrent, maxCurrent: Number(p.driveMaxCurrent || 10), pwmFrequency: p.pwmFrequency },
                  m.rmsTorque,
                  m.peakTorque,
                  Number(p.pwmFrequency) || 8,
                  p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40
                )
              : null;
            const brakeCheck = Math.abs(dyn.gravityTorqueNm) > 0.2
              ? calculateHoldingBrakeVerification(
                  Math.abs(dyn.gravityTorqueNm),
                  p.hasBrakeOption ? Number(p.brakeTorque || 0) : 0,
                  m.peakSpeed,
                  dyn.totalInertiaKgM2,
                  dyn.linearFeedPerRevMm || Number(p.feedConstant || 10),
                  dyn.gearboxRatio,
                  1500,
                  Number(p.brakeEngagementTime) || 40,
                  p.axisUsage === 'Linear'
                )
              : null;
            const resonanceInfo = p.motorModel && p.gearboxModel && dyn.motorInertiaKgCm2 > 0 && dyn.reflectedLoadInertiaKgCm2 > 0
              ? calculateTwoMassResonance(
                  dyn.motorInertiaKgCm2,
                  dyn.reflectedLoadInertiaKgCm2,
                  Number(p.gearboxTorsionalRigidity) || 6.5,
                  0.05,
                  dyn.gearboxRatio
                )
              : null;

            return (
              <div
                key={axis.id}
                className="border border-slate-300 rounded p-4 bg-slate-50/50 space-y-3 print-break-inside-avoid"
              >
                <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
                  <div className="font-bold text-sm text-slate-900 flex items-center space-x-2">
                    <span className="bg-slate-800 text-white text-[10px] px-1.5 py-0.5 rounded font-mono">
                      Axis {idx + 1}
                    </span>
                    <span>{axis.label}</span>
                  </div>
                  <div className="text-xs text-slate-500 font-mono">
                    {t('bom.mechanism')}: {p.mechanismType || 'Belt'} | {lang === 'it' ? 'Massa' : 'Moving Mass'}: {fmtM(dyn.totalMovingMassKg)} | {t('pg.cycleTime')}:{' '}
                    {evalRes.cycleTimeSec.toFixed(2)}s
                  </div>
                </div>

                {/* Motion Profile Sparkline */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center bg-white border border-slate-200 rounded p-2.5">
                  <div className="md:col-span-2">
                    <MiniMotionPlot timeSeries={evalRes.timeSeries} />
                  </div>
                  <div className="text-[11px] space-y-1 font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">{lang === 'it' ? 'Coppia RMS' : 'RMS Torque'}:</span>
                      <strong>{fmtT(m.rmsTorque)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">{lang === 'it' ? 'Coppia Picco' : 'Peak Torque'}:</span>
                      <strong>{fmtT(m.peakTorque)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 font-sans">Peak Speed:</span>
                      <strong>{m.peakSpeed.toFixed(0)} RPM</strong>
                    </div>
                    {envCheck && (
                      <div className="flex justify-between">
                        <span className="text-slate-500 font-sans">Bus Margin ({busV}V):</span>
                        <strong className={envCheck.isVoltageCompliant ? 'text-emerald-700' : 'text-rose-700'}>
                          {envCheck.isVoltageCompliant ? `+${envCheck.voltageMarginPercent}%` : 'SATURATED'}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>

                {/* Motor Datasheet Section */}
                {p.motorModel ? (
                  <div className="bg-white border border-slate-200 rounded p-3 space-y-2">
                    <div className="flex justify-between items-center">
                      <div className="font-bold text-xs text-sky-900 flex items-center">
                        <Cpu size={14} className="mr-1.5 text-sky-600" />
                        Servo Motor: {p.motorVendor} {p.motorModel}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Insulation: {p.insulationClass || 'Class F (155°C)'} | Protection:{' '}
                        {p.protectionClass || 'IP65'}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-[11px] bg-slate-50 p-2 rounded tabular-nums">
                      <div><span className="text-slate-500">Rated Power:</span> <strong className="font-mono">{p.ratedPower || '-'} kW</strong></div>
                      <div><span className="text-slate-500">Rated Torque:</span> <strong className="font-mono text-emerald-800">{p.ratedTorque ? fmtT(Number(p.ratedTorque)) : '-'}</strong></div>
                      <div><span className="text-slate-500">Peak Torque:</span> <strong className="font-mono text-amber-800">{p.peakTorque ? fmtT(Number(p.peakTorque), 1) : '-'}</strong></div>
                      <div><span className="text-slate-500">Rated Speed:</span> <strong className="font-mono">{p.ratedSpeed || '-'} RPM</strong></div>

                      <div><span className="text-slate-500">Rated Current:</span> <strong className="font-mono">{p.ratedCurrent || '-'} Arms</strong></div>
                      <div><span className="text-slate-500">Kt:</span> <strong className="font-mono">{p.torqueConstant || '-'} Nm/A</strong></div>
                      <div><span className="text-slate-500">Ke:</span> <strong className="font-mono">{p.voltageConstant || '-'} V/krpm</strong></div>
                      <div><span className="text-slate-500">Rotor Jₘ:</span> <strong className="font-mono">{p.motorInertia ? fmtJ(Number(p.motorInertia)) : '-'}</strong></div>

                      <div><span className="text-slate-500">Motor Mass:</span> <strong className="font-mono">{p.motorMass ? fmtM(Number(p.motorMass)) : '-'}</strong></div>
                      <div><span className="text-slate-500">Flange:</span> <strong className="font-mono">{p.flangeSize || '-'} mm</strong></div>
                      <div><span className="text-slate-500">Shaft:</span> <strong className="font-mono">Ø{p.shaftDiameter || '-'}×{p.shaftLength || '-'} mm</strong></div>
                      <div><span className="text-slate-500">Permissible Fr:</span> <strong className="font-mono text-sky-900">{fmtF(Number(p.maxRadialForce || 750))}</strong></div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] bg-sky-50/50 p-2 rounded border border-sky-100">
                      <span className="text-slate-700">
                        <strong>ISO 281 Motor Bearing L₁₀ₕ (Fr={actualMotorRadialN.toFixed(0)} N, Fa={actualAxialN.toFixed(0)} N):</strong>{' '}
                        {motorBearing.lifeHours.toLocaleString()} hours ({motorBearing.lifeYears} yrs @ 4,000 h/yr)
                      </span>
                      <span className={bearingBadgeClass(motorBearing.status)}>
                        {motorBearing.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 italic">
                    Servo Motor not configured for this axis.
                  </div>
                )}

                {/* Drive Datasheet Section */}
                {p.driveModel && (
                  <div className="bg-white border border-slate-200 rounded p-3 space-y-2">
                    <div className="font-bold text-xs text-slate-800 flex items-center">
                      <Zap size={14} className="mr-1.5 text-amber-600" />
                      Servo Inverter: {p.driveVendor} {p.driveModel}
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-[11px] bg-slate-50 p-2 rounded tabular-nums">
                      <div><span className="text-slate-500">Supply:</span> <strong className="font-mono">{p.driveSupplyVoltage || 400} V AC</strong></div>
                      <div><span className="text-slate-500">Peak Current:</span> <strong className="font-mono text-amber-800">{p.driveMaxCurrent || '-'} Arms</strong></div>
                      <div><span className="text-slate-500">PWM Freq:</span> <strong className="font-mono">{p.pwmFrequency || 8} kHz</strong></div>
                      <div><span className="text-slate-500">DC Capacitance:</span> <strong className="font-mono">{p.driveInternalBusCapacitance || 220} μF</strong></div>
                    </div>
                    {driveCheck && (
                      <div className="flex flex-wrap justify-between gap-2 text-[10px] bg-slate-50 p-2 rounded border border-slate-200">
                        <span><strong>I_rms:</strong> {driveCheck.rmsCurrentA} A / {driveCheck.deratedContinuousCurrentA} A ({driveCheck.continuousUtilizationPercent}%)</span>
                        <span><strong>I_peak:</strong> {driveCheck.peakCurrentA} A / {driveCheck.driveMaxCurrentA} A ({driveCheck.peakUtilizationPercent}%)</span>
                        <span><strong>DC Bus:</strong> {busV} Vdc | <strong>Cable ΔU:</strong> {pwmInfo.voltageDropPercent}%</span>
                      </div>
                    )}
                    {brakeCheck && (
                      <div className="text-[10px] bg-purple-50/60 p-2 rounded border border-purple-200 flex justify-between">
                        <span><strong>{lang === 'it' ? 'Freno Stazionamento' : 'Holding Brake'}:</strong> S = {brakeCheck.safetyFactor} (Req {fmtT(brakeCheck.holdingTorqueRequiredNm)} / Brake {fmtT(brakeCheck.brakeTorqueNominalNm)})</span>
                        <span className={brakeCheck.isBrakeSafe && brakeCheck.isThermalSafe ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                          {brakeCheck.isBrakeSafe && brakeCheck.isThermalSafe ? 'SAFE' : 'CHECK BRAKE'}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Gearbox Datasheet Section */}
                {p.gearboxModel && (
                  <div className="bg-white border border-slate-200 rounded p-3 space-y-2">
                    <div className="font-bold text-xs text-slate-800 flex items-center">
                      <Cog size={14} className="mr-1.5 text-sky-600" />
                      Precision Gearbox: {p.gearboxVendor} {p.gearboxModel}
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-[11px] bg-slate-50 p-2 rounded tabular-nums">
                      <div><span className="text-slate-500">Ratio (i):</span> <strong className="font-mono text-sky-900">{dyn.gearboxRatio}:1</strong></div>
                      <div><span className="text-slate-500">Nominal T2N:</span> <strong className="font-mono text-emerald-800">{p.gearboxNominalTorque ? fmtT(Number(p.gearboxNominalTorque), 1) : '-'}</strong></div>
                      <div><span className="text-slate-500">Max Accel T2B:</span> <strong className="font-mono text-amber-800">{p.gearboxMaxTorque ? fmtT(Number(p.gearboxMaxTorque), 1) : '-'}</strong></div>
                      <div><span className="text-slate-500">Backlash:</span> <strong className="font-mono">{p.gearboxBacklash || '-'} arcmin</strong></div>

                      <div><span className="text-slate-500">Rigidity Ct:</span> <strong className="font-mono">{p.gearboxTorsionalRigidity || '-'} Nm/arcmin</strong></div>
                      <div><span className="text-slate-500">Efficiency:</span> <strong className="font-mono">{p.gearboxEfficiency || 97}%</strong></div>
                      <div><span className="text-slate-500">Input J₁:</span> <strong className="font-mono">{p.gearboxInertia ? fmtJ(Number(p.gearboxInertia)) : '-'}</strong></div>
                      <div><span className="text-slate-500">Permissible Fr2:</span> <strong className="font-mono text-sky-900">{fmtF(Number(p.gearboxMaxRadialForce || 1650))}</strong></div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] bg-sky-50/50 p-2 rounded border border-sky-100">
                      <span className="text-slate-700">
                        <strong>Output Shaft Bearing L₁₀ₕ (Fr2={fmtF(gearboxRadialN)}):</strong>{' '}
                        {gearboxBearing.lifeHours.toLocaleString()} hours ({gearboxBearing.lifeYears} yrs @ 4,000 h/yr)
                      </span>
                      <span className={bearingBadgeClass(gearboxBearing.status)}>
                        {gearboxBearing.status.toUpperCase()}
                      </span>
                    </div>
                    {resonanceInfo && (
                      <div className="text-[10px] bg-slate-50 p-2 rounded border border-slate-200 flex justify-between">
                        <span><strong>2-Mass Torsional Resonance:</strong> f_res = {resonanceInfo.resonanceFreqHz} Hz | f_anti = {resonanceInfo.antiResonanceFreqHz} Hz</span>
                        <span className={resonanceInfo.resonanceFreqHz >= 80 ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                          {resonanceInfo.status.toUpperCase()}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Signoff / Certification Footer */}
      <div className="mt-10 pt-6 border-t-2 border-slate-300 grid grid-cols-3 gap-8 text-center text-xs text-slate-600 print-break-inside-avoid">
        <div>
          <div className="border-b border-slate-400 pb-8 mb-2" />
          <div className="font-bold">{t('report.signPrepared')}: {author || 'Lead Engineer'}</div>
        </div>
        <div>
          <div className="border-b border-slate-400 pb-8 mb-2" />
          <div className="font-bold">{t('report.signVerified')}</div>
        </div>
        <div>
          <div className="border-b border-slate-400 pb-8 mb-2" />
          <div className="font-bold">{t('report.signApproved')}</div>
        </div>
      </div>
    </ModalShell>
  );
};
