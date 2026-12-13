import { AxisParameters } from '../types';

export interface InertiaComponent {
  id: string;
  name: string;
  type: 'Solid Cylinder' | 'Hollow Cylinder' | 'Cuboid' | 'Solid Sphere' | 'Hollow Sphere' | 'Solid Cone' | 'User Spec.';
  quantity: number;
  ratio: number;
  mass: number; // kg (Base unit)
  volume: number; // m3 (Base unit)
  material: string;
  density: number; // kg/m3
  // Dimensions (stored in Base Unit: mm)
  d1: number; // Outer Diameter
  d2: number; // Inner Diameter
  h: number; // Height
  w: number; // Width
  l: number; // Length (Depth)
  r_offset: number; // Distance from axis
  inertia: number; // kg cm^2 (Base unit)
}

export const MATERIALS = [
  { name: 'Aluminum', density: 2700 },
  { name: 'Brass', density: 8500 },
  { name: 'Hard Wood (Oak)', density: 750 },
  { name: 'Iron (Cast)', density: 7200 },
  { name: 'Nylon', density: 1150 },
  { name: 'POM (Delrin)', density: 1410 },
  { name: 'Steel (Carbon Tool)', density: 7850 },
  { name: 'Steel (Stainless)', density: 8000 },
  { name: 'User Spec.', density: 0 }
];

export const DEFAULT_INERTIA_ROW: InertiaComponent = {
  id: '1',
  name: 'NewComponent',
  type: 'Solid Cylinder',
  quantity: 1,
  ratio: 1,
  mass: 0,
  volume: 0,
  material: 'Steel (Carbon Tool)',
  density: 7850,
  d1: 100, // 100mm
  d2: 0,
  h: 100, // 100mm
  w: 100,
  l: 100,
  r_offset: 0,
  inertia: 0
};

export function calculateInertiaPhysics(comp: InertiaComponent): InertiaComponent {
  if (comp.type === 'User Spec.') {
    return comp; 
  }

  // 1. Dimensions to SI Units (Meters)
  const d1_m = comp.d1 / 1000;
  const d2_m = comp.d2 / 1000;
  const h_m = comp.h / 1000;
  const w_m = comp.w / 1000;
  const l_m = comp.l / 1000;
  const r_offset_m = comp.r_offset / 1000;

  // 2. Calculate Volume (m^3)
  let vol_m3 = 0;
  if (comp.type === 'Solid Cylinder') {
    const radius = d1_m / 2;
    vol_m3 = Math.PI * Math.pow(radius, 2) * h_m;
  } else if (comp.type === 'Hollow Cylinder') {
    const r_out = d1_m / 2;
    const r_in = d2_m / 2;
    vol_m3 = Math.PI * (Math.pow(r_out, 2) - Math.pow(r_in, 2)) * h_m;
  } else if (comp.type === 'Cuboid') {
    vol_m3 = w_m * l_m * h_m;
  } else if (comp.type === 'Solid Sphere') {
    const radius = d1_m / 2;
    vol_m3 = (4/3) * Math.PI * Math.pow(radius, 3);
  } else if (comp.type === 'Hollow Sphere') {
    const r_out = d1_m / 2;
    const r_in = d2_m / 2;
    vol_m3 = (4/3) * Math.PI * (Math.pow(r_out, 3) - Math.pow(r_in, 3));
  } else if (comp.type === 'Solid Cone') {
    const radius = d1_m / 2;
    vol_m3 = (1/3) * Math.PI * Math.pow(radius, 2) * h_m;
  }

  // 3. Calculate Mass (kg)
  const mass = vol_m3 * comp.density;

  // 4. Calculate Base Inertia (kg*m^2) around Center of Mass
  let I_cm_si = 0;
  if (comp.type === 'Solid Cylinder') {
    const radius = d1_m / 2;
    I_cm_si = 0.5 * mass * Math.pow(radius, 2);
  } else if (comp.type === 'Hollow Cylinder') {
    const r_out = d1_m / 2;
    const r_in = d2_m / 2;
    I_cm_si = 0.5 * mass * (Math.pow(r_out, 2) + Math.pow(r_in, 2));
  } else if (comp.type === 'Cuboid') {
    I_cm_si = (mass * (Math.pow(l_m, 2) + Math.pow(w_m, 2))) / 12;
  } else if (comp.type === 'Solid Sphere') {
    const radius = d1_m / 2;
    I_cm_si = (2/5) * mass * Math.pow(radius, 2);
  } else if (comp.type === 'Hollow Sphere') {
    const r_out = d1_m / 2;
    const r_in = d2_m / 2;
    const num = Math.pow(r_out, 5) - Math.pow(r_in, 5);
    const den = Math.pow(r_out, 3) - Math.pow(r_in, 3);
    if (den > 0) {
      I_cm_si = (2/5) * mass * (num / den);
    }
  } else if (comp.type === 'Solid Cone') {
    const radius = d1_m / 2;
    I_cm_si = (3/10) * mass * Math.pow(radius, 2);
  }

  // 5. Parallel Axis Theorem & Transmission (kg*m^2)
  const I_parallel_si = I_cm_si + (mass * Math.pow(r_offset_m, 2));
  const I_total_si = I_parallel_si * comp.quantity * Math.pow(comp.ratio, 2);

  // 6. Convert SI Inertia (kg*m^2) to App Base Unit (kg*cm^2)
  const I_total_storage = I_total_si * 10000;

  return {
    ...comp,
    volume: vol_m3,
    mass: mass,
    inertia: I_total_storage
  };
}

/* =========================================================================
   COMPREHENSIVE ELECTROMECHANICAL MOTION SIZING & DYNAMICS
   ========================================================================= */

export interface AxisDynamicModel {
  isLinear: boolean;
  totalMovingMassKg: number;
  effectiveRadiusM: number;       // Linear to angular transmission radius r = v / omega
  linearFeedPerRevMm: number;     // Feed per revolution (lead or pi*D)
  massInertiaKgCm2: number;       // Equivalent inertia of translating mass
  mechInertiaKgCm2: number;       // Rotating mechanism parts inertia (screw, pinion, etc.)
  transInertiaKgCm2: number;      // Transmission reflected inertia
  loadSideInertiaKgCm2: number;   // Total inertia on load side (before gearbox)
  gearboxRatio: number;
  gearboxInertiaKgCm2: number;
  motorInertiaKgCm2: number;
  reflectedLoadInertiaKgCm2: number; // Load inertia reflected to motor shaft
  totalInertiaKgCm2: number;      // Total system inertia at motor shaft in kg*cm^2
  totalInertiaKgM2: number;       // Total system inertia at motor shaft in SI (kg*m^2)
  inertiaRatio: number;           // J_reflected_load / J_motor
  gravityForceN: number;          // Gravitational force along axis
  gravityTorqueNm: number;        // Gravitational torque reflected to motor shaft
  frictionForceN: number;         // Friction force
  frictionTorqueNm: number;       // Friction torque reflected to motor shaft
  combinedEfficiency: number;     // Total mechanical efficiency (0 - 1)
}

/**
 * Calculates complete reflected inertia, static gravitational load, 
 * and friction load at the motor shaft according to classical machine dynamics.
 */
