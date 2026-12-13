export interface MasterSlavePoint {
  masterPosDeg: number;
  slavePosMm: number;
  slaveVelMmS: number;
  slaveAccMmS2: number;
  phase: 'sync' | 'accel' | 'return' | 'dwell';
}

export interface FlyingShearSimulationResult {
  productLengthMm: number;
  lineSpeedMmS: number;
  cutDurationSec: number;
  totalCycleTimeSec: number;
  cuttingStrokeMm: number;
  returnStrokeMm: number;
  maxSlaveVelocityMmS: number;
  maxSlaveAccelerationMmS2: number;
  slaveProfile: MasterSlavePoint[];
}

/**
 * Simulates a Flying Shear (taglio al volo) synchronization profile:
 * Phase 1: Acceleration to match line speed
 * Phase 2: Synchronous cutting window (constant matching speed)
 * Phase 3: Deceleration and fast return to home origin
 * Phase 4: Dwell waiting for next product pitch
 */
export function simulateFlyingShearProfile(
  productLengthMm: number = 500,
  lineSpeedMmS: number = 600,
  _cutStrokeLengthMm: number = 150,
  cutDurationSec: number = 0.15
): FlyingShearSimulationResult {
  const safeProd = Math.max(20, productLengthMm);
  const lineSpeed = Math.max(10, lineSpeedMmS);
  const totalCycleTimeSec = safeProd / lineSpeed;

  // Allocate phase durations dynamically inside totalCycleTimeSec while keeping C1 velocity continuity
  const syncTimeSec = Math.min(Math.max(0.02, cutDurationSec), totalCycleTimeSec * 0.45);
  const remaining = Math.max(0.05, totalCycleTimeSec - syncTimeSec);
  const accelTimeSec = Math.min(0.12, remaining * 0.25);
  const decelTimeSec = Math.min(0.10, remaining * 0.20);
  const returnTimeSec = Math.max(0.03, remaining * 0.45);

  const accelDistMm = 0.5 * lineSpeed * accelTimeSec;
  const syncDistMm = lineSpeed * syncTimeSec;
  const decelDistMm = 0.5 * lineSpeed * decelTimeSec;
  const returnDistMm = accelDistMm + syncDistMm + decelDistMm;

  const profile: MasterSlavePoint[] = [];
  const numPoints = 100;

  const t1 = accelTimeSec;
  const t2 = t1 + syncTimeSec;
  const t3 = t2 + decelTimeSec;
  const t4 = t3 + returnTimeSec;

  for (let i = 0; i <= numPoints; i++) {
    const t = (i / numPoints) * totalCycleTimeSec;
    const masterPos = (t / totalCycleTimeSec) * 360;

    let slavePos: number;
    let slaveVel: number;
    let slaveAcc: number;
    let phase: 'sync' | 'accel' | 'return' | 'dwell';

    if (t <= t1) {
      phase = 'accel';
      const alpha = t / t1;
      slaveVel = lineSpeed * alpha;
      slavePos = 0.5 * lineSpeed * t * alpha;
      slaveAcc = lineSpeed / t1;
    } else if (t <= t2) {
      phase = 'sync';
      const dt = t - t1;
      slaveVel = lineSpeed;
      slavePos = accelDistMm + lineSpeed * dt;
      slaveAcc = 0;
    } else if (t <= t3) {
      // Smooth C1 deceleration from +lineSpeed to 0 before reversing
      phase = 'return';
      const dt = t - t2;
      const aDec = -lineSpeed / decelTimeSec;
      slaveVel = lineSpeed + aDec * dt;
      slavePos = accelDistMm + syncDistMm + lineSpeed * dt + 0.5 * aDec * dt * dt;
      slaveAcc = aDec;
    } else if (t <= t4) {
      // Poly5 return from (pos = returnDistMm, v = 0) to (pos = 0, v = 0)
      phase = 'return';
      const u = (t - t3) / returnTimeSec;
      const u2 = u * u;
      const u3 = u2 * u;
      const u4 = u3 * u;
      const u5 = u4 * u;
      const sNorm = 10 * u3 - 15 * u4 + 6 * u5;
      const vNorm = 30 * u2 - 60 * u3 + 30 * u4;
      const aNorm = 60 * u - 180 * u2 + 120 * u3;
      slavePos = returnDistMm * (1 - sNorm);
      slaveVel = -(returnDistMm / returnTimeSec) * vNorm;
      slaveAcc = -(returnDistMm / (returnTimeSec * returnTimeSec)) * aNorm;
    } else {
      phase = 'dwell';
      slavePos = 0;
      slaveVel = 0;
      slaveAcc = 0;
    }

    profile.push({
      masterPosDeg: parseFloat(masterPos.toFixed(1)),
      slavePosMm: parseFloat(slavePos.toFixed(2)),
      slaveVelMmS: parseFloat(slaveVel.toFixed(1)),
      slaveAccMmS2: parseFloat(slaveAcc.toFixed(1)),
      phase
    });
  }

  const maxVel = Math.max(...profile.map(p => Math.abs(p.slaveVelMmS)));
  const maxAcc = Math.max(...profile.map(p => Math.abs(p.slaveAccMmS2)));

  return {
    productLengthMm,
    lineSpeedMmS,
    cutDurationSec,
    totalCycleTimeSec: parseFloat(totalCycleTimeSec.toFixed(3)),
    cuttingStrokeMm: parseFloat(syncDistMm.toFixed(1)),
    returnStrokeMm: parseFloat(returnDistMm.toFixed(1)),
    maxSlaveVelocityMmS: parseFloat(maxVel.toFixed(1)),
    maxSlaveAccelerationMmS2: parseFloat(maxAcc.toFixed(1)),
    slaveProfile: profile
  };
}

