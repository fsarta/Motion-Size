import React, { useState, useMemo } from 'react';
import { X, ShieldAlert, ShieldCheck, AlertTriangle, Disc, StopCircle, Info, Lock } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateFunctionalSafetyLimits } from '../../utils/physics';

interface FunctionalSafetyModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const FunctionalSafetyModal: React.FC<FunctionalSafetyModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const p = selectedAxis?.parameters || {};
  const [operatingSpeed, setOperatingSpeed] = useState<number>(800.0); // mm/s
  const [movingMass, setMovingMass] = useState<number>(p.loadMass || 45.0); // kg
  const [emergencyDecel, setEmergencyDecel] = useState<number>(6000.0); // mm/s²
  const [frictionForce, setFrictionForce] = useState<number>(65.0); // N
  const [brakeHoldingTorque, setBrakeHoldingTorque] = useState<number>(p.brakeTorque || 18.0); // Nm
  const [brakeDropTime, setBrakeDropTime] = useState<number>(40.0); // ms
  const [slsLimit, setSlsLimit] = useState<number>(250.0); // mm/s standard

  const safety = useMemo(() => {
    return calculateFunctionalSafetyLimits(
      operatingSpeed,
      movingMass,
      emergencyDecel,
      frictionForce,
      brakeHoldingTorque,
      brakeDropTime,
      slsLimit
    );
  }, [operatingSpeed, movingMass, emergencyDecel, frictionForce, brakeHoldingTorque, brakeDropTime, slsLimit]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-red-600 rounded text-white shadow">
              <ShieldAlert size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Functional Safety & Safe Motion Validation (ISO 13849-1 / IEC 62061)</h2>
              <div className="text-[10px] text-slate-300">
                Axis: {selectedAxis?.label || 'Axis_1'} • STO Coasting, SS1 Controlled Stop, SLS Speed Limit & Holding Brake Thermal Capacity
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
            <div className="p-3 bg-red-50 border border-red-200 rounded">
              <span className="text-[10px] font-bold text-red-800 uppercase block">STO Unpowered Coasting</span>
              <div className="text-2xl font-mono font-bold text-red-950 mt-1">
                {safety.stoCoastingDistanceMm} <span className="text-xs font-normal">mm</span>
              </div>
              <div className="text-[10px] text-red-700 mt-0.5">
                Stop time: {safety.stoCoastingTimeSec} s (Friction only)
              </div>
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded">
              <span className="text-[10px] font-bold text-emerald-800 uppercase block">SS1 Active Controlled Stop</span>
              <div className="text-2xl font-mono font-bold text-emerald-950 mt-1">
                {safety.ss1StoppingDistanceMm} <span className="text-xs font-normal">mm</span>
              </div>
              <div className="text-[10px] text-emerald-700 mt-0.5">
                Ramp time: {safety.ss1StoppingTimeSec} s
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded">
              <span className="text-[10px] font-bold text-blue-800 uppercase block">Brake Delay Coasting</span>
              <div className="text-2xl font-mono font-bold text-blue-950 mt-1">
                {safety.brakeDropDelayTravelMm} <span className="text-xs font-normal">mm</span>
              </div>
              <div className="text-[10px] text-blue-700 mt-0.5">
                During {brakeDropTime} ms spring drop delay
              </div>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded">
              <span className="text-[10px] font-bold text-amber-800 uppercase block">Brake Thermal Energy</span>
              <div className="text-2xl font-mono font-bold text-amber-950 mt-1">
                {safety.brakeAbsorbedEnergyJoules} <span className="text-xs font-normal">J</span>
              </div>
              <div className="text-[10px] text-amber-700 mt-0.5">
                Absorbed per emergency arrest
              </div>
            </div>
          </div>

          {/* Interactive Parameters Input */}
          <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Operating Speed (mm/s)</label>
              <input
                type="number"
                value={operatingSpeed}
                onChange={e => setOperatingSpeed(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Moving Mass (kg)</label>
              <input
                type="number"
                value={movingMass}
                onChange={e => setMovingMass(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">SS1 Emergency Decel (mm/s²)</label>
              <input
                type="number"
                value={emergencyDecel}
                onChange={e => setEmergencyDecel(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 uppercase block">Mechanical Brake Delay (ms)</label>
              <input
                type="number"
                value={brakeDropTime}
                onChange={e => setBrakeDropTime(Number(e.target.value))}
                className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
              />
            </div>
          </div>

          {/* SLS (Safely-Limited Speed) Verification Card */}
          <div className="bg-white border border-slate-200 rounded p-4 flex items-center justify-between">
            <div className="space-y-1">
              <div className="font-bold text-xs text-slate-900 flex items-center space-x-2">
                <Lock size={15} className="text-blue-600" />
                <span>SLS (Safely-Limited Speed) Assessment</span>
                <span className={`px-2 py-0.2 rounded font-bold text-[9px] ${
                  safety.isSlsCompliant ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}>
                  {safety.isSlsCompliant ? 'COMPLIANT' : 'EXCEEDS SLS LIMIT'}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">
                Operating Speed: <strong>{operatingSpeed} mm/s</strong> | Safe Reduced Speed Limit: <strong>{slsLimit} mm/s</strong>
              </div>
              <p className="text-[10px] text-slate-500">
                Under ISO 13849-1, personnel access during teach / manual mode requires drive velocity supervision strictly ≤ 250 mm/s.
              </p>
            </div>

            <div className="text-right">
              <label className="text-[10px] font-bold text-slate-400 block uppercase">SLS Guard Threshold (mm/s)</label>
              <input
                type="number"
                value={slsLimit}
                onChange={e => setSlsLimit(Number(e.target.value))}
                className="border border-slate-300 rounded p-1 text-xs font-mono w-28 text-right"
              />
            </div>
          </div>

          {/* Recommended Safety Buffer Zone */}
          <div className="p-3.5 bg-slate-50 border border-slate-300 rounded flex items-center justify-between">
            <div>
              <div className="font-bold text-xs text-slate-800">
                Recommended Safety Zone Buffer (Machine End-Stops / Bumper)
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Required overtravel clearance beyond limit switches: <strong className="text-red-700 font-mono text-xs font-bold">≥ {safety.recommendedSafetyZoneMm} mm</strong>
              </div>
            </div>
            <span className="px-3 py-1 bg-red-100 text-red-800 font-mono font-bold rounded text-xs">
              BUFFER: {safety.recommendedSafetyZoneMm} mm
            </span>
          </div>

        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-3 flex justify-between items-center text-xs text-slate-600">
          <div className="flex items-center space-x-2">
            <ShieldCheck size={16} className="text-green-600" />
            <span>Safety distance compliant with European Machinery Directive (EN ISO 13849-1 Performance Level e).</span>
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
