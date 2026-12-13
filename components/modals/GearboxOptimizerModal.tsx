import React, { useMemo } from 'react';
import { X, Sparkles, Check, Cog, ArrowRight, ShieldCheck, Gauge, Zap, DollarSign } from 'lucide-react';
import { TreeNode } from '../../types';
import { findOptimalGearboxRatios, calculateAxisDynamics, GearboxOptimizationOption } from '../../utils/physics';
import { getFullGearboxCatalog } from '../../catalogData';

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
  const p = selectedAxis?.parameters || {};
  const dyn = calculateAxisDynamics(p);
  const catalog = useMemo(() => getFullGearboxCatalog(), []);

  const optimalOptions = useMemo(() => {
    return findOptimalGearboxRatios(
      catalog,
      dyn.reflectedLoadInertiaKgCm2 || 20,
      p.motorInertia || 2.5,
      p.ratedSpeed || 2000,
      p.peakSpeed || 3000,
      parseFloat(String(p.peakTorque || 15)) * (dyn.gearboxRatio || 1)
    );
  }, [catalog, dyn, p]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-purple-600 rounded text-white shadow">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Intelligent Transmission Ratio Optimizer (i_opt Solver)</h2>
              <div className="text-[10px] text-slate-300">
                Multi-Criteria Analysis of 70 Planetary Gearboxes • Inertia Matching & Energy Minimization
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* Current Axis Setup Banner */}
          <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-[10px] text-slate-500 uppercase block font-bold">Selected Axis</span>
              <strong className="text-slate-900">{selectedAxis?.label || 'Axis_1'}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block font-bold">Current Ratio</span>
              <strong className="font-mono">{p.gearboxRatio || 1} : 1 ({p.gearboxModel || 'Direct'})</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block font-bold">Current Inertia Ratio</span>
              <strong className="font-mono text-blue-900">{dyn.inertiaRatio.toFixed(1)} : 1</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 uppercase block font-bold">Reflected Load J_L</span>
              <strong className="font-mono">{dyn.reflectedLoadInertiaKgCm2.toFixed(2)} kg·cm²</strong>
            </div>
          </div>

          {/* Ranking Cards */}
          <div className="space-y-3">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Top Ranked Transmission Solutions
            </div>

            {optimalOptions.map((opt, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-300 hover:border-purple-400 rounded-md p-4 transition-all shadow-sm flex items-center justify-between"
              >
                <div className="space-y-1.5 flex-1 pr-6">
                  <div className="flex items-center space-x-2">
                    <span className="bg-slate-800 text-white text-[10px] font-mono px-2 py-0.5 rounded font-bold">
                      #{idx + 1}
                    </span>
                    <span className="font-bold text-sm text-slate-900">
                      {opt.vendor} {opt.model} (Ratio i = {opt.ratio}:1)
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      opt.badge === 'Best Overall' ? 'bg-purple-100 text-purple-800 border border-purple-200' :
                      opt.badge === 'Most Dynamic' ? 'bg-blue-100 text-blue-800 border border-blue-200' :
                      opt.badge === 'Lowest Energy' ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' :
                      'bg-slate-100 text-slate-700'
                    }`}>
                      ★ {opt.badge.toUpperCase()}
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-3 text-xs pt-1 text-slate-600">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Inertia Ratio</span>
                      <strong className={`font-mono ${opt.inertiaRatio <= 5 ? 'text-green-700' : 'text-slate-800'}`}>
                        {opt.inertiaRatio} : 1
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Motor RMS Torque</span>
                      <strong className="font-mono text-emerald-800">{opt.requiredRmsTorqueNm} Nm</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Max Input Speed</span>
                      <strong className="font-mono">{opt.maxMotorSpeedRpm} RPM</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Gearbox Efficiency</span>
                      <strong className="font-mono text-blue-900">{opt.efficiencyPercent}%</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Torque Headroom</span>
                      <strong className="font-mono text-slate-800">+{opt.torqueMarginPercent}%</strong>
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-3 shrink-0">
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">Optimization Score</span>
                    <div className="text-xl font-mono font-black text-purple-900">
                      {opt.overallScore}<span className="text-xs font-normal">/100</span>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      onApplyGearbox(opt);
                      onClose();
                    }}
                    className="flex items-center space-x-1.5 px-3 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded font-bold text-xs shadow transition-colors"
                  >
                    <span>Apply to Axis</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-3 flex justify-between items-center text-xs text-slate-600">
          <div>
            Optimization balances reflected inertia matching (ideal 1:1 to 4:1) with minimum RMS copper losses.
          </div>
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
