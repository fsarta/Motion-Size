export type UnitType = 'torque' | 'power' | 'inertia' | 'length' | 'mass' | 'force' | 'current' | 'voltage' | 'frequency' | 'speed' | 'linearSpeed' | 'acceleration' | 'linearAcceleration' | 'jerk' | 'linearJerk' | 'ratio' | 'efficiency' | 'angle' | 'factor' | 'density' | 'temperature' | 'time' | 'volume';

interface UnitDef {
  label: string;
  factor: number; // Multiplier to go from BASE to THIS UNIT. (Display = Base * Factor)
  precision: number;
  offset?: number;
}

// BASE UNITS ASSUMPTION (Internal Storage):
// Length: mm
// Mass: kg
// Force: N
// Torque: Nm
// Power: kW
// Inertia: kg·cm²
// Speed: rpm (rotary) or mm/s (linear) - context dependent
// Angle: deg
// Time: s

const IN_PER_MM = 1 / 25.4;
const FT_PER_MM = 1 / 304.8;
const LB_PER_KG = 1 / 0.45359237;
const OZ_PER_KG = 16 / 0.45359237;
const LBF_PER_N = 1 / (0.45359237 * 9.80665);
const RAD_PER_DEG = Math.PI / 180;
const KGCM_PER_NM = 100 / 9.80665;
const LBIN_PER_NM = LBF_PER_N * (1000 * IN_PER_MM);
const LBFT_PER_NM = LBF_PER_N * (1000 * FT_PER_MM);
const HP_PER_KW = 1000 / 745.6998715822702;

export const UNIT_DEFINITIONS: Record<UnitType, Record<string, UnitDef>> = {
  length: {
    'mm': { label: 'mm', factor: 1, precision: 2 },
    'm': { label: 'm', factor: 0.001, precision: 4 },
    'in': { label: 'in', factor: IN_PER_MM, precision: 3 },
    'ft': { label: 'ft', factor: FT_PER_MM, precision: 4 },
  },
  mass: {
    'kg': { label: 'kg', factor: 1, precision: 2 },
    'g': { label: 'g', factor: 1000, precision: 0 },
    'lb': { label: 'lb', factor: LB_PER_KG, precision: 2 },
    'oz': { label: 'oz', factor: OZ_PER_KG, precision: 1 },
  },
  force: {
    'N': { label: 'N', factor: 1, precision: 1 },
    'kN': { label: 'kN', factor: 0.001, precision: 3 },
    'lbf': { label: 'lbf', factor: LBF_PER_N, precision: 1 },
  },
  torque: {
    'Nm': { label: 'Nm', factor: 1, precision: 2 },
    'lb-in': { label: 'lb-in', factor: LBIN_PER_NM, precision: 2 },
    'lb-ft': { label: 'lb-ft', factor: LBFT_PER_NM, precision: 2 },
    'kg-cm': { label: 'kg-cm', factor: KGCM_PER_NM, precision: 2 },
  },
  inertia: {
    'kg·cm²': { label: 'kg·cm²', factor: 1, precision: 3 },
    'kg·m²': { label: 'kg·m²', factor: 0.0001, precision: 6 },
    'lb·in²': { label: 'lb·in²', factor: 1 / (0.45359237 * 2.54 * 2.54), precision: 3 },
    'lb·ft²': { label: 'lb·ft²', factor: 1 / (0.45359237 * 30.48 * 30.48), precision: 5 },
    'lb·in·s²': { label: 'lb·in·s²', factor: 1 / (0.45359237 * 9.80665 * 2.54 * 100), precision: 5 },
  },
  power: {
    'kW': { label: 'kW', factor: 1, precision: 2 },
    'W': { label: 'W', factor: 1000, precision: 0 },
    'HP': { label: 'HP', factor: HP_PER_KW, precision: 2 },
  },
  speed: {
    'rpm': { label: 'rpm', factor: 1, precision: 0 },
    'deg/s': { label: 'deg/s', factor: 6, precision: 1 },
    'rad/s': { label: 'rad/s', factor: Math.PI / 30, precision: 3 },
  },
  linearSpeed: {
    'mm/s': { label: 'mm/s', factor: 1, precision: 1 },
    'm/s': { label: 'm/s', factor: 0.001, precision: 3 },
    'in/s': { label: 'in/s', factor: IN_PER_MM, precision: 2 },
  },
  acceleration: {
    'deg/s²': { label: 'deg/s²', factor: 1, precision: 0 },
    'rad/s²': { label: 'rad/s²', factor: RAD_PER_DEG, precision: 3 },
  },
  linearAcceleration: {
    'mm/s²': { label: 'mm/s²', factor: 1, precision: 0 },
    'm/s²': { label: 'm/s²', factor: 0.001, precision: 3 },
    'G': { label: 'G', factor: 1 / 9806.65, precision: 3 },
  },
  jerk: {
    'deg/s³': { label: 'deg/s³', factor: 1, precision: 0 },
    'rad/s³': { label: 'rad/s³', factor: RAD_PER_DEG, precision: 3 },
  },
  linearJerk: {
    'mm/s³': { label: 'mm/s³', factor: 1, precision: 0 },
    'm/s³': { label: 'm/s³', factor: 0.001, precision: 3 },
    'in/s³': { label: 'in/s³', factor: IN_PER_MM, precision: 1 },
  },
  density: {
    'kg/m³': { label: 'kg/m³', factor: 1, precision: 0 },
    'g/cm³': { label: 'g/cm³', factor: 0.001, precision: 2 },
    'lb/in³': { label: 'lb/in³', factor: Math.pow(0.0254, 3) / 0.45359237, precision: 4 },
  },
  volume: {
    'm³': { label: 'm³', factor: 1, precision: 6 },
    'cm³': { label: 'cm³', factor: 1000000, precision: 1 },
    'mm³': { label: 'mm³', factor: 1000000000, precision: 0 },
    'L': { label: 'L', factor: 1000, precision: 3 },
    'in³': { label: 'in³', factor: 1 / Math.pow(0.0254, 3), precision: 2 },
    'ft³': { label: 'ft³', factor: 1 / Math.pow(0.3048, 3), precision: 4 },
  },
  angle: {
    'deg': { label: '°', factor: 1, precision: 1 },
    'rad': { label: 'rad', factor: RAD_PER_DEG, precision: 3 },
    'arcmin': { label: 'arcmin', factor: 60, precision: 0 },
  },
  temperature: {
    'C': { label: '°C', factor: 1, precision: 1 },
    'F': { label: '°F', factor: 1.8, offset: 32, precision: 1 },
  },
  time: {
    's': { label: 's', factor: 1, precision: 2 },
    'ms': { label: 'ms', factor: 1000, precision: 0 },
    'min': { label: 'min', factor: 1 / 60, precision: 2 },
  },
  current: { 'Arms': { label: 'Arms', factor: 1, precision: 2 } },
  voltage: { 'V': { label: 'V', factor: 1, precision: 0 }, 'kV': { label: 'kV', factor: 0.001, precision: 2 } },
  frequency: { 'kHz': { label: 'kHz', factor: 1, precision: 1 }, 'Hz': { label: 'Hz', factor: 1000, precision: 0 } },
  ratio: { ':1': { label: ':1', factor: 1, precision: 2 } },
  efficiency: { '%': { label: '%', factor: 1, precision: 1 } },
  factor: { 'µ': { label: 'µ', factor: 1, precision: 3 } },
};

