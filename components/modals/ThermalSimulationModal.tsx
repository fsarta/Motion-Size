import React, { useState, useMemo } from 'react';
import { X, Flame, Thermometer, ShieldCheck, AlertTriangle, Play, RefreshCw, Info } from 'lucide-react';
import { TreeNode } from '../../types';
import { simulateDynamicThermalProfile } from '../../utils/physics';

interface ThermalSimulationModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const ThermalSimulationModal: React.FC<ThermalSimulationModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const p = selectedAxis?.parameters || {};
  const ratedTorque = parseFloat(String(p.ratedTorque || 7.5));
  const peakTorque = parseFloat(String(p.peakTorque || 18.0));
  const insClass = p.insulationClass || 'Class F (155°C)';

  const [ambientTemp, setAmbientTemp] = useState<number>(p.ambientTemp || 40);
  const [cycleTime, setCycleTime] = useState<number>(5.0);
  const [numCycles, setNumCycles] = useState<number>(5);

  const thermal = useMemo(() => {
    return simulateDynamicThermalProfile(
      ratedTorque,
      peakTorque,
      ambientTemp,
      insClass,
      cycleTime,
      [],
      numCycles
    );
  }, [ratedTorque, peakTorque, ambientTemp, insClass, cycleTime, numCycles]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-orange-600 rounded text-white shadow">
              <Thermometer size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Continuous Dynamic Thermal Simulation (2-Body ODE)</h2>
              <div className="text-[10px] text-slate-300">
                Motor: {p.motorVendor || ''} {p.motorModel || 'Servo Motor'} • Winding & Stator Frame Temperature Evolution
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
            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Max Winding Temp (Tw)</span>
              <div className={`text-2xl font-mono font-bold mt-1 ${thermal.maxWindingTempC < thermal.windingLimitTempC ? 'text-slate-900' : 'text-red-700'}`}>
                {thermal.maxWindingTempC} <span className="text-xs font-normal">°C</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Limit: {thermal.windingLimitTempC} °C ({insClass})
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Max Frame Temp (Tf)</span>
              <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                {thermal.maxFrameTempC} <span className="text-xs font-normal">°C</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Outer surface touch temp
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Thermal Safety Margin</span>
              <div className={`text-2xl font-mono font-bold mt-1 ${thermal.tempMarginC > 15 ? 'text-green-700' : 'text-amber-700'}`}>
                +{thermal.tempMarginC} <span className="text-xs font-normal">°C</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Headroom to insulation limit
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Drive I²t Accumulator</span>
              <div className={`text-2xl font-mono font-bold mt-1 ${thermal.maxI2tPercent < 80 ? 'text-green-700' : 'text-red-700'}`}>
                {thermal.maxI2tPercent}%
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Peak thermal duty cycle
              </div>
            </div>
          </div>

          {/* Interactive Parameters Bar */}
          <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Ambient Temperature (°C)</label>
              <input
                type="number"
                value={ambientTemp}
                onChange={e => setAmbientTemp(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Motion Cycle Time (s)</label>
              <input
                type="number"
                step="0.5"
                value={cycleTime}
                onChange={e => setCycleTime(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Number of Simulated Cycles</label>
              <input
                type="number"
                value={numCycles}
                onChange={e => setNumCycles(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
          </div>

          {/* Dynamic Temperature Profile SVG */}
          <div className="bg-white border border-slate-300 rounded p-4">
            <div className="flex justify-between items-center mb-2">
              <div className="font-bold text-slate-800 text-xs">
                Dynamic Thermal Transients across {numCycles} Consecutive Duty Cycles
              </div>
              <div className="flex items-center space-x-4 text-[10px]">
                <span className="flex items-center"><span className="w-3 h-0.5 bg-red-600 mr-1.5 inline-block"></span> Copper Winding (°C)</span>
                <span className="flex items-center"><span className="w-3 h-0.5 bg-blue-600 mr-1.5 inline-block"></span> Stator Frame (°C)</span>
                <span className="flex items-center"><span className="w-3 h-0.5 bg-red-300 mr-1.5 inline-block border-t border-dashed border-red-500"></span> Class F Limit (155°C)</span>
              </div>
            </div>

            {/* SVG Curve */}
            <div className="h-44 w-full bg-slate-50 rounded border border-slate-200 relative overflow-hidden flex items-center justify-center">
              <svg className="w-full h-full p-2" viewBox="0 0 800 160" preserveAspectRatio="none">
                {/* 155C limit line */}
                <line x1="0" y1="20" x2="800" y2="20" stroke="#f87171" strokeWidth="1" strokeDasharray="4,4" />

                {/* Stator frame curve (blue) */}
                <path
                  d={thermal.timeSeries.reduce((acc, pt, i) => {
                    const x = (i / (thermal.timeSeries.length - 1)) * 800;
                    // Scale temp: 20C at bottom (150px), 160C at top (10px)
                    const y = 150 - ((pt.frameTempC - 20) / 140) * 140;
                    return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                  }, '')}
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2"
                />

                {/* Copper winding curve (red) */}
                <path
                  d={thermal.timeSeries.reduce((acc, pt, i) => {
                    const x = (i / (thermal.timeSeries.length - 1)) * 800;
                    const y = 150 - ((pt.windingTempC - 20) / 140) * 140;
                    return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                  }, '')}
                  fill="none"
                  stroke="#dc2626"
                  strokeWidth="2.5"
                />
              </svg>
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
              <span>t = 0.0 s</span>
              <span>t = {((cycleTime * numCycles) / 2).toFixed(1)} s</span>
              <span>t = {(cycleTime * numCycles).toFixed(1)} s</span>
            </div>
          </div>

          {/* Status and explanation */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded flex items-center justify-between">
            <div className="text-slate-700 text-xs flex items-center space-x-2">
              <ShieldCheck size={16} className="text-green-600" />
              <span>{thermal.summaryMessage}</span>
            </div>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              thermal.status === 'safe' ? 'bg-green-100 text-green-800' :
              thermal.status === 'warning' ? 'bg-amber-100 text-amber-800' :
              'bg-red-100 text-red-800'
            }`}>
              {thermal.status.toUpperCase()} STATUS
            </span>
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
