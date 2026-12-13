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
  cutStrokeLengthMm: number = 150,
  cutDurationSec: number = 0.15
): FlyingShearSimulationResult {
  const lineSpeed = lineSpeedMmS;
  const accelTimeSec = 0.12; // Time to accelerate carriage up to line speed
  const accelDistMm = 0.5 * lineSpeed * accelTimeSec;

  const syncDistMm = lineSpeed * cutDurationSec;
  const syncTimeSec = cutDurationSec;

  const returnTimeSec = 0.25;
  const returnDistMm = accelDistMm + syncDistMm;

  const totalCycleTimeSec = productLengthMm / lineSpeed;
  const dwellTimeSec = Math.max(0, totalCycleTimeSec - (accelTimeSec + syncTimeSec + returnTimeSec));

  const profile: MasterSlavePoint[] = [];
  const numPoints = 80;

  let currentDist = 0;
  for (let i = 0; i <= numPoints; i++) {
    const t = (i / numPoints) * totalCycleTimeSec;
    const masterPos = (t / totalCycleTimeSec) * 360;

    let slavePos = 0;
    let slaveVel = 0;
    let slaveAcc = 0;
    let phase: 'sync' | 'accel' | 'return' | 'dwell' = 'dwell';

    if (t <= accelTimeSec) {
      // Phase 1: Acceleration
      phase = 'accel';
      const alpha = t / accelTimeSec;
      slaveVel = lineSpeed * alpha;
      slavePos = 0.5 * lineSpeed * t * alpha;
      slaveAcc = lineSpeed / accelTimeSec;
    } else if (t <= accelTimeSec + syncTimeSec) {
      // Phase 2: Synchronous Cutting
      phase = 'sync';
      const dt = t - accelTimeSec;
      slaveVel = lineSpeed;
      slavePos = accelDistMm + lineSpeed * dt;
      slaveAcc = 0;
    } else if (t <= accelTimeSec + syncTimeSec + returnTimeSec) {
      // Phase 3: Return to home
      phase = 'return';
      const dt = t - (accelTimeSec + syncTimeSec);
      const alpha = dt / returnTimeSec;
      // Poly3 return motion
      const s = 1 - (3 * alpha * alpha - 2 * alpha * alpha * alpha);
      slavePos = returnDistMm * s;
      slaveVel = -returnDistMm * (6 * alpha - 6 * alpha * alpha) / returnTimeSec;
      slaveAcc = -returnDistMm * (6 - 12 * alpha) / (returnTimeSec * returnTimeSec);
    } else {
      // Phase 4: Dwell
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
  const syncSpeedRpm = (webSpeedMmS / knifeCircumferenceMm) * 60;
  const speedRatio = formatLengthMm / knifeCircumferenceMm;

  const profile: Array<{ masterDeg: number; knifeAngleDeg: number; knifeSpeedRpm: number }> = [];
  const numSteps = 72;

  let maxRpm = 0;

  for (let i = 0; i <= numSteps; i++) {
    const masterDeg = (i / numSteps) * 360;
    // Synchronous zone is centered at cutting angle (180 deg +/- 20 deg)
    const rad = (masterDeg * Math.PI) / 180;
    // Modulation based on format length ratio
    const angleModulation = Math.sin(rad) * (1 - speedRatio) * 35;
    const knifeAngleDeg = (masterDeg * (1 / speedRatio) + angleModulation) % 360;
    const knifeSpeedRpm = syncSpeedRpm * (1 + (1 - speedRatio) * Math.cos(rad));

    maxRpm = Math.max(maxRpm, knifeSpeedRpm);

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