export function calculateAxisDynamics(params: AxisParameters & Record<string, any>): AxisDynamicModel {
  const isLinear = params.axisUsage === 'Linear';
  const mechType = params.mechanismType || 'Ball Screw';
  
  // 1. Moving mass evaluation
  const massLoad = parseFloat(String(params.massLoad || 0));
  const slideMass = parseFloat(String(params.slideMass || params.beltMass || params.rackMass || params.chainMass || 0));
  const cwMass = parseFloat(String(params.cwMass || 0));
  const totalMovingMassKg = Math.max(0, massLoad + slideMass);

  // 2. Kinematic transmission constant (Lead / Pitch / Radius)
  let feedPerRevMm = parseFloat(String(params.feedConstant || 0));
  let effRadiusM = 0;

  if (mechType === 'Ball Screw') {
    const leadMm = parseFloat(String(params.screwLead || feedPerRevMm || 10));
    feedPerRevMm = leadMm;
    effRadiusM = (leadMm / 1000) / (2 * Math.PI); // r = p / (2*pi)
  } else if (mechType === 'Belt') {
    const diaMm = parseFloat(String(params.driverDiameter || 0));
    if (diaMm > 0) {
      effRadiusM = (diaMm / 1000) / 2;
      feedPerRevMm = Math.PI * diaMm;
    } else if (feedPerRevMm > 0) {
      effRadiusM = (feedPerRevMm / 1000) / (2 * Math.PI);
    } else {
      effRadiusM = 0.025; // default 50mm dia
      feedPerRevMm = 50 * Math.PI;
    }
  } else if (mechType === 'Rack and Pinion' || mechType === 'Rack & Pinion') {
    const diaMm = parseFloat(String(params.pinionPCD || 0));
    if (diaMm > 0) {
      effRadiusM = (diaMm / 1000) / 2;
      feedPerRevMm = Math.PI * diaMm;
    } else if (feedPerRevMm > 0) {
      effRadiusM = (feedPerRevMm / 1000) / (2 * Math.PI);
    } else {
      effRadiusM = 0.03; // default 60mm PCD
      feedPerRevMm = 60 * Math.PI;
    }
  } else if (mechType === 'Chain and Sprocket') {
    const diaMm = parseFloat(String(params.sprocketPCD || 0));
    effRadiusM = diaMm > 0 ? (diaMm / 1000) / 2 : (feedPerRevMm > 0 ? (feedPerRevMm / 1000) / (2 * Math.PI) : 0.03);
    feedPerRevMm = effRadiusM * 2 * 1000 * Math.PI;
  } else if (mechType === 'Roll Feeder' || mechType === 'Roll Feed') {
    const diaMm = parseFloat(String(params.drivingRollerDia || 0));
    effRadiusM = diaMm > 0 ? (diaMm / 1000) / 2 : (feedPerRevMm > 0 ? (feedPerRevMm / 1000) / (2 * Math.PI) : 0.05);
    feedPerRevMm = effRadiusM * 2 * 1000 * Math.PI;
  } else if (isLinear) {
    effRadiusM = feedPerRevMm > 0 ? (feedPerRevMm / 1000) / (2 * Math.PI) : 0.0159; // 100mm / 2pi
    if (feedPerRevMm <= 0) feedPerRevMm = 100;
  }

  // 3. Translating Mass reflected to rotating load shaft (kg*cm^2):
  // J = m * r^2  (in SI: kg*m^2 -> * 10000 for kg*cm^2)
  let massInertiaKgCm2 = 0;
  if (isLinear && effRadiusM > 0) {
    const massInertiaKgM2 = totalMovingMassKg * Math.pow(effRadiusM, 2);
    massInertiaKgCm2 = massInertiaKgM2 * 10000;
  }

  // 4. Intrinsic rotating mechanism inertia (kg*cm^2)
  const mechInertiaKgCm2 = parseFloat(String(
    params.screwInertia || 
    params.driverInertia || 
    params.sprocketInertia || 
    params.pinionInertia || 
    params.crankInertia || 
    params.rotatingInertia || 
    params.drivingInertia || 0
  ));

  const transInertiaKgCm2 = parseFloat(String(params.transInertia || 0));
  const loadSideInertiaKgCm2 = massInertiaKgCm2 + mechInertiaKgCm2 + transInertiaKgCm2;

  // 5. Gearbox and Motor reflection
  const gearboxRatio = Math.max(0.001, parseFloat(String(params.gearboxRatio || 1)));
  const gearboxInertiaKgCm2 = parseFloat(String(params.gearboxInertia || 0));
  const motorInertiaKgCm2 = parseFloat(String(params.motorInertia || 0));

  const reflectedLoadInertiaKgCm2 = loadSideInertiaKgCm2 / Math.pow(gearboxRatio, 2);
  const totalInertiaKgCm2 = reflectedLoadInertiaKgCm2 + gearboxInertiaKgCm2 + motorInertiaKgCm2;
  const totalInertiaKgM2 = totalInertiaKgCm2 * 0.0001; // kg*cm^2 to kg*m^2

  const inertiaRatio = motorInertiaKgCm2 > 0 ? reflectedLoadInertiaKgCm2 / motorInertiaKgCm2 : 0;

  // 6. Efficiency
  const mechEff = Math.max(0.05, Math.min(1.0, parseFloat(String(params.mechanismEfficiency || 100)) / 100));
  const gbEff = Math.max(0.05, Math.min(1.0, parseFloat(String(params.gearboxEfficiency || 100)) / 100));
  const transEff = Math.max(0.05, Math.min(1.0, parseFloat(String(params.transEfficiency || 100)) / 100));
  const combinedEfficiency = mechEff * gbEff * transEff;

  // 7. Gravity calculations
  const inclineAngleDeg = parseFloat(String(params.inclineAngle || 0));
  const inclineRad = (inclineAngleDeg * Math.PI) / 180;
  const netGravityMassKg = (massLoad + slideMass) - cwMass;
  const gravityForceN = netGravityMassKg * 9.80665 * Math.sin(inclineRad);
  
  // Gravitational torque reflected to motor shaft
  let gravityTorqueNm = 0;
  if (isLinear && effRadiusM > 0) {
    gravityTorqueNm = (gravityForceN * effRadiusM) / gearboxRatio;
  } else if (!isLinear && params.externalTorque) {
    gravityTorqueNm = parseFloat(String(params.externalTorque || 0)) / gearboxRatio;
  }

  // 8. Friction calculations
  const mu = parseFloat(String(params.frictionCoeff || params.kineticFriction || 0));
  const normalForceN = (massLoad + slideMass) * 9.80665 * Math.cos(inclineRad);
  const frictionForceN = (mu * normalForceN) + parseFloat(String(params.frictionForce || params.externalForce || 0));
  
  let frictionTorqueNm = 0;
  if (isLinear && effRadiusM > 0) {
    frictionTorqueNm = (frictionForceN * effRadiusM) / gearboxRatio;
  } else {
    // Rotary friction
    frictionTorqueNm = parseFloat(String(params.kineticFriction || params.frictionForce || 0)) / gearboxRatio;
  }
  const addTorque = parseFloat(String(params.transAddTorque || 0)) / gearboxRatio;
  frictionTorqueNm += addTorque;

  return {
    isLinear,
    totalMovingMassKg,
    effectiveRadiusM: effRadiusM,
    linearFeedPerRevMm: feedPerRevMm,
    massInertiaKgCm2,
    mechInertiaKgCm2,
    transInertiaKgCm2,
    loadSideInertiaKgCm2,
    gearboxRatio,
    gearboxInertiaKgCm2,
    motorInertiaKgCm2,
    reflectedLoadInertiaKgCm2,
    totalInertiaKgCm2,
    totalInertiaKgM2,
    inertiaRatio,
    gravityForceN,
    gravityTorqueNm,
    frictionForceN,
    frictionTorqueNm,
    combinedEfficiency
  };
}

/**
 * Ambient temperature and altitude derating factor according to IEC 60034 standards.
 * Standard servo motors are rated for 40°C ambient and <= 1000m altitude.
 */
export function calculateThermalDerating(ambientTempC: number = 40, altitudeM: number = 1000): number {
  let kT = 1.0;
  if (ambientTempC > 40) {
    kT = 1.0 - 0.012 * (ambientTempC - 40);
  }
  let kh = 1.0;
  if (altitudeM > 1000) {
    kh = 1.0 - 0.008 * ((altitudeM - 1000) / 100);
  }
  const totalDerating = Math.max(0.4, kT * kh);
  return parseFloat(totalDerating.toFixed(3));
}

export function getDetailedThermalDerating(ambientTempC: number = 40, altitudeM: number = 1000) {
  let kT = 1.0;
  if (ambientTempC > 40) {
    kT = Math.max(0.5, 1.0 - 0.012 * (ambientTempC - 40));
  }
  let kh = 1.0;
  if (altitudeM > 1000) {
    kh = Math.max(0.6, 1.0 - 0.008 * ((altitudeM - 1000) / 100));
  }
  const total = Math.max(0.4, kT * kh);
  return {
    totalFactor: parseFloat(total.toFixed(3)),
    tempFactor: parseFloat(kT.toFixed(3)),
    altitudeFactor: parseFloat(kh.toFixed(3))
  };
}

export interface OptimalGearboxRatioResult {
  exactDynamicRatio: number;
  exactSpeedRatio: number;
  recommendedCatalogRatios: Array<{
    ratio: number;
    inertiaRatio: number;
    score: number;
    label: string;
  }>;
}

export function calculateOptimalGearboxRatio(
  loadInertiaKgCm2: number,
  motorInertiaKgCm2: number,
  maxLoadSpeedRpm: number = 500,
  ratedMotorSpeedRpm: number = 3000
): OptimalGearboxRatioResult {
  const Jm = Math.max(motorInertiaKgCm2, 0.01);
  const Jl = Math.max(loadInertiaKgCm2, 0.01);
  
  // Dynamic matching: J_load / (i^2 * J_motor) = 1 => i_dyn = sqrt(Jl / Jm)
  const exactDynamicRatio = parseFloat(Math.sqrt(Jl / Jm).toFixed(2));
  
  // Speed matching: n_motor_rated / n_load_max
  const exactSpeedRatio = maxLoadSpeedRpm > 0 ? parseFloat((ratedMotorSpeedRpm / maxLoadSpeedRpm).toFixed(2)) : 5;

  // Standard planetary gearbox industrial ratios
  const standardRatios = [3, 4, 5, 7, 8, 10, 12, 16, 20, 25, 32, 40, 50, 64, 70, 100];
  
  const recommendedCatalogRatios = standardRatios.map(ratio => {
    const inertiaRatio = parseFloat((Jl / (ratio * ratio * Jm)).toFixed(2));
    // Score based on distance to 1:1 and permissible range [0.5, 10]
    let score = 100 - Math.abs(inertiaRatio - 1.0) * 15;
    if (inertiaRatio > 10) score -= (inertiaRatio - 10) * 8;
    if (inertiaRatio < 0.2) score -= 30;
    score = Math.max(0, Math.min(100, Math.round(score)));

    let label = 'Standard';
    if (Math.abs(inertiaRatio - 1.0) <= 0.5) label = 'Optimal Dynamic Match (1:1)';
    else if (inertiaRatio <= 3.0) label = 'High Performance / Fast Settle';
    else if (inertiaRatio <= 10.0) label = 'General Automation';
    else label = 'High Inertia Mismatch';

    return {
      ratio,
      inertiaRatio,
      score,
      label
    };
  }).sort((a, b) => b.score - a.score);

  return {
    exactDynamicRatio,
    exactSpeedRatio,
    recommendedCatalogRatios
  };
}

/**
 * Calculates Emergency / Max Stop time and distance based on motor peak braking torque.
 */
export function calculateMaxStop(
  totalInertiaKgM2: number,
  maxSpeedRpm: number,
  peakTorqueNm: number,
  frictionTorqueNm: number = 0,
  feedConstantMm: number = 10,
  gearRatio: number = 1,
  isLinear: boolean = false
): { stopTimeSec: number; stopRev: number; stopDistanceMm: number } {
  const omega0 = (maxSpeedRpm * 2 * Math.PI) / 60; // rad/s
  const totalBrakingTorque = Math.max(0.1, peakTorqueNm + Math.abs(frictionTorqueNm));
  const stopTimeSec = (totalInertiaKgM2 * omega0) / totalBrakingTorque;
  const stopRev = (maxSpeedRpm / 60) * 0.5 * stopTimeSec;
  
  let stopDistanceMm = stopRev * 360; // default degrees
  if (isLinear) {
    // Linear stop distance in mm
    stopDistanceMm = (stopRev / gearRatio) * feedConstantMm;
  }

  return {
    stopTimeSec: parseFloat(stopTimeSec.toFixed(3)),
    stopRev: parseFloat(stopRev.toFixed(2)),
    stopDistanceMm: parseFloat(stopDistanceMm.toFixed(1))
  };
}

/**
 * Regenerative braking energy and Braking Resistor sizing for a motion profile.
 */
