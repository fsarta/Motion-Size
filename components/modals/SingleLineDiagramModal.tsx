import React, { useState, useMemo } from 'react';
import { X, GitBranch, Cable, ShieldCheck, AlertCircle, Zap, Cpu, Cog, Layers } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateMotorCableSizing } from '../../utils/physics';

interface SingleLineDiagramModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const SingleLineDiagramModal: React.FC<SingleLineDiagramModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const p = selectedAxis?.parameters || {};
  const ratedCurrent = parseFloat(String(p.ratedCurrent || 8.5));
  const peakCurrent = parseFloat(String(p.peakCurrent || 22.0));
  const supplyVoltage = parseFloat(String(p.driveSupplyVoltage || 400));
  const pwmFreq = parseFloat(String(p.pwmFrequency || 8.0));

  const [cableLengthM, setCableLengthM] = useState<number>(15.0);
  const [ambientTempC, setAmbientTempC] = useState<number>(p.ambientTemp || 40.0);
  const [cableType, setCableType] = useState<'PUR_FLEX' | 'PVC'>('PUR_FLEX');

  const cableResult = useMemo(() => {
    return calculateMotorCableSizing(
      ratedCurrent,
      peakCurrent,
      cableLengthM,
      supplyVoltage,
      pwmFreq,
      ambientTempC,
      cableType
    );
  }, [ratedCurrent, peakCurrent, cableLengthM, supplyVoltage, pwmFreq, ambientTempC, cableType]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-5xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-cyan-600 rounded text-white shadow">
              <GitBranch size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Interactive Electrical Single-Line Diagram & Motor Cable Sizing</h2>
              <div className="text-[10px] text-slate-300">
                Axis: {selectedAxis?.label || 'Axis_1'} • IEC 60204-1 / IEC 60364-5-52 Voltage Drop & PWM High-Frequency Losses
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* Interactive Single-Line Vector Schematic (SVG) */}
          <div className="bg-slate-900 border border-slate-700 rounded-lg p-5 text-white">
            <div className="text-[10px] uppercase font-bold text-slate-400 mb-3 tracking-wider flex items-center justify-between">
              <span>Electromechanical Power Train Architecture</span>
              <span className="text-cyan-400 font-mono">400V 3-Phase AC Distribution</span>
            </div>

            <div className="flex items-center justify-between text-center relative py-2">
              {/* Stage 1: Mains Supply */}
              <div className="flex flex-col items-center w-36">
                <div className="w-12 h-12 bg-slate-800 border-2 border-slate-600 rounded flex items-center justify-center shadow">
                  <Zap size={22} className="text-amber-400" />
                </div>
                <span className="font-bold text-xs mt-2 text-slate-200">AC Mains Grid</span>
                <span className="text-[10px] text-slate-400 font-mono">{supplyVoltage} Vac (3~, 50Hz)</span>
              </div>

              {/* Connecting line */}
              <div className="h-0.5 flex-1 bg-slate-600 relative mx-1">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 text-[9px] text-slate-400 font-mono">EMC Filter</div>
              </div>

              {/* Stage 2: DC Bus & Inverter */}
              <div className="flex flex-col items-center w-40">
                <div className="w-12 h-12 bg-blue-900/60 border-2 border-blue-500 rounded flex items-center justify-center shadow">
                  <Zap size={22} className="text-blue-300" />
                </div>
                <span className="font-bold text-xs mt-2 text-blue-200">{p.driveVendor || 'Servo'} Drive</span>
                <span className="text-[10px] text-slate-400 font-mono">PWM: {pwmFreq} kHz | Bus: 540V</span>
              </div>

              {/* Connecting line with Cable Tag */}
              <div className="h-0.5 flex-1 bg-cyan-500 relative mx-1">
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-cyan-950 border border-cyan-500/50 px-2 py-0.5 rounded text-[9px] text-cyan-300 font-mono whitespace-nowrap">
                  {cableResult.recommendedSectionMm2} mm² • {cableLengthM} m (ΔU: {cableResult.voltageDropPercent}%)
                </div>
              </div>

              {/* Stage 3: Servomotor */}
              <div className="flex flex-col items-center w-36">
                <div className="w-12 h-12 bg-indigo-900/60 border-2 border-indigo-500 rounded flex items-center justify-center shadow">
                  <Cpu size={22} className="text-indigo-300" />
                </div>
                <span className="font-bold text-xs mt-2 text-indigo-200">{p.motorModel || 'Servo Motor'}</span>
                <span className="text-[10px] text-slate-400 font-mono">{ratedCurrent} Arms | {p.ratedTorque || 7.5} Nm</span>
              </div>

              {/* Connecting line */}
              <div className="h-0.5 flex-1 bg-slate-600 relative mx-1">
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 text-[9px] text-slate-400 font-mono">Coupling</div>
              </div>

              {/* Stage 4: Gearbox & Mechanical Load */}
              <div className="flex flex-col items-center w-36">
                <div className="w-12 h-12 bg-emerald-900/60 border-2 border-emerald-500 rounded flex items-center justify-center shadow">
                  <Cog size={22} className="text-emerald-300" />
                </div>
                <span className="font-bold text-xs mt-2 text-emerald-200">{p.gearboxModel || 'Gearbox'}</span>
                <span className="text-[10px] text-slate-400 font-mono">i = {p.gearboxRatio || 1}:1 • {p.mechanismType || 'Load'}</span>
              </div>
            </div>
          </div>

          {/* Cable Sizing Parameter Inputs */}
          <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Cable Route Length (m)</label>
              <input
                type="number"
                step="1"
                value={cableLengthM}
                onChange={e => setCableLengthM(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Ambient Temperature (°C)</label>
              <input
                type="number"
                value={ambientTempC}
                onChange={e => setAmbientTempC(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Cable Installation Type</label>
              <select
                value={cableType}
                onChange={e => setCableType(e.target.value as any)}
                className="w-full border border-slate-300 rounded p-1 text-xs"
              >
                <option value="PUR_FLEX">Continuous Flex Energy Chain (PUR)</option>
                <option value="PVC">Fixed Tray / Conduit (PVC)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">PWM Switching Frequency</label>
              <span className="text-xs font-mono font-bold text-slate-800 p-1 block">
                {pwmFreq} kHz
              </span>
            </div>
          </div>

          {/* Cable Sizing Engineering Results */}
          <div className="grid grid-cols-4 gap-3">
            <div className="p-3 bg-cyan-50 border border-cyan-200 rounded">
              <span className="text-[10px] font-bold text-cyan-800 uppercase block">Recommended Conductor</span>
              <div className="text-2xl font-mono font-bold text-cyan-950 mt-1">
                {cableResult.recommendedSectionMm2} <span className="text-xs font-normal">mm²</span>
              </div>
              <div className="text-[10px] text-cyan-700 mt-0.5">
                4-core shielded copper servo cable
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Voltage Drop (ΔU)</span>
              <div className={`text-2xl font-mono font-bold mt-1 ${cableResult.isCompliant ? 'text-green-700' : 'text-red-700'}`}>
                {cableResult.voltageDropPercent}% <span className="text-xs font-normal">({cableResult.voltageDropV} V)</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                IEC 60204-1 limit: ≤ 3.0%
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">PWM Capacitive Charging</span>
              <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                {cableResult.capacitiveLeakageCurrentA} <span className="text-xs font-normal">Arms</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                High-frequency cable capacitance
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Copper Heat Losses</span>
              <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                {cableResult.copperHeatLossWatts} <span className="text-xs font-normal">W</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Conductor thermal dissipation
              </div>
            </div>
          </div>

          {/* Compliance Status */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded flex items-center justify-between">
            <div className="text-slate-700 text-xs flex items-center space-x-2">
              {cableResult.isCompliant ? (
                <ShieldCheck size={18} className="text-green-600 shrink-0" />
              ) : (
                <AlertCircle size={18} className="text-red-600 shrink-0" />
              )}
              <span>{cableResult.statusText} Resistance: {cableResult.conductorResistanceOhm} Ω.</span>
            </div>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              cableResult.isCompliant ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
            }`}>
              {cableResult.isCompliant ? 'IEC COMPLIANT' : 'EXCEEDS LIMIT'}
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
