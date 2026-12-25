const GRAVITY = 9.80665;

/**
 * Calculates Emergency / Max Stop time and distance based on motor peak braking torque.
 * Returns Infinity if gravity torque overcomes available braking + friction torque (uncontrolled runaway).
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
  const omega0 = (safeSpeed * 2 * Math.PI) / 60;
  const totalBrakingTorque = Math.abs(peakTorqueNm) + Math.abs(frictionTorqueNm) - Math.abs(gravityTorqueNm);

  if (omega0 <= 0) {
    return { stopTimeSec: 0, stopRev: 0, stopDistanceMm: 0 };
  }
  if (totalBrakingTorque <= 0) {
    return { stopTimeSec: Infinity, stopRev: Infinity, stopDistanceMm: Infinity };
  }

  const stopTimeSec = (Math.max(1e-6, totalInertiaKgM2) * omega0) / totalBrakingTorque;
  const stopRev = (safeSpeed / 60) * 0.5 * stopTimeSec;

  const stopDistanceMm = isLinear
    ? (stopRev / safeRatio) * feedConstantMm
    : (stopRev / safeRatio) * 360;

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
 * ISO 13849-1 / IEC 62061 / IEC 61800-5-2:
 * - STO unpowered coasting (with gravity and rotary equivalent mass)
 * - SS1 drive-controlled ramp-down (active decel before static brake apply)
 * - STO+SBC emergency brake drop delay travel and absorbed energy
 * - SLS reduced speed compliance (bidirectional via Math.abs)
 */
