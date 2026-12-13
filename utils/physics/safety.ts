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
  isLinear: boolean = false,
  gravityTorqueNm: number = 0
): { stopTimeSec: number; stopRev: number; stopDistanceMm: number } {
  const safeSpeed = Math.abs(maxSpeedRpm);
  const safeRatio = Math.max(0.001, gearRatio);
  const omega0 = (safeSpeed * 2 * Math.PI) / 60; // rad/s
  const totalBrakingTorque = Math.max(0.1, Math.abs(peakTorqueNm) + Math.abs(frictionTorqueNm) - Math.abs(gravityTorqueNm));
  const stopTimeSec = (Math.max(1e-6, totalInertiaKgM2) * omega0) / totalBrakingTorque;
  const stopRev = (safeSpeed / 60) * 0.5 * stopTimeSec;

  let stopDistanceMm = (stopRev / safeRatio) * 360; // load degrees for rotary axes
  if (isLinear) {
    // Linear stop distance in mm
    stopDistanceMm = (stopRev / safeRatio) * feedConstantMm;
  }

  return {
    stopTimeSec: parseFloat(stopTimeSec.toFixed(3)),
    stopRev: parseFloat(stopRev.toFixed(2)),
    stopDistanceMm: parseFloat(stopDistanceMm.toFixed(1))
  };
}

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
  _brakeHoldingTorqueNm: number = 18.0,
  brakeDropTimeMs: number = 40.0, // Electromechanical spring delay
  slsSpeedLimitMmS: number = 250.0
): FunctionalSafetyResult {
  const v0 = Math.max(0, operatingSpeedMmS) / 1000; // m/s
  const m = Math.max(0.1, movingMassKg);

  // 1. STO (Safe Torque Off) - Pure unpowered coasting under friction only
  const decelSto = Math.max(0, frictionForceN) / m; // m/s²
  const stoCoastingTimeSec = parseFloat((v0 / Math.max(decelSto, 0.1)).toFixed(2));
  const stoCoastingDistanceMm = parseFloat((0.5 * v0 * stoCoastingTimeSec * 1000).toFixed(0));

  // 2. SS1 (Safe Stop 1) - Drive controlled emergency ramp-down
  const decelSs1 = Math.max(100, emergencyDecelMmS2) / 1000; // m/s²
  const ss1StoppingTimeSec = parseFloat((v0 / decelSs1).toFixed(3));
  const ss1StoppingDistanceMm = parseFloat((0.5 * v0 * ss1StoppingTimeSec * 1000).toFixed(0));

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

  const engagementDelaySec = Math.max(0, engagementDelayMs) / 1000;
  const safeRatio = Math.max(1, gearboxRatio);
  const safeFeedMm = Math.max(0.1, feedConstantMm);
  const safeJ = Math.max(1e-5, totalInertiaKgM2);
  const omega0 = (Math.abs(maxOperatingSpeedRpm) * 2 * Math.PI) / 60;
  const rEffM = safeFeedMm / 1000 / (2 * Math.PI * safeRatio);

  // Free-fall / gravity acceleration during brake engagement delay
  const freeFallAlpha = T_hold / safeJ;
  const omegaAtEngage = omega0 + freeFallAlpha * engagementDelaySec;
  const thetaFreeRad = omega0 * engagementDelaySec + 0.5 * freeFallAlpha * engagementDelaySec * engagementDelaySec;
  const freeCoastingDistanceMm = parseFloat((thetaFreeRad * rEffM * 1000).toFixed(1));

  // Angular deceleration at motor shaft after brake engages: T_net = T_brake - T_hold
  const netDecelTorqueNm = T_brake - T_hold;
  if (netDecelTorqueNm <= 0) {
    return {
      holdingTorqueRequiredNm: parseFloat(T_hold.toFixed(2)),
      brakeTorqueNominalNm: parseFloat(T_brake.toFixed(2)),
      safetyFactor,
      isBrakeSafe: false,
      engagementDelaySec,
      freeCoastingDistanceMm,
      brakingDistanceMm: Infinity,
      totalEmergencyStoppingDistanceMm: Infinity,
      stoppingTimeSec: Infinity,
      energyDissipatedJoules: Infinity,
      maxPermissibleBrakeEnergyJoules: maxSingleStopEnergyJoules,
      isThermalSafe: false,
      statusRecommendation: `UNCONTROLLED FALL: Brake torque (${T_brake.toFixed(2)} Nm) ≤ gravitational holding load (${T_hold.toFixed(2)} Nm). Load cannot be arrested.`
    };
  }

  const alphaMotorRadS2 = netDecelTorqueNm / safeJ;
  const decelTimeSec = omegaAtEngage / alphaMotorRadS2;
  const thetaBrakeRad = 0.5 * omegaAtEngage * decelTimeSec;
  const brakingDistanceMm = parseFloat((thetaBrakeRad * rEffM * 1000).toFixed(1));
  const totalEmergencyStoppingDistanceMm = parseFloat((freeCoastingDistanceMm + brakingDistanceMm).toFixed(1));
  const stoppingTimeSec = parseFloat((engagementDelaySec + decelTimeSec).toFixed(3));

  // Thermal energy dissipated during stop: E = 0.5 * J * omega_engage^2 + T_hold * theta_brake
  const kineticJoules = 0.5 * safeJ * omegaAtEngage * omegaAtEngage;
  const gravityJoules = T_hold * thetaBrakeRad;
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
