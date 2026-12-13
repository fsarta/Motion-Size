import React, { useState, useMemo } from 'react';
import { X, Activity, Waves, Sliders, ShieldCheck, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateTwoMassResonance, calculateAxisDynamics } from '../../utils/physics';

interface MechanicalResonanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const MechanicalResonanceModal: React.FC<MechanicalResonanceModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const p = selectedAxis?.parameters || {};
  const dyn = calculateAxisDynamics(p);

  const [motorInertia, setMotorInertia] = useState<number>(p.motorInertia || 2.5);
  const [loadInertia, setLoadInertia] = useState<number>(dyn.reflectedLoadInertiaKgCm2 || 7.5);
  const [stiffness, setStiffness] = useState<number>(p.gearboxTorsionalRigidity || 10.0); // Nm/arcmin
  const [damping, setDamping] = useState<number>(0.05);

  const resonance = useMemo(() => {
    return calculateTwoMassResonance(motorInertia, loadInertia, stiffness, damping);
  }, [motorInertia, loadInertia, stiffness, damping]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-blue-600 rounded text-white shadow">
              <Activity size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">2-Mass Flexibility & Mechanical Resonance Analysis</h2>
              <div className="text-[10px] text-slate-300">
                Axis: {selectedAxis?.label || 'Current Axis'} • Anti-Resonance & Drive Notch Filter Synthesis
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* Top Result Cards */}
          <div className="grid grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Inertia Ratio (J_L / J_M)</span>
              <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                {resonance.inertiaRatio} : 1
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Coupling factor</div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded">
              <span className="text-[10px] font-bold text-amber-800 uppercase block">Anti-Resonance (f_anti)</span>
              <div className="text-2xl font-mono font-bold text-amber-950 mt-1">
                {resonance.antiResonanceFreqHz} <span className="text-xs font-normal">Hz</span>
              </div>
              <div className="text-[10px] text-amber-700 mt-0.5">Load locked frequency</div>
            </div>

            <div className="p-3 bg-red-50 border border-red-200 rounded">
              <span className="text-[10px] font-bold text-red-800 uppercase block">Resonance Peak (f_res)</span>
              <div className="text-2xl font-mono font-bold text-red-950 mt-1">
                {resonance.resonanceFreqHz} <span className="text-xs font-normal">Hz</span>
              </div>
              <div className="text-[10px] text-red-700 mt-0.5">Mechanical pole oscillation</div>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded">
              <span className="text-[10px] font-bold text-emerald-800 uppercase block">Achievable Bandwidth</span>
              <div className="text-2xl font-mono font-bold text-emerald-950 mt-1">
                {resonance.recommendedBandwidthHz} <span className="text-xs font-normal">Hz</span>
              </div>
              <div className="text-[10px] text-emerald-700 mt-0.5">Velocity loop cut-off limit</div>
            </div>
          </div>

          {/* Parameters Controls */}
          <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Motor Rotor Inertia (kg·cm²)</label>
              <input
                type="number"
                step="0.1"
                value={motorInertia}
                onChange={e => setMotorInertia(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Reflected Load Inertia (kg·cm²)</label>
              <input
                type="number"
                step="0.1"
                value={loadInertia}
                onChange={e => setLoadInertia(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Torsional Rigidity (Nm/arcmin)</label>
              <input
                type="number"
                step="0.5"
                value={stiffness}
                onChange={e => setStiffness(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Damping Ratio (zeta)</label>
              <input
                type="number"
                step="0.01"
                value={damping}
                onChange={e => setDamping(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
          </div>

          {/* Bode Diagram Frequency Response */}
          <div className="bg-white border border-slate-300 rounded p-4">
            <div className="flex justify-between items-center mb-2">
              <div className="font-bold text-slate-800 text-xs flex items-center">
                <Waves size={14} className="text-blue-600 mr-1.5" />
                Mechanical Frequency Response (Bode Magnitude Plot |G(jω)|)
              </div>
              <div className="text-[10px] text-slate-500 font-mono">
                Logarithmic Frequency Scale (10 Hz - 1500 Hz)
              </div>
            </div>

            {/* Bode SVG */}
            <div className="h-44 w-full bg-slate-50 rounded border border-slate-200 relative overflow-hidden flex items-center justify-center">
              <svg className="w-full h-full p-3" viewBox="0 0 800 160" preserveAspectRatio="none">
                {/* Horizontal reference grids */}
                <line x1="0" y1="40" x2="800" y2="40" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3,3" />
                <line x1="0" y1="80" x2="800" y2="80" stroke="#cbd5e1" strokeWidth="1" />
                <line x1="0" y1="120" x2="800" y2="120" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="3,3" />

                {/* Magnitude curve */}
                <path
                  d={resonance.frequencyResponse.reduce((acc, pt, i) => {
                    const x = (i / (resonance.frequencyResponse.length - 1)) * 800;
                    // Scale dB (-40 dB to +40 dB)
                    const y = 80 - Math.min(Math.max(pt.magnitudeDb * 1.5, -60), 60);
                    return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                  }, '')}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2.5"
                />
              </svg>
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
              <span>10 Hz</span>
              <span className="text-amber-600 font-bold">Anti-Res: {resonance.antiResonanceFreqHz} Hz</span>
              <span className="text-red-600 font-bold">Res Peak: {resonance.resonanceFreqHz} Hz</span>
              <span>1500 Hz</span>
            </div>
          </div>

          {/* Drive Notch Filter Recommendation Card */}
          <div className="bg-blue-50/50 border border-blue-200 rounded p-3 flex items-start justify-between">
            <div>
              <div className="font-bold text-xs text-blue-900 flex items-center mb-1">
                <Sliders size={14} className="mr-1.5 text-blue-600" />
                Recommended Drive Notch Filter Parameterization
              </div>
              <div className="grid grid-cols-4 gap-4 text-xs mt-2">
                <div>
                  <span className="text-[10px] text-slate-500 block">Center Frequency (f_0)</span>
                  <strong className="font-mono text-slate-900">{resonance.notchFilter.centerFrequencyHz} Hz</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Filter Bandwidth (Bw)</span>
                  <strong className="font-mono text-slate-900">± {resonance.notchFilter.widthHz} Hz</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Suppression Depth</span>
                  <strong className="font-mono text-red-700">{resonance.notchFilter.attenuationDb} dB</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Quality Factor (Q)</span>
                  <strong className="font-mono text-slate-900">{resonance.notchFilter.qualityFactorQ}</strong>
                </div>
              </div>
            </div>
            <div className="text-right">
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                resonance.status === 'stiff' ? 'bg-green-100 text-green-800' :
                resonance.status === 'moderate' ? 'bg-blue-100 text-blue-800' :
                'bg-amber-100 text-amber-800'
              }`}>
                {resonance.status.toUpperCase()} RIGIDITY
              </span>
            </div>
          </div>

          {/* Expert Recommendations List */}
          <div className="bg-slate-50 border border-slate-200 rounded p-3">
            <div className="font-bold text-slate-800 text-xs mb-1.5">Engineering Tuning Guidelines</div>
            <ul className="space-y-1 text-slate-600 text-[11px]">
              {resonance.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start space-x-1.5">
                  <span className="text-blue-500 font-bold">•</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>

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
