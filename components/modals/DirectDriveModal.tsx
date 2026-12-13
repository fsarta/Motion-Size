import React, { useState, useMemo } from 'react';
import { X, Cpu, Zap, ArrowRight, ShieldCheck, Gauge, Layers, Info } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateLinearMotorDynamics } from '../../utils/physics';

interface DirectDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const DirectDriveModal: React.FC<DirectDriveModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const [motorType, setMotorType] = useState<'linear' | 'torque'>('linear');

  const p = selectedAxis?.parameters || {};
  const [loadMass, setLoadMass] = useState<number>(p.loadMass || 25);
  const [maxVelocity, setMaxVelocity] = useState<number>(3.0); // m/s
  const [maxAccel, setMaxAccel] = useState<number>(25.0); // m/s² (2.5 g)
  const [frictionForce, setFrictionForce] = useState<number>(40.0); // N

  // Rotary Torque parameters
  const [tableInertia, setTableInertia] = useState<number>(1.2); // kg·m²
  const [tableRpm, setTableRpm] = useState<number>(250); // RPM
  const [rotaryAccel, setRotaryAccel] = useState<number>(150); // rad/s²

  const linearResult = useMemo(() => {
    return calculateLinearMotorDynamics(
      loadMass,
      maxVelocity,
      maxAccel,
      frictionForce
    );
  }, [loadMass, maxVelocity, maxAccel, frictionForce]);

  const torqueResult = useMemo(() => {
    const peakTorqueNm = tableInertia * rotaryAccel + 15; // + friction
    const contTorqueNm = peakTorqueNm * 0.65;
    const mechanicalPowerW = contTorqueNm * (tableRpm * (Math.PI / 30));
    return {
      continuousTorqueNm: parseFloat(contTorqueNm.toFixed(1)),
      peakTorqueNm: parseFloat(peakTorqueNm.toFixed(1)),
      mechanicalPowerKw: parseFloat((mechanicalPowerW / 1000).toFixed(2)),
      zeroBacklash: true
    };
  }, [tableInertia, rotaryAccel, tableRpm]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-blue-600 rounded text-white shadow">
              <Cpu size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Direct-Drive Mechatronics: Linear & Torque Motors</h2>
              <div className="text-[10px] text-slate-300">
                Gearless High-Dynamic Drive Sizing • Magnetic Attraction Forces & Zero-Backlash Direct Motion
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
            onClick={() => setMotorType('linear')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              motorType === 'linear'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Zap size={13} />
            <span>Synchronous Linear Motor (Ironcore / Ironless)</span>
          </button>

          <button
            onClick={() => setMotorType('torque')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              motorType === 'torque'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Gauge size={13} />
            <span>Rotary Torque Motor (Direct-Drive Table)</span>
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {motorType === 'linear' ? (
            <>
              {/* Linear Motor Inputs */}
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-4 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Moving Payload Mass (kg)</label>
                  <input
                    type="number"
                    value={loadMass}
                    onChange={e => setLoadMass(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Max Velocity (m/s)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={maxVelocity}
                    onChange={e => setMaxVelocity(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Peak Accel (m/s²)</label>
                  <input
                    type="number"
                    step="5"
                    value={maxAccel}
                    onChange={e => setMaxAccel(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Guide Friction Force (N)</label>
                  <input
                    type="number"
                    value={frictionForce}
                    onChange={e => setFrictionForce(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Continuous Thrust (Fn)</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {linearResult.continuousThrustN} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Continuous thermal limit</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Acceleration Thrust</span>
                  <div className="text-2xl font-mono font-bold text-blue-900 mt-1">
                    {linearResult.peakThrustN} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">At {(maxAccel / 9.81).toFixed(1)} g acceleration</div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded">
                  <span className="text-[10px] font-bold text-amber-800 uppercase block">Magnetic Normal Attraction</span>
                  <div className="text-2xl font-mono font-bold text-amber-950 mt-1">
                    {linearResult.magneticAttractionForceN} <span className="text-xs font-normal">N</span>
                  </div>
                  <div className="text-[10px] text-amber-700 mt-0.5">Static pull toward magnet track</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Guide Extra Load</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    +{linearResult.linearGuideExtraLoadPercent}%
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Guide block rating factor</div>
                </div>
              </div>

              {/* Architecture comparison */}
              <div className="bg-white border border-slate-200 rounded p-4 space-y-2">
                <div className="font-bold text-slate-800 text-xs">Direct-Drive Advantages vs Screw / Belt</div>
                <div className="grid grid-cols-3 gap-3 text-[11px] text-slate-600">
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
                    <strong className="text-slate-800 block mb-1">Zero Mechanical Backlash</strong>
                    Direct electromagnetic coupling eliminates torsional play, reversing backlash, and timing belt stretch.
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
                    <strong className="text-slate-800 block mb-1">Ultra-High Acceleration</strong>
                    Accelerations up to 40 m/s² (4g) without wear or pitch degradation over millions of cycles.
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded border border-slate-200">
                    <strong className="text-slate-800 block mb-1">Linear Guide Sizing Notice</strong>
                    Linear rails must be sized for combined gravity load + magnetic normal attraction ({linearResult.magneticAttractionForceN} N).
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Torque Motor Inputs */}
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Rotary Table Inertia (kg·m²)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={tableInertia}
                    onChange={e => setTableInertia(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Operating Speed (RPM)</label>
                  <input
                    type="number"
                    value={tableRpm}
                    onChange={e => setTableRpm(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Angular Acceleration (rad/s²)</label>
                  <input
                    type="number"
                    value={rotaryAccel}
                    onChange={e => setRotaryAccel(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Continuous Torque (T0)</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {torqueResult.continuousTorqueNm} <span className="text-xs font-normal">Nm</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">High pole count direct coupling</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Dynamic Torque</span>
                  <div className="text-2xl font-mono font-bold text-blue-900 mt-1">
                    {torqueResult.peakTorqueNm} <span className="text-xs font-normal">Nm</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Instantaneous index acceleration</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Mechanical Shaft Power</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {torqueResult.mechanicalPowerKw} <span className="text-xs font-normal">kW</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">At {tableRpm} RPM</div>
                </div>
              </div>
            </>
          )}

        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-3 flex justify-between items-center text-xs text-slate-600">
          <div className="flex items-center space-x-1.5">
            <ShieldCheck size={16} className="text-green-600" />
            <span>Direct-drive eliminating mechanical gearbox losses and backlash hysteresis.</span>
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
