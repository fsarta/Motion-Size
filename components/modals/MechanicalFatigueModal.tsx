import React, { useEffect, useState, useMemo } from 'react';
import { ShieldAlert, CheckCircle2, AlertTriangle, Disc, Wrench, Activity } from 'lucide-react';
import { TreeNode } from '../../types';
import {
  calculateBallScrewFatigue,
  calculateTimingBeltTension,
  calculateRackPinionFatigue,
  calculateAxisDynamics,
  ScrewBearingSupport
} from '../../utils/physics';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

interface MechanicalFatigueModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const MechanicalFatigueModal: React.FC<MechanicalFatigueModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<'screw' | 'belt' | 'rack'>('screw');

  const p = useMemo(() => selectedAxis?.parameters ?? {}, [selectedAxis?.parameters]);
  const dyn = useMemo(() => calculateAxisDynamics(p), [p]);

  // Ball Screw Parameters
  const [screwDia, setScrewDia] = useState<number>(p.screwDiameter || 25);
  const [screwLead, setScrewLead] = useState<number>(p.screwLead || p.feedConstant || 10);
  const [screwLength, setScrewLength] = useState<number>(p.screwLength || 800);
  const [supportType, setSupportType] = useState<ScrewBearingSupport>(
    (p.screwSupport as ScrewBearingSupport) || 'fixed-simple'
  );
  const [screwAxialMax, setScrewAxialMax] = useState<number>(2500);

  // Timing Belt Parameters
  const [beltPulleyDia, setBeltPulleyDia] = useState<number>(p.driverDiameter || 60);
  const [beltSpan, setBeltSpan] = useState<number>(450);
  const [beltWidth, setBeltWidth] = useState<number>(32);

  // Rack & Pinion Parameters
  const [rackModule, setRackModule] = useState<number>(Number(p.gearModule) || 2.0);
  const [pinionTeeth, setPinionTeeth] = useState<number>(p.pinionTeeth || 20);
  const [rackFaceWidth, setRackFaceWidth] = useState<number>(Number(p.rackFaceWidth) || 24);

  useEffect(() => {
    if (isOpen) {
      setScrewDia(p.screwDiameter || 25);
      setScrewLead(p.screwLead || p.feedConstant || 10);
      setScrewLength(p.screwLength || 800);
      if (p.screwSupport) setSupportType(p.screwSupport as ScrewBearingSupport);
      setBeltPulleyDia(p.driverDiameter || 60);
      setRackModule(Number(p.gearModule) || 2.0);
      setPinionTeeth(p.pinionTeeth || 20);
      setRackFaceWidth(Number(p.rackFaceWidth) || 24);
      const mech = String(p.mechanismType || '');
      if (mech.includes('Belt')) setActiveTab('belt');
      else if (mech.includes('Rack')) setActiveTab('rack');
      else setActiveTab('screw');
    }
  }, [isOpen, p.mechanismType, p.screwDiameter, p.screwLead, p.feedConstant, p.screwLength, p.screwSupport, p.driverDiameter, p.gearModule, p.pinionTeeth, p.rackFaceWidth]);

  const peakTorque = parseFloat(String(p.peakTorque || 15));
  const ratedSpeed = parseFloat(String(p.ratedSpeed || 2500));
  const gearboxRatio = Math.max(0.1, dyn.gearboxRatio || 1);
  const gbEffFraction = p.gearboxModel ? parseFloat(String(p.gearboxEfficiency || 97)) / 100 : dyn.combinedEfficiency;
  const outputPeakTorqueNm = peakTorque * gearboxRatio * gbEffFraction;
  const screwRpm = ratedSpeed / gearboxRatio;

  const screwResult = useMemo(() => {
    return calculateBallScrewFatigue(
      screwDia,
      screwLead,
      screwLength,
      supportType,
      screwAxialMax,
      screwAxialMax * 0.4,
      screwRpm,
      18500
    );
  }, [screwDia, screwLead, screwLength, supportType, screwAxialMax, screwRpm]);

  const beltResult = useMemo(() => {
    return calculateTimingBeltTension(outputPeakTorqueNm, beltPulleyDia, beltSpan, beltWidth);
  }, [outputPeakTorqueNm, beltPulleyDia, beltSpan, beltWidth]);

  const rackResult = useMemo(() => {
    return calculateRackPinionFatigue(
      outputPeakTorqueNm,
      rackModule,
      pinionTeeth,
      rackFaceWidth
    );
  }, [outputPeakTorqueNm, rackModule, pinionTeeth, rackFaceWidth]);

  const formattedBeltMargin =
    beltResult.safetyMarginPercent >= 0
      ? `+${beltResult.safetyMarginPercent}%`
      : `${beltResult.safetyMarginPercent}%`;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('fatigue.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Axis_1'} (i = ${gearboxRatio}:1) • Whirling Speed, Euler Buckling, Belt Preload & Tooth Safety`}
      icon={<ShieldAlert size={18} />}
      iconBgClass="bg-amber-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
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
      {/* Tab Selector */}
      <div className="bg-slate-100 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 px-5 py-2 flex flex-wrap gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('screw')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            activeTab === 'screw'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <Disc size={13} />
          <span>Ball Screw Whirling & Buckling (ISO 3408)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('belt')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            activeTab === 'belt'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <Activity size={13} />
          <span>Timing Belt Acoustic Tensioning</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rack')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            activeTab === 'rack'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <Wrench size={13} />
          <span>Rack & Pinion Fatigue (ISO 6336)</span>
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {activeTab === 'screw' && (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Nominal Dia (mm)
                </label>
                <input
                  type="number"
                  value={screwDia}
                  onChange={(e) => setScrewDia(Math.max(4, Number(e.target.value) || 4))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Lead p (mm/rev)
                </label>
                <input
                  type="number"
                  value={screwLead}
                  onChange={(e) => setScrewLead(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Unsupported Span (mm)
                </label>
                <input
                  type="number"
                  value={screwLength}
                  onChange={(e) => setScrewLength(Math.max(50, Number(e.target.value) || 50))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Max Axial Load (N)
                </label>
                <input
                  type="number"
                  value={screwAxialMax}
                  onChange={(e) => setScrewAxialMax(Math.max(10, Number(e.target.value) || 10))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Bearing End Fixity
                </label>
                <select
                  value={supportType}
                  onChange={(e) => setSupportType(e.target.value as ScrewBearingSupport)}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs"
                >
                  <option value="fixed-free">Fixed - Free (f=43.4)</option>
                  <option value="simple-simple">Simple - Simple (f=121.9)</option>
                  <option value="fixed-simple">Fixed - Simple (f=190.4)</option>
                  <option value="fixed-fixed">Fixed - Fixed (f=276.3)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Critical Whirling Speed
                </span>
                <div
                  className={`text-2xl font-mono font-bold mt-1 ${
                    screwResult.isSpeedSafe ? 'text-slate-900 dark:text-slate-100' : 'text-rose-700'
                  }`}
                >
                  {screwResult.criticalWhirlingSpeedRpm}{' '}
                  <span className="text-xs font-normal">RPM</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Permissible (80%): {screwResult.permissibleSpeedRpm} RPM (Screw @{' '}
                  {screwRpm.toFixed(0)} RPM)
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Euler Buckling Force
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {screwResult.eulerBucklingForceN.toLocaleString()}{' '}
                  <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Safety Factor:{' '}
                  <strong className={screwResult.isBucklingSafe ? 'text-emerald-700' : 'text-rose-700'}>
                    {screwResult.bucklingSafetyFactor}
                  </strong>{' '}
                  (≥2.0)
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Nut Fatigue Life (L₁₀ₕ)
                </span>
                <div className="text-2xl font-mono font-bold text-sky-900 dark:text-sky-300 mt-1">
                  {screwResult.nutFatigueLifeHours.toLocaleString()}{' '}
                  <span className="text-xs font-normal">hours</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {(screwResult.nutFatigueLifeHours / 4000).toFixed(1)} operating years
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Root Core Diameter
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {screwResult.rootDiameterMm} <span className="text-xs font-normal">mm</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Cross-section core</div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded flex items-center space-x-2 text-slate-700 dark:text-slate-200 text-xs">
              {screwResult.isSpeedSafe && screwResult.isBucklingSafe ? (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle size={18} className="text-amber-600 shrink-0" />
              )}
              <span>{screwResult.statusText}</span>
            </div>
          </div>
        )}

        {activeTab === 'belt' && (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Pulley Pitch Dia (mm)
                </label>
                <input
                  type="number"
                  value={beltPulleyDia}
                  onChange={(e) => setBeltPulleyDia(Math.max(10, Number(e.target.value) || 10))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Free Span Length (mm)
                </label>
                <input
                  type="number"
                  value={beltSpan}
                  onChange={(e) => setBeltSpan(Math.max(50, Number(e.target.value) || 50))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Belt Width (mm)
                </label>
                <input
                  type="number"
                  value={beltWidth}
                  onChange={(e) => setBeltWidth(Math.max(5, Number(e.target.value) || 5))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Transmitted Force (Fu)
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {beltResult.tangentialForceN} <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Output torque {outputPeakTorqueNm.toFixed(1)} Nm
                </div>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
                <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase block">
                  Mounting Preload (F₀)
                </span>
                <div className="text-2xl font-mono font-bold text-amber-950 dark:text-amber-100 mt-1">
                  {beltResult.installationPreloadN} <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                  Prevents tooth ratcheting
                </div>
              </div>

              <div className="p-3 bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800 rounded">
                <span className="text-[10px] font-bold text-cyan-800 dark:text-cyan-300 uppercase block">
                  Acoustic Sonic Frequency
                </span>
                <div className="text-2xl font-mono font-bold text-cyan-950 dark:text-cyan-100 mt-1">
                  {beltResult.acousticFrequencyHz} <span className="text-xs font-normal">Hz</span>
                </div>
                <div className="text-[10px] text-cyan-700 dark:text-cyan-400 mt-0.5">
                  Target for acoustic meter
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Tensile Cord Headroom
                </span>
                <div
                  className={`text-2xl font-mono font-bold mt-1 ${
                    beltResult.safetyMarginPercent >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {formattedBeltMargin}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Fatigue rupture margin</div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-700 dark:text-slate-200 flex items-center space-x-2">
              <Activity size={16} className="text-cyan-600 shrink-0" />
              <span>{beltResult.statusText}</span>
            </div>
          </div>
        )}

        {activeTab === 'rack' && (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Gear Module m (mm)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={rackModule}
                  onChange={(e) => setRackModule(Math.max(0.5, Number(e.target.value) || 0.5))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Pinion Teeth Number z
                </label>
                <input
                  type="number"
                  value={pinionTeeth}
                  onChange={(e) => setPinionTeeth(Math.max(8, Number(e.target.value) || 8))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Rack Face Width b (mm)
                </label>
                <input
                  type="number"
                  value={rackFaceWidth}
                  onChange={(e) => setRackFaceWidth(Math.max(5, Number(e.target.value) || 5))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Tangential Pinion Force
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {rackResult.tangentialForceN} <span className="text-xs font-normal">N</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Pitch dia: {rackResult.pinionPitchDiameterMm} mm
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Tooth Root Bending Safety (SF)
                </span>
                <div
                  className={`text-2xl font-mono font-bold mt-1 ${
                    rackResult.toothRootSafetySf >= 1.4 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {rackResult.toothRootSafetySf}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">ISO 6336 threshold: ≥ 1.40</div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Flank Surface Pitting Safety (SH)
                </span>
                <div
                  className={`text-2xl font-mono font-bold mt-1 ${
                    rackResult.toothFlankPittingSafetySh >= 1.2 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {rackResult.toothFlankPittingSafetySh}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">ISO 6336 threshold: ≥ 1.20</div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded flex items-center space-x-2 text-xs text-slate-700 dark:text-slate-200">
              {rackResult.isCompliant ? (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle size={18} className="text-amber-600 shrink-0" />
              )}
              <span>{rackResult.statusText}</span>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
