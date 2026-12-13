import { AxisParameters, GearboxSpec } from '../../types';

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

  // 1. Dimensions to SI Units (Meters) — clamp inner diameter so hollow geometry never becomes negative
  const d1_m = Math.max(0, comp.d1) / 1000;
  const d2_m = Math.min(Math.max(0, comp.d2), Math.max(0, comp.d1)) / 1000;
  const h_m = Math.max(0, comp.h) / 1000;
  const w_m = Math.max(0, comp.w) / 1000;
  const l_m = Math.max(0, comp.l) / 1000;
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
    vol_m3 = (4 / 3) * Math.PI * Math.pow(radius, 3);
  } else if (comp.type === 'Hollow Sphere') {
    const r_out = d1_m / 2;
    const r_in = d2_m / 2;
    vol_m3 = (4 / 3) * Math.PI * (Math.pow(r_out, 3) - Math.pow(r_in, 3));
  } else if (comp.type === 'Solid Cone') {
    const radius = d1_m / 2;
    vol_m3 = (1 / 3) * Math.PI * Math.pow(radius, 2) * h_m;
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
    I_cm_si = (2 / 5) * mass * Math.pow(radius, 2);
  } else if (comp.type === 'Hollow Sphere') {
    const r_out = d1_m / 2;
    const r_in = d2_m / 2;
    const num = Math.pow(r_out, 5) - Math.pow(r_in, 5);
    const den = Math.pow(r_out, 3) - Math.pow(r_in, 3);
    if (den > 0) {
      I_cm_si = (2 / 5) * mass * (num / den);
    }
  } else if (comp.type === 'Solid Cone') {
    const radius = d1_m / 2;
    I_cm_si = (3 / 10) * mass * Math.pow(radius, 2);
  }

  // 5. Parallel Axis Theorem & Transmission (kg*m^2)
  const I_parallel_si = I_cm_si + mass * Math.pow(r_offset_m, 2);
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
  reflectedLoadInertiaKgM2: number;  // Load inertia reflected to motor shaft in SI (kg*m^2)
  motorAndGearboxInertiaKgM2: number;// Motor + brake + gearbox inertia at motor shaft (kg*m^2)
  totalInertiaKgCm2: number;      // Total system inertia at motor shaft in kg*cm^2
  totalInertiaKgM2: number;       // Total system inertia at motor shaft in SI (kg*m^2)
  inertiaRatio: number;           // J_reflected_load / J_motor
  gravityForceN: number;          // Gravitational force along axis
  gravityTorqueNm: number;        // Gravitational torque reflected to motor shaft
  frictionForceN: number;         // Friction force
  frictionTorqueNm: number;       // Friction torque reflected to motor shaft
  externalTorqueNm: number;       // Directional external load torque reflected to motor shaft
  combinedEfficiency: number;     // Total mechanical efficiency (0 - 1)
}

/**
 * Calculates complete reflected inertia, static gravitational load,
 * and friction load at the motor shaft according to classical machine dynamics.
 */
