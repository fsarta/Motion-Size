import React, { useState, useEffect, useMemo } from 'react';
import { Database, RotateCcw } from 'lucide-react';
import { UnitInput, InputGroup, Select } from './Common';
import { FRICTION_DB } from '../utils/constants';
import { ModalShell } from './ui/ModalShell';

interface FrictionCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept: (value: string) => void;
  initialValue?: string;
  title: string;
}

export const FrictionCalculatorModal: React.FC<FrictionCalculatorModalProps> = ({ 
  isOpen, 
  onClose, 
  onAccept,
  initialValue,
  title
}) => {
  // --- Selection State ---
  const [mat1, setMat1] = useState<string>('');
  const [mat2, setMat2] = useState<string>('');
  const [condition, setCondition] = useState<string>('');
  
  // --- Calculation State ---
  // If true, we ignore DB selection and use force calc
  const [mode, setMode] = useState<'database' | 'force' | 'manual'>('database');
  
  const [customCoeff, setCustomCoeff] = useState<number>(parseFloat(initialValue || '0.1'));
  const [normalForce, setNormalForce] = useState<number>(100);
  const [frictionForce, setFrictionForce] = useState<number>(10);

  // --- Derived Lists for Cascading Selects ---
  const uniqueMat1 = useMemo(() => Array.from(new Set(FRICTION_DB.map(i => i.material1))).sort(), []);
  
  const availableMat2 = useMemo(() => {
    return Array.from(new Set(FRICTION_DB.filter(i => i.material1 === mat1).map(i => i.material2))).sort();
  }, [mat1]);

  const availableConditions = useMemo(() => {
    return FRICTION_DB.filter(i => i.material1 === mat1 && i.material2 === mat2).map(i => i.condition);
  }, [mat1, mat2]);

  // --- Effects ---

  // Initialize form
  useEffect(() => {
    if (isOpen) {
        setCustomCoeff(parseFloat(initialValue || '0.1'));
        // Try to match current value to DB? (Skipped for simplicity, defaulted to first in DB)
        if (!mat1) {
             const defaultItem = FRICTION_DB[0];
             setMat1(defaultItem.material1);
             setMat2(defaultItem.material2);
             setCondition(defaultItem.condition);
        }
    }
  }, [isOpen, initialValue, mat1]);

  // Auto-select children when parent changes
  useEffect(() => {
      if (mat1 && !availableMat2.includes(mat2)) {
          setMat2(availableMat2[0] || '');
      }
  }, [mat1, availableMat2, mat2]);

  useEffect(() => {
      if (mat1 && mat2 && !availableConditions.includes(condition as 'Dry' | 'Lubricated' | 'Greased')) {
          setCondition(availableConditions[0] || '');
      }
  }, [mat1, mat2, availableConditions, condition]);

  // Update Coefficient from Database Selection
  useEffect(() => {
    if (mode === 'database' && mat1 && mat2 && condition) {
        const found = FRICTION_DB.find(i => i.material1 === mat1 && i.material2 === mat2 && i.condition === condition);
        if (found) {
            setCustomCoeff(found.kineticCoeff);
        }
    }
  }, [mat1, mat2, condition, mode]);

  // Update Coefficient from Force Calculation
  useEffect(() => {
    if (mode === 'force') {
      if (normalForce > 0) {
        const val = frictionForce / normalForce;
        setCustomCoeff(parseFloat(val.toFixed(3)));
      } else {
        setCustomCoeff(0);
      }
    }
  }, [normalForce, frictionForce, mode]);

  // --- Handlers ---

  const handleManualChange = (val: string) => {
      setMode('manual');
      setCustomCoeff(parseFloat(val));
  };

  const currentDbItem = FRICTION_DB.find(i => i.material1 === mat1 && i.material2 === mat2 && i.condition === condition);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={title || 'Friction Coefficient Calculator'}
      icon={<RotateCcw size={16} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col md:flex-row overflow-y-auto p-0 bg-slate-50 dark:bg-slate-900"
      footer={
        <div className="flex justify-end space-x-2 w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 rounded text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onAccept(customCoeff.toString())}
            className="px-5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded text-xs font-bold shadow-xs"
          >
            Accept
          </button>
        </div>
      }
    >
      <div className="flex flex-1 overflow-hidden">
           
           {/* Left: Input / Calculator Section */}
           <div className="w-[450px] p-4 border-r border-gray-300 flex flex-col overflow-y-auto">
              
              {/* Database Selection Group */}
              <div 
                className={`mb-4 p-3 border rounded-sm transition-all duration-200
                  ${mode === 'database' ? 'bg-white dark:bg-slate-800 border-sky-400 dark:border-sky-600 shadow-sm' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 opacity-85'}
                `}
                onClick={() => setMode('database')}
              >
                 <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-slate-700 pb-1">
                    <h4 className={`font-bold flex items-center ${mode === 'database' ? 'text-sky-700 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'}`}>
                        <Database size={12} className="mr-1.5"/> Material Database
                    </h4>
                    {mode === 'database' && <span className="text-[10px] text-sky-700 dark:text-sky-300 font-semibold bg-sky-50 dark:bg-sky-950/60 px-1.5 rounded">Active</span>}
                 </div>

                 <div className="space-y-2 pl-1">
                    <InputGroup label="Material 1">
                       <Select 
                          value={mat1} 
                          options={uniqueMat1} 
                          onChange={(e) => setMat1(e.target.value)} 
                          className={mode !== 'database' ? 'opacity-70' : ''}
                       />
                    </InputGroup>
                    <InputGroup label="Material 2">
                       <Select 
                          value={mat2} 
                          options={availableMat2} 
                          onChange={(e) => setMat2(e.target.value)} 
                          className={mode !== 'database' ? 'opacity-70' : ''}
                       />
                    </InputGroup>
                    <InputGroup label="Condition">
                       <Select 
                          value={condition} 
                          options={availableConditions} 
                          onChange={(e) => setCondition(e.target.value)} 
                          className={mode !== 'database' ? 'opacity-70' : ''}
                       />
                    </InputGroup>

                    {/* DB Reference Values */}
                    <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-2">
                         <div className="flex justify-between bg-slate-50 dark:bg-slate-900 px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-sm">
                            <span className="text-slate-500 dark:text-slate-400">Static µ:</span>
                            <span className="font-semibold text-slate-700 dark:text-slate-200">{currentDbItem?.staticCoeff ?? '-'}</span>
                         </div>
                         <div className={`flex justify-between px-2 py-1 border rounded-sm ${mode === 'database' ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`}>
                            <span className="text-slate-500 dark:text-slate-400">Kinetic µ:</span>
                            <span className="font-bold text-slate-800 dark:text-slate-100">{currentDbItem?.kineticCoeff ?? '-'}</span>
                         </div>
                    </div>
                 </div>
              </div>

              {/* Force Calculator Group */}
              <div 
                className={`mb-4 p-3 border rounded-sm transition-all duration-200
                  ${mode === 'force' ? 'bg-white dark:bg-slate-800 border-sky-400 dark:border-sky-600 shadow-sm' : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 opacity-85'}
                `}
                onClick={() => setMode('force')}
              >
                 <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-slate-700 pb-1">
                    <h4 className={`font-bold flex items-center ${mode === 'force' ? 'text-sky-700 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'}`}>
                        <RotateCcw size={12} className="mr-1.5"/> Calculate from Forces
                    </h4>
                    {mode === 'force' && <span className="text-[10px] text-sky-700 dark:text-sky-300 font-semibold bg-sky-50 dark:bg-sky-950/60 px-1.5 rounded">Active</span>}
                 </div>
                 
                 <div className="space-y-2 pl-1">
                    <InputGroup label="Friction Force (Ff)">
                       <UnitInput 
                         type="force" 
                         value={frictionForce} 
                         onChange={(val) => setFrictionForce(parseFloat(val))} 
                         readOnly={mode !== 'force'}
                       />
                    </InputGroup>
                    <InputGroup label="Normal Force (N)">
                       <UnitInput 
                         type="force" 
                         value={normalForce} 
                         onChange={(val) => setNormalForce(parseFloat(val))} 
                         readOnly={mode !== 'force'}
                       />
                    </InputGroup>
                 </div>
              </div>

              {/* Result / Manual Override */}
              <div className="mt-auto bg-slate-100 dark:bg-slate-800/80 p-3 border-t border-slate-300 dark:border-slate-700">
                 <InputGroup label="Result (µ)">
                    <UnitInput 
                      type="factor" 
                      value={customCoeff} 
                      onChange={handleManualChange} 
                    />
                 </InputGroup>
                 <div className="text-[10px] text-slate-500 dark:text-slate-400 italic text-right mt-1">
                    {mode === 'database' && "Value from Material Database"}
                    {mode === 'force' && "Value calculated from Forces"}
                    {mode === 'manual' && "User Manual Input"}
                 </div>
              </div>

           </div>

           {/* Right: Visualization */}
           <div className="flex-1 p-4 bg-white dark:bg-slate-900 flex flex-col items-center justify-center relative select-none">
              
              {/* Formula */}
              <div className="absolute top-4 right-4 bg-white/90 dark:bg-slate-800/90 p-2 border border-slate-200 dark:border-slate-700 shadow-sm rounded text-lg font-serif text-slate-800 dark:text-slate-100">
                 <span>µ = <div className="inline-block text-center align-middle"><div className="border-b border-current">F<sub>f</sub></div><div>N</div></div></span>
              </div>

              {/* Diagram */}
              <div className="mt-8 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 [&_svg_line[stroke='black']]:dark:stroke-slate-300 [&_svg_path[stroke='black']]:dark:stroke-slate-300 [&_svg_rect[stroke='black']]:dark:stroke-slate-300 [&_svg_rect[fill='#e5f3ff']]:dark:fill-sky-900/60 [&_svg_text]:dark:fill-slate-200">
              <svg width="250" height="200" viewBox="0 0 250 200">
                  {/* Ground */}
                  <line x1="20" y1="150" x2="230" y2="150" stroke="black" strokeWidth="2" />
                  <path d="M20,150 L230,150" stroke="black" strokeWidth="1" />
                  {/* Hatching */}
                  {Array.from({length: 20}).map((_, i) => (
                    <line key={i} x1={30 + i*10} y1={150} x2={20 + i*10} y2={160} stroke="gray" />
                  ))}

                  {/* Block */}
                  <rect x="80" y="70" width="90" height="80" fill="#e5f3ff" stroke="black" strokeWidth="2" />
                  <text x="125" y="115" textAnchor="middle" fontSize="14" fill="gray">Mass</text>

                  {/* Normal Force N */}
                  <line x1="125" y1="70" x2="125" y2="20" stroke="red" strokeWidth="2" markerEnd="url(#arrow)" />
                  <text x="130" y="35" fill="red" fontWeight="bold">N</text>

                  {/* Gravity mg (dashed) */}
                  <line x1="125" y1="110" x2="125" y2="150" stroke="gray" strokeWidth="1" strokeDasharray="4,2" />

                  {/* Pull Force (Motion) */}
                  <line x1="170" y1="110" x2="220" y2="110" stroke="black" strokeWidth="2" markerEnd="url(#arrow-black)" />
                  <text x="180" y="100" fontSize="10">Motion</text>

                  {/* Friction Force Ff */}
                  <line x1="80" y1="150" x2="30" y2="150" stroke="blue" strokeWidth="2" markerEnd="url(#arrow-blue)" />
                  <text x="36" y="140" fill="blue" fontWeight="bold">F<tspan dy="3" fontSize="9">f</tspan></text>

                  {/* Definitions */}
                  <defs>
                    <marker id="arrow" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth">
                      <path d="M0,0 L0,6 L9,3 z" fill="red" />
                    </marker>
                    <marker id="arrow-blue" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth">
                      <path d="M0,0 L0,6 L9,3 z" fill="blue" />
                    </marker>
                    <marker id="arrow-black" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto" markerUnits="strokeWidth">
                      <path d="M0,0 L0,6 L9,3 z" fill="black" />
                    </marker>
                  </defs>
              </svg>
              </div>
           </div>
        </div>
    </ModalShell>
  );
};
