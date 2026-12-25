import { MotionSegment, TimePoint, ProfileType, CamTable, TreeNode, SizingMetrics } from '../types';
import { MotionLaws, generate7SegmentSCurve } from './motionLaws';
import { calculateAxisDynamics, AxisDynamicModel } from './physics';

export interface SimulateMotionOptions {
  mechanicalGearboxRatio?: number;
  loadReflectedInertiaKgM2?: number;
  motorAndGearboxInertiaKgM2?: number;
}

export interface SimulationParams {
  segments: MotionSegment[];
  totalInertia: number; // kg*m^2 at motor shaft
  profileType: ProfileType;
  gearRatio: number; // Electronic ratio (Master/Follower) or fallback mechanical ratio
  masterProfileData: string | null;
  friction: number; // Nm at motor shaft
  efficiency: number; // 0 - 1
  gravityForce: number; // Nm static gravity torque at motor shaft
  camTable?: CamTable;
  axisUsage?: 'Linear' | 'Rotary';
  feedConstant?: number; // mm/rev or deg/rev
  mechanicalGearboxRatio?: number;
  loadReflectedInertiaKgM2?: number;
  motorAndGearboxInertiaKgM2?: number;
}

export const simulateMotion = (
  segments: MotionSegment[],
  totalInertia: number,
  profileType: ProfileType,
  gearRatio: number,
  masterProfileData: string | null,
  friction: number = 0,
  efficiency: number = 1,
  gravityForce: number = 0,
  camTable?: CamTable,
  axisUsage: 'Linear' | 'Rotary' = 'Rotary',
  feedConstant: number = 360,
  options?: SimulateMotionOptions
): TimePoint[] => {
  const eff = Math.max(0.1, Math.min(1.0, efficiency || 1));
  const elecRatio = Math.max(0.001, gearRatio || 1);
  const mechRatio = Math.max(0.001, options?.mechanicalGearboxRatio ?? (profileType === 'Time Based' ? elecRatio : 1));
  const isLinear = axisUsage === 'Linear';
  const feed = Math.max(0.001, feedConstant || (isLinear ? 10 : 360));

  // Conversion factors from load units to motor shaft angular quantities:
  const accToAlphaMotor = isLinear
    ? (2 * Math.PI * mechRatio) / feed
    : (Math.PI * mechRatio) / 180;

  const velToOmegaMotor = accToAlphaMotor;

  // Split inertias so efficiency only applies to torque transmitted across the gearbox/mechanism
  const jTotal = Math.max(0, totalInertia);
  const jLoadReflected = options?.loadReflectedInertiaKgM2 !== undefined
    ? Math.max(0, options.loadReflectedInertiaKgM2)
    : jTotal * 0.7;
  const jMotorSide = options?.motorAndGearboxInertiaKgM2 !== undefined
    ? Math.max(0, options.motorAndGearboxInertiaKgM2)
    : Math.max(0, jTotal - jLoadReflected);

  // 4-quadrant motor torque calculation
  const calculateMotorTorque = (acc: number, vel: number, payloadLoadNm: number = 0): number => {
    const alphaMotor = acc * accToAlphaMotor;
    const omegaMotor = vel * velToOmegaMotor;

    const tMotorSide = jMotorSide * alphaMotor;
    const tAccLoad = jLoadReflected * alphaMotor;

    const signVel = vel > 0.0001 ? 1 : vel < -0.0001 ? -1 : 0;
    const tFric = friction * signVel;
    const tPayloadMotor = payloadLoadNm / mechRatio;
    const tStaticTotal = gravityForce + tPayloadMotor;

    // Static holding torque when axis is stopped (friction helps oppose static load)
    if (signVel === 0) {
      const absHold = Math.max(0, Math.abs(tStaticTotal) - friction);
      const tHold = Math.sign(tStaticTotal) * absHold;
      const tTransStatic = tAccLoad + tHold;
      const staticEff = tTransStatic * alphaMotor >= 0 ? 1 / eff : eff;
      return tMotorSide + (alphaMotor === 0 ? tHold : tTransStatic * staticEff);
    }

    const tTransmitted = tAccLoad + tFric + tStaticTotal;

    // Power transmitted through mechanical drivetrain determines motoring vs regenerating
    const transmittedPower = tTransmitted * omegaMotor;

    if (transmittedPower >= 0) {
      // Motoring: mechanical losses increase required motor torque
      return tMotorSide + tTransmitted / eff;
    } else {
      // Regenerating / braking: mechanical losses assist deceleration
      return tMotorSide + tTransmitted * eff;
    }
  };

  // 1. Electronic Camming & Master/Follower
  const hasMasterProfile = Boolean(masterProfileData && masterProfileData !== 'undefined');
  const isCammingVirtualMaster =
    profileType === 'Camming' &&
    !hasMasterProfile &&
    Boolean(camTable && Array.isArray(camTable.sectors) && camTable.sectors.length > 0);

  if (((profileType === 'Master/Follower' || profileType === 'Camming') && hasMasterProfile) || isCammingVirtualMaster) {
    try {
      let masterPoints: TimePoint[];
      if (hasMasterProfile) {
        const masterSegments = JSON.parse(masterProfileData!) as MotionSegment[];
        masterPoints = simulateMotion(
          masterSegments, 0.001, 'Time Based', 1, null, 0, 1, 0, undefined, 'Rotary', 360
        );
      } else {
        // Synthesize constant-speed virtual master spanning 0..camTable.masterRange over total cycle time
        const mRange = Math.max(1, camTable!.masterRange || 360);
        const totalCycle = Math.max(
          0.1,
          (segments || []).reduce((sum, seg) => sum + (Number(seg.duration) || 0), 0) || 1.0
        );
        const steps = 360;
        const dt = totalCycle / steps;
        const vMaster = mRange / totalCycle;
        masterPoints = [];
        for (let i = 0; i <= steps; i++) {
          masterPoints.push({
            t: parseFloat((i * dt).toFixed(5)),
            masterPos: (i / steps) * mRange,
            pos: (i / steps) * mRange,
            vel: vMaster,
            acc: 0,
            jerk: 0,
            torque: 0
          });
        }
      }

      if (profileType === 'Camming' && camTable && Array.isArray(camTable.sectors) && camTable.sectors.length > 0) {
        const mRange = Math.max(1, camTable.masterRange || 360);

        return masterPoints.map((mp, idx) => {
          // Preserve end-of-cycle angle (e.g. 360 deg) only on the final sample
          const mPosRaw = mp.pos;
          const mPos = idx === masterPoints.length - 1 && mPosRaw > 0 && Math.abs(mPosRaw % mRange) < 1e-6
            ? mRange
            : ((mPosRaw % mRange) + mRange) % mRange;
          const sector = camTable.sectors.find((s) => mPos >= s.masterStart && mPos <= s.masterEnd)
            || camTable.sectors[camTable.sectors.length - 1];

          let s = 0, v = 0, a = 0, j = 0;

          if (sector) {
            const rangeX = Math.max(0.001, sector.masterEnd - sector.masterStart);
            const rangeY = sector.slaveEnd - sector.slaveStart;
            const u = Math.min(1, Math.max(0, (mPos - sector.masterStart) / rangeX));

            const lawFunc = MotionLaws[sector.law] || MotionLaws['Poly5'];
            const [s_norm, v_norm, a_norm, j_norm] = lawFunc(u);

            s = sector.slaveStart + rangeY * s_norm;
            const dMdt = mp.vel;
            const d2Mdt2 = mp.acc;
            const d3Mdt3 = mp.jerk;

            const k1 = rangeY / rangeX;
            const k2 = rangeY / (rangeX * rangeX);
            const k3 = rangeY / Math.pow(rangeX, 3);

            v = k1 * v_norm * dMdt;
            a = k2 * a_norm * dMdt * dMdt + k1 * v_norm * d2Mdt2;
            j = k3 * j_norm * Math.pow(dMdt, 3) + 3 * k2 * a_norm * dMdt * d2Mdt2 + k1 * v_norm * d3Mdt3;
          }

          // Do not multiply Camming slave output by electronic ratio (cam table already encodes master->slave map)
          const torque = calculateMotorTorque(a, v, 0);

          return {
            t: mp.t,
            masterPos: mp.pos,
            pos: s,
            vel: v,
            acc: a,
            jerk: j,
            torque
          };
        });
      }

      // Master/Follower electronic gearing
      return masterPoints.map(mp => {
        const slavePos = mp.pos * elecRatio;
        const slaveVel = mp.vel * elecRatio;
        const slaveAcc = mp.acc * elecRatio;
        const slaveJerk = mp.jerk * elecRatio;
        const torque = calculateMotorTorque(slaveAcc, slaveVel, 0);

        return {
          t: mp.t,
          masterPos: mp.pos,
          pos: slavePos,
          vel: slaveVel,
          acc: slaveAcc,
          jerk: slaveJerk,
          torque
        };
      });
    } catch (e) {
      console.error('Master / Camming simulation failed', e);
    }
  }

  // 2. Time-Based Discrete Motion Profile
  if (!segments || segments.length === 0) return [];

  const points: TimePoint[] = [];
  let currentT = 0;
  let currentPos = 0;
  let runningVelocity = 0;

  segments.forEach(seg => {
    const T = Math.max(0.001, seg.duration);
    const S = seg.distance;
    const v0 = runningVelocity;
    let v1 = seg.velocity;
    const steps = Math.max(10, Math.min(1000, Math.ceil(T / 0.005)));
    const actualDt = T / steps;

    // Precompute segment-level mode decisions before looping to avoid mid-segment mutation
    const isSCurveVelRamp =
      seg.type === 'S-Curve' &&
      Math.abs(v1 - v0) > 0.001 &&
      seg.calcTarget !== 'velocity' &&
      (seg.velocity !== 0 || (Math.abs(v0) > 0.001 && Math.abs(S) < 1e-6));
    if (seg.type === 'S-Curve' && !isSCurveVelRamp) {
      v1 = 0;
    }

    // Precompute 7-Segment S-Curve using user kinematic limits when provided and feasible
    const sevenSegCustom = (() => {
      if (seg.type !== '7-Segment S-Curve' || Math.abs(S) <= 1e-6) return null;
      if (!(seg.accel > 0 && seg.jerk > 0)) return null;
      const vReq = Math.abs(seg.velocity) > 0 ? Math.abs(seg.velocity) : Math.abs(S) / (T * 0.65);
      const res = generate7SegmentSCurve(Math.abs(S), vReq, seg.accel, seg.jerk, actualDt);
      if (res.points.length < 2 || res.totalDuration <= 0 || res.totalDuration > T * 1.02) return null;
      return { res, sign: Math.sign(S) };
    })();

    // Precompute Trapezoid parameters once per segment (supports custom accel/decel with or without target velocity)
    let trapTa = T * 0.25;
    let trapTd = T * 0.25;
    let trapVp = S / (T - 0.5 * (trapTa + trapTd));
    if (seg.type === 'Trapezoid' && seg.accel > 0 && seg.decel > 0) {
      if (Math.abs(seg.velocity) > 0) {
        const vCand = Math.sign(S || 1) * Math.abs(seg.velocity);
        const taCand = Math.abs(vCand) / seg.accel;
        const tdCand = Math.abs(vCand) / seg.decel;
        if (taCand + tdCand <= T * 0.99 && taCand > 0 && tdCand > 0) {
          const tcCand = T - taCand - tdCand;
          const sCand = vCand * (0.5 * taCand + tcCand + 0.5 * tdCand);
          if (Math.abs(sCand - S) < Math.max(1e-2, Math.abs(S) * 0.05)) {
            trapTa = taCand;
            trapTd = tdCand;
            trapVp = S / (0.5 * trapTa + tcCand + 0.5 * trapTd);
          }
        }
      } else if (Math.abs(S) > 1e-6) {
        // Exact quadratic solution: 0.5*(1/a + 1/d)*vp^2 - T*vp + |S| = 0
        const k = 0.5 * (1 / seg.accel + 1 / seg.decel);
        const disc = T * T - 4 * k * Math.abs(S);
        if (disc >= 0) {
          const vpAbs = (T - Math.sqrt(disc)) / (2 * k);
          const taCand = vpAbs / seg.accel;
          const tdCand = vpAbs / seg.decel;
          if (taCand > 1e-5 && tdCand > 1e-5 && taCand + tdCand <= T + 1e-6) {
            trapTa = taCand;
            trapTd = tdCand;
            trapVp = Math.sign(S) * vpAbs;
          }
        }
      }
    }

    for (let i = 0; i <= steps; i++) {
      const t = i * actualDt;
      let s: number, v: number, a: number, j: number;

      if (seg.type === 'Accel/Decel') {
        a = (v1 - v0) / T;
        v = v0 + a * t;
        s = v0 * t + 0.5 * a * t * t;
        j = 0;
      } else if (seg.type === 'S-Curve') {
        if (isSCurveVelRamp) {
          const deltaV = v1 - v0;
          v = v0 + deltaV * (t / T - Math.sin((2 * Math.PI * t) / T) / (2 * Math.PI));
          s = v0 * t + deltaV * ((t * t) / (2 * T) + (T / (4 * Math.PI * Math.PI)) * (Math.cos((2 * Math.PI * t) / T) - 1));
          a = (deltaV / T) * (1 - Math.cos((2 * Math.PI * t) / T));
          j = ((2 * Math.PI * deltaV) / (T * T)) * Math.sin((2 * Math.PI * t) / T);
        } else {
          // Rest-to-rest cycloidal move across distance S
          s = S * (t / T - Math.sin((2 * Math.PI * t) / T) / (2 * Math.PI));
          v = (S / T) * (1 - Math.cos((2 * Math.PI * t) / T));
          a = ((2 * Math.PI * S) / (T * T)) * Math.sin((2 * Math.PI * t) / T);
          j = ((4 * Math.PI * Math.PI * S) / Math.pow(T, 3)) * Math.cos((2 * Math.PI * t) / T);
        }
      } else if (seg.type === 'Trapezoid') {
        const ta = trapTa;
        const td = trapTd;
        const vp = trapVp;
        const tc = Math.max(0, T - ta - td);
        if (t <= ta) {
          a = vp / ta;
          v = a * t;
          s = 0.5 * a * t * t;
        } else if (t <= ta + tc) {
          a = 0;
          v = vp;
          s = 0.5 * vp * ta + vp * (t - ta);
        } else {
          const tr = t - (ta + tc);
          a = -vp / td;
          v = vp + a * tr;
          s = (S - 0.5 * vp * td) + (vp * tr + 0.5 * a * tr * tr);
        }
        j = 0;
        v1 = 0;
      } else if (seg.type === 'Sine') {
        s = S * (t / T - (1 / (2 * Math.PI)) * Math.sin((2 * Math.PI * t) / T));
        v = (S / T) * (1 - Math.cos((2 * Math.PI * t) / T));
        a = ((2 * Math.PI * S) / (T * T)) * Math.sin((2 * Math.PI * t) / T);
        j = ((4 * Math.pow(Math.PI, 2) * S) / Math.pow(T, 3)) * Math.cos((2 * Math.PI * t) / T);
        v1 = 0;
      } else if (seg.type === 'Poly7') {
        const u = Math.min(1, Math.max(0, t / T));
        const u2 = u * u;
        const u3 = u2 * u;
        const u4 = u3 * u;
        const u5 = u4 * u;
        const u6 = u5 * u;
        const u7 = u6 * u;
        const sNorm = 35 * u4 - 84 * u5 + 70 * u6 - 20 * u7;
        const vNorm = 140 * u3 - 420 * u4 + 420 * u5 - 140 * u6;
        const aNorm = 420 * u2 - 1680 * u3 + 2100 * u4 - 840 * u5;
        const jNorm = 840 * u - 5040 * u2 + 8400 * u3 - 4200 * u4;

        s = S * sNorm;
        v = (S / T) * vNorm;
        a = (S / (T * T)) * aNorm;
        j = (S / Math.pow(T, 3)) * jNorm;
        v1 = 0;
      } else if (seg.type === '7-Segment S-Curve' && sevenSegCustom) {
        const pts = sevenSegCustom.res.points;
        const sign = sevenSegCustom.sign;
        const idxRatio = (t / sevenSegCustom.res.totalDuration) * (pts.length - 1);
        if (idxRatio >= pts.length - 1) {
          s = S;
          v = 0;
          a = 0;
          j = 0;
        } else {
          const i0 = Math.floor(idxRatio);
          const i1 = Math.min(pts.length - 1, i0 + 1);
          const alpha = idxRatio - i0;
          const p0 = pts[i0];
          const p1 = pts[i1];
          s = sign * (p0.pos + (p1.pos - p0.pos) * alpha);
          v = sign * (p0.vel + (p1.vel - p0.vel) * alpha);
          a = sign * (p0.acc + (p1.acc - p0.acc) * alpha);
          j = sign * (p0.jerk + (p1.jerk - p0.jerk) * alpha);
        }
        v1 = 0;
      } else if (seg.type === '7-Segment S-Curve') {
        // Symmetric 7-segment finite-jerk profile where 4*tj + 2*ta + tv === T
        const tj = T / 8;
        const ta = T / 8;
        const tv = T / 4; // 4*(T/8) + 2*(T/8) + T/4 = T
        const vMax = S / (T - (2 * tj + ta));
        const aMax = vMax / (tj + ta);
        const jMax = aMax / tj;

        // Exact continuous segment boundary velocities and displacements
        const v1b = 0.5 * jMax * tj * tj;
        const p1b = (1 / 6) * jMax * Math.pow(tj, 3);
        const v2b = v1b + aMax * ta;
        const p2b = p1b + v1b * ta + 0.5 * aMax * ta * ta;
        const p3b = p2b + v2b * tj + 0.5 * aMax * tj * tj - (1 / 6) * jMax * Math.pow(tj, 3);
        const p4b = p3b + vMax * tv;
        const v5b = vMax - 0.5 * jMax * tj * tj;
        const p5b = p4b + vMax * tj - (1 / 6) * jMax * Math.pow(tj, 3);
        const v6b = v5b - aMax * ta;
        const p6b = p5b + v5b * ta - 0.5 * aMax * ta * ta;

        const t1 = tj;
        const t2 = t1 + ta;
        const t3 = t2 + tj;
        const t4 = t3 + tv;
        const t5 = t4 + tj;
        const t6 = t5 + ta;

        if (t <= t1) {
          j = jMax;
          a = jMax * t;
          v = 0.5 * jMax * t * t;
          s = (1 / 6) * jMax * Math.pow(t, 3);
        } else if (t <= t2) {
          const dt = t - t1;
          j = 0;
          a = aMax;
          v = v1b + aMax * dt;
          s = p1b + v1b * dt + 0.5 * aMax * dt * dt;
        } else if (t <= t3) {
          const dt = t - t2;
          j = -jMax;
          a = aMax - jMax * dt;
          v = v2b + aMax * dt - 0.5 * jMax * dt * dt;
          s = p2b + v2b * dt + 0.5 * aMax * dt * dt - (1 / 6) * jMax * Math.pow(dt, 3);
        } else if (t <= t4) {
          const dt = t - t3;
          j = 0;
          a = 0;
          v = vMax;
          s = p3b + vMax * dt;
        } else if (t <= t5) {
          const dt = t - t4;
          j = -jMax;
          a = -jMax * dt;
          v = vMax - 0.5 * jMax * dt * dt;
          s = p4b + vMax * dt - (1 / 6) * jMax * Math.pow(dt, 3);
        } else if (t <= t6) {
          const dt = t - t5;
          j = 0;
          a = -aMax;
          v = v5b - aMax * dt;
          s = p5b + v5b * dt - 0.5 * aMax * dt * dt;
        } else {
          const dt = t - t6;
          j = jMax;
          a = -aMax + jMax * dt;
          v = v6b - aMax * dt + 0.5 * jMax * dt * dt;
          s = p6b + v6b * dt - 0.5 * aMax * dt * dt + (1 / 6) * jMax * Math.pow(dt, 3);
        }
        v1 = 0;
      } else if (seg.type === 'Triangle') {
        const vPeak = (2 * S) / T;
        const halfT = T / 2;
        if (t <= halfT) {
          a = vPeak / halfT;
          v = a * t;
          s = 0.5 * a * t * t;
        } else {
          const tr = t - halfT;
          a = -vPeak / halfT;
          v = vPeak + a * tr;
          s = 0.5 * vPeak * halfT + vPeak * tr + 0.5 * a * tr * tr;
        }
        j = 0;
        v1 = 0;
      } else if (seg.type === 'Dwell/Traverse') {
        if (Math.abs(S) > 1e-6) {
          v = S / T;
          a = 0;
          s = v * t;
          j = 0;
          v1 = v;
        } else {
          v = 0;
          a = 0;
          s = 0;
          j = 0;
          v1 = 0;
        }
      } else {
        v = S / T;
        a = 0;
        s = v * t;
        v1 = v;
        j = 0;
      }

      if (i > 0 || points.length === 0) {
        const torque = calculateMotorTorque(a, v, seg.payload || 0);
        points.push({
          t: parseFloat((currentT + t).toFixed(5)),
          masterPos: 0,
          pos: currentPos + s,
          vel: v,
          acc: a,
          jerk: j,
          torque
        });
      }
    }

    currentT += T;
    currentPos = points.length > 0 ? points[points.length - 1].pos : 0;
    runningVelocity = v1;
  });

  return points;
};

