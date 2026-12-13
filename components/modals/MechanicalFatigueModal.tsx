import React, { useState, useMemo } from 'react';
import { X, ShieldAlert, CheckCircle2, AlertTriangle, Disc, Wrench, ShieldCheck, Ruler, Activity } from 'lucide-react';
import { TreeNode } from '../../types';
import { 
  calculateBallScrewFatigue, 
  calculateTimingBeltTension, 
  calculateRackPinionFatigue,
  ScrewBearingSupport
} from '../../utils/physics';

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
  const [activeTab, setActiveTab] = useState<'screw' | 'belt' | 'rack'>('screw');

  const p = selectedAxis?.parameters || {};

  // Ball Screw Parameters
  const [screwDia, setScrewDia] = useState<number>(p.screwDiameter || 25);
  const [screwLead, setScrewLead] = useState<number>(p.screwLead || 10);
  const [screwLength, setScrewLength] = useState<number>(p.screwLength || 800);
  const [supportType, setSupportType] = useState<ScrewBearingSupport>('fixed-simple');
  const [screwAxialMax, setScrewAxialMax] = useState<number>(2500);

  // Timing Belt Parameters
  const [beltPulleyDia, setBeltPulleyDia] = useState<number>(p.driverDiameter || 60);
  const [beltSpan, setBeltSpan] = useState<number>(450);
  const [beltWidth, setBeltWidth] = useState<number>(32);

  // Rack & Pinion Parameters
  const [rackModule, setRackModule] = useState<number>(2.0);
  const [pinionTeeth, setPinionTeeth] = useState<number>(p.pinionTeeth || 20);
  const [rackFaceWidth, setRackFaceWidth] = useState<number>(24);

  const peakTorque = parseFloat(String(p.peakTorque || 15));
  const ratedSpeed = parseFloat(String(p.ratedSpeed || 2500));

  const screwResult = useMemo(() => {
    return calculateBallScrewFatigue(
      screwDia,
      screwLead,
      screwLength,
      supportType,
      screwAxialMax,
      screwAxialMax * 0.4,
      ratedSpeed,
      18500
    );
  }, [screwDia, screwLead, screwLength, supportType, screwAxialMax, ratedSpeed]);

  const beltResult = useMemo(() => {
    return calculateTimingBeltTension(
      peakTorque,
      beltPulleyDia,
      beltSpan,
      beltWidth
    );
  }, [peakTorque, beltPulleyDia, beltSpan, beltWidth]);

  const rackResult = useMemo(() => {
    return calculateRackPinionFatigue(
      peakTorque * (p.gearboxRatio || 5),
      rackModule,
      pinionTeeth,
      rackFaceWidth
    );
  }, [peakTorque, p.gearboxRatio, rackModule, pinionTeeth, rackFaceWidth]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-amber-600 rounded text-white shadow">
              <ShieldAlert size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Mechanical Transmission Fatigue & Life Limits (ISO 3408 & ISO 6336)</h2>
              <div className="text-[10px] text-slate-300">
                Axis: {selectedAxis?.label || 'Axis_1'} • Whirling Speed, Euler Buckling, Belt Preload & Gear Teeth Safety
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="bg-slate-100 border-b border-slate-200 px-5 py-2 flex space-x-2">
          <button
            onClick={() => setActiveTab('screw')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              activeTab === 'screw'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Disc size={13} />
            <span>Ball Screw Whirling & Buckling (ISO 3408)</span>
          </button>

          <button
            onClick={() => setActiveTab('belt')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              activeTab === 'belt'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Activity size={13} />
            <span>Timing Belt Acoustic Tensioning</span>
          </button>

          <button
            onClick={() => setActiveTab('rack')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              activeTab === 'rack'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Wrench size={13} />
            <span>Rack & Pinion Fatigue (ISO 6336)</span>
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* TAB 1: BALL SCREW */}
          {activeTab === 'screw' && (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Nominal Dia (mm)</label>
                  <input
                    type="number"
                    value={screwDia}
                    onChange={e => setScrewDia(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Lead p (mm/rev)</label>
                  <input
                    type="number"
                    value={screwLead}
                    onChange={e => setScrewLead(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Unsupported Span (mm)</label>
                  <input
                    type="number"
                    value={screwLength}
                    onChange={e => setScrewLength(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Bearing End Fixity</label>
                  <select
                    value={supportType}
                    onChange={e => setSupportType(e.target.value as ScrewBearingSupport)}
                    className="w-full border border-slate-300 rounded p-1 text-xs"
                  >
                    <option value="fixed-free">Fixed - Free (fn=0.34)</option>
                    <option value="simple-simple">Simple - Simple (fn=0.97)</option>
                    <option value="fixed-simple">Fixed - Simple (fn=1.50)</option>
                    <option value="fixed-fixed">Fixed - Fixed (fn=2.19)</option>
                  </select>
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Critical Whirling Speed</span>
                  <div className={`text-2xl font-mono font-bold mt-1 ${screwResult.isSpeedSafe ? 'text-slate-900' : 'text-red-700'}`}>
                    {screwResult.criticalWhirlingSpeedRpm} <span className="text-xs font-normal">RPM</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Permissible (80%): {screwResult.permissibleSpeedRpm} RPM
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Euler Buckling Force</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {screwResult.eulerBucklingForceN.toLocaleString()} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Safety Factor: <strong className={screwResult.isBucklingSafe ? 'text-green-700' : 'text-red-700'}>{screwResult.bucklingSafetyFactor}</strong> (≥2.0)
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Nut Fatigue Life (L10h)</span>
                  <div className="text-2xl font-mono font-bold text-blue-900 mt-1">
                    {screwResult.nutFatigueLifeHours.toLocaleString()} <span className="text-xs font-normal">hours</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {(screwResult.nutFatigueLifeHours / 4000).toFixed(1)} operating years
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Root Core Diameter</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {screwResult.rootDiameterMm} <span className="text-xs font-normal">mm</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Cross-section core
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded flex items-center justify-between">
                <div className="flex items-center space-x-2 text-slate-700 text-xs">
                  {screwResult.isSpeedSafe && screwResult.isBucklingSafe ? (
                    <CheckCircle2 size={18} className="text-green-600" />
                  ) : (
                    <AlertTriangle size={18} className="text-amber-600" />
                  )}
                  <span>{screwResult.statusText}</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TIMING BELT */}
          {activeTab === 'belt' && (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Pulley Pitch Dia (mm)</label>
                  <input
                    type="number"
                    value={beltPulleyDia}
                    onChange={e => setBeltPulleyDia(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Free Span Length (mm)</label>
                  <input
                    type="number"
                    value={beltSpan}
                    onChange={e => setBeltSpan(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Belt Width (mm)</label>
                  <input
                    type="number"
                    value={beltWidth}
                    onChange={e => setBeltWidth(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Transmitted Force (Fu)</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {beltResult.tangentialForceN} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Tangential drive force</div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded">
                  <span className="text-[10px] font-bold text-amber-800 uppercase block">Mounting Preload (F0)</span>
                  <div className="text-2xl font-mono font-bold text-amber-950 mt-1">
                    {beltResult.installationPreloadN} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-amber-700 mt-0.5">Prevents tooth ratcheting</div>
                </div>

                <div className="p-3 bg-cyan-50 border border-cyan-200 rounded">
                  <span className="text-[10px] font-bold text-cyan-800 uppercase block">Acoustic Sonic Frequency</span>
                  <div className="text-2xl font-mono font-bold text-cyan-950 mt-1">
                    {beltResult.acousticFrequencyHz} <span className="text-xs font-normal">Hz</span>
                  </div>
                  <div className="text-[10px] text-cyan-700 mt-0.5">Target for acoustic meter</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Tensile Cord Headroom</span>
                  <div className="text-2xl font-mono font-bold text-green-700 mt-1">
                    +{beltResult.safetyMarginPercent}%
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Fatigue rupture margin</div>
                </div>
              </div>

              {/* Instructions banner */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 flex items-center space-x-2">
                <Activity size={16} className="text-cyan-600 shrink-0" />
                <span>{beltResult.statusText}</span>
              </div>
            </div>
          )}

          {/* TAB 3: RACK & PINION */}
          {activeTab === 'rack' && (
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Gear Module m (mm)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={rackModule}
                    onChange={e => setRackModule(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Pinion Teeth Number z</label>
                  <input
                    type="number"
                    value={pinionTeeth}
                    onChange={e => setPinionTeeth(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Rack Face Width b (mm)</label>
                  <input
                    type="number"
                    value={rackFaceWidth}
                    onChange={e => setRackFaceWidth(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Tangential Pinion Force</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {rackResult.tangentialForceN} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Pitch dia: {rackResult.pinionPitchDiameterMm} mm</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Tooth Root Bending Safety (SF)</span>
                  <div className={`text-2xl font-mono font-bold mt-1 ${rackResult.toothRootSafetySf >= 1.4 ? 'text-green-700' : 'text-red-700'}`}>
                    {rackResult.toothRootSafetySf}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">ISO 6336 threshold: ≥ 1.40</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Flank Surface Pitting Safety (SH)</span>
                  <div className={`text-2xl font-mono font-bold mt-1 ${rackResult.toothFlankPittingSafetySh >= 1.2 ? 'text-green-700' : 'text-red-700'}`}>
                    {rackResult.toothFlankPittingSafetySh}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">ISO 6336 threshold: ≥ 1.20</div>
                </div>
              </div>

              {/* Status Banner */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded flex items-center justify-between text-xs text-slate-700">
                <div className="flex items-center space-x-2">
                  {rackResult.isCompliant ? (
                    <CheckCircle2 size={18} className="text-green-600" />
                  ) : (
                    <AlertTriangle size={18} className="text-amber-600" />
                  )}
                  <span>{rackResult.statusText}</span>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-3 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
