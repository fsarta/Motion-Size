import React, { useState, useMemo } from 'react';
import { X, BatteryCharging, Zap, Leaf, DollarSign, Download, ArrowRight, ShieldCheck, AlertCircle } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateSharedDcBusEnergy } from '../../utils/physics';

interface SharedDcBusModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

export const SharedDcBusModal: React.FC<SharedDcBusModalProps> = ({ isOpen, onClose, data }) => {
  const [busVoltage, setBusVoltage] = useState<number>(540);
  const [chopperVoltage, setChopperVoltage] = useState<number>(680);
  const [hoursPerYear, setHoursPerYear] = useState<number>(4000);
  const [energyRateEur, setEnergyRateEur] = useState<number>(0.22);

  // Extract axes and build power curves
  const axes: TreeNode[] = [];
  const traverse = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === 'axis') axes.push(node);
      if (node.children) traverse(node.children);
    }
  };
  traverse(data);

  const cycleTime = 5.0;

  // Synthesize realistic phase-shifted power curves for all axes
  const axisPowerCurves = useMemo(() => {
    return axes.map((axis, idx) => {
      const p = axis.parameters || {};
      const peakT = parseFloat(String(p.peakTorque || 10));
      const ratedSpeed = parseFloat(String(p.ratedSpeed || 3000));
      const peakPower = (peakT * (ratedSpeed * Math.PI / 30)) * 0.7; // ~ Watts

      const points: number[] = [];
      const numSteps = 50;
      const phaseShift = (idx * 0.35) % 1.0;

      for (let s = 0; s < numSteps; s++) {
        const phi = (s / numSteps + phaseShift) * 2 * Math.PI;
        // Motoring in first half, regenerative braking in second half
        const sinVal = Math.sin(phi);
        const powerW = sinVal > 0 ? sinVal * peakPower : sinVal * peakPower * 0.85;
        points.push(powerW);
      }

      return {
        axisName: axis.label || `Axis ${idx + 1}`,
        timePoints: Array.from({ length: numSteps }, (_, i) => (i / numSteps) * cycleTime),
        powerWatts: points
      };
    });
  }, [axes]);

  const busResult = useMemo(() => {
    return calculateSharedDcBusEnergy(
      axisPowerCurves,
      cycleTime,
      busVoltage,
      chopperVoltage,
      hoursPerYear,
      energyRateEur
    );
  }, [axisPowerCurves, cycleTime, busVoltage, chopperVoltage, hoursPerYear, energyRateEur]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-5xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-emerald-600 rounded text-white shadow">
              <BatteryCharging size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Shared DC Bus Multi-Axis Energy & Capacitor Sizer</h2>
              <div className="text-[10px] text-slate-300">
                Active Energy Sharing & Regeneration Balance for {axes.length} Axes • Green Motion Assessment
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* Top KPI Cards */}
          <div className="grid grid-cols-4 gap-3">
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-emerald-800 uppercase">Direct Energy Sharing</span>
                <Zap size={15} className="text-emerald-600" />
              </div>
              <div className="text-2xl font-mono font-bold text-emerald-950 mt-1">
                {busResult.directExchangePercent}%
              </div>
              <div className="text-[10px] text-emerald-700 mt-0.5">
                {busResult.sharedReusedEnergyKj} kJ shared per cycle
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-blue-800 uppercase">Capacitor Module Required</span>
                <BatteryCharging size={15} className="text-blue-600" />
              </div>
              <div className="text-2xl font-mono font-bold text-blue-950 mt-1">
                {busResult.requiredCapacitorModuleUf.toLocaleString()} <span className="text-xs font-normal">µF</span>
              </div>
              <div className="text-[10px] text-blue-700 mt-0.5">
                Prevents brake resistor tripping
              </div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-amber-800 uppercase">Annual Cost Savings</span>
                <DollarSign size={15} className="text-amber-600" />
              </div>
              <div className="text-2xl font-mono font-bold text-amber-950 mt-1">
                € {busResult.annualCostSavedEur.toLocaleString()}
              </div>
              <div className="text-[10px] text-amber-700 mt-0.5">
                {busResult.annualEnergySavedKwh.toLocaleString()} kWh/yr saved
              </div>
            </div>

            <div className="p-3 bg-teal-50 border border-teal-200 rounded">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-teal-800 uppercase">CO₂ Footprint Avoided</span>
                <Leaf size={15} className="text-teal-600" />
              </div>
              <div className="text-2xl font-mono font-bold text-teal-950 mt-1">
                {busResult.annualCo2AvoidedKg.toLocaleString()} <span className="text-xs font-normal">kg CO₂/yr</span>
              </div>
              <div className="text-[10px] text-teal-700 mt-0.5">
                Green Motion environmental credit
              </div>
            </div>
          </div>

          {/* Interactive Parameters Bar */}
          <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-4 items-center">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Nominal DC Bus (V)</label>
              <input
                type="number"
                value={busVoltage}
                onChange={e => setBusVoltage(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Braking Chopper Level (V)</label>
              <input
                type="number"
                value={chopperVoltage}
                onChange={e => setChopperVoltage(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Operating Hours / Year</label>
              <input
                type="number"
                value={hoursPerYear}
                onChange={e => setHoursPerYear(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Energy Tariff (€/kWh)</label>
              <input
                type="number"
                step="0.01"
                value={energyRateEur}
                onChange={e => setEnergyRateEur(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
          </div>

          {/* Aggregate Power Plot (SVG) */}
          <div className="bg-white border border-slate-300 rounded p-4">
            <div className="flex justify-between items-center mb-2">
              <div className="font-bold text-slate-800 text-xs">
                Multi-Axis Power Profile & Net DC Bus Balance
              </div>
              <div className="flex items-center space-x-4 text-[10px]">
                <span className="flex items-center"><span className="w-3 h-0.5 bg-blue-500 mr-1.5 inline-block"></span> Motoring Power (kW)</span>
                <span className="flex items-center"><span className="w-3 h-0.5 bg-amber-500 mr-1.5 inline-block"></span> Regenerative Power (kW)</span>
                <span className="flex items-center"><span className="w-3 h-1 bg-emerald-600 mr-1.5 inline-block"></span> Net Bus Draw (kW)</span>
              </div>
            </div>

            {/* SVG Chart */}
            <div className="h-44 w-full bg-slate-50 rounded border border-slate-200 relative overflow-hidden flex items-center justify-center">
              <svg className="w-full h-full p-2" viewBox="0 0 800 160" preserveAspectRatio="none">
                {/* Zero line */}
                <line x1="0" y1="80" x2="800" y2="80" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3,3" />

                {/* Motoring curve (blue) */}
                <path
                  d={busResult.timeSeries.reduce((acc, pt, i) => {
                    const x = (i / (busResult.timeSeries.length - 1)) * 800;
                    const y = 80 - (pt.motoringPowerKw * 8);
                    return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                  }, '')}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="2"
                />

                {/* Regenerative curve (amber) */}
                <path
                  d={busResult.timeSeries.reduce((acc, pt, i) => {
                    const x = (i / (busResult.timeSeries.length - 1)) * 800;
                    const y = 80 + (pt.regenerativePowerKw * 8);
                    return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                  }, '')}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2"
                />

                {/* Net Bus Power curve (emerald) */}
                <path
                  d={busResult.timeSeries.reduce((acc, pt, i) => {
                    const x = (i / (busResult.timeSeries.length - 1)) * 800;
                    const y = 80 - (pt.netBusPowerKw * 8);
                    return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                  }, '')}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="2.5"
                />
              </svg>
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
              <span>t = 0.0 s</span>
              <span>t = {(cycleTime / 2).toFixed(1)} s</span>
              <span>t = {cycleTime.toFixed(1)} s</span>
            </div>
          </div>

          {/* Axes Contribution Breakdown */}
          <div className="bg-slate-50 border border-slate-200 rounded p-3">
            <div className="font-bold text-slate-800 text-xs mb-2">Connected Servo Axes on Shared DC Bus</div>
            <div className="grid grid-cols-3 gap-2">
              {axes.map(axis => (
                <div key={axis.id} className="bg-white border border-slate-200 rounded p-2 flex justify-between items-center text-[11px]">
                  <div>
                    <div className="font-bold text-slate-800">{axis.label}</div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {axis.parameters?.motorModel || 'Servo Motor'}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">
                    DC Shared
                  </span>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-3 flex justify-between items-center">
          <div className="text-slate-600 text-xs flex items-center">
            <ShieldCheck size={16} className="text-emerald-600 mr-2" />
            {busResult.summaryMessage}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            Done
          </button>
        </div>

      </div>
    </div>
  );
};