/* ------------------------------------------------------------------ */
/* Centralized Axis & Power Group Evaluation                          */
/* ------------------------------------------------------------------ */

export interface AxisSimulationEvaluation {
  axisId: string;
  axisLabel: string;
  timeSeries: TimePoint[];
  cycleTimeSec: number;
  dynamics: AxisDynamicModel;
  metrics: SizingMetrics;
  rmsCurrentA: number;
  peakCurrentA: number;
  gearboxEqTorqueNm: number;
  avgOutputSpeedRpm: number;
  peakAccelRadS2: number;
  electricalPower: {
    timePoints: number[];
    powerWatts: number[];
  };
}

const DEFAULT_FALLBACK_SEGMENTS: MotionSegment[] = [
  {
    id: 'default_1',
    type: 'S-Curve',
    duration: 1.0,
    distance: 100,
    velocity: 0,
    accel: 0,
    decel: 0,
    jerk: 0,
    payload: 0,
    calcTarget: 'distance'
  },
  {
    id: 'default_2',
    type: 'Dwell/Traverse',
    duration: 1.0,
    distance: 0,
    velocity: 0,
    accel: 0,
    decel: 0,
    jerk: 0,
    payload: 0,
    calcTarget: 'duration'
  }
];

function findMasterProfileJson(allData: TreeNode[], masterAxisName?: string): string | null {
  if (!masterAxisName || masterAxisName === 'Virtual Master') return null;
  const label = masterAxisName.includes('>') ? masterAxisName.split('>')[1].trim() : masterAxisName;
  const search = (nodes: TreeNode[]): string | null => {
    for (const node of nodes) {
      if (node.type === 'axis' && node.label === label) {
        const mp = node.parameters?.motionProfileData;
        return mp && mp !== 'undefined' ? String(mp) : null;
      }
      if (node.children) {
        const found = search(node.children);
        if (found) return found;
      }
    }
    return null;
  };
  return search(allData);
}