export function calculateRegenEnergyAndResistor(
  torquesNm: number[],
  speedsRpm: number[],
  dtSec: number,
  cycleTimeSec: number = 10,
  busVoltageV: number = 560
): {
  totalRegenEnergyJoules: number;
  peakRegenPowerWatts: number;
  continuousRegenPowerWatts: number;
  recommendedResistorOhm: number;
} {
  let totalRegenJoules = 0;
  let peakRegenWatts = 0;

  for (let i = 0; i < torquesNm.length; i++) {
    const t = torquesNm[i];
    const n = speedsRpm[i];
    const omega = (n * 2 * Math.PI) / 60;
    const power = t * omega; // Watts (mechanical)

    // Negative power means motor is regenerating (acting as generator)
    if (power < 0) {
      const regenWatts = Math.abs(power);
      totalRegenJoules += regenWatts * dtSec;
      if (regenWatts > peakRegenWatts) {
        peakRegenWatts = regenWatts;
      }
    }
  }

  const effectiveCycle = Math.max(cycleTimeSec, torquesNm.length * dtSec, 0.1);
  const continuousRegenWatts = totalRegenJoules / effectiveCycle;
  
  // Braking chopper turns on typically at 1.15x nominal bus voltage
  const chopperVoltage = busVoltageV * 1.15;
  const recommendedOhm = peakRegenWatts > 10 ? Math.max(10, Math.round((chopperVoltage * chopperVoltage) / (peakRegenWatts * 1.2))) : 50;

  return {
    totalRegenEnergyJoules: parseFloat(totalRegenJoules.toFixed(1)),
    peakRegenPowerWatts: parseFloat(peakRegenWatts.toFixed(1)),
    continuousRegenPowerWatts: parseFloat(continuousRegenWatts.toFixed(1)),
    recommendedResistorOhm: recommendedOhm
  };
}

/**
 * Closed-form analytical Inverse Kinematics for SCARA robot (2R planar arms + Z + Roll).
 * Returns joint values [theta1_deg, theta2_deg, z_mm, roll_deg]
 */
export function solveScaraIK(
  x: number, 
  y: number, 
  z: number, 
  rzDeg: number = 0,
  l1: number = 250, 
  l2: number = 250
): { theta1Deg: number; theta2Deg: number; zMm: number; rollDeg: number; reachable: boolean } {
  const d2 = x * x + y * y;
  const cosTheta2 = (d2 - l1 * l1 - l2 * l2) / (2 * l1 * l2);

  if (cosTheta2 < -1.0001 || cosTheta2 > 1.0001) {
    return { theta1Deg: 0, theta2Deg: 0, zMm: z, rollDeg: rzDeg, reachable: false };
  }

  const clampedCos = Math.max(-1, Math.min(1, cosTheta2));
  // Right-arm elbow configuration (positive sin)
  const sinTheta2 = Math.sqrt(1 - clampedCos * clampedCos);
  const theta2Rad = Math.atan2(sinTheta2, clampedCos);

  const k1 = l1 + l2 * clampedCos;
  const k2 = l2 * sinTheta2;
  const theta1Rad = Math.atan2(y, x) - Math.atan2(k2, k1);

  const t1Deg = (theta1Rad * 180) / Math.PI;
  const t2Deg = (theta2Rad * 180) / Math.PI;
  const rollDeg = rzDeg - (t1Deg + t2Deg);

  return {
    theta1Deg: parseFloat(t1Deg.toFixed(2)),
    theta2Deg: parseFloat(t2Deg.toFixed(2)),
    zMm: z,
    rollDeg: parseFloat(rollDeg.toFixed(2)),
    reachable: true
  };
}

export interface BearingLifeResult {
  equivalentRadialForceN: number;
  averageSpeedRpm: number;
  lifeHours: number;
  lifeYears: number; // based on 4000 operating hours per year (2 shifts x 250 days)
  status: 'optimal' | 'acceptable' | 'critical';
  warningMessage?: string;
}

/**
 * Calculates bearing theoretical service life (L10h) based on ISO 281 dynamic load spectrum.
 * 
 * L10h = L10h_catalog * (n_catalog / n_avg) * (F_r_catalog / F_r_eq)^p
 * 
 * where p = 3 for ball bearings (standard for servo motors and planetary output)
 */
export function calculateEquivalentBearingLife(
  catalogNominalLifeHours: number = 20000,
  catalogPermissibleRadialForceN: number = 1000,
  catalogSpeedRpm: number = 3000,
  actualRadialForceN: number = 500,
  actualAverageSpeedRpm: number = 1500,
  bearingType: 'ball' | 'roller' = 'ball'
): BearingLifeResult {
  const p = bearingType === 'ball' ? 3.0 : 10.0 / 3.0;

  const nAvg = Math.max(actualAverageSpeedRpm, 1);
  const nCat = Math.max(catalogSpeedRpm, 100);
  const frPerm = Math.max(catalogPermissibleRadialForceN, 1);
  const frEq = Math.max(actualRadialForceN, 1);

  // Speed factor: lower average speed increases bearing lifetime proportionally
  const speedFactor = nCat / nAvg;
  // Load factor: lifetime depends on the p-th power of load ratio
  const loadFactor = Math.pow(frPerm / frEq, p);

  let lifeHours = catalogNominalLifeHours * speedFactor * loadFactor;
  // Cap at grease/lubricant fatigue limit (100,000 h)
  lifeHours = Math.min(Math.max(lifeHours, 50), 100000);

  const lifeYears = parseFloat((lifeHours / 4000).toFixed(1)); // 4000 h/year = 16h/day * 250d

  let status: 'optimal' | 'acceptable' | 'critical' = 'optimal';
  let warningMessage: string | undefined = undefined;

  if (lifeHours < 10000) {
    status = 'critical';
    warningMessage = 'Critical bearing life (< 10,000 h). Risk of premature fatigue; consider reducing radial load or selecting larger frame size.';
  } else if (lifeHours < 20000) {
    status = 'acceptable';
    warningMessage = 'Acceptable bearing life, but below 20,000 h standard industrial target. Periodic maintenance recommended.';
  }

  return {
    equivalentRadialForceN: parseFloat(frEq.toFixed(1)),
    averageSpeedRpm: parseFloat(nAvg.toFixed(0)),
    lifeHours: parseFloat(lifeHours.toFixed(0)),
    lifeYears,
    status,
    warningMessage
  };
}

// ============================================================================
// 1. 2-MASS DYNAMIC FLEXIBILITY & MECHANICAL RESONANCE ANALYSIS
// ============================================================================

export interface TwoMassResonanceResult {
  inertiaRatio: number;
  antiResonanceFreqHz: number;
  resonanceFreqHz: number;
  recommendedBandwidthHz: number;
  dampingRatio: number;
  notchFilter: {
    centerFrequencyHz: number;
    widthHz: number;
    attenuationDb: number;
    qualityFactorQ: number;
  };
  frequencyResponse: Array<{
    frequencyHz: number;
    magnitudeDb: number;
    phaseDeg: number;
  }>;
  status: 'stiff' | 'moderate' | 'flexible' | 'critical';
  recommendations: string[];
}

/**
 * Computes 2-mass mechanical resonance and anti-resonance frequencies,
 * Bode magnitude/phase response, and recommended drive notch filter parameters.
 */
export function calculateTwoMassResonance(
  motorInertiaKgCm2: number = 2.5,
  reflectedLoadInertiaKgCm2: number = 7.5,
  torsionalStiffnessNmPerArcmin: number = 10,
  dampingCoeff: number = 0.05
): TwoMassResonanceResult {
  // Convert kg·cm² to kg·m²
  const Jm = Math.max(motorInertiaKgCm2 * 1e-4, 1e-6);
  const Jl = Math.max(reflectedLoadInertiaKgCm2 * 1e-4, 1e-6);
  // Convert Nm/arcmin to Nm/rad (1 rad = 180 * 60 / pi arcmin ≈ 3437.75 arcmin)
  const Ct = Math.max(torsionalStiffnessNmPerArcmin * (180 * 60 / Math.PI), 10);

  const inertiaRatio = parseFloat((Jl / Jm).toFixed(2));

  // Anti-resonance: omega_anti = sqrt(Ct / Jl)
  const omegaAnti = Math.sqrt(Ct / Jl);
  const fAnti = parseFloat((omegaAnti / (2 * Math.PI)).toFixed(1));

  // Resonance: omega_res = sqrt(Ct * (Jm + Jl) / (Jm * Jl))
  const omegaRes = Math.sqrt(Ct * (Jm + Jl) / (Jm * Jl));
  const fRes = parseFloat((omegaRes / (2 * Math.PI)).toFixed(1));

  // Recommended velocity loop bandwidth (typically bounded by anti-resonance / 3)
  const recommendedBandwidthHz = parseFloat(Math.min(fAnti / 3, 120).toFixed(1));

  // Notch filter parameters
  const notchWidthHz = parseFloat((fRes * 0.2).toFixed(1));
  const qualityFactorQ = parseFloat((fRes / notchWidthHz).toFixed(2));
  const attenuationDb = -18; // standard notch suppression depth

  // Generate Frequency Response (Bode Plot) from 10 Hz to 1500 Hz
  const frequencyResponse: Array<{ frequencyHz: number; magnitudeDb: number; phaseDeg: number }> = [];
  const minFreq = 10;
  const maxFreq = 1500;
  const numPoints = 80;

  for (let i = 0; i <= numPoints; i++) {
    // Logarithmic frequency spacing
    const freq = Math.round(minFreq * Math.pow(maxFreq / minFreq, i / numPoints));
    const omega = 2 * Math.PI * freq;

    // Transfer function G(s) = Theta_m(s) / T_m(s) for 2-mass system
    const num = Ct - Jl * omega * omega;
    const denReal = -Jm * Jl * Math.pow(omega, 4) + Ct * (Jm + Jl) * omega * omega;
    const dampingTerm = 2 * dampingCoeff * omega * Ct;

    const magRatio = Math.abs(num) / Math.sqrt(denReal * denReal + dampingTerm * dampingTerm + 1e-6);
    // Baseline reference normalization
    const magDb = parseFloat((20 * Math.log10(Math.max(magRatio * 1e4, 0.001))).toFixed(1));
    const phaseDeg = parseFloat((-Math.atan2(dampingTerm, num) * (180 / Math.PI)).toFixed(1));

    frequencyResponse.push({ frequencyHz: freq, magnitudeDb: magDb, phaseDeg });
  }

  // Assess mechanical coupling stiffness
  let status: 'stiff' | 'moderate' | 'flexible' | 'critical' = 'stiff';
  const recommendations: string[] = [];

  if (fRes < 80) {
    status = 'critical';
    recommendations.push(`Critical resonance frequency (${fRes} Hz < 80 Hz). High risk of mechanical self-oscillation.`);
    recommendations.push('Increase transmission rigidity (e.g. larger gearbox frame size, shorter belt or direct coupling).');
  } else if (fRes < 200) {
    status = 'flexible';
    recommendations.push(`Flexible mechanical drivetrain (${fRes} Hz). Velocity loop bandwidth restricted to ~${recommendedBandwidthHz} Hz.`);
    recommendations.push(`Configure Drive Notch Filter at ${fRes} Hz (Q=${qualityFactorQ}, depth -18 dB).`);
  } else if (fRes < 450) {
    status = 'moderate';
    recommendations.push(`Moderate rigidity system. Achievable bandwidth: ${recommendedBandwidthHz} Hz.`);
    recommendations.push(`Optional low-pass / notch filter at ${fRes} Hz to prevent acoustic noise.`);
  } else {
    status = 'stiff';
    recommendations.push(`Highly rigid direct electromechanical coupling (${fRes} Hz). Excellent dynamic response.`);
  }

  return {
    inertiaRatio,
    antiResonanceFreqHz: fAnti,
    resonanceFreqHz: fRes,
    recommendedBandwidthHz,
    dampingRatio: dampingCoeff,
    notchFilter: {
      centerFrequencyHz: fRes,
      widthHz: notchWidthHz,
      attenuationDb,
      qualityFactorQ
    },
    frequencyResponse,
    status,
    recommendations
  };
}