export interface RotaryKnifeSimulationResult {
  formatLengthMm: number;
  knifeCircumferenceMm: number;
  webSpeedMmS: number;
  speedRatio: number;
  maxAngularVelocityRpm: number;
  profile: Array<{
    masterDeg: number;
    knifeAngleDeg: number;
    knifeSpeedRpm: number;
  }>;
}

/**
 * Simulates a Rotary Knife (coltello rotante) electronic cam profile.
 * Synchronizes circumferential knife speed with continuous web speed at the cutting zone,
 * accelerating or decelerating during the rest of the 360° turn.
 */
export function simulateRotaryKnifeProfile(
  formatLengthMm: number = 300,
  knifeCircumferenceMm: number = 400,
  webSpeedMmS: number = 800
): RotaryKnifeSimulationResult {
  const safeFormat = Math.max(20, formatLengthMm);
  const safeCirc = Math.max(20, knifeCircumferenceMm);
  const safeWeb = Math.max(10, webSpeedMmS);

  const syncSpeedRpm = (safeWeb / safeCirc) * 60;
  const speedRatio = safeFormat / safeCirc; // >1: format > circ (knife dwells/slows between cuts), <1: speeds up
  // Exact kinematic slope d(theta_knife)/d(theta_master) at cutting zone = speedRatio so knife surface speed === webSpeed
  const kSync = speedRatio;

  const profile: Array<{ masterDeg: number; knifeAngleDeg: number; knifeSpeedRpm: number }> = [];
  const numSteps = 72;
  let maxRpm = 0;

  // Periodic smooth cam: theta_knife(M) = M + A * sin(M), where d(theta_knife)/dM at M=180° is 1 - A = speedRatio => A = 1 - speedRatio
  // Clamped amplitude prevents backward reversal for extreme ratios, while matching exact syncSpeedRpm around M=180° when |1 - kSync| <= 0.9
  const ampRad = Math.max(-0.85, Math.min(0.85, 1 - kSync));
  const masterMeanRpm = syncSpeedRpm / Math.max(0.1, kSync);

  for (let i = 0; i <= numSteps; i++) {
    const masterDeg = (i / numSteps) * 360;
    const rad = (masterDeg * Math.PI) / 180;
    const knifeRad = rad + ampRad * Math.sin(rad);
    const knifeAngleDeg = ((knifeRad * 180) / Math.PI + 360) % 360;
    // Exact derivative: d(knife)/d(master) = 1 + ampRad * cos(rad)
    const slope = 1 + ampRad * Math.cos(rad);
    const knifeSpeedRpm = masterMeanRpm * slope;

    maxRpm = Math.max(maxRpm, Math.abs(knifeSpeedRpm));

    profile.push({
      masterDeg: parseFloat(masterDeg.toFixed(1)),
      knifeAngleDeg: parseFloat(knifeAngleDeg.toFixed(1)),
      knifeSpeedRpm: parseFloat(knifeSpeedRpm.toFixed(1))
    });
  }

  return {
    formatLengthMm,
    knifeCircumferenceMm,
    webSpeedMmS,
    speedRatio: parseFloat(speedRatio.toFixed(3)),
    maxAngularVelocityRpm: parseFloat(maxRpm.toFixed(0)),
    profile
  };
}
