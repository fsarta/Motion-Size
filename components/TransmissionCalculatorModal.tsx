
import React, { useState } from 'react';
import { Calculator, ChevronLeft, ChevronRight } from 'lucide-react';
import { UnitInput, InputGroup, Select } from './Common';
import { InertiaCalculatorModal } from './InertiaCalculatorModal';
import { ModalShell } from './ui/ModalShell';

interface TransmissionComponent {
  id: number;
  type: 'Shaft' | 'Coupling' | 'Gear box' | 'Pulley' | 'Chain';
  name: string;
  motorSideRatio: number;
  loadSideRatio: number;
  inertia: number; // kg cm^2
  torque: number; // Nm
  efficiency: number; // 0-1 factor
}

interface TransmissionCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept: (inertia: string, ratio: string, efficiency: string, torque: string) => void;
  title: string;
}

const COMPONENT_TYPES = ['Shaft', 'Coupling', 'Gear box', 'Pulley', 'Chain'];

export const TransmissionCalculatorModal: React.FC<TransmissionCalculatorModalProps> = ({ 
  isOpen, 
  onClose, 
  onAccept,
  title
}) => {
  const [components, setComponents] = useState<TransmissionComponent[]>([
    { id: 1, type: 'Gear box', name: 'Main Gearbox', motorSideRatio: 5, loadSideRatio: 1, inertia: 77.067, torque: 8.07, efficiency: 0.94 }
  ]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isInertiaCalcOpen, setIsInertiaCalcOpen] = useState(false);
  const [showRatioHelper, setShowRatioHelper] = useState(false);
  const [driverInput, setDriverInput] = useState(20);
  const [drivenInput, setDrivenInput] = useState(60);

  const currentComp = components[currentIndex];

  const updateCurrent = (field: keyof TransmissionComponent, value: string | number) => {
    setComponents(prev => prev.map((c, i) => i === currentIndex ? { ...c, [field]: value } : c));
  };

  const addComponent = () => {
    const newId = components.reduce((m, c) => Math.max(m, c.id), 0) + 1;
    setComponents([...components, { id: newId, type: 'Shaft', name: `Stage ${newId}`, motorSideRatio: 1, loadSideRatio: 1, inertia: 0, torque: 0, efficiency: 1 }]);
    setCurrentIndex(components.length);
  };

  const removeComponent = () => {
    if (components.length <= 1) return;
    const newComponents = components.filter((_, i) => i !== currentIndex);
    setComponents(newComponents);
    setCurrentIndex(Math.max(0, currentIndex - 1));
  };

  // Results Calculation
  // Standard sizing software reflects components starting from the motor towards the load.
  // J_reflected = J1 + J2/i1^2 + J3/(i1*i2)^2 ...
  // T_reflected = T1 + T2/(i1*eff1) + T3/(i1*i2*eff1*eff2) ...
  const results = components.reduce((acc, c) => {
    const stageRatio = c.loadSideRatio > 0 ? c.motorSideRatio / c.loadSideRatio : 1;
    const reflectedInertia = acc.inertia + (c.inertia / Math.pow(Math.max(1e-4, acc.ratio), 2));
    const effFactor = Math.max(0.01, acc.efficiency);
    const reflectedTorque = acc.torque + (c.torque / (Math.max(1e-4, acc.ratio) * effFactor));
    const stageEff = Math.min(1, Math.max(0.01, c.efficiency || 1));

    return {
      ratio: acc.ratio * stageRatio,
      inertia: reflectedInertia,
      torque: reflectedTorque,
      efficiency: acc.efficiency * stageEff
    };
  }, { ratio: 1, inertia: 0, torque: 0, efficiency: 1 });

  return (
    <>
      <InertiaCalculatorModal
        isOpen={isInertiaCalcOpen}
        onClose={() => setIsInertiaCalcOpen(false)}
        onAccept={(val) => {
          updateCurrent('inertia', parseFloat(val) || 0);
          setIsInertiaCalcOpen(false);
        }}
        title={`Inertia for ${currentComp.name}`}
      />

      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={title || 'Transmission Calculator'}
        icon={<Calculator size={16} />}
        iconBgClass="bg-sky-600 text-white"
        maxWidthClass="max-w-4xl"
        bodyClassName="flex-1 flex flex-col overflow-y-auto p-0 bg-slate-50 dark:bg-slate-900"
        footer={
          <div className="flex justify-end space-x-3 w-full">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 rounded text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onAccept(results.inertia.toString(), results.ratio.toString(), results.efficiency.toString(), results.torque.toString())}
              className="px-6 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded text-xs shadow-xs"
            >
              Accept
            </button>
          </div>
        }
      >

        {/* Top Content: Visual and Results Panel */}
        <div className="flex border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          <div className="flex-1 h-56 flex items-center justify-center p-4 border-r border-slate-200 dark:border-slate-700">
             <svg width="400" height="180" viewBox="0 0 400 150">
                <rect x="10" y="40" width="60" height="70" fill="#4b5563" stroke="#111" />
                <rect x="70" y="65" width="10" height="20" fill="#9ca3af" stroke="#111" />
                <rect x="80" y="72" width="240" height="6" fill="#d1d5db" stroke="#374151" />
                {currentComp.type === 'Shaft' && <rect x="120" y="70" width="160" height="10" fill="#9ca3af" stroke="#111" strokeDasharray="2,1" />}
                {currentComp.type === 'Coupling' && <rect x="180" y="60" width="40" height="30" fill="#374151" stroke="#111" rx="2" />}
                {currentComp.type === 'Gear box' && <rect x="160" y="45" width="80" height="60" fill="#6b7280" stroke="#111" />}
                {currentComp.type === 'Pulley' && <circle cx="200" cy="75" r="25" fill="#9ca3af" stroke="#111" />}
                {currentComp.type === 'Chain' && <path d="M180,55 L220,55 L220,95 L180,95 Z" fill="#4b5563" stroke="#111" />}
                <rect x="320" y="60" width="30" height="30" fill="#1f2937" stroke="#111" />
                <rect x="350" y="72" width="20" height="6" fill="#9ca3af" stroke="#111" />
             </svg>
          </div>
          <div className="w-80 p-6 flex flex-col justify-center bg-slate-50 dark:bg-slate-800/70 border-l border-slate-200 dark:border-slate-700">
             <h3 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-6 border-b border-slate-300 dark:border-slate-700 pb-2 text-right">Results</h3>
             <div className="space-y-4">
                 <div className="flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-600 dark:text-slate-300">Gear Ratio:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{results.ratio % 1 === 0 ? results.ratio.toString() : results.ratio.toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-600 dark:text-slate-300">Inertia (kg·cm²):</span>
                    <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{results.inertia.toFixed(results.inertia > 10 ? 2 : 4)}</span>
                 </div>
                 <div className="flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-600 dark:text-slate-300">Torque (N·m):</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{results.torque.toFixed(2)}</span>
                 </div>
                 <div className="flex justify-between items-center text-sm">
                    <span className="font-bold text-slate-600 dark:text-slate-300">Efficiency:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{results.efficiency.toFixed(2)}</span>
                 </div>
             </div>
          </div>
        </div>

        {/* Bottom Section: Component Configuration */}
        <div className="p-6 bg-slate-50 dark:bg-slate-900/60 flex flex-col space-y-8">
           <div className="flex items-center space-x-12">
               <div className="flex items-center space-x-3">
                  <span className="font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">Selected Component</span>
                  <div className="flex items-center border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-sm overflow-hidden h-7">
                    <input 
                      type="number" 
                      aria-label="Selected component index"
                      className="w-12 h-full text-center outline-none font-bold text-sky-700 dark:text-sky-300 bg-transparent" 
                      value={currentIndex + 1} 
                      readOnly
                    />
                    <div className="flex flex-col border-l border-slate-300 dark:border-slate-600 h-full">
                      <button type="button" aria-label="Next component" onClick={() => setCurrentIndex(Math.min(components.length - 1, currentIndex + 1))} className="px-2 hover:bg-slate-100 dark:hover:bg-slate-700 border-b border-slate-300 dark:border-slate-600 h-1/2 flex items-center justify-center"><ChevronRight size={10}/></button>
                      <button type="button" aria-label="Previous component" onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))} className="px-2 hover:bg-slate-100 dark:hover:bg-slate-700 h-1/2 flex items-center justify-center"><ChevronLeft size={10}/></button>
                    </div>
                  </div>
                  <div className="flex space-x-1">
                     <button type="button" onClick={addComponent} className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 px-3 h-7 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10px] font-bold rounded-sm">+ ADD</button>
                     <button type="button" onClick={removeComponent} className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-3 h-7 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:border-rose-500 rounded-sm text-[10px] font-bold text-rose-600 dark:text-rose-400">DELETE</button>
                  </div>
               </div>
               <div className="flex items-center space-x-3">
                  <span className="font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">Component Type</span>
                  <Select 
                    className="w-40 h-7" 
                    options={COMPONENT_TYPES} 
                    value={currentComp.type} 
                    onChange={(e) => updateCurrent('type', e.target.value)} 
                  />
               </div>
               <div className="flex items-center space-x-3 flex-1">
                  <span className="font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">Name</span>
                  <input 
                    className="border border-slate-300 dark:border-slate-600 px-3 h-7 w-full outline-none focus:border-sky-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-sm" 
                    value={currentComp.name} 
                    onChange={(e) => updateCurrent('name', e.target.value)} 
                  />
               </div>
           </div>

           <div className="grid grid-cols-2 gap-x-20">
              {/* Ratios */}
              <div className="space-y-6">
                 <div className="space-y-3">
                    <div className="text-[10px] font-bold text-sky-600 dark:text-sky-400 uppercase border-b border-sky-200 dark:border-sky-800 pb-1">Velocity Ratio</div>
                    <div className="flex items-center space-x-6 pl-4">
                       <div className="flex flex-col items-center">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-bold">Motor Side</span>
                          <input 
                             className="w-24 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 h-8 text-right px-2 outline-none focus:border-sky-500 font-mono text-sm rounded-sm" 
                             type="number" 
                             value={currentComp.motorSideRatio} 
                             onChange={(e) => updateCurrent('motorSideRatio', parseFloat(e.target.value))}
                          />
                       </div>
                       <span className="pt-5 text-2xl font-bold text-slate-400">:</span>
                       <div className="flex flex-col items-center">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-bold">Load Side</span>
                          <input 
                             className="w-24 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 h-8 text-right px-2 outline-none focus:border-sky-500 font-mono text-sm rounded-sm" 
                             type="number" 
                             value={currentComp.loadSideRatio} 
                             onChange={(e) => updateCurrent('loadSideRatio', parseFloat(e.target.value))}
                          />
                       </div>
                       <button
                          type="button"
                          aria-label="Calculate ratio from gear teeth or pulley diameters"
                          onClick={() => setShowRatioHelper((v) => !v)}
                          className="mt-5 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-sky-50 dark:hover:bg-slate-700 rounded-sm flex items-center justify-center w-8 h-8 shrink-0"
                          title="Calculate ratio from gear teeth (Z1/Z2) or pulley diameters (D1/D2)"
                        >
                           <Calculator size={16} className="text-sky-600 dark:text-sky-400"/>
                        </button>
                    </div>
                    {showRatioHelper && (
                      <div className="mt-2 p-2.5 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded text-[11px] flex items-center space-x-2">
                        <span className="font-semibold text-sky-900 dark:text-sky-200">Teeth/Dia Driver:</span>
                        <input type="number" min="1" className="w-16 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-right font-mono" value={driverInput} onChange={e => setDriverInput(Math.max(0.1, parseFloat(e.target.value) || 1))} />
                        <span className="font-semibold text-sky-900 dark:text-sky-200">Driven:</span>
                        <input type="number" min="1" className="w-16 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-right font-mono" value={drivenInput} onChange={e => setDrivenInput(Math.max(0.1, parseFloat(e.target.value) || 1))} />
                        <button
                          type="button"
                          onClick={() => {
                            setComponents(prev => prev.map((c, i) => i === currentIndex ? { ...c, motorSideRatio: drivenInput, loadSideRatio: driverInput } : c));
                            setShowRatioHelper(false);
                          }}
                          className="px-2 py-0.5 bg-sky-600 hover:bg-sky-700 text-white rounded font-bold"
                        >
                          Apply
                        </button>
                      </div>
                    )}
                 </div>
                 <div className="pt-2 pl-4 flex items-end">
                    <InputGroup label="Gear Ratio" className="!mb-0">
                       <div className="flex items-center">
                          <input 
                            className="w-24 border border-slate-300 dark:border-slate-600 h-8 bg-slate-100 dark:bg-slate-800 px-2 outline-none font-bold text-slate-700 dark:text-slate-200 text-center rounded-sm" 
                            value={(currentComp.loadSideRatio !== 0 ? currentComp.motorSideRatio / currentComp.loadSideRatio : 1).toFixed(2)} 
                            readOnly
                          />
                          <input 
                             className="ml-1 w-12 border border-slate-300 dark:border-slate-600 h-8 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1 text-[10px] font-bold text-center outline-none rounded-sm" 
                             value=":1" 
                             readOnly 
                          />
                       </div>
                    </InputGroup>
                 </div>
              </div>

              {/* Physical Parameters */}
              <div className="space-y-3 bg-white dark:bg-slate-800/70 p-4 border border-slate-200 dark:border-slate-700 rounded-sm">
                 <div className="flex justify-end mb-2">
                    <button 
                      type="button"
                      onClick={() => setIsInertiaCalcOpen(true)}
                      className="flex items-center space-x-2 px-4 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-sky-50 dark:hover:bg-slate-700 hover:border-sky-500 rounded-sm shadow-sm transition-all"
                    >
                       <Calculator size={16} className="text-sky-600 dark:text-sky-400" />
                       <span className="text-xs font-bold text-slate-800 dark:text-slate-100">Inertia Calculator</span>
                    </button>
                 </div>
                 <InputGroup label="Component Inertia">
                    <UnitInput type="inertia" value={currentComp.inertia} onChange={(v) => updateCurrent('inertia', parseFloat(v))} />
                 </InputGroup>
                 <InputGroup label="Added Torque">
                    <UnitInput type="torque" value={currentComp.torque} onChange={(v) => updateCurrent('torque', parseFloat(v))} />
                 </InputGroup>
                 <InputGroup label="Efficiency">
                    <div className="flex-1 flex items-center bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 h-7 overflow-hidden rounded-sm">
                        <input 
                         type="number" 
                         step="0.01"
                         className="flex-1 px-2 h-full outline-none text-right font-mono text-xs bg-transparent text-slate-900 dark:text-slate-100" 
                         value={currentComp.efficiency} 
                         onChange={(e) => updateCurrent('efficiency', parseFloat(e.target.value))}
                        />
                        <div className="bg-slate-50 dark:bg-slate-900 h-full px-2 flex items-center text-[10px] text-slate-500 dark:text-slate-400 border-l border-slate-300 dark:border-slate-600 font-bold uppercase">Factor</div>
                    </div>
                 </InputGroup>
              </div>
           </div>
        </div>
      </ModalShell>
    </>
  );
};