// ============================================================================
// 2. CONTINUOUS DYNAMIC THERMAL SIMULATION (2-BODY THERMAL ODE MODEL)
// ============================================================================

export interface ThermalSimulationResult {
  ambientTempC: number;
  windingLimitTempC: number;
  maxWindingTempC: number;
  maxFrameTempC: number;
  steadyStateWindingTempC: number;
  tempMarginC: number;
  maxI2tPercent: number;
  status: 'safe' | 'warning' | 'trip';
  timeSeries: Array<{
    timeSec: number;
    torqueNm: number;
    windingTempC: number;
    frameTempC: number;
    i2tPercent: number;
  }>;
  summaryMessage: string;
}

/**
 * Simulates dynamic thermal behavior of the servomotor using a 2-body lumped parameter model:
 * Body 1: Copper Winding (fast time constant tau_w ~ 30s)
 * Body 2: Stator/Frame & Casing (slow time constant tau_f ~ 600s)
 */
export function simulateDynamicThermalProfile(
  ratedTorqueNm: number = 7.5,
  peakTorqueNm: number = 18.0,
  ambientTempC: number = 40,
  insulationClass: string = 'Class F (155°C)',
  cycleTimeSec: number = 5.0,
  torqueProfilePoints: Array<{ t: number; torqueNm: number }> = [],
  numberOfCycles: number = 4
): ThermalSimulationResult {
  const windingLimit = insulationClass.includes('H') ? 180 : 155;
  const tauWindingSec = 35.0; // Winding thermal time constant
  const tauFrameSec = 450.0;  // Frame thermal time constant
  const ratedTempRise = 100.0; // Nominal temperature rise at rated continuous torque

  // If no detailed points provided, synthesize a representative trapezoidal torque profile
  let basePoints = torqueProfilePoints;
  if (!basePoints || basePoints.length < 2) {
    basePoints = [
      { t: 0, torqueNm: peakTorqueNm * 0.8 },
      { t: cycleTimeSec * 0.2, torqueNm: ratedTorqueNm * 0.6 },
      { t: cycleTimeSec * 0.6, torqueNm: -peakTorqueNm * 0.7 },
      { t: cycleTimeSec * 0.8, torqueNm: 0 },
      { t: cycleTimeSec, torqueNm: 0 }
    ];
  }

  const dt = 0.1; // 100ms simulation time step
  const totalTime = cycleTimeSec * numberOfCycles;
  const steps = Math.ceil(totalTime / dt);

  const timeSeries: Array<{
    timeSec: number;
    torqueNm: number;
    windingTempC: number;
    frameTempC: number;
    i2tPercent: number;
  }> = [];

  let Tw = ambientTempC;
  let Tf = ambientTempC;
  let i2tAccumulator = 0; // Inverter I²t accumulator (0 to 100%)

  let maxWinding = Tw;
  let maxFrame = Tf;
  let maxI2t = 0;

  for (let step = 0; step <= steps; step++) {
    const t = step * dt;
    const cycleT = t % cycleTimeSec;

    // Interpolate torque at current cycle time
    let currentTorque = 0;
    for (let i = 0; i < basePoints.length - 1; i++) {
      if (cycleT >= basePoints[i].t && cycleT <= basePoints[i + 1].t) {
        const segSpan = basePoints[i + 1].t - basePoints[i].t;
        const alpha = segSpan > 0 ? (cycleT - basePoints[i].t) / segSpan : 0;
        currentTorque = basePoints[i].torqueNm + alpha * (basePoints[i + 1].torqueNm - basePoints[i].torqueNm);
        break;
      }
    }

    // Joule losses are proportional to (T / T_rated)²
    const lossRatio = Math.pow(Math.abs(currentTorque) / Math.max(ratedTorqueNm, 0.1), 2);
    const targetWindingTemp = Tf + ratedTempRise * lossRatio * 0.45;
    const targetFrameTemp = ambientTempC + ratedTempRise * lossRatio * 0.55;

    // Differential ODE updates: dTw/dt = (T_target - Tw) / tau
    Tw += ((targetWindingTemp - Tw) / tauWindingSec) * dt;
    Tf += ((targetFrameTemp - Tf) / tauFrameSec) * dt;

    // Inverter I²t accumulator simulation
    const currentRatio = Math.abs(currentTorque) / Math.max(ratedTorqueNm, 0.1);
    if (currentRatio > 1.0) {
      i2tAccumulator += (Math.pow(currentRatio, 2) - 1.0) * (dt / 10.0) * 100;
    } else {
      i2tAccumulator -= (1.0 - Math.pow(currentRatio, 2)) * (dt / 15.0) * 100;
    }
    i2tAccumulator = Math.min(Math.max(i2tAccumulator, 0), 100);

    maxWinding = Math.max(maxWinding, Tw);
    maxFrame = Math.max(maxFrame, Tf);
    maxI2t = Math.max(maxI2t, i2tAccumulator);

    // Record data points (decimate for smooth UI performance)
    if (step % 2 === 0 || step === steps) {
      timeSeries.push({
        timeSec: parseFloat(t.toFixed(1)),
        torqueNm: parseFloat(currentTorque.toFixed(2)),
        windingTempC: parseFloat(Tw.toFixed(1)),
        frameTempC: parseFloat(Tf.toFixed(1)),
        i2tPercent: parseFloat(i2tAccumulator.toFixed(1))
      });
    }
  }

  const tempMarginC = parseFloat((windingLimit - maxWinding).toFixed(1));
  let status: 'safe' | 'warning' | 'trip' = 'safe';
  let summaryMessage = 'Motor thermal equilibrium is within certified insulation class limits.';

  if (maxWinding >= windingLimit || maxI2t >= 95) {
    status = 'trip';
    summaryMessage = `THERMAL OVERLOAD: Winding temperature (${maxWinding.toFixed(0)}°C) exceeds ${insulationClass} limit (${windingLimit}°C). Drive I²t trip imminent.`;
  } else if (tempMarginC < 15 || maxI2t > 75) {
    status = 'warning';
    summaryMessage = `Thermal warning: Low safety margin (${tempMarginC}°C to limit). Consider forced air ventilation or increasing cycle dwell time.`;
  }

  return {
    ambientTempC,
    windingLimitTempC: windingLimit,
    maxWindingTempC: parseFloat(maxWinding.toFixed(1)),
    maxFrameTempC: parseFloat(maxFrame.toFixed(1)),
    steadyStateWindingTempC: parseFloat(Tw.toFixed(1)),
    tempMarginC,
    maxI2tPercent: parseFloat(maxI2t.toFixed(1)),
    status,
    timeSeries,
    summaryMessage
  };
}

// ============================================================================
// 3. MOTOR POWER CABLE SIZING & VOLTAGE DROP CALCULATION
// ============================================================================

export interface CableSizingResult {
  cableLengthM: number;
  ratedCurrentA: number;
  recommendedSectionMm2: number;
  conductorResistanceOhm: number;
  voltageDropV: number;
  voltageDropPercent: number;
  capacitiveLeakageCurrentA: number;
  copperHeatLossWatts: number;
  isCompliant: boolean;
  statusText: string;
}

/**
 * Calculates industrial motor power cable sizing, AC resistance, inductive reactance,
 * voltage drop (IEC 60204-1 / IEC 60364-5-52), and high-frequency PWM capacitive leakage.
 */
