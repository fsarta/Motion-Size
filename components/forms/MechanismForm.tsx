import React, { useState, useMemo } from 'react';
import { UnitType } from '../../utils/unitConversion';
import { useI18n } from '../../i18n/I18nContext';
import { UnitInput, InputGroup, Select } from '../Common';
import { InertiaCalculatorModal } from '../InertiaCalculatorModal';
import { TransmissionCalculatorModal } from '../TransmissionCalculatorModal';
import { FrictionCalculatorModal } from '../FrictionCalculatorModal';
import { Calculator, Info } from 'lucide-react';
import { NodeParameters } from '../../types';

const DENSITY: Record<'steel' | 'aluminum' | 'pom', number> = {
  steel: 7.85,      // g/cm3
  aluminum: 2.70,   // g/cm3
  pom: 1.41         // g/cm3
};

type FieldConfig = {
  key: string;
  label: string;
  unitType: UnitType;
  hasCalculator?: boolean;
  options?: string[];
};

type MechanismSection = {
  section: string;
  fields: FieldConfig[];
};

// Common Groups
const LOAD_FIELDS: FieldConfig[] = [
  { key: 'massLoad', label: 'Load Mass', unitType: 'mass' },
  { key: 'externalForce', label: 'External Force', unitType: 'force' },
  { key: 'frictionCoeff', label: 'Friction Coefficient', unitType: 'factor', hasCalculator: true },
  { key: 'frictionForce', label: 'Friction Force', unitType: 'force' },
  { key: 'inclineAngle', label: 'Inclination Angle', unitType: 'angle' },
];

const COUNTER_WEIGHT_FIELDS: FieldConfig[] = [
  { key: 'cwMass', label: 'Counter Weight Mass', unitType: 'mass' },
  { key: 'thrustAsc', label: 'Thrust in Ascending', unitType: 'force' },
  { key: 'thrustDesc', label: 'Thrust in Descending', unitType: 'force' },
];

const TRANSMISSION_FIELDS: FieldConfig[] = [
  { key: 'ratio', label: 'Gear Ratio', unitType: 'ratio', hasCalculator: true },
  { key: 'transInertia', label: 'Reflected Inertia of Transmission', unitType: 'inertia', hasCalculator: true },
  { key: 'transAddTorque', label: 'Additional Torque', unitType: 'torque' },
  { key: 'transEfficiency', label: 'Efficiency', unitType: 'efficiency' },
];