/**
 * Computes the complete time-domain motion profile, time-weighted RMS/Peak metrics,
 * drive currents, gearbox equivalent cubic torque, and 4-quadrant DC bus power for any axis.
 */
export function evaluateAxisMotionProfile(
  axisNode: TreeNode,
  allData: TreeNode[] = [],
  camTables: CamTable[] = []
): AxisSimulationEvaluation {
  const p = axisNode.parameters || {};
  const dynamics = calculateAxisDynamics(p);
  const axisUsage: 'Linear' | 'Rotary' = p.axisUsage === 'Linear' ? 'Linear' : 'Rotary';
  const profileType: ProfileType = (p.profileType as ProfileType) || 'Time Based';

  let segments = DEFAULT_FALLBACK_SEGMENTS;
  if (p.motionProfileData && String(p.motionProfileData) !== 'undefined') {
    try {
      const parsed = JSON.parse(String(p.motionProfileData));
      if (Array.isArray(parsed) && parsed.length > 0) {
        segments = parsed;
      }
    } catch {
      /* fallback to default segments */
    }
  }

  const num = parseFloat(String(p.gearRatioNum ?? 1)) || 1;
  const den = parseFloat(String(p.gearRatioDen ?? 1)) || 1;
  const elecRatio = den !== 0 ? num / den : 1;

  const masterProfileData = profileType !== 'Time Based'
    ? findMasterProfileJson(allData, String(p.masterAxis || ''))
    : null;

  const camTarget = String(p.camTableName || p.camTableId || '');
  const camTable = profileType === 'Camming'
    ? (camTables.find(t => t.name === camTarget || t.id === camTarget) || camTables[0])
    : undefined;

  const feed = dynamics.linearFeedPerRevMm > 0
    ? dynamics.linearFeedPerRevMm
    : (axisUsage === 'Linear' ? 10 : 360);

  const timeSeries = simulateMotion(
    segments,
    dynamics.totalInertiaKgM2,
    profileType,
    profileType === 'Time Based' ? dynamics.gearboxRatio : elecRatio,
    masterProfileData,
    dynamics.frictionTorqueNm,
    dynamics.combinedEfficiency,
    dynamics.staticLoadTorqueNm,
    camTable,
    axisUsage,
    feed,
    {
      mechanicalGearboxRatio: dynamics.gearboxRatio,
      loadReflectedInertiaKgM2: dynamics.reflectedLoadInertiaKgM2,
      motorAndGearboxInertiaKgM2: dynamics.motorAndGearboxInertiaKgM2
    }
  );

  const cycleTimeSec = timeSeries.length > 0 ? Math.max(0.001, timeSeries[timeSeries.length - 1].t) : 1.0;

  // Trapezoidal time-weighted integrals for accurate RMS torque, RMS speed, cubic-mean gearbox torque, and electrical power
  let sumTorqueSqDt = 0;
  let sumSpeedSqDt = 0;
  let sumTotalDt = 0;
  let sumOutSpeedCubedTorqueDt = 0;
  let sumOutSpeedAbsDt = 0;

  let peakTorque = 0;
  let peakSpeed = 0;
  let peakAccelRadS2 = 0;

  const timePoints: number[] = [];
  const powerWatts: number[] = [];

  const kt = Math.max(0.1, Number(p.torqueConstant) || ((Number(p.ratedTorque) || 6) / Math.max(0.5, Number(p.ratedCurrent) || 4)));
  const rPhPh = Math.max(0.05, Number(p.windingResistance) || 1.2);
  const invEff = 0.97;
  const velToOmegaFactor = axisUsage === 'Linear'
    ? (2 * Math.PI * dynamics.gearboxRatio) / feed
    : (Math.PI * dynamics.gearboxRatio) / 180;

  const velToLoadRpm = (vel: number) =>
    axisUsage === 'Linear' ? (Math.abs(vel) / feed) * 60 : Math.abs(vel) / 6;

  const accToLoadRadS2 = (acc: number) =>
    axisUsage === 'Linear' ? (Math.abs(acc) / feed) * 2 * Math.PI : (Math.abs(acc) * Math.PI) / 180;

  const calcLoadOutputTorque = (pt: TimePoint) => {
    const alphaMotorSigned = pt.acc * velToOmegaFactor;
    const signVel = pt.vel > 0.0001 ? 1 : pt.vel < -0.0001 ? -1 : 0;
    const tFric = dynamics.frictionTorqueNm * signVel;
    const tAccLoad = dynamics.reflectedLoadInertiaKgM2 * alphaMotorSigned;
    // Exclude motor-side inertia (jMotorSide * alphaMotor) from gearbox output shaft torque
    return Math.abs(tAccLoad + tFric + dynamics.staticLoadTorqueNm) * dynamics.gearboxRatio;
  };

  for (let i = 0; i < timeSeries.length; i++) {
    const pt = timeSeries[i];
    const loadRpm = velToLoadRpm(pt.vel);
    const motorRpm = loadRpm * dynamics.gearboxRatio;
    const absTorque = Math.abs(pt.torque);

    peakTorque = Math.max(peakTorque, absTorque);
    peakSpeed = Math.max(peakSpeed, motorRpm);
    peakAccelRadS2 = Math.max(peakAccelRadS2, accToLoadRadS2(pt.acc));

    // 4-quadrant DC bus electrical power (inverter losses apply to total AC power)
    const omegaMotorSigned = pt.vel * velToOmegaFactor;
    const pMechW = pt.torque * omegaMotorSigned;
    const iMotor = absTorque / kt;
    const pCopperW = 1.5 * rPhPh * iMotor * iMotor;
    const pAcW = pMechW + pCopperW;
    const pBusW = pAcW >= 0 ? pAcW / invEff : pAcW * invEff;

    timePoints.push(pt.t);
    powerWatts.push(parseFloat(pBusW.toFixed(1)));

    if (i < timeSeries.length - 1) {
      const next = timeSeries[i + 1];
      const dt = Math.max(0, next.t - pt.t);
      if (dt > 0) {
        const nextLoadRpm = velToLoadRpm(next.vel);
        const nextMotorRpm = nextLoadRpm * dynamics.gearboxRatio;
        const outT0 = calcLoadOutputTorque(pt);
        const outT1 = calcLoadOutputTorque(next);

        sumTorqueSqDt += 0.5 * (pt.torque * pt.torque + next.torque * next.torque) * dt;
        sumSpeedSqDt += 0.5 * (motorRpm * motorRpm + nextMotorRpm * nextMotorRpm) * dt;
        sumOutSpeedCubedTorqueDt += 0.5 * (loadRpm * Math.pow(outT0, 3) + nextLoadRpm * Math.pow(outT1, 3)) * dt;
        sumOutSpeedAbsDt += 0.5 * (loadRpm + nextLoadRpm) * dt;
        sumTotalDt += dt;
      }
    }
  }

  const denom = Math.max(sumTotalDt, 1e-5);
  const rmsTorque = Math.sqrt(sumTorqueSqDt / denom);
  const rmsSpeed = Math.sqrt(sumSpeedSqDt / denom);
  const gearboxEqTorqueNm = sumOutSpeedAbsDt > 1e-4
    ? Math.cbrt(sumOutSpeedCubedTorqueDt / sumOutSpeedAbsDt)
    : rmsTorque * dynamics.gearboxRatio;
  const avgOutputSpeedRpm = sumOutSpeedAbsDt / denom;

  return {
    axisId: axisNode.id,
    axisLabel: axisNode.label || 'Axis',
    timeSeries,
    cycleTimeSec,
    dynamics,
    metrics: {
      rmsTorque,
      peakTorque,
      rmsSpeed,
      peakSpeed
    },
    rmsCurrentA: parseFloat((rmsTorque / kt).toFixed(2)),
    peakCurrentA: parseFloat((peakTorque / (kt * 0.95)).toFixed(2)),
    gearboxEqTorqueNm: parseFloat(gearboxEqTorqueNm.toFixed(2)),
    avgOutputSpeedRpm: parseFloat(avgOutputSpeedRpm.toFixed(0)),
    peakAccelRadS2: parseFloat(peakAccelRadS2.toFixed(1)),
    electricalPower: {
      timePoints,
      powerWatts
    }
  };
}

export function evaluatePowerGroupBus(
  groupNode: TreeNode,
  allData: TreeNode[],
  camTables: CamTable[]
) {
  const axes = (groupNode.children || []).filter(c => c.type === 'axis');
  const evaluations = axes.map(ax => evaluateAxisMotionProfile(ax, allData, camTables));
  const maxAxisCycle = evaluations.reduce((m, e) => Math.max(m, e.cycleTimeSec), 0);
  const configuredCycle = parseFloat(String(groupNode.parameters?.cycleTime || 0));
  const cycleTimeSec = Math.max(0.5, configuredCycle > 0 ? configuredCycle : maxAxisCycle || 4.0);
  return { axes, evaluations, cycleTimeSec };
}