export function calculateMotorCableSizing(
  ratedCurrentA: number = 8.5,
  peakCurrentA: number = 22.0,
  cableLengthM: number = 15.0,
  supplyVoltageV: number = 400.0,
  pwmFrequencyKhz: number = 8.0,
  ambientTempC: number = 40.0,
  cableType: 'PVC' | 'PUR_FLEX' = 'PUR_FLEX'
): CableSizingResult {
  // Standard metric conductor cross-sections (mm²)
  const standardSections = [1.5, 2.5, 4.0, 6.0, 10.0, 16.0, 25.0, 35.0];
  // Base current carrying capacity in free air / cable track at 30°C (Amps)
  const baseAmpacities = [17.5, 24.0, 32.0, 41.0, 57.0, 76.0, 101.0, 125.0];

  // Thermal derating factor for ambient temperature
  const tempDerating = ambientTempC > 30 ? Math.sqrt((70 - ambientTempC) / (70 - 30)) : 1.0;
  // Cable carrier chain continuous flex derating
  const flexDerating = cableType === 'PUR_FLEX' ? 0.85 : 0.95;
  const netDerating = Math.max(tempDerating * flexDerating, 0.5);

  // Find minimum conductor section satisfying continuous thermal limit
  let selectedIdx = 0;
  for (let i = 0; i < standardSections.length; i++) {
    const deratedCapacity = baseAmpacities[i] * netDerating;
    if (deratedCapacity >= ratedCurrentA) {
      selectedIdx = i;
      break;
    }
  }

  // Check voltage drop constraint (must be <= 3.0% under continuous rated current)
  const cosPhi = 0.82;
  const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
  const copperResistivity = 0.0178; // ohm * mm² / m at 20°C
  const tempCorrection = 1 + 0.00393 * (ambientTempC + 20 - 20); // Resistance at operating temp

  let sectionMm2 = standardSections[selectedIdx];
  let rCable = 0;
  let deltaU = 0;
  let deltaUPercent = 0;

  for (let i = selectedIdx; i < standardSections.length; i++) {
    sectionMm2 = standardSections[i];
    rCable = (copperResistivity * tempCorrection * cableLengthM) / sectionMm2;
    const xCable = 0.08e-3 * cableLengthM; // Reactance ~ 0.08 mOhm/m
    // Three-phase voltage drop: Delta U = sqrt(3) * I * (R*cosPhi + X*sinPhi)
    deltaU = Math.sqrt(3) * ratedCurrentA * (rCable * cosPhi + xCable * sinPhi);
    deltaUPercent = (deltaU / supplyVoltageV) * 100;

    if (deltaUPercent <= 3.0) {
      selectedIdx = i;
      break;
    }
  }

  // Capacitive charging current from PWM switching: I_cap = 2 * pi * f_pwm * C_cable * U / sqrt(3)
  const cableCapacitancePerM = 150e-12; // ~150 pF/m for shielded 4-core servo cable
  const totalCapacitance = cableCapacitancePerM * cableLengthM;
  const capCurrent = 2 * Math.PI * (pwmFrequencyKhz * 1000) * totalCapacitance * (supplyVoltageV / Math.sqrt(3));

  // Conductor copper losses (3 phases): P_cu = 3 * I² * R
  const copperHeatLossWatts = 3 * Math.pow(ratedCurrentA, 2) * rCable;

  const isCompliant = deltaUPercent <= 3.0;
  const statusText = isCompliant
    ? `Conductor ${sectionMm2} mm² compliant (ΔU = ${deltaUPercent.toFixed(2)}% ≤ 3.0%).`
    : `Attention: Voltage drop exceeds 3.0% threshold. Larger conductor recommended.`;

  return {
    cableLengthM,
    ratedCurrentA,
    recommendedSectionMm2: sectionMm2,
    conductorResistanceOhm: parseFloat(rCable.toFixed(3)),
    voltageDropV: parseFloat(deltaU.toFixed(2)),
    voltageDropPercent: parseFloat(deltaUPercent.toFixed(2)),
    capacitiveLeakageCurrentA: parseFloat(capCurrent.toFixed(2)),
    copperHeatLossWatts: parseFloat(copperHeatLossWatts.toFixed(1)),
    isCompliant,
    statusText
  };
}

// ============================================================================
// 4. SHARED DC BUS MULTI-AXIS ENERGY BALANCE & CAPACITOR SIZING
// ============================================================================

export interface SharedDcBusResult {
  totalMotoringEnergyKj: number;
  totalBrakingEnergyKj: number;
  sharedReusedEnergyKj: number;
  directExchangePercent: number;
  peakMotoringPowerKw: number;
  peakRegenerativePowerKw: number;
  requiredCapacitorModuleUf: number;
  annualEnergySavedKwh: number;
  annualCostSavedEur: number;
  annualCo2AvoidedKg: number;
  timeSeries: Array<{
    timeSec: number;
    motoringPowerKw: number;
    regenerativePowerKw: number;
    netBusPowerKw: number;
  }>;
  summaryMessage: string;
}

/**
 * Computes multi-axis aggregate DC bus power balance, energy shared directly between
 * motoring and regenerating axes, capacitor module sizing, and annual Green Motion savings.
 */
export function calculateSharedDcBusEnergy(
  axisPowerCurves: Array<{ axisName: string; timePoints: number[]; powerWatts: number[] }>,
  cycleTimeSec: number = 5.0,
  nominalBusVoltageV: number = 540.0,
  chopperBrakingVoltageV: number = 680.0,
  operatingHoursPerYear: number = 4000.0,
  electricityCostPerKwh: number = 0.22
): SharedDcBusResult {
  const dt = 0.05;
  const steps = Math.ceil(cycleTimeSec / dt);

  const timeSeries: Array<{
    timeSec: number;
    motoringPowerKw: number;
    regenerativePowerKw: number;
    netBusPowerKw: number;
  }> = [];

  let totalMotoringJoules = 0;
  let totalBrakingJoules = 0;
  let netEnergyJoules = 0;
  let peakMotoringW = 0;
  let peakBrakingW = 0;

  for (let s = 0; s <= steps; s++) {
    const t = s * dt;
    let stepMotoringW = 0;
    let stepBrakingW = 0;

    for (const axis of axisPowerCurves) {
      if (axis.powerWatts && axis.powerWatts.length > 0) {
        const idx = Math.min(Math.floor((t / cycleTimeSec) * axis.powerWatts.length), axis.powerWatts.length - 1);
        const p = axis.powerWatts[idx] || 0;
        if (p > 0) stepMotoringW += p;
        else stepBrakingW += Math.abs(p);
      }
    }

    // Net power on DC bus (positive = net draw from grid, negative = surplus braking)
    const netPowerW = stepMotoringW - stepBrakingW;

    totalMotoringJoules += stepMotoringW * dt;
    totalBrakingJoules += stepBrakingW * dt;
    netEnergyJoules += Math.max(netPowerW, 0) * dt;

    peakMotoringW = Math.max(peakMotoringW, stepMotoringW);
    peakBrakingW = Math.max(peakBrakingW, stepBrakingW);

    if (s % 2 === 0 || s === steps) {
      timeSeries.push({
        timeSec: parseFloat(t.toFixed(2)),
        motoringPowerKw: parseFloat((stepMotoringW / 1000).toFixed(2)),
        regenerativePowerKw: parseFloat((stepBrakingW / 1000).toFixed(2)),
        netBusPowerKw: parseFloat((netPowerW / 1000).toFixed(2))
      });
    }
  }

  // Energy directly exchanged between braking and motoring axes
  const independentConsumptionJoules = totalMotoringJoules;
  const sharedConsumptionJoules = netEnergyJoules;
  const sharedReusedJoules = Math.max(0, independentConsumptionJoules - sharedConsumptionJoules);
  const directExchangePercent = totalBrakingJoules > 0
    ? parseFloat(Math.min((sharedReusedJoules / totalBrakingJoules) * 100, 100).toFixed(1))
    : 0;

  // External capacitance needed to store remaining un-exchanged kinetic energy:
  // Delta E = 0.5 * C * (V_chopper² - V_bus²)
  const surplusBrakingJoules = Math.max(0, totalBrakingJoules - sharedReusedJoules);
  const deltaV2 = Math.pow(chopperBrakingVoltageV, 2) - Math.pow(nominalBusVoltageV, 2);
  const requiredCapacitanceFarads = deltaV2 > 0 ? (2 * surplusBrakingJoules) / deltaV2 : 0;
  const requiredCapacitanceUf = parseFloat((requiredCapacitanceFarads * 1e6).toFixed(0));

  // Annual savings calculation
  const cyclesPerHour = 3600 / cycleTimeSec;
  const annualEnergySavedKwh = parseFloat(((sharedReusedJoules * cyclesPerHour * operatingHoursPerYear) / 3.6e6).toFixed(1));
  const annualCostSavedEur = parseFloat((annualEnergySavedKwh * electricityCostPerKwh).toFixed(2));
  const annualCo2AvoidedKg = parseFloat((annualEnergySavedKwh * 0.38).toFixed(1)); // 0.38 kg CO2/kWh EU grid average

  const summaryMessage = directExchangePercent > 0
    ? `Shared DC Bus allows ${directExchangePercent}% of regeneration energy to be directly reused by motoring axes, saving ${annualEnergySavedKwh.toLocaleString()} kWh/year.`
    : 'No temporal overlap between motoring and regenerating axes. External capacitor module or brake resistor recommended.';

  return {
    totalMotoringEnergyKj: parseFloat((totalMotoringJoules / 1000).toFixed(1)),
    totalBrakingEnergyKj: parseFloat((totalBrakingJoules / 1000).toFixed(1)),
    sharedReusedEnergyKj: parseFloat((sharedReusedJoules / 1000).toFixed(1)),
    directExchangePercent,
    peakMotoringPowerKw: parseFloat((peakMotoringW / 1000).toFixed(2)),
    peakRegenerativePowerKw: parseFloat((peakBrakingW / 1000).toFixed(2)),
    requiredCapacitorModuleUf: Math.max(requiredCapacitanceUf, 470),
    annualEnergySavedKwh,
    annualCostSavedEur,
    annualCo2AvoidedKg,
    timeSeries,
    summaryMessage
  };
}

// ============================================================================
// 5. INTELLIGENT TRANSMISSION RATIO OPTIMIZER (i_opt SOLVER)
// ============================================================================

export interface GearboxOptimizationOption {
  vendor: string;
  model: string;
  ratio: number;
  inertiaRatio: number;
  requiredRmsTorqueNm: number;
  requiredPeakTorqueNm: number;
  maxMotorSpeedRpm: number;
  efficiencyPercent: number;
  torqueMarginPercent: number;
  overallScore: number; // 0 to 100
  badge: 'Best Overall' | 'Most Dynamic' | 'Lowest Energy' | 'Best Cost' | 'Alternative';
  massKg: number;
}

