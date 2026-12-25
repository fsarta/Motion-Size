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
  isStrokeSafe: boolean;
  maxSlaveVelocityMmS: number;
  maxSlaveAccelerationMmS2: number;
  slaveProfile: MasterSlavePoint[];
}

/**
 * Simulates a Flying Shear (taglio al volo) synchronization profile strictly closed
 * within totalCycleTimeSec = productLengthMm / lineSpeedMmS (no overflow on short cycles).
 */
export function simulateFlyingShearProfile(
  productLengthMm: number = 500,
  lineSpeedMmS: number = 600,
  cutStrokeLengthMm: number = 150,
  cutDurationSec: number = 0.15
): FlyingShearSimulationResult {
  const safeProd = Math.max(20, productLengthMm);
  const lineSpeed = Math.max(10, lineSpeedMmS);
  const totalCycleTimeSec = safeProd / lineSpeed;

  // Strictly allocate all phase durations inside totalCycleTimeSec so t4 <= totalCycleTimeSec unconditionally
  const syncTimeSec = Math.min(Math.max(0.001, cutDurationSec), totalCycleTimeSec * 0.45);
  const remaining = Math.max(1e-4, totalCycleTimeSec - syncTimeSec);
  const accelTimeSec = Math.min(0.12, remaining * 0.25);
  const decelTimeSec = Math.min(0.10, remaining * 0.20);
  const returnTimeSec = Math.max(1e-4, remaining - accelTimeSec - decelTimeSec) * 0.9;

  const accelDistMm = 0.5 * lineSpeed * accelTimeSec;
  const syncDistMm = lineSpeed * syncTimeSec;
  const decelDistMm = 0.5 * lineSpeed * decelTimeSec;
  const returnDistMm = accelDistMm + syncDistMm + decelDistMm;
  const isStrokeSafe = cutStrokeLengthMm <= 0 ? true : returnDistMm <= cutStrokeLengthMm;

  const profile: MasterSlavePoint[] = [];
  const numPoints = 120;

  const t1 = accelTimeSec;
  const t2 = t1 + syncTimeSec;
  const t3 = t2 + decelTimeSec;
  const t4 = Math.min(totalCycleTimeSec, t3 + returnTimeSec);

  for (let i = 0; i <= numPoints; i++) {
    const t = (i / numPoints) * totalCycleTimeSec;
    const masterPos = (t / totalCycleTimeSec) * 360;

    let slavePos: number;
    let slaveVel: number;
    let slaveAcc: number;
    let phase: 'sync' | 'accel' | 'return' | 'dwell';

    if (t <= t1) {
      phase = 'accel';
      const alpha = t1 > 0 ? t / t1 : 1;
      slaveVel = lineSpeed * alpha;
      slavePos = 0.5 * lineSpeed * t * alpha;
      slaveAcc = t1 > 0 ? lineSpeed / t1 : 0;
    } else if (t <= t2) {
      phase = 'sync';
      const dt = t - t1;
      slaveVel = lineSpeed;
      slavePos = accelDistMm + lineSpeed * dt;
      slaveAcc = 0;
    } else if (t <= t3) {
      phase = 'return';
      const dt = t - t2;
      const aDec = decelTimeSec > 0 ? -lineSpeed / decelTimeSec : 0;
      slaveVel = lineSpeed + aDec * dt;
      slavePos = accelDistMm + syncDistMm + lineSpeed * dt + 0.5 * aDec * dt * dt;
      slaveAcc = aDec;
    } else if (t <= t4) {
      phase = 'return';
      const actualRet = Math.max(1e-6, t4 - t3);
      const u = (t - t3) / actualRet;
      const u2 = u * u;
      const u3 = u2 * u;
      const u4 = u3 * u;
      const u5 = u4 * u;
      const sNorm = 10 * u3 - 15 * u4 + 6 * u5;
      const vNorm = 30 * u2 - 60 * u3 + 30 * u4;
      const aNorm = 60 * u - 180 * u2 + 120 * u3;
      slavePos = returnDistMm * (1 - sNorm);
      slaveVel = -(returnDistMm / actualRet) * vNorm;
      slaveAcc = -(returnDistMm / (actualRet * actualRet)) * aNorm;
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

  // Analytical peak velocity and acceleration (including Poly5 peak factors 1.875 and 5.7735)
  const actualRet = Math.max(1e-6, t4 - t3);
  const retPeakVel = (1.875 * returnDistMm) / actualRet;
  const retPeakAcc = (5.7735 * returnDistMm) / (actualRet * actualRet);
  const maxVel = Math.max(lineSpeed, retPeakVel, ...profile.map((p) => Math.abs(p.slaveVelMmS)));
  const maxAcc = Math.max(
    t1 > 0 ? lineSpeed / t1 : 0,
    decelTimeSec > 0 ? lineSpeed / decelTimeSec : 0,
    retPeakAcc,
    ...profile.map((p) => Math.abs(p.slaveAccMmS2))
  );

  return {
    productLengthMm,
    lineSpeedMmS,
    cutDurationSec: parseFloat(syncTimeSec.toFixed(4)),
    totalCycleTimeSec: parseFloat(totalCycleTimeSec.toFixed(4)),
    cuttingStrokeMm: parseFloat(syncDistMm.toFixed(1)),
    returnStrokeMm: parseFloat(returnDistMm.toFixed(1)),
    isStrokeSafe,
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
  syncWindowDeg: number;
  maxAngularVelocityRpm: number;
  maxKnifeAccelRadS2: number;
  profile: Array<{
    masterDeg: number;
    knifeAngleDeg: number;
    knifeSpeedRpm: number;
    knifeAccelRadS2: number;
    isSyncZone: boolean;
  }>;
}

/**
 * Simulates an industrial Rotary Knife (coltello rotante) piecewise electronic cam:
 * - Constant-speed synchronization window centered at 180° with exact slope kSync = formatLength / knifeCircumference
 * - C2 cubic/quintic Hermite phase-compensation segment over the remaining master rotation
 *   guaranteeing exact web-speed matching for ANY formatLength / knifeCircumference ratio.
 */
export function simulateRotaryKnifeProfile(
  formatLengthMm: number = 300,
  knifeCircumferenceMm: number = 400,
  webSpeedMmS: number = 800,
  syncWindowDeg: number = 40
): RotaryKnifeSimulationResult {
  const safeFormat = Math.max(20, formatLengthMm);
  const safeCirc = Math.max(20, knifeCircumferenceMm);
  const safeWeb = Math.max(10, webSpeedMmS);

  const speedRatio = safeFormat / safeCirc; // kSync = d(theta_k) / d(M) during cut
  const cycleTimeSec = safeFormat / safeWeb;
  const masterMeanRpm = 60 / cycleTimeSec; // 1 master rev = 1 product format
  const omegaMasterRadS = (2 * Math.PI) / cycleTimeSec;

  // Choose feasible sync window width so average compensation slope stays valid
  const maxSafeSyncDeg = speedRatio > 1 ? Math.min(120, Math.floor(300 / speedRatio)) : 120;
  const wSyncDeg = Math.max(10, Math.min(syncWindowDeg, maxSafeSyncDeg));
  const wSyncRad = (wSyncDeg * Math.PI) / 180;
  const wCompRad = 2 * Math.PI - wSyncRad;

  const syncStartDeg = 180 - wSyncDeg / 2;
  const syncEndDeg = 180 + wSyncDeg / 2;
  const syncStartRad = (syncStartDeg * Math.PI) / 180;
  const syncSpanKnifeRad = speedRatio * wSyncRad;
  const compSpanKnifeRad = 2 * Math.PI - syncSpanKnifeRad;

  // Quintic Hermite on u in [0, 1] matching s(0)=0, s(1)=compSpanKnifeRad,
  // s'(0)=s'(1)=speedRatio*wCompRad, s''(0)=s''(1)=0
  const mSlope = speedRatio * wCompRad;
  const evalComp = (u: number): [number, number, number] => {
    const u2 = u * u;
    const u3 = u2 * u;
    const u4 = u3 * u;
    const u5 = u4 * u;
    // Standard Hermite basis h00(u), h01(u), h10(u), h11(u) using quintic blending
    const d = compSpanKnifeRad - mSlope; // net displacement excess beyond constant speed
    const b = 10 * u3 - 15 * u4 + 6 * u5;
    const db = 30 * u2 - 60 * u3 + 30 * u4;
    const d2b = 60 * u - 180 * u2 + 120 * u3;
    const theta = mSlope * u + d * b;
    const dThetaDu = mSlope + d * db;
    const d2ThetaDu2 = d * d2b;
    return [theta, dThetaDu / wCompRad, d2ThetaDu2 / (wCompRad * wCompRad)];
  };

  const profile: RotaryKnifeSimulationResult['profile'] = [];
  const numSteps = 120;
  let maxRpm = 0;
  let maxAccel = 0;

  for (let i = 0; i <= numSteps; i++) {
    const masterDeg = (i / numSteps) * 360;
    const masterRad = (masterDeg * Math.PI) / 180;
    let knifeRad: number;
    let slope: number;
    let d2KnifeDM2: number;
    let isSyncZone = false;

    if (masterDeg >= syncStartDeg && masterDeg <= syncEndDeg) {
      isSyncZone = true;
      const offsetRad = masterRad - syncStartRad;
      const knifeAtSyncStart = Math.PI - syncSpanKnifeRad / 2;
      knifeRad = knifeAtSyncStart + speedRatio * offsetRad;
      slope = speedRatio;
      d2KnifeDM2 = 0;
    } else {
      // Shift master angle into compensation segment starting at syncEndDeg -> wrapping to syncStartDeg + 360
      let relRad = masterRad - (syncEndDeg * Math.PI) / 180;
      if (relRad < 0) relRad += 2 * Math.PI;
      const u = Math.min(1, Math.max(0, relRad / wCompRad));
      const [compTheta, compSlope, compAcc] = evalComp(u);
      const knifeAtSyncEnd = Math.PI + syncSpanKnifeRad / 2;
      knifeRad = knifeAtSyncEnd + compTheta;
      slope = compSlope;
      d2KnifeDM2 = compAcc;
    }

    const knifeAngleDeg = (((knifeRad * 180) / Math.PI) % 360 + 360) % 360;
    const knifeSpeedRpm = masterMeanRpm * slope;
    const knifeAccelRadS2 = omegaMasterRadS * omegaMasterRadS * d2KnifeDM2;

    maxRpm = Math.max(maxRpm, Math.abs(knifeSpeedRpm));
    maxAccel = Math.max(maxAccel, Math.abs(knifeAccelRadS2));

    profile.push({
      masterDeg: parseFloat(masterDeg.toFixed(1)),
      knifeAngleDeg: parseFloat(knifeAngleDeg.toFixed(1)),
      knifeSpeedRpm: parseFloat(knifeSpeedRpm.toFixed(1)),
      knifeAccelRadS2: parseFloat(knifeAccelRadS2.toFixed(1)),
      isSyncZone
    });
  }

  return {
    formatLengthMm,
    knifeCircumferenceMm,
    webSpeedMmS,
    speedRatio: parseFloat(speedRatio.toFixed(3)),
    syncWindowDeg: wSyncDeg,
    maxAngularVelocityRpm: parseFloat(maxRpm.toFixed(0)),
    maxKnifeAccelRadS2: parseFloat(maxAccel.toFixed(1)),
    profile
  };
}