export const toDisplay = (baseValue: string | number | undefined, type: UnitType, unitKey: string): string => {
  if (baseValue === undefined || baseValue === '' || baseValue === null) return '';
  const numValue = typeof baseValue === 'string' ? parseFloat(baseValue) : baseValue;
  if (isNaN(numValue)) return String(baseValue);
  const defs = UNIT_DEFINITIONS[type];
  if (!defs || !defs[unitKey]) return String(numValue);
  const def = defs[unitKey];
  return (numValue * def.factor + (def.offset || 0)).toFixed(def.precision);
};

export const toBase = (displayValue: string | number, type: UnitType, unitKey: string): string => {
  const numValue = typeof displayValue === 'string' ? parseFloat(displayValue) : displayValue;
  if (isNaN(numValue)) return String(displayValue);
  const defs = UNIT_DEFINITIONS[type];
  if (!defs || !defs[unitKey]) return String(numValue);
  const def = defs[unitKey];
  const result = (numValue - (def.offset || 0)) / def.factor;
  return parseFloat(result.toPrecision(10)).toString();
};

export type UnitSystem = 'metric' | 'imperial';

const IMPERIAL_DEFAULTS: Partial<Record<UnitType, string>> = {
  length: 'in',
  mass: 'lb',
  force: 'lbf',
  torque: 'lb-in',
  inertia: 'lb·in²',
  power: 'HP',
  linearSpeed: 'in/s',
  linearAcceleration: 'G',
  linearJerk: 'in/s³',
  density: 'lb/in³',
  volume: 'in³',
  temperature: 'F',
};

export const getDefaultUnit = (type: UnitType): string => {
  const defs = UNIT_DEFINITIONS[type];
  if (!defs) return '';
  return Object.keys(defs)[0];
};

export const getDefaultUnitForSystem = (type: UnitType, system: UnitSystem): string => {
  if (system === 'imperial') {
    const imp = IMPERIAL_DEFAULTS[type];
    if (imp && UNIT_DEFINITIONS[type]?.[imp]) {
      return imp;
    }
  }
  return getDefaultUnit(type);
};

export const getUnitsForType = (type: UnitType): string[] => {
  return UNIT_DEFINITIONS[type] ? Object.keys(UNIT_DEFINITIONS[type]) : [];
};

export const formatWithSystemUnit = (
  baseValue: number,
  type: UnitType,
  system: UnitSystem,
  decimals?: number
): string => {
  const unitKey = getDefaultUnitForSystem(type, system);
  const def = UNIT_DEFINITIONS[type]?.[unitKey];
  if (!def || !Number.isFinite(baseValue)) return String(baseValue);
  const converted = baseValue * def.factor + (def.offset || 0);
  return `${converted.toFixed(decimals ?? def.precision)} ${def.label}`;
};