/**
 * Automatically evaluates all available gearboxes and ratios in catalog to find
 * optimal transmission solutions balancing inertia matching, motor RMS torque, and efficiency.
 */
export function findOptimalGearboxRatios(
  catalogGearboxes: any[],
  appReflectedInertiaKgCm2: number,
  motorInertiaKgCm2: number,
  ratedSpeedRpm: number,
  peakSpeedRpm: number,
  peakTorqueNm: number
): GearboxOptimizationOption[] {
  const candidates: GearboxOptimizationOption[] = [];

  for (const gb of catalogGearboxes) {
    const ratio = gb.ratio || 1;
    if (ratio <= 0) continue;

    // Reflected inertia at motor shaft: J_ref = J_app / i² + J_gb
    const gbInertia = gb.inertia || 0.1;
    const motorReflectedInertia = (appReflectedInertiaKgCm2 / (ratio * ratio)) + gbInertia;
    const inertiaRatio = motorInertiaKgCm2 > 0 ? motorReflectedInertia / motorInertiaKgCm2 : 10;

    // Required torque: peak load torque scales as 1/i plus inertia acceleration
    const eff = (gb.efficiency || 97) / 100;
    const motorPeakTorque = (peakTorqueNm / (ratio * eff));
    const motorRmsTorque = motorPeakTorque * 0.72;
    const motorPeakSpeed = peakSpeedRpm * ratio;

    // Check mechanical limits of gearbox
    if (gb.maxAccelerationTorque && peakTorqueNm > gb.maxAccelerationTorque) continue;
    if (gb.maxInputSpeed && motorPeakSpeed > gb.maxInputSpeed) continue;

    // Scoring metrics (higher is better, 0 to 100):
    // 1. Inertia match: ideal is J_L/i² ≈ J_M (ratio 1:1 to 4:1)
    const inertiaScore = Math.max(0, 100 - Math.abs(inertiaRatio - 2.5) * 15);
    // 2. Torque utilization (prefer motor torque within 50% - 85% of motor rating)
    const torqueMargin = gb.nominalTorque ? ((gb.nominalTorque - (motorRmsTorque * ratio)) / gb.nominalTorque) * 100 : 30;
    const torqueScore = Math.min(Math.max(torqueMargin, 0), 100);
    // 3. Efficiency
    const effScore = eff * 100;

    const overallScore = parseFloat((inertiaScore * 0.45 + torqueScore * 0.35 + effScore * 0.20).toFixed(1));

    candidates.push({
      vendor: gb.vendor,
      model: gb.model,
      ratio,
      inertiaRatio: parseFloat(inertiaRatio.toFixed(1)),
      requiredRmsTorqueNm: parseFloat(motorRmsTorque.toFixed(2)),
      requiredPeakTorqueNm: parseFloat(motorPeakTorque.toFixed(2)),
      maxMotorSpeedRpm: Math.round(motorPeakSpeed),
      efficiencyPercent: Math.round(eff * 100),
      torqueMarginPercent: parseFloat(Math.max(torqueMargin, 0).toFixed(1)),
      overallScore,
      badge: 'Alternative',
      massKg: gb.mass || 1.8
    });
  }

  // Sort by overall score descending
  candidates.sort((a, b) => b.overallScore - a.overallScore);

  // Assign distinct badges to top solutions
  if (candidates.length > 0) candidates[0].badge = 'Best Overall';
  if (candidates.length > 1) {
    const mostDynamic = [...candidates].sort((a, b) => a.inertiaRatio - b.inertiaRatio)[0];
    if (mostDynamic !== candidates[0]) mostDynamic.badge = 'Most Dynamic';
  }
  if (candidates.length > 2) {
    const lowestEnergy = [...candidates].sort((a, b) => b.efficiencyPercent - a.efficiencyPercent)[0];
    if (lowestEnergy !== candidates[0] && lowestEnergy.badge === 'Alternative') lowestEnergy.badge = 'Lowest Energy';
  }

  return candidates.slice(0, 5);
}

// ============================================================================
// 6. MECHANICAL TRANSMISSION FATIGUE (BALL SCREW, TIMING BELT, RACK & PINION)
// ============================================================================

export type ScrewBearingSupport = 'fixed-free' | 'simple-simple' | 'fixed-simple' | 'fixed-fixed';

export interface BallScrewFatigueResult {
  rootDiameterMm: number;
  criticalWhirlingSpeedRpm: number;
  permissibleSpeedRpm: number;
  eulerBucklingForceN: number;
  bucklingSafetyFactor: number;
  nutFatigueLifeHours: number;
  isSpeedSafe: boolean;
  isBucklingSafe: boolean;
  statusText: string;
}

/**
 * Calculates Ball Screw critical whirling speed (resonance), Euler buckling
 * compression limit, and nut fatigue life (ISO 3408).
 */
export function calculateBallScrewFatigue(
  nominalDiameterMm: number = 25,
  leadMm: number = 10,
  unsupportedLengthMm: number = 800,
  supportType: ScrewBearingSupport = 'fixed-simple',
  axialForceMaxN: number = 2500,
  axialForceMeanN: number = 900,
  operatingSpeedRpm: number = 2000,
  dynamicLoadRatingCaN: number = 18500
): BallScrewFatigueResult {
  // Screw root core diameter: d_root ≈ d_nom - 1.1 * lead/pi or ~ d_nom - 3mm
  const rootDiameterMm = Math.max(nominalDiameterMm - 3.5, 5);
  const lengthM = unsupportedLengthMm / 1000;

  // Support boundary condition factors for whirling resonance and buckling
  let fn = 1.5;  // Whirling speed factor
  let fb = 2.05; // Euler buckling factor

  if (supportType === 'fixed-free') {
    fn = 0.34;
    fb = 0.25;
  } else if (supportType === 'simple-simple') {
    fn = 0.97;
    fb = 1.0;
  } else if (supportType === 'fixed-fixed') {
    fn = 2.19;
    fb = 4.05;
  }

  // 1. Critical Whirling Speed (ISO 3408): n_crit = fn * (d_root / L²) * 10^7 [RPM]
  const criticalWhirlingSpeedRpm = Math.round(fn * (rootDiameterMm / (lengthM * lengthM)) * 1000);
  const permissibleSpeedRpm = Math.round(criticalWhirlingSpeedRpm * 0.8);

  // 2. Euler Buckling Force: F_buckling = fb * (d_root^4 / L²) * 10^4 [N]
  const eulerBucklingForceN = Math.round(fb * (Math.pow(rootDiameterMm, 4) / (lengthM * lengthM)) * 10);
  const bucklingSafetyFactor = parseFloat((eulerBucklingForceN / Math.max(axialForceMaxN, 1)).toFixed(2));

  // 3. Nut L10h Fatigue Life (ISO 3408): L10h = (10^6 / (60 * n_avg)) * (Ca / Fm)^3 [hours]
  const speed = Math.max(operatingSpeedRpm, 1);
  const loadRatio = dynamicLoadRatingCaN / Math.max(axialForceMeanN, 1);
  let nutLifeHours = (1e6 / (60 * speed)) * Math.pow(loadRatio, 3);
  nutLifeHours = Math.min(Math.max(Math.round(nutLifeHours), 100), 100000);

  const isSpeedSafe = operatingSpeedRpm <= permissibleSpeedRpm;
  const isBucklingSafe = bucklingSafetyFactor >= 2.0;

  let statusText = 'Ball screw operating within ISO 3408 critical speed and buckling limits.';
  if (!isSpeedSafe && !isBucklingSafe) {
    statusText = 'CRITICAL: Operating speed exceeds resonance limit and axial load exceeds buckling limit!';
  } else if (!isSpeedSafe) {
    statusText = `Speed warning: Operating speed (${operatingSpeedRpm} RPM) exceeds permissible limit (${permissibleSpeedRpm} RPM). Risk of severe whirling vibration.`;
  } else if (!isBucklingSafe) {
    statusText = `Buckling warning: Axial compressive load exceeds Euler stability limit (Safety factor ${bucklingSafetyFactor} < 2.0).`;
  }

  return {
    rootDiameterMm: parseFloat(rootDiameterMm.toFixed(1)),
    criticalWhirlingSpeedRpm,
    permissibleSpeedRpm,
    eulerBucklingForceN,
    bucklingSafetyFactor,
    nutFatigueLifeHours: nutLifeHours,
    isSpeedSafe,
    isBucklingSafe,
    statusText
  };
}

export interface TimingBeltTensionResult {
  tangentialForceN: number;
  installationPreloadN: number;
  maxDynamicTensionN: number;
  acousticFrequencyHz: number;
  safetyMarginPercent: number;
  statusText: string;
}

/**
 * Calculates Timing Belt mounting preload, dynamic tooth load,
 * and acoustic vibration frequency for optical/acoustic sonic tension meters.
 */
export function calculateTimingBeltTension(
  peakTorqueNm: number = 12.0,
  pulleyPitchDiameterMm: number = 60.0,
  freeSpanLengthMm: number = 450.0,
  beltWidthMm: number = 32.0,
  linearMassPerMeterKg: number = 0.085 // ~85 g/m per 10mm width
): TimingBeltTensionResult {
  const pulleyRadiusM = (pulleyPitchDiameterMm / 2) / 1000;
  const tangentialForceN = parseFloat((peakTorqueNm / Math.max(pulleyRadiusM, 0.005)).toFixed(1));

  // Preload rule of thumb: F_preload ≈ 1.15 * F_tangential to prevent tooth climbing/ratcheting
  const installationPreloadN = parseFloat(Math.max(tangentialForceN * 1.15, 120).toFixed(1));
  const maxDynamicTensionN = parseFloat((installationPreloadN + tangentialForceN).toFixed(1));

  // Acoustic natural frequency: f = (1 / (2 * L_span)) * sqrt(F_preload / m')
  const spanM = freeSpanLengthMm / 1000;
  const totalMassPerM = linearMassPerMeterKg * (beltWidthMm / 10);
  const acousticFrequencyHz = parseFloat(((1 / (2 * spanM)) * Math.sqrt(installationPreloadN / Math.max(totalMassPerM, 0.01))).toFixed(1));

  const maxPermissibleTensionN = 1800 * (beltWidthMm / 25);
  const safetyMarginPercent = parseFloat((((maxPermissibleTensionN - maxDynamicTensionN) / maxPermissibleTensionN) * 100).toFixed(1));

  const statusText = safetyMarginPercent >= 20
    ? `Optimal belt tension. Tune free span acoustic frequency to ${acousticFrequencyHz} Hz with sonic tension meter.`
    : `Attention: Peak tension approaching belt tensile cord fatigue limit.`;

  return {
    tangentialForceN,
    installationPreloadN,
    maxDynamicTensionN,
    acousticFrequencyHz,
    safetyMarginPercent,
    statusText
  };
}