export function calculateAxisDynamics(params: AxisParameters & Record<string, unknown>): AxisDynamicModel {
  const isLinear = params.axisUsage === 'Linear';
  const mechType = params.mechanismType || 'Ball Screw';

  // 1. Moving mass evaluation (counterweight adds translating inertia even while balancing gravity!)
  const massLoad = Math.max(0, parseFloat(String(params.massLoad || 0)) || 0);
  const slideMass = Math.max(0, parseFloat(String(params.slideMass || params.beltMass || params.rackMass || params.chainMass || 0)) || 0);
  const cwMass = Math.max(0, parseFloat(String(params.cwMass || 0)) || 0);
  const totalMovingMassKg = Math.max(0, massLoad + slideMass + cwMass);

  // 2. Kinematic transmission constant (Lead / Pitch / Radius)
  let feedPerRevMm = parseFloat(String(params.feedConstant || 0)) || 0;
  let effRadiusM = 0;

  if (mechType === 'Ball Screw') {
    const leadMm = parseFloat(String(params.screwLead || feedPerRevMm || 10)) || 10;
    feedPerRevMm = leadMm;
    effRadiusM = (leadMm / 1000) / (2 * Math.PI); // r = p / (2*pi)
  } else if (mechType === 'Belt') {
    const diaMm = parseFloat(String(params.driverDiameter || 0)) || 0;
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
    const diaMm = parseFloat(String(params.pinionPCD || params.pinionDiameter || 0)) || 0;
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
    const diaMm = parseFloat(String(params.sprocketPCD || 0)) || 0;
    effRadiusM = diaMm > 0 ? (diaMm / 1000) / 2 : (feedPerRevMm > 0 ? (feedPerRevMm / 1000) / (2 * Math.PI) : 0.03);
    feedPerRevMm = effRadiusM * 2 * 1000 * Math.PI;
  } else if (mechType === 'Roll Feeder' || mechType === 'Roll Feed') {
    const diaMm = parseFloat(String(params.drivingRollerDia || 0)) || 0;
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

  // 4. Intrinsic rotating mechanism inertia (kg*cm^2), selected strictly by active mechanismType
  let mechInertiaKgCm2: number;
  if (mechType === 'Ball Screw') {
    mechInertiaKgCm2 = parseFloat(String(params.screwInertia || 0)) || 0;
  } else if (mechType === 'Belt') {
    const driverJ = parseFloat(String(params.driverInertia || 0)) || 0;
    const drivenJ = parseFloat(String(params.drivenInertia || 0)) || 0;
    mechInertiaKgCm2 = driverJ + drivenJ;
  } else if (mechType === 'Chain and Sprocket') {
    mechInertiaKgCm2 = (parseFloat(String(params.sprocketInertia || 0)) || 0) + (parseFloat(String(params.drivenInertia || 0)) || 0);
  } else if (mechType === 'Rack and Pinion' || mechType === 'Rack & Pinion') {
    mechInertiaKgCm2 = parseFloat(String(params.pinionInertia || 0)) || 0;
  } else if (mechType === 'Crank') {
    mechInertiaKgCm2 = parseFloat(String(params.crankInertia || 0)) || 0;
  } else if (mechType === 'Roll Feeder' || mechType === 'Roll Feed') {
    mechInertiaKgCm2 = parseFloat(String(params.drivingInertia || 0)) || 0;
  } else {
    mechInertiaKgCm2 = parseFloat(String(params.rotatingInertia || params.driverInertia || params.screwInertia || 0)) || 0;
  }

  const transInertiaKgCm2 = parseFloat(String(params.transInertia || 0)) || 0;
  const loadSideInertiaKgCm2 = massInertiaKgCm2 + mechInertiaKgCm2 + transInertiaKgCm2;

  // 5. Gearbox and Motor reflection (include holding brake rotor inertia if fitted)
  const gearboxRatio = Math.max(0.001, parseFloat(String(params.gearboxRatio || 1)) || 1);
  const gearboxInertiaKgCm2 = Math.max(0, parseFloat(String(params.gearboxInertia || 0)) || 0);
  const baseMotorInertia = Math.max(0, parseFloat(String(params.motorInertia || 0)) || 0);
  const brakeInertia = params.hasBrakeOption ? Math.max(0, parseFloat(String(params.brakeInertia || 0)) || 0) : 0;
  const motorInertiaKgCm2 = baseMotorInertia + brakeInertia;

  const reflectedLoadInertiaKgCm2 = loadSideInertiaKgCm2 / Math.pow(gearboxRatio, 2);
  const totalInertiaKgCm2 = reflectedLoadInertiaKgCm2 + gearboxInertiaKgCm2 + motorInertiaKgCm2;
  const reflectedLoadInertiaKgM2 = reflectedLoadInertiaKgCm2 * 0.0001;
  const motorAndGearboxInertiaKgM2 = (gearboxInertiaKgCm2 + motorInertiaKgCm2) * 0.0001;
  const totalInertiaKgM2 = totalInertiaKgCm2 * 0.0001; // kg*cm^2 to kg*m^2

  const inertiaRatio = motorInertiaKgCm2 > 0 ? reflectedLoadInertiaKgCm2 / motorInertiaKgCm2 : 0;

  // 6. Efficiency
  const mechEff = Math.max(0.05, Math.min(1.0, (parseFloat(String(params.mechanismEfficiency || 100)) || 100) / 100));
  const gbEff = Math.max(0.05, Math.min(1.0, (parseFloat(String(params.gearboxEfficiency || 100)) || 100) / 100));
  const transEff = Math.max(0.05, Math.min(1.0, (parseFloat(String(params.transEfficiency || 100)) || 100) / 100));
  const combinedEfficiency = mechEff * gbEff * transEff;

  // 7. Gravity & directional external load calculations
  const inclineAngleDeg = parseFloat(String(params.inclineAngle || 0)) || 0;
  const inclineRad = (inclineAngleDeg * Math.PI) / 180;
  const netGravityMassKg = (massLoad + slideMass) - cwMass;
  const gravityForceN = netGravityMassKg * 9.80665 * Math.sin(inclineRad);
  const extForceN = parseFloat(String(params.externalForce || 0)) || 0;

  // Gravitational & directional torque reflected to motor shaft
  let gravityTorqueNm = 0;
  let externalTorqueNm = 0;
  if (isLinear && effRadiusM > 0) {
    gravityTorqueNm = (gravityForceN * effRadiusM) / gearboxRatio;
    externalTorqueNm = (extForceN * effRadiusM) / gearboxRatio;
  } else if (!isLinear && params.externalTorque) {
    externalTorqueNm = (parseFloat(String(params.externalTorque || 0)) || 0) / gearboxRatio;
    gravityTorqueNm = externalTorqueNm;
  }

  // 8. Friction calculations (normal force always >= 0 even if inverted > 90 deg)
  const mu = Math.max(0, parseFloat(String(params.frictionCoeff || params.kineticFriction || 0)) || 0);
  const normalForceN = (massLoad + slideMass) * 9.80665 * Math.abs(Math.cos(inclineRad));
  const extraFrictionForceN = Math.max(0, parseFloat(String(params.frictionForce || 0)) || 0);
  const frictionForceN = mu * normalForceN + extraFrictionForceN;

  let frictionTorqueNm: number;
  if (isLinear && effRadiusM > 0) {
    frictionTorqueNm = (frictionForceN * effRadiusM) / gearboxRatio;
  } else {
    // Rotary friction torque (prefer explicit frictionTorque/kineticFriction, or estimate from bearing mu * load)
    const explicitRotaryFric = Math.max(0, parseFloat(String(params.frictionTorque || params.kineticFriction || 0)) || 0);
    const bearingDragNm = explicitRotaryFric > 0
      ? explicitRotaryFric
      : mu * massLoad * 9.80665 * 0.05;
    frictionTorqueNm = bearingDragNm / gearboxRatio;
  }
  const addTorque = (parseFloat(String(params.transAddTorque || 0)) || 0) / gearboxRatio;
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
    reflectedLoadInertiaKgM2,
    motorAndGearboxInertiaKgM2,
    totalInertiaKgCm2,
    totalInertiaKgM2,
    inertiaRatio,
    gravityForceN,
    gravityTorqueNm,
    frictionForceN,
    frictionTorqueNm,
    externalTorqueNm,
    combinedEfficiency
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
    const reqMotorSpeed = maxLoadSpeedRpm * ratio;
    const speedOvershoot = reqMotorSpeed / Math.max(100, ratedMotorSpeedRpm);
    // Score based on distance to 1:1 and permissible range [0.5, 10]
    let score = 100 - Math.abs(inertiaRatio - 1.0) * 15;
    if (inertiaRatio > 10) score -= (inertiaRatio - 10) * 8;
    if (inertiaRatio < 0.2) score -= 30;
    if (speedOvershoot > 1.15) {
      // Penalize ratios that exceed rated motor speed envelope
      score -= Math.min(85, (speedOvershoot - 1.15) * 80 + 25);
    }
    score = Math.max(0, Math.min(100, Math.round(score)));

    let label: string;
    if (speedOvershoot > 1.15) label = 'Exceeds Rated Motor Speed';
    else if (Math.abs(inertiaRatio - 1.0) <= 0.5) label = 'Optimal Dynamic Match (1:1)';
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
  catalogGearboxes: Array<GearboxSpec | Record<string, unknown>>,
  loadSideInertiaKgCm2: number,
  motorInertiaKgCm2: number,
  loadRmsSpeedRpm: number,
  loadPeakSpeedRpm: number,
  loadPeakTorqueNm: number,
  loadPeakAccelRadS2: number = 0,
  motorPeakSpeedLimitRpm: number = 6000
): GearboxOptimizationOption[] {
  const candidates: GearboxOptimizationOption[] = [];

  for (const gb of catalogGearboxes) {
    const ratio = Number(gb.ratio) || 1;
    if (ratio <= 0) continue;

    // Reflected inertia at motor shaft: J_ref = J_load / i² + J_gb
    const gbInertia = Number(gb.inertia) || 0.1;
    const reflectedLoadOnly = loadSideInertiaKgCm2 / (ratio * ratio);
    const inertiaRatio = motorInertiaKgCm2 > 0 ? reflectedLoadOnly / motorInertiaKgCm2 : 10;

    // Motor required peak torque includes load torque / (i*eff) PLUS (Jm + Jgb) * i * alpha_load
    const eff = (Number(gb.efficiency) || 97) / 100;
    const motorOwnAccelTorque = (motorInertiaKgCm2 + gbInertia) * 1e-4 * (loadPeakAccelRadS2 * ratio);
    const motorPeakTorque = loadPeakTorqueNm / (ratio * eff) + motorOwnAccelTorque;
    const speedRatio = loadPeakSpeedRpm > 0 ? Math.min(1, loadRmsSpeedRpm / loadPeakSpeedRpm) : 0.72;
    const motorRmsTorque = motorPeakTorque * Math.max(0.35, Math.min(0.85, 0.5 + 0.35 * speedRatio));
    const motorPeakSpeed = loadPeakSpeedRpm * ratio;

    // Check mechanical limits of gearbox and motor speed ceiling
    if (gb.maxAccelerationTorque && loadPeakTorqueNm > Number(gb.maxAccelerationTorque)) continue;
    if (gb.maxInputSpeed && motorPeakSpeed > Number(gb.maxInputSpeed)) continue;
    if (motorPeakSpeed > motorPeakSpeedLimitRpm) continue;

    // Check continuous nominal output torque margin
    const outputRmsTorque = motorRmsTorque * ratio * eff;
    const torqueMargin = gb.nominalTorque ? ((Number(gb.nominalTorque) - outputRmsTorque) / Number(gb.nominalTorque)) * 100 : 30;
    if (torqueMargin < 0) continue;

    // Scoring metrics (higher is better, 0 to 100):
    // 1. Inertia match: ideal is J_L/i² ≈ J_M (ratio 1:1 to 4:1)
    const inertiaScore = Math.max(0, 100 - Math.abs(inertiaRatio - 2.0) * 14);
    // 2. Torque headroom
    const torqueScore = Math.min(Math.max(torqueMargin, 0), 100);
    // 3. Efficiency
    const effScore = eff * 100;

    const overallScore = parseFloat((inertiaScore * 0.45 + torqueScore * 0.35 + effScore * 0.20).toFixed(1));

    candidates.push({
      vendor: String(gb.vendor),
      model: String(gb.model),
      ratio,
      inertiaRatio: parseFloat(inertiaRatio.toFixed(2)),
      requiredRmsTorqueNm: parseFloat(motorRmsTorque.toFixed(2)),
      requiredPeakTorqueNm: parseFloat(motorPeakTorque.toFixed(2)),
      maxMotorSpeedRpm: Math.round(motorPeakSpeed),
      efficiencyPercent: Math.round(eff * 100),
      torqueMarginPercent: parseFloat(torqueMargin.toFixed(1)),
      overallScore,
      badge: 'Alternative',
      massKg: Number(gb.mass) || 1.8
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
  _maxVelocityMS: number = 3.0,
  maxAccelerationMS2: number = 25.0,
  frictionForceN: number = 40.0,
  _ambientTempC: number = 40.0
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
  const _guideTotalLoadN = gravityLoadN + magneticAttractionForceN;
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
