import React, { useState, useMemo } from 'react';
import { X, Scissors, RotateCw, GitMerge, Play, CheckCircle2, Info, ArrowRight } from 'lucide-react';
import { TreeNode } from '../../types';
import { simulateFlyingShearProfile, simulateRotaryKnifeProfile } from '../../utils/motionSynchronism';

interface MultiAxisSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

export const MultiAxisSyncModal: React.FC<MultiAxisSyncModalProps> = ({
  isOpen,
  onClose,
  data
}) => {
  const [appType, setAppType] = useState<'flyingShear' | 'rotaryKnife'>('flyingShear');

  // Flying Shear inputs
  const [productLength, setProductLength] = useState<number>(600); // mm
  const [lineSpeed, setLineSpeed] = useState<number>(750); // mm/s
  const [cutDuration, setCutDuration] = useState<number>(0.15); // s

  // Rotary Knife inputs
  const [formatLength, setFormatLength] = useState<number>(350); // mm
  const [knifeCircumference, setKnifeCircumference] = useState<number>(400); // mm
  const [webSpeed, setWebSpeed] = useState<number>(850); // mm/s

  const shearResult = useMemo(() => {
    return simulateFlyingShearProfile(productLength, lineSpeed, 150, cutDuration);
  }, [productLength, lineSpeed, cutDuration]);

  const knifeResult = useMemo(() => {
    return simulateRotaryKnifeProfile(formatLength, knifeCircumference, webSpeed);
  }, [formatLength, knifeCircumference, webSpeed]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-purple-600 rounded text-white shadow">
              <GitMerge size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Multi-Axis Synchronism & Electronic Cam Master-Slave Suite</h2>
              <div className="text-[10px] text-slate-300">
                Flying Shear (Taglio al Volo) & Rotary Knife (Coltello Rotante) Dynamic Synchronization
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
            onClick={() => setAppType('flyingShear')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              appType === 'flyingShear'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Scissors size={13} />
            <span>Flying Shear (Taglio al Volo Carrello Mobile)</span>
          </button>

          <button
            onClick={() => setAppType('rotaryKnife')}
            className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
              appType === 'rotaryKnife'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
            }`}
          >
            <RotateCw size={13} />
            <span>Rotary Knife (Coltello Rotante a Velocità Variabile)</span>
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {appType === 'flyingShear' ? (
            <>
              {/* Flying Shear Inputs */}
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Product Cut Length (mm)</label>
                  <input
                    type="number"
                    value={productLength}
                    onChange={e => setProductLength(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Continuous Line Speed (mm/s)</label>
                  <input
                    type="number"
                    value={lineSpeed}
                    onChange={e => setLineSpeed(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Tool In-Cut Duration (s)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={cutDuration}
                    onChange={e => setCutDuration(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Cycle Period</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {shearResult.totalCycleTimeSec} <span className="text-xs font-normal">s</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {Math.round(60 / shearResult.totalCycleTimeSec)} cuts / min
                  </div>
                </div>

                <div className="p-3 bg-blue-50 border border-blue-200 rounded">
                  <span className="text-[10px] font-bold text-blue-800 uppercase block">Synchronous Cut Stroke</span>
                  <div className="text-2xl font-mono font-bold text-blue-950 mt-1">
                    {shearResult.cuttingStrokeMm} <span className="text-xs font-normal">mm</span>
                  </div>
                  <div className="text-[10px] text-blue-700 mt-0.5">Tool in material at 1:1 speed</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Carriage Stroke</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {shearResult.returnStrokeMm} <span className="text-xs font-normal">mm</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Max forward displacement</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Return Acceleration</span>
                  <div className="text-2xl font-mono font-bold text-red-700 mt-1">
                    {(shearResult.maxSlaveAccelerationMmS2 / 1000).toFixed(1)} <span className="text-xs font-normal">m/s²</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Fast return carriage jerk</div>
                </div>
              </div>

              {/* Flying Shear Electronic Cam Graph */}
              <div className="bg-white border border-slate-300 rounded p-4">
                <div className="flex justify-between items-center mb-2">
                  <div className="font-bold text-slate-800 text-xs">
                    Slave Carriage Motion vs Master Web Position
                  </div>
                  <div className="flex items-center space-x-4 text-[10px]">
                    <span className="flex items-center"><span className="w-3 h-0.5 bg-blue-600 mr-1.5 inline-block"></span> Slave Position (mm)</span>
                    <span className="flex items-center"><span className="w-3 h-0.5 bg-emerald-600 mr-1.5 inline-block"></span> Slave Velocity (mm/s)</span>
                  </div>
                </div>

                <div className="h-44 w-full bg-slate-50 rounded border border-slate-200 relative overflow-hidden flex items-center justify-center">
                  <svg className="w-full h-full p-2" viewBox="0 0 800 160" preserveAspectRatio="none">
                    <line x1="0" y1="80" x2="800" y2="80" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3,3" />

                    {/* Position curve */}
                    <path
                      d={shearResult.slaveProfile.reduce((acc, pt, i) => {
                        const x = (i / (shearResult.slaveProfile.length - 1)) * 800;
                        const y = 140 - (pt.slavePosMm / Math.max(shearResult.returnStrokeMm, 1)) * 120;
                        return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                      }, '')}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="2.5"
                    />

                    {/* Velocity curve */}
                    <path
                      d={shearResult.slaveProfile.reduce((acc, pt, i) => {
                        const x = (i / (shearResult.slaveProfile.length - 1)) * 800;
                        const y = 80 - (pt.slaveVelMmS / Math.max(shearResult.maxSlaveVelocityMmS, 1)) * 60;
                        return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                      }, '')}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="1.5"
                    />
                  </svg>
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
                  <span>Start Accel (0°)</span>
                  <span className="text-emerald-700 font-bold">Synchronous Cut Zone</span>
                  <span>Fast Return Home (360°)</span>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Rotary Knife Inputs */}
              <div className="bg-slate-50 border border-slate-200 p-3 rounded grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Sheet Format Length (mm)</label>
                  <input
                    type="number"
                    value={formatLength}
                    onChange={e => setFormatLength(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Knife Cylinder Circumference (mm)</label>
                  <input
                    type="number"
                    value={knifeCircumference}
                    onChange={e => setKnifeCircumference(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 uppercase block">Continuous Web Speed (mm/s)</label>
                  <input
                    type="number"
                    value={webSpeed}
                    onChange={e => setWebSpeed(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded p-1 text-xs font-mono"
                  />
                </div>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Format Ratio (L / C)</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {knifeResult.speedRatio} : 1
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {knifeResult.speedRatio < 1 ? 'Cut shorter than cylinder (Accel)' : 'Cut longer than cylinder (Decel)'}
                  </div>
                </div>

                <div className="p-3 bg-purple-50 border border-purple-200 rounded">
                  <span className="text-[10px] font-bold text-purple-800 uppercase block">Max Angular Speed</span>
                  <div className="text-2xl font-mono font-bold text-purple-950 mt-1">
                    {knifeResult.maxAngularVelocityRpm} <span className="text-xs font-normal">RPM</span>
                  </div>
                  <div className="text-[10px] text-purple-700 mt-0.5">Peak speed outside cut zone</div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Production Rate</span>
                  <div className="text-2xl font-mono font-bold text-emerald-800 mt-1">
                    {Math.round((webSpeed / formatLength) * 60)} <span className="text-xs font-normal">cuts/min</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Continuous rotary web cutting</div>
                </div>
              </div>

              {/* Rotary Knife Cam Curve */}
              <div className="bg-white border border-slate-300 rounded p-4">
                <div className="font-bold text-slate-800 text-xs mb-2">
                  Rotary Knife Modulated Angular Speed Curve (RPM)
                </div>
                <div className="h-44 w-full bg-slate-50 rounded border border-slate-200 relative overflow-hidden flex items-center justify-center">
                  <svg className="w-full h-full p-2" viewBox="0 0 800 160" preserveAspectRatio="none">
                    <line x1="0" y1="80" x2="800" y2="80" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3,3" />

                    <path
                      d={knifeResult.profile.reduce((acc, pt, i) => {
                        const x = (i / (knifeResult.profile.length - 1)) * 800;
                        const y = 140 - (pt.knifeSpeedRpm / Math.max(knifeResult.maxAngularVelocityRpm, 1)) * 120;
                        return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                      }, '')}
                      fill="none"
                      stroke="#7c3aed"
                      strokeWidth="2.5"
                    />
                  </svg>
                </div>
              </div>
            </>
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