export interface RackPinionFatigueResult {
  tangentialForceN: number;
  pinionPitchDiameterMm: number;
  toothRootSafetySf: number;
  toothFlankPittingSafetySh: number;
  isCompliant: boolean;
  statusText: string;
}

/**
 * Calculates Rack & Pinion tooth root bending stress (ISO 6336 SF)
 * and tooth flank contact pressure / pitting safety factor (SH).
 */
export function calculateRackPinionFatigue(
  peakTorqueNm: number = 45.0,
  moduleM: number = 2.0,
  numberOfTeethZ: number = 20,
  rackFaceWidthMm: number = 24.0,
  materialHardnessHrc: number = 55
): RackPinionFatigueResult {
  const pinionPitchDiameterMm = moduleM * numberOfTeethZ;
  const radiusM = (pinionPitchDiameterMm / 2) / 1000;
  const tangentialForceN = peakTorqueNm / Math.max(radiusM, 0.005);

  // ISO 6336 tooth root bending stress estimation: sigma_F = F_t / (b * m * Y_F)
  const formFactorY = 2.8; // Tooth form factor for standard z=20, alpha=20deg
  const sigmaF = (tangentialForceN * formFactorY) / (rackFaceWidthMm * moduleM);
  const permissibleSigmaF = 420; // MPa for case-hardened 16MnCr5
  const toothRootSafetySf = parseFloat((permissibleSigmaF / Math.max(sigmaF, 1)).toFixed(2));

  // Flank surface pressure (Hertzian contact stress): sigma_H ~ sqrt(F_t / (b * d))
  const sigmaH = Math.sqrt((tangentialForceN * 2500) / (rackFaceWidthMm * pinionPitchDiameterMm));
  const permissibleSigmaH = 1450; // MPa for 55 HRC
  const toothFlankPittingSafetySh = parseFloat((permissibleSigmaH / Math.max(sigmaH, 1)).toFixed(2));

  const isCompliant = toothRootSafetySf >= 1.4 && toothFlankPittingSafetySh >= 1.2;
  const statusText = isCompliant
    ? `ISO 6336 Gear Safety Satisfied: Tooth Root SF = ${toothRootSafetySf} (≥1.4), Flank Pitting SH = ${toothFlankPittingSafetySh} (≥1.2).`
    : `Attention: Gear fatigue safety factor below standard threshold. Consider increasing module or face width.`;

  return {
    tangentialForceN: parseFloat(tangentialForceN.toFixed(1)),
    pinionPitchDiameterMm,
    toothRootSafetySf,
    toothFlankPittingSafetySh,
    isCompliant,
    statusText
  };
}

// ============================================================================
// 7. LINEAR & TORQUE DIRECT-DRIVE MOTORS DIMENSIONING
// ============================================================================

export interface LinearMotorSizingResult {
  continuousThrustN: number;
  peakThrustN: number;
  magneticAttractionForceN: number;
  linearGuideExtraLoadPercent: number;
  forcerMassKg: number;
  powerLossWatts: number;
  status: 'optimal' | 'warning';
  summaryText: string;
}

/**
 * Calculates Direct-Drive Linear Motor dynamics, magnetic attraction force,
 * and linear guide bearing loading.
 */
export function calculateLinearMotorDynamics(
  loadMassKg: number = 25.0,
  maxVelocityMS: number = 3.0,
  maxAccelerationMS2: number = 25.0,
  frictionForceN: number = 40.0,
  ambientTempC: number = 40.0
): LinearMotorSizingResult {
  const forcerMassKg = 4.5;
  const totalMovingMass = loadMassKg + forcerMassKg;

  // Peak thrust: F_max = m_tot * a_max + F_friction
  const peakThrustN = parseFloat((totalMovingMass * maxAccelerationMS2 + frictionForceN).toFixed(1));
  // Continuous RMS thrust (assuming 40% duty cycle of acceleration)
  const continuousThrustN = parseFloat((peakThrustN * 0.65).toFixed(1));

  // Magnetic attraction force (typical ironcore: F_attr ≈ 3.2 * F_continuous)
  const magneticAttractionForceN = parseFloat((continuousThrustN * 3.2).toFixed(0));

  // Linear guide extra load factor from downward magnetic pull
  const gravityLoadN = totalMovingMass * 9.81;
  const guideTotalLoadN = gravityLoadN + magneticAttractionForceN;
  const linearGuideExtraLoadPercent = parseFloat(((magneticAttractionForceN / gravityLoadN) * 100).toFixed(0));

  // Motor electrical power loss (I²R copper loss)
  const motorConstantKf = 85.0; // N / sqrt(W)
  const powerLossWatts = parseFloat((Math.pow(continuousThrustN / motorConstantKf, 2)).toFixed(1));

  const status = peakThrustN < 1200 ? 'optimal' : 'warning';
  const summaryText = `Direct-Drive Linear Motor: F_cont = ${continuousThrustN} N, F_peak = ${peakThrustN} N. Linear guide preloading must accommodate ${magneticAttractionForceN} N magnetic attraction.`;

  return {
    continuousThrustN,
    peakThrustN,
    magneticAttractionForceN,
    linearGuideExtraLoadPercent,
    forcerMassKg,
    powerLossWatts,
    status,
    summaryText
  };
}

// ============================================================================
// 8. FUNCTIONAL SAFETY MOTION & EMERGENCY STOP (ISO 13849-1 / IEC 62061)
// ============================================================================

export interface FunctionalSafetyResult {
  stoCoastingTimeSec: number;
  stoCoastingDistanceMm: number;
  ss1StoppingTimeSec: number;
  ss1StoppingDistanceMm: number;
  isSlsCompliant: boolean;
  slsSpeedLimitMmS: number;
  operatingSpeedMmS: number;
  brakeDropDelayTravelMm: number;
  brakeAbsorbedEnergyJoules: number;
  recommendedSafetyZoneMm: number;
  statusText: string;
}

/**
 * Calculates machine functional safety motion parameters according to
 * ISO 13849-1 / IEC 62061: STO coasting distance, SS1 fast controlled stop,
 * SLS reduced speed compliance, and holding brake thermal energy absorption.
 */
export function calculateFunctionalSafetyLimits(
  operatingSpeedMmS: number = 800.0,
  movingMassKg: number = 45.0,
  emergencyDecelMmS2: number = 6000.0,
  frictionForceN: number = 65.0,
  brakeHoldingTorqueNm: number = 18.0,
  brakeDropTimeMs: number = 40.0, // Electromechanical spring delay
  slsSpeedLimitMmS: number = 250.0
): FunctionalSafetyResult {
  const v0 = operatingSpeedMmS / 1000; // m/s
  const m = movingMassKg;

  // 1. STO (Safe Torque Off) - Pure unpowered coasting under friction only
  const decelSto = frictionForceN / m; // m/s²
  const stoCoastingTimeSec = parseFloat((v0 / Math.max(decelSto, 0.1)).toFixed(2));
  const stoCoastingDistanceMm = parseFloat(((0.5 * v0 * stoCoastingTimeSec) * 1000).toFixed(0));

  // 2. SS1 (Safe Stop 1) - Drive controlled emergency ramp-down
  const decelSs1 = emergencyDecelMmS2 / 1000; // m/s²
  const ss1StoppingTimeSec = parseFloat((v0 / decelSs1).toFixed(3));
  const ss1StoppingDistanceMm = parseFloat(((0.5 * v0 * ss1StoppingTimeSec) * 1000).toFixed(0));

  // 3. Mechanical Brake Drop Delay Travel
  const delaySec = brakeDropTimeMs / 1000;
  const brakeDropDelayTravelMm = parseFloat((v0 * delaySec * 1000).toFixed(1));

  // 4. Kinetic Energy absorbed thermally by the mechanical brake
  const brakeAbsorbedEnergyJoules = parseFloat((0.5 * m * v0 * v0).toFixed(1));

  // 5. SLS (Safely-Limited Speed) check
  const isSlsCompliant = operatingSpeedMmS <= slsSpeedLimitMmS;

  // 6. Recommended physical safety guard overtravel zone (with 1.5x ISO safety factor)
  const recommendedSafetyZoneMm = parseFloat(((ss1StoppingDistanceMm + brakeDropDelayTravelMm) * 1.5).toFixed(0));

  const statusText = `ISO 13849-1 Safe Stop 1: Arrest in ${ss1StoppingTimeSec} s (${ss1StoppingDistanceMm} mm). Mechanical brake absorbs ${brakeAbsorbedEnergyJoules} J during emergency stop.`;

  return {
    stoCoastingTimeSec,
    stoCoastingDistanceMm,
    ss1StoppingTimeSec,
    ss1StoppingDistanceMm,
    isSlsCompliant,
    slsSpeedLimitMmS,
    operatingSpeedMmS,
    brakeDropDelayTravelMm,
    brakeAbsorbedEnergyJoules,
    recommendedSafetyZoneMm,
    statusText
  };
}

export interface HoldingBrakeVerificationResult {
  holdingTorqueRequiredNm: number;
  brakeTorqueNominalNm: number;
  safetyFactor: number;
  isBrakeSafe: boolean;
  engagementDelaySec: number;
  freeCoastingDistanceMm: number;
  brakingDistanceMm: number;
  totalEmergencyStoppingDistanceMm: number;
  stoppingTimeSec: number;
  energyDissipatedJoules: number;
  maxPermissibleBrakeEnergyJoules: number;
  isThermalSafe: boolean;
  statusRecommendation: string;
}