export function calculateFunctionalSafetyLimits(
  operatingSpeedMmS: number = 800.0,
  movingMassKg: number = 45.0,
  emergencyDecelMmS2: number = 6000.0,
  frictionForceN: number = 65.0,
  brakeHoldingTorqueNm: number = 18.0,
  brakeDropTimeMs: number = 40.0,
  slsSpeedLimitMmS: number = 250.0,
  inclineAngleDeg: number = 0,
  rotaryEquivalentMassKg: number = 0,
  effectiveRadiusM: number = 0.0159155
): FunctionalSafetyResult {
  const v0 = Math.abs(operatingSpeedMmS) / 1000; // m/s
  const mTrans = Math.max(0.1, movingMassKg);
  const mEq = mTrans + Math.max(0, rotaryEquivalentMassKg);
  const delaySec = Math.max(0, brakeDropTimeMs) / 1000;
  const inclineRad = (inclineAngleDeg * Math.PI) / 180;
  const gravityForceN = mTrans * GRAVITY * Math.sin(inclineRad);
  const fFric = Math.max(0, frictionForceN);
  const absGravityN = Math.abs(gravityForceN);

  // 1. STO (Safe Torque Off) - unpowered coasting under worst-case friction minus gravity
  const netStoForceN = fFric - absGravityN;
  let stoCoastingTimeSec = Infinity;
  let stoCoastingDistanceMm = Infinity;
  if (v0 <= 1e-6) {
    stoCoastingTimeSec = 0;
    stoCoastingDistanceMm = 0;
  } else if (netStoForceN > 0) {
    const decelSto = netStoForceN / mEq;
    const rawT = v0 / decelSto;
    stoCoastingTimeSec = parseFloat(rawT.toFixed(2));
    stoCoastingDistanceMm = parseFloat((0.5 * v0 * rawT * 1000).toFixed(0));
  }

  // 2. SS1 (Safe Stop 1) - Drive-controlled emergency ramp-down
  const decelSs1 = Math.max(100, Math.abs(emergencyDecelMmS2)) / 1000;
  const rawSs1Time = v0 / decelSs1;
  const rawSs1DistMm = 0.5 * v0 * rawSs1Time * 1000;
  const ss1StoppingTimeSec = parseFloat(rawSs1Time.toFixed(3));
  const ss1StoppingDistanceMm = parseFloat(rawSs1DistMm.toFixed(0));

  // 3. Mechanical Brake Drop Delay Travel (for STO+SBC worst-case brake drop at speed)
  const freeFallAccel = Math.max(0, (absGravityN - fFric) / mEq);
  const rawDelayTravelMm = (v0 * delaySec + 0.5 * freeFallAccel * delaySec * delaySec) * 1000;
  const brakeDropDelayTravelMm = parseFloat(rawDelayTravelMm.toFixed(1));

  // 4. Worst-case dynamic energy absorbed by mechanical brake (STO+SBC scenario)
  const vAtEngage = v0 + freeFallAccel * delaySec;
  const rEff = Math.max(1e-4, effectiveRadiusM);
  const brakeDynamicForceN = (Math.max(0, brakeHoldingTorqueNm) * 0.8) / rEff;
  const netBrakeDecelForceN = brakeDynamicForceN + fFric - absGravityN;
  let brakeAbsorbedEnergyJoules: number;
  if (netBrakeDecelForceN > 0 && brakeDynamicForceN > 0) {
    const decelBrake = netBrakeDecelForceN / mEq;
    const sBrakeM = (vAtEngage * vAtEngage) / (2 * decelBrake);
    brakeAbsorbedEnergyJoules = parseFloat((brakeDynamicForceN * sBrakeM).toFixed(1));
  } else {
    brakeAbsorbedEnergyJoules = Infinity;
  }

  // 5. SLS (Safely-Limited Speed) bidirectional check
  const isSlsCompliant = Math.abs(operatingSpeedMmS) <= Math.abs(slsSpeedLimitMmS);

  // 6. Recommended physical safety guard overtravel zone (1.5x ISO safety factor)
  const recommendedSafetyZoneMm = parseFloat(((rawSs1DistMm + rawDelayTravelMm) * 1.5).toFixed(0));

  const statusText = `ISO 13849-1 SS1: Arrest in ${ss1StoppingTimeSec} s (${ss1StoppingDistanceMm} mm). Worst-case STO+SBC brake energy: ${Number.isFinite(brakeAbsorbedEnergyJoules) ? `${brakeAbsorbedEnergyJoules} J` : 'UNARRESTED'}.`;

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
  engagementDelayMs: number = 40,
  isLinear: boolean = true
): HoldingBrakeVerificationResult {
  const T_hold = Math.abs(holdingTorqueRequiredNm);
  const T_brake_static = Math.max(0, brakeTorqueNominalNm);
  // Dynamic braking torque drops due to sliding friction fade (~0.80x static rating)
  const T_brake_dyn = T_brake_static * 0.8;

  const safetyFactor = T_hold < 1e-6
    ? T_brake_static > 0 ? 99 : 0
    : parseFloat((T_brake_static / T_hold).toFixed(2));
  const isBrakeSafe = T_hold < 1e-6 ? true : safetyFactor >= 2.0;

  const engagementDelaySec = Math.max(0, engagementDelayMs) / 1000;
  const safeRatio = Math.max(0.001, gearboxRatio);
  const safeFeedMm = Math.max(0.1, feedConstantMm);
  const safeJ = Math.max(1e-5, totalInertiaKgM2);
  const omega0 = (Math.abs(maxOperatingSpeedRpm) * 2 * Math.PI) / 60;
  const unitScale = isLinear ? safeFeedMm : 360;
  const rEffM = unitScale / 1000 / (2 * Math.PI * safeRatio);

  // Free-fall / gravity acceleration during brake engagement delay
  const freeFallAlpha = T_hold / safeJ;
  const omegaAtEngage = omega0 + freeFallAlpha * engagementDelaySec;
  const thetaFreeRad = omega0 * engagementDelaySec + 0.5 * freeFallAlpha * engagementDelaySec * engagementDelaySec;
  const rawFreeDistMm = thetaFreeRad * rEffM * 1000;

  if (T_brake_static <= 0 && T_hold > 1e-6) {
    return {
      holdingTorqueRequiredNm: parseFloat(T_hold.toFixed(2)),
      brakeTorqueNominalNm: 0,
      safetyFactor: 0,
      isBrakeSafe: false,
      engagementDelaySec,
      freeCoastingDistanceMm: parseFloat(rawFreeDistMm.toFixed(1)),
      brakingDistanceMm: Infinity,
      totalEmergencyStoppingDistanceMm: Infinity,
      stoppingTimeSec: Infinity,
      energyDissipatedJoules: Infinity,
      maxPermissibleBrakeEnergyJoules: maxSingleStopEnergyJoules,
      isThermalSafe: false,
      statusRecommendation: `NO HOLDING BRAKE: Gravitational load (${T_hold.toFixed(2)} Nm) requires a fail-safe holding brake.`
    };
  }

  const netDecelTorqueNm = T_brake_dyn - T_hold;
  if (netDecelTorqueNm <= 0) {
    return {
      holdingTorqueRequiredNm: parseFloat(T_hold.toFixed(2)),
      brakeTorqueNominalNm: parseFloat(T_brake_static.toFixed(2)),
      safetyFactor,
      isBrakeSafe: false,
      engagementDelaySec,
      freeCoastingDistanceMm: parseFloat(rawFreeDistMm.toFixed(1)),
      brakingDistanceMm: Infinity,
      totalEmergencyStoppingDistanceMm: Infinity,
      stoppingTimeSec: Infinity,
      energyDissipatedJoules: Infinity,
      maxPermissibleBrakeEnergyJoules: maxSingleStopEnergyJoules,
      isThermalSafe: false,
      statusRecommendation: `UNCONTROLLED FALL: Dynamic brake torque (${T_brake_dyn.toFixed(2)} Nm) ≤ gravitational holding load (${T_hold.toFixed(2)} Nm).`
    };
  }

  const alphaMotorRadS2 = netDecelTorqueNm / safeJ;
  const decelTimeSec = omegaAtEngage / alphaMotorRadS2;
  const thetaBrakeRad = 0.5 * omegaAtEngage * decelTimeSec;
  const rawBrakeDistMm = thetaBrakeRad * rEffM * 1000;

  const freeCoastingDistanceMm = parseFloat(rawFreeDistMm.toFixed(1));
  const brakingDistanceMm = parseFloat(rawBrakeDistMm.toFixed(1));
  const totalEmergencyStoppingDistanceMm = parseFloat((rawFreeDistMm + rawBrakeDistMm).toFixed(1));
  const stoppingTimeSec = parseFloat((engagementDelaySec + decelTimeSec).toFixed(3));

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
    brakeTorqueNominalNm: parseFloat(T_brake_static.toFixed(2)),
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