// Configuration per Mechanism
const MECHANISM_STRUCTURES: Record<string, MechanismSection[]> = {
  'Ball Screw': [
    { section: 'Load', fields: LOAD_FIELDS },
    { section: 'Counter Weight', fields: COUNTER_WEIGHT_FIELDS },
    { section: 'Mechanism', fields: [
      { key: 'screwLead', label: 'Lead (unit/rev)', unitType: 'length' },
      { key: 'screwDiameter', label: 'Screw Diameter (d₀)', unitType: 'length' },
      { key: 'screwLength', label: 'Unsupported Length (L)', unitType: 'length' },
      { key: 'screwSupport', label: 'Bearing Support', unitType: 'factor', options: ['fixed-fixed', 'fixed-simple', 'simple-simple', 'fixed-free'] },
      { key: 'slideMass', label: 'Slide Mass', unitType: 'mass' },
      { key: 'screwInertia', label: 'Ball Screw Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'mechanismEfficiency', label: 'Efficiency', unitType: 'efficiency' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
  'Belt': [
    { section: 'Load', fields: LOAD_FIELDS },
    { section: 'Counter Weight', fields: COUNTER_WEIGHT_FIELDS },
    { section: 'Mechanism', fields: [
      { key: 'driverDiameter', label: 'Driver Pitch Diameter', unitType: 'length' },
      { key: 'beltMass', label: 'Belt Mass', unitType: 'mass' },
      { key: 'driverInertia', label: 'Driver/Idler Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'mechanismEfficiency', label: 'Efficiency', unitType: 'efficiency' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
  'Chain and Sprocket': [
    { section: 'Load', fields: LOAD_FIELDS },
    { section: 'Counter Weight', fields: COUNTER_WEIGHT_FIELDS },
    { section: 'Mechanism', fields: [
      { key: 'sprocketPCD', label: 'Sprocket PCD', unitType: 'length' },
      { key: 'chainMass', label: 'Chain Mass', unitType: 'mass' },
      { key: 'sprocketInertia', label: 'Sprocket/Idler Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'mechanismEfficiency', label: 'Efficiency', unitType: 'efficiency' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
  'Rack and Pinion': [
    { section: 'Load', fields: LOAD_FIELDS },
    { section: 'Counter Weight', fields: COUNTER_WEIGHT_FIELDS },
    { section: 'Mechanism', fields: [
      { key: 'pinionPCD', label: 'Pinion PCD', unitType: 'length' },
      { key: 'gearModule', label: 'Gear Module (m)', unitType: 'length' },
      { key: 'pinionTeeth', label: 'Pinion Teeth (z)', unitType: 'factor' },
      { key: 'rackFaceWidth', label: 'Rack Face Width (b)', unitType: 'length' },
      { key: 'rackMass', label: 'Rack Mass', unitType: 'mass' },
      { key: 'pinionInertia', label: 'Pinion Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'mechanismEfficiency', label: 'Efficiency', unitType: 'efficiency' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
  'Roll Feeder': [
    { section: 'Load', fields: [
      { key: 'pressForce', label: 'Press Force', unitType: 'force' },
      { key: 'tensionForce', label: 'Tension Force', unitType: 'force' },
      { key: 'frictionCoeff', label: 'Friction Coefficient', unitType: 'factor', hasCalculator: true },
      { key: 'frictionForce', label: 'Friction Force', unitType: 'force' },
      { key: 'inclineAngle', label: 'Inclination', unitType: 'angle' },
    ]},
    { section: 'Mechanism', fields: [
      { key: 'drivingRollerDia', label: 'Driving Roller Diameter', unitType: 'length' },
      { key: 'drivingInertia', label: 'Driving Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'drivenInertia', label: 'Driven Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'mechanismEfficiency', label: 'Efficiency', unitType: 'efficiency' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
  'Linear Motor': [
    { section: 'Load', fields: LOAD_FIELDS },
    { section: 'Counter Weight', fields: COUNTER_WEIGHT_FIELDS },
    { section: 'Mechanism', fields: [
      { key: 'forceMargin', label: 'Force Margin', unitType: 'efficiency' },
      { key: 'slideMass', label: 'Slide Mass', unitType: 'mass' },
    ]},
  ],
  'Rotation Table': [
    { section: 'Load', fields: [
      { key: 'massLoad', label: 'Table / Load Mass', unitType: 'mass' },
      { key: 'tableDiameter', label: 'Table Diameter (D)', unitType: 'length' },
      { key: 'rotatingInertia', label: 'Rotating Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'externalTorque', label: 'External Torque', unitType: 'torque' },
      { key: 'frictionTorque', label: 'Friction Torque', unitType: 'torque' },
      { key: 'frictionCoeff', label: 'Friction Coefficient', unitType: 'factor', hasCalculator: true },
      { key: 'frictionForce', label: 'Friction Force', unitType: 'force' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
  'Crank': [
    { section: 'Load', fields: LOAD_FIELDS },
    { section: 'Counter Weight', fields: COUNTER_WEIGHT_FIELDS },
    { section: 'Mechanism', fields: [
      { key: 'crankRadius', label: 'Crank Radius', unitType: 'length' },
      { key: 'rodLength', label: 'Connecting Rod Length', unitType: 'length' },
      { key: 'crankInertia', label: 'Crank Inertia', unitType: 'inertia', hasCalculator: true },
      { key: 'mechanismEfficiency', label: 'Efficiency', unitType: 'efficiency' },
    ]},
    { section: 'Transmission', fields: TRANSMISSION_FIELDS },
  ],
};

const MechanismVisualizer = ({ type, angle }: { type: string, angle: number }) => {
  const getSvgContent = () => {
    switch (type) {
      case 'Belt':
      case 'Belt & Pulley':
        return (
          <>
            <circle cx="150" cy="150" r="40" fill="#999" stroke="#333" strokeWidth="2" />
            <circle cx="450" cy="150" r="40" fill="#999" stroke="#333" strokeWidth="2" />
            <path d="M150,110 L450,110" stroke="#333" strokeWidth="4" />
            <path d="M150,190 L450,190" stroke="#333" strokeWidth="4" />
            <rect x="250" y="80" width="100" height="30" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" rx="4" />
            <text x="300" y="100" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0369a1">Load Car</text>
          </>
        );
      case 'Ball Screw':
        return (
          <>
            <rect x="100" y="140" width="400" height="20" fill="#ccc" stroke="#333" />
            <path d="M100,140 L500,160 M100,145 L500,165 M100,150 L500,170 M100,155 L500,175" stroke="#999" strokeWidth="1" />
            <rect x="250" y="120" width="100" height="60" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" rx="4" />
            <text x="300" y="155" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0369a1">Ball Nut & Slide</text>
          </>
        );
      case 'Rack and Pinion':
      case 'Rack & Pinion':
        return (
          <>
            <rect x="100" y="180" width="400" height="20" fill="#999" stroke="#333" />
            {Array.from({length: 20}).map((_, i) => (
               <line key={i} x1={110 + i * 20} y1={180} x2={110 + i * 20} y2={175} stroke="#333" strokeWidth="2" />
            ))}
            <circle cx="300" cy="135" r="40" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" />
            <circle cx="300" cy="135" r="8" fill="#333" />
            <text x="300" y="139" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0369a1">Pinion</text>
          </>
        );
      case 'Chain and Sprocket':
        return (
          <>
            <circle cx="160" cy="150" r="35" fill="#bbb" stroke="#222" strokeWidth="2" strokeDasharray="6,3" />
            <circle cx="440" cy="150" r="35" fill="#bbb" stroke="#222" strokeWidth="2" strokeDasharray="6,3" />
            <path d="M160,115 L440,115 M160,185 L440,185" stroke="#444" strokeWidth="3" strokeDasharray="8,4" />
            <rect x="260" y="90" width="80" height="25" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" rx="3" />
            <text x="300" y="107" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0369a1">Carrier</text>
          </>
        );
      case 'Rotation Table':
      case 'Rotary Table':
        return (
          <>
            <ellipse cx="300" cy="150" rx="140" ry="40" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" />
            <rect x="280" y="150" width="40" height="80" fill="#999" stroke="#333" strokeWidth="2" />
            <circle cx="300" cy="150" r="10" fill="#333" />
            <text x="300" y="145" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0369a1">Rotating Plate</text>
          </>
        );
      case 'Roll Feeder':
      case 'Roll Feed':
        return (
          <>
            <circle cx="300" cy="100" r="35" fill="#999" stroke="#333" strokeWidth="2" />
            <circle cx="300" cy="180" r="35" fill="#999" stroke="#333" strokeWidth="2" />
            <rect x="150" y="138" width="300" height="4" fill="#3b82f6" />
            <text x="300" y="95" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff">Driver</text>
            <text x="300" y="185" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff">Driven</text>
          </>
        );
      case 'Crank':
        return (
          <>
            <circle cx="200" cy="150" r="45" fill="#ccc" stroke="#333" strokeWidth="2" />
            <line x1="200" y1="150" x2="230" y2="120" stroke="#0284c7" strokeWidth="4" />
            <line x1="230" y1="120" x2="400" y2="150" stroke="#333" strokeWidth="3" />
            <rect x="380" y="135" width="60" height="30" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" rx="3" />
            <text x="410" y="154" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0369a1">Piston</text>
          </>
        );
      case 'Linear Motor':
        return (
          <>
            <rect x="100" y="170" width="400" height="20" fill="#475569" stroke="#1e293b" rx="2" />
            <rect x="250" y="125" width="100" height="40" fill="#38bdf8" stroke="#0284c7" strokeWidth="2" rx="4" />
            <text x="300" y="150" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0f172a">Forcer</text>
          </>
        );
      default:
        return (
          <>
            <rect x="100" y="140" width="400" height="20" fill="#ccc" stroke="#333" rx="10" />
            <circle cx="120" cy="150" r="10" fill="#666" />
            <circle cx="480" cy="150" r="10" fill="#666" />
            <rect x="250" y="100" width="100" height="40" fill="#f0f0f0" stroke="#333" strokeWidth="2" />
          </>
        );
    }
  };

  return (
    <div className="flex-1 bg-slate-100 dark:bg-slate-950 rounded-sm relative overflow-hidden flex items-center justify-center p-3 shadow-inner border border-slate-300 dark:border-slate-700">
      <div className="relative w-full max-w-[500px] h-[180px]">
        <svg viewBox="0 0 600 300" className="w-full h-full">
           <rect width="600" height="300" rx="8" className="fill-white dark:fill-slate-900 stroke-slate-200 dark:stroke-slate-700" strokeWidth="1.5" />
           {getSvgContent()}
        </svg>
      </div>
      {angle !== 0 && (
        <div className="absolute top-2 right-2 bg-black/60 text-white px-2 py-0.5 rounded text-[10px] font-mono">
          Inclination: {angle}°
        </div>
      )}
    </div>
  );
};

/* --- Inline Smart Calculator Popover --- */
const InlineSmartCalculator = ({
  fieldKey,
  label,
  onApply,
  onOpenFullModal,
  onClose,
  align = 'right'
}: {
  fieldKey: string;
  label: string;
  initialValue?: unknown;
  onApply: (val: string) => void;
  onOpenFullModal: () => void;
  onClose: () => void;
  align?: 'left' | 'right';
}) => {
  const isInertia = fieldKey.toLowerCase().includes('inertia');
  const isFriction = fieldKey === 'frictionCoeff';
  const isRatio = fieldKey === 'ratio';

  // Inertia local state: Solid Cylinder calculation
  const [diaMm, setDiaMm] = useState<number>(30);
  const [lenMm, setLenMm] = useState<number>(200);
  const [material, setMaterial] = useState<'steel' | 'aluminum' | 'pom'>('steel');

  const calculatedInertiaKgCm2 = useMemo(() => {
    const rCm = diaMm / 20;
    const lCm = lenMm / 10;
    const volCm3 = Math.PI * rCm * rCm * lCm;
    const massKg = (volCm3 * DENSITY[material]) / 1000;
    const J = 0.5 * massKg * (rCm * rCm);
    return parseFloat(J.toFixed(3));
  }, [diaMm, lenMm, material]);

  const calculatedMassKg = useMemo(() => {
    const rCm = diaMm / 20;
    const lCm = lenMm / 10;
    const volCm3 = Math.PI * rCm * rCm * lCm;
    return parseFloat(((volCm3 * DENSITY[material]) / 1000).toFixed(2));
  }, [diaMm, lenMm, material]);

  // Transmission Ratio local state: z1, z2
  const [z1, setZ1] = useState<number>(20);
  const [z2, setZ2] = useState<number>(60);
  const calculatedRatio = useMemo(() => {
    return z1 > 0 ? parseFloat((z2 / z1).toFixed(2)) : 1;
  }, [z1, z2]);

  return (
    <div className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full mt-1 z-50 w-64 sm:w-72 max-h-72 overflow-y-auto bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-600 rounded shadow-xl p-3 text-xs text-slate-800 dark:text-slate-100 space-y-2`}>
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
        <span className="font-bold text-sky-900 dark:text-sky-300 flex items-center space-x-1">
          <Calculator size={13} className="text-sky-600 dark:text-sky-400 mr-1" />
          <span>Quick {label}</span>
        </span>
        <button type="button" aria-label="Close quick calculator" onClick={onClose} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold p-0.5">✕</button>
      </div>

      {isInertia && (
        <div className="space-y-2">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Solid Cylinder Geometry</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 block">Diameter (mm)</label>
              <input 
                type="number" 
                value={diaMm} 
                onChange={e => setDiaMm(Math.max(1, Number(e.target.value)))}
                className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 block">Length (mm)</label>
              <input 
                type="number" 
                value={lenMm} 
                onChange={e => setLenMm(Math.max(1, Number(e.target.value)))}
                className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] text-slate-500 dark:text-slate-400 block">Material</label>
            <select 
              value={material} 
              onChange={e => setMaterial(e.target.value as 'steel' | 'aluminum' | 'pom')}
              className="w-full border border-slate-300 dark:border-slate-600 rounded px-1 py-0.5 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value="steel">Steel (7.85 g/cm³)</option>
              <option value="aluminum">Aluminum (2.70 g/cm³)</option>
              <option value="pom">Engineering Plastic / POM (1.41 g/cm³)</option>
            </select>
          </div>

          <div className="p-1.5 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded flex justify-between items-center text-[11px]">
            <span className="text-sky-800 dark:text-sky-200">Mass: <strong>{calculatedMassKg} kg</strong></span>
            <span className="font-bold text-sky-900 dark:text-sky-100 font-mono">J: {calculatedInertiaKgCm2} kg·cm²</span>
          </div>

          <div className="flex space-x-2 pt-1 border-t border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={onOpenFullModal}
              className="flex-1 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 text-center"
            >
              Advanced Modal...
            </button>
            <button
              type="button"
              onClick={() => onApply(String(calculatedInertiaKgCm2))}
              className="flex-1 py-1 text-[10px] font-bold text-white bg-sky-600 hover:bg-sky-700 rounded text-center shadow-sm"
            >
              Apply J
            </button>
          </div>
        </div>
      )}

      {isFriction && (
        <div className="space-y-2">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Industrial Guideway Presets (µ)</div>
          <div className="space-y-1">
            {[
              { label: 'Ball Guideway (Lubricated)', val: '0.004' },
              { label: 'Roller Guideway (Heavy Duty)', val: '0.006' },
              { label: 'Turcite / PTFE on Steel', val: '0.05' },
              { label: 'Bronze Bushing (Oil Lubricated)', val: '0.12' },
              { label: 'Flat Conveyor Belt on Steel', val: '0.28' },
              { label: 'Dry Steel on Steel', val: '0.35' }
            ].map(preset => (
              <button
                type="button"
                key={preset.label}
                onClick={() => onApply(preset.val)}
                className="w-full text-left px-2 py-1 rounded bg-slate-50 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/60 border border-slate-200 dark:border-slate-700 hover:border-sky-300 flex justify-between items-center transition-colors text-[11px]"
              >
                <span className="truncate">{preset.label}</span>
                <span className="font-mono font-bold text-sky-700 dark:text-sky-400 shrink-0 ml-1">{preset.val}</span>
              </button>
            ))}
          </div>

          <div className="pt-1 border-t border-slate-200 dark:border-slate-700 flex justify-between">
            <button
              type="button"
              onClick={onOpenFullModal}
              className="w-full py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 text-center"
            >
              Full Incline Friction Modal...
            </button>
          </div>
        </div>
      )}

      {isRatio && (
        <div className="space-y-2">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Two-Stage Ratio (z2 / z1)</div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 block">Driving Teeth (z1)</label>
              <input 
                type="number" 
                value={z1} 
                onChange={e => setZ1(Math.max(1, Number(e.target.value)))}
                className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 dark:text-slate-400 block">Driven Teeth (z2)</label>
              <input 
                type="number" 
                value={z2} 
                onChange={e => setZ2(Math.max(1, Number(e.target.value)))}
                className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="p-1.5 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded flex justify-between items-center text-[11px]">
            <span className="text-sky-800 dark:text-sky-200">Ratio:</span>
            <span className="font-bold text-sky-900 dark:text-sky-100 font-mono text-sm">i = {calculatedRatio} : 1</span>
          </div>

          <div className="flex space-x-2 pt-1 border-t border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={onOpenFullModal}
              className="flex-1 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 text-center"
            >
              Advanced Modal...
            </button>
            <button
              type="button"
              onClick={() => onApply(String(calculatedRatio))}
              className="flex-1 py-1 text-[10px] font-bold text-white bg-sky-600 hover:bg-sky-700 rounded text-center shadow-sm"
            >
              Apply Ratio
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const MechanismForm = ({ params, onUpdate }: { params: NodeParameters, onUpdate: (p: Record<string, unknown>) => void }) => {
  const { t } = useI18n();
  const mechType = params.mechanismType || 'Ball Screw';
  const sections = MECHANISM_STRUCTURES[mechType] || MECHANISM_STRUCTURES['Ball Screw'];
  const [calculatorField, setCalculatorField] = useState<string | null>(null);
  const [inlineCalcField, setInlineCalcField] = useState<string | null>(null);

  const handleChange = (key: string, value: string | number) => onUpdate({ [key]: value });

  const handleCalculatorAccept = (value: string) => {
    if (calculatorField) {
      handleChange(calculatorField, value);
      setCalculatorField(null);
    }
  };

  const isFriction = calculatorField === 'frictionCoeff';
  const isTrans = calculatorField === 'ratio';
  const isInertia = calculatorField && (calculatorField.toLowerCase().includes('inertia'));

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
      <InertiaCalculatorModal 
        isOpen={!!calculatorField && !!isInertia} 
        onClose={() => setCalculatorField(null)} 
        onAccept={handleCalculatorAccept}
        title={`Inertia for ${calculatorField}`}
        initialValue={calculatorField ? String(params[calculatorField] ?? '0') : '0'}
      />

      <TransmissionCalculatorModal
        isOpen={!!calculatorField && !!isTrans}
        onClose={() => setCalculatorField(null)}
        onAccept={(inertia, ratio, efficiency, torque) => {
           onUpdate({ 
             transInertia: inertia,
             ratio: ratio,
             transEfficiency: (parseFloat(efficiency) * 100).toString(),
             transAddTorque: torque
           });
           setCalculatorField(null);
        }}
        title="Transmission Calculator"
      />

      <FrictionCalculatorModal
        isOpen={!!calculatorField && !!isFriction}
        onClose={() => setCalculatorField(null)}
        onAccept={handleCalculatorAccept}
        title="Friction Coefficient Calculator"
        initialValue={calculatorField ? String(params[calculatorField] ?? '0') : '0'}
      />

      {/* Top Visualizer Area */}
      <div className="flex flex-col lg:flex-row gap-4 mb-4 shrink-0 lg:h-[220px]">
        <MechanismVisualizer type={mechType} angle={Number(params.inclineAngle) || 0} />
        <div className="w-full lg:w-[340px] xl:w-[400px] bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 p-3 rounded-sm shadow-sm shrink-0 flex flex-col justify-between">
           <div>
             <h4 className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase mb-2 border-b border-slate-200 dark:border-slate-700 pb-1">{t('mech.selector')}</h4>
             <div className="space-y-3">
               <InputGroup label="Select Type">
                  <Select 
                    value={mechType} 
                    options={Object.keys(MECHANISM_STRUCTURES)} 
                    onChange={(e) => handleChange('mechanismType', e.target.value)} 
                    className="!h-7 !text-xs font-bold"
                  />
               </InputGroup>
               <div className="p-2.5 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded text-[10px] text-sky-900 dark:text-sky-200 leading-relaxed">
                  <div className="font-bold uppercase mb-1 flex items-center"><Info size={12} className="mr-1"/> Automatic Dynamic Coupling</div>
                  Moving mass, slide mass, lead/diameter, and inclination angle are automatically converted into equivalent rotary inertia and static gravitational torques reflected to the motor shaft.
               </div>
             </div>
           </div>
           <div className="text-[10px] text-slate-500 dark:text-slate-400 italic">
             Use the calculator icons (<Calculator size={10} className="inline text-sky-600 dark:text-sky-400"/>) for geometric inertia, friction materials, and multi-stage transmission stages.
           </div>
        </div>
      </div>

      {/* Main Parameters Grid - Responsive Columns */}
      <div className="flex-1 overflow-x-hidden overflow-y-auto custom-scrollbar">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-1">
          {sections.map((section, sIdx) => (
            <div key={section.section} className="flex flex-col space-y-1 min-w-0">
              <div className="flex items-center space-x-2 mb-2 border-b border-slate-300 dark:border-slate-700 pb-0.5">
                <h3 className="text-[11px] font-bold text-slate-800 dark:text-slate-100 uppercase tracking-tight">{section.section}</h3>
              </div>
              
              <div className="space-y-2">
                {section.fields.map((field) => (
                  <div key={field.key} className="flex flex-col relative">
                    <span className="text-[10px] font-semibold text-sky-700 dark:text-sky-400 mb-0.5 flex justify-between items-center h-4">
                      {field.label}
                    </span>
                    {field.options ? (
                      <Select
                        value={String(params[field.key] ?? field.options[0])}
                        options={field.options}
                        onChange={(e) => handleChange(field.key, e.target.value)}
                      />
                    ) : (
                      <UnitInput 
                        value={params[field.key] as string | number | undefined} 
                        onChange={(val) => handleChange(field.key, val)}
                        type={field.unitType}
                        hasCalculator={field.hasCalculator}
                        onCalculatorClick={() => {
                          setInlineCalcField(inlineCalcField === field.key ? null : field.key);
                        }}
                        unitAsTextbox={field.unitType === 'ratio'}
                      />
                    )}

                    {/* Inline Smart Popover */}
                    {inlineCalcField === field.key && (
                      <InlineSmartCalculator
                        fieldKey={field.key}
                        label={field.label}
                        initialValue={params[field.key]}
                        align={sIdx === 0 ? 'left' : 'right'}
                        onApply={(val) => {
                          handleChange(field.key, val);
                          setInlineCalcField(null);
                        }}
                        onOpenFullModal={() => {
                          setCalculatorField(field.key);
                          setInlineCalcField(null);
                        }}
                        onClose={() => setInlineCalcField(null)}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