export function calculateHoldingBrakeVerification(
  holdingTorqueRequiredNm: number,
  brakeTorqueNominalNm: number = 8.0,
  maxOperatingSpeedRpm: number = 3000,
  totalInertiaKgM2: number = 0.005,
  feedConstantMm: number = 10,
  gearboxRatio: number = 5,
  maxSingleStopEnergyJoules: number = 1500,
  engagementDelayMs: number = 40
): HoldingBrakeVerificationResult {
  const T_hold = Math.max(0.01, holdingTorqueRequiredNm);
  const T_brake = Math.max(0.1, brakeTorqueNominalNm);
  const safetyFactor = parseFloat((T_brake / T_hold).toFixed(2));
  const isBrakeSafe = safetyFactor >= 2.0;

  const engagementDelaySec = engagementDelayMs / 1000;
  
  // Linear max speed in m/s
  const vMaxMPerS = ((maxOperatingSpeedRpm / 60) * (feedConstantMm / 1000)) / Math.max(1, gearboxRatio);
  const freeCoastingDistanceMm = parseFloat((vMaxMPerS * engagementDelaySec * 1000).toFixed(1));

  // Angular deceleration at motor shaft: alpha = T_net / J_total
  // In worst-case downward motion, gravitational torque aids motion: T_net = T_brake - T_hold
  const netDecelTorqueNm = Math.max(0.5, T_brake - T_hold);
  const alphaMotorRadS2 = netDecelTorqueNm / Math.max(1e-5, totalInertiaKgM2);
  const aLinearMPerS2 = alphaMotorRadS2 * ((feedConstantMm / 1000) / (2 * Math.PI * Math.max(1, gearboxRatio)));

  const decelTimeSec = aLinearMPerS2 > 0 ? vMaxMPerS / aLinearMPerS2 : 1.0;
  const brakingDistanceMm = parseFloat((0.5 * (vMaxMPerS * vMaxMPerS / Math.max(0.1, aLinearMPerS2)) * 1000).toFixed(1));
  const totalEmergencyStoppingDistanceMm = parseFloat((freeCoastingDistanceMm + brakingDistanceMm).toFixed(1));
  const stoppingTimeSec = parseFloat((engagementDelaySec + decelTimeSec).toFixed(3));

  // Thermal energy dissipated during stop: E = 0.5 * J * omega^2 + E_grav
  const omegaMax = (maxOperatingSpeedRpm * 2 * Math.PI) / 60;
  const kineticJoules = 0.5 * totalInertiaKgM2 * omegaMax * omegaMax;
  const gravityJoules = T_hold * (alphaMotorRadS2 * decelTimeSec * decelTimeSec * 0.5);
  const energyDissipatedJoules = parseFloat((kineticJoules + Math.max(0, gravityJoules)).toFixed(1));
  const isThermalSafe = energyDissipatedJoules <= maxSingleStopEnergyJoules;

  let statusRecommendation = 'Holding brake is fully certified (S >= 2.0) per EN ISO 13849 & EN 81.';
  if (!isBrakeSafe) {
    statusRecommendation = `WARNING: Safety factor S=${safetyFactor} < 2.0. A stronger brake or higher gearbox ratio is mandatory for vertical safety compliance.`;
  } else if (!isThermalSafe) {
    statusRecommendation = `WARNING: Energy per emergency stop (${energyDissipatedJoules} J) exceeds brake thermal rating (${maxSingleStopEnergyJoules} J). Risk of brake friction glazing.`;
  }

  return {
    holdingTorqueRequiredNm: parseFloat(T_hold.toFixed(2)),
    brakeTorqueNominalNm: parseFloat(T_brake.toFixed(2)),
    safetyFactor,
    isBrakeSafe,
    engagementDelaySec,
    freeCoastingDistanceMm,
    brakingDistanceMm,
    totalEmergencyStoppingDistanceMm,
    stoppingTimeSec,
    energyDissipatedJoules,
    maxPermissibleBrakeEnergyJoules: maxSingleStopEnergyJoules,
    isThermalSafe,
    statusRecommendation
  };
}

export interface PwmAndCableEffectsResult {
  pwmFrequencyKhz: number;
  pwmDeratingFactor: number;
  effectiveContinuousCurrentA: number;
  cableResistanceOhm: number;
  voltageDropV: number;
  voltageDropPercent: number;
  reflectionPeakVoltageV: number;
  filterRecommendation: string;
  isVoltageDropAcceptable: boolean;
  isPeakVoltageSafe: boolean;
}

export function calculatePwmAndCableEffects(
  ratedDriveCurrentA: number = 10.0,
  pwmFrequencyKhz: number = 8.0,
  cableLengthM: number = 25.0,
  cableCrossSectionMm2: number = 2.5,
  nominalBusVoltageV: number = 540.0
): PwmAndCableEffectsResult {
  // 1. PWM Inverter derating factor
  let pwmDeratingFactor = 1.0;
  if (pwmFrequencyKhz > 12) {
    pwmDeratingFactor = Math.max(0.45, 1.0 - 0.035 * (pwmFrequencyKhz - 4));
  } else if (pwmFrequencyKhz > 4) {
    pwmDeratingFactor = Math.max(0.65, 1.0 - 0.025 * (pwmFrequencyKhz - 4));
  }
  const effectiveContinuousCurrentA = parseFloat((ratedDriveCurrentA * pwmDeratingFactor).toFixed(2));

  // 2. Cable loop resistance: Copper rho ≈ 0.0178 Ohm*mm2/m
  const copperResistivity = 0.0178;
  const cableResistanceOhm = parseFloat(((2 * cableLengthM * copperResistivity) / Math.max(0.5, cableCrossSectionMm2)).toFixed(3));

  // 3. Voltage drop along the 3-phase line: delta U = sqrt(3) * I * (R/2)
  const voltageDropV = parseFloat((Math.sqrt(3) * effectiveContinuousCurrentA * (cableResistanceOhm / 2)).toFixed(2));
  const voltageDropPercent = parseFloat(((voltageDropV / 400.0) * 100).toFixed(2));
  const isVoltageDropAcceptable = voltageDropPercent <= 3.0; // IEC 60364-5-52 3% limit

  // 4. Transmission line wave reflection: U_peak at motor terminals
  const reflectionFactor = cableLengthM <= 5 ? 1.15 : cableLengthM <= 15 ? 1.45 : cableLengthM <= 30 ? 1.80 : 1.95;
  const reflectionPeakVoltageV = parseFloat((nominalBusVoltageV * reflectionFactor).toFixed(0));
  const isPeakVoltageSafe = reflectionPeakVoltageV <= 1100; // Standard Class F motor insulation limit

  // 5. Output filter recommendation per IEC 60034-18-41
  let filterRecommendation = 'Standard: Direct connection (no filter required).';
  if (cableLengthM > 50) {
    filterRecommendation = 'Mandatory: Sinusoidal output filter (sine filter) to prevent motor insulation breakdown and eliminate capacitive earth leakage currents.';
  } else if (cableLengthM > 25 || reflectionPeakVoltageV > 1000) {
    filterRecommendation = 'Recommended: dU/dt filter or motor reactor (choke) to suppress edge steepness below 500 V/µs.';
  }

  return {
    pwmFrequencyKhz,
    pwmDeratingFactor: parseFloat(pwmDeratingFactor.toFixed(3)),
    effectiveContinuousCurrentA,
    cableResistanceOhm,
    voltageDropV,
    voltageDropPercent,
    reflectionPeakVoltageV,
    filterRecommendation,
    isVoltageDropAcceptable,
    isPeakVoltageSafe
  };
}

export interface MotorLifeCycleCostResult {
  efficiencyClass: 'IE1' | 'IE2' | 'IE3' | 'IE4' | 'IE5';
  annualEnergyKwh: number;
  annualElectricityCostEuro: number;
  total10YearEnergyCostEuro: number;
  totalLccEuro: number;
  energyCostSharePercent: number;
  annualCo2Kg: number;
  estimated10YearCo2Tons: number;
}

export function calculateMotorLifeCycleCost(
  ratedPowerKw: number = 3.0,
  efficiencyPercent: number = 92.5,
  operatingHoursPerYear: number = 4000,
  yearsOfOperation: number = 10,
  electricityCostPerKwh: number = 0.22,
  purchaseCostEuro: number = 950,
  annualMaintenanceEuro: number = 40
): MotorLifeCycleCostResult {
  const eff = Math.max(0.5, Math.min(0.99, efficiencyPercent / 100));
  
  const annualEnergyKwh = Math.round((ratedPowerKw / eff) * operatingHoursPerYear);
  const annualElectricityCostEuro = Math.round(annualEnergyKwh * electricityCostPerKwh);
  const total10YearEnergyCostEuro = annualElectricityCostEuro * yearsOfOperation;
  const totalMaintenance = annualMaintenanceEuro * yearsOfOperation;
  const totalLccEuro = purchaseCostEuro + total10YearEnergyCostEuro + totalMaintenance;

  const energyCostSharePercent = parseFloat(((total10YearEnergyCostEuro / totalLccEuro) * 100).toFixed(1));
  const annualCo2Kg = Math.round(annualEnergyKwh * 0.38);
  const estimated10YearCo2Tons = parseFloat(((annualCo2Kg * yearsOfOperation) / 1000).toFixed(1));

  let efficiencyClass: 'IE1' | 'IE2' | 'IE3' | 'IE4' | 'IE5' = 'IE3';
  if (efficiencyPercent >= 94.0) efficiencyClass = 'IE5';
  else if (efficiencyPercent >= 91.5) efficiencyClass = 'IE4';
  else if (efficiencyPercent >= 88.0) efficiencyClass = 'IE3';
  else if (efficiencyPercent >= 84.0) efficiencyClass = 'IE2';
  else efficiencyClass = 'IE1';

  return {
    efficiencyClass,
    annualEnergyKwh,
    annualElectricityCostEuro,
    total10YearEnergyCostEuro,
    totalLccEuro,
    energyCostSharePercent,
    annualCo2Kg,
    estimated10YearCo2Tons
  };
}
