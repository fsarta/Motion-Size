import { CamMotionLaw } from '../types';

export const MotionLaws: Record<CamMotionLaw, (u: number) => [number, number, number, number]> = {
    'Straight Line': (u) => {
        const uClamped = Math.min(1, Math.max(0, u));
        return [uClamped, 1, 0, 0];
    },
    'Poly5': (u) => {
        const uClamped = Math.min(1, Math.max(0, u));
        const u2 = uClamped * uClamped;
        const u3 = u2 * uClamped;
        const u4 = u3 * uClamped;
        const u5 = u4 * uClamped;
        return [
            10 * u3 - 15 * u4 + 6 * u5,
            30 * u2 - 60 * u3 + 30 * u4,
            60 * uClamped - 180 * u2 + 120 * u3,
            60 - 360 * uClamped + 360 * u2
        ];
    },
    'Sine': (u) => {
        const uClamped = Math.min(1, Math.max(0, u));
        const pi2 = Math.PI * 2;
        return [
            uClamped - Math.sin(pi2 * uClamped) / pi2,
            1 - Math.cos(pi2 * uClamped),
            pi2 * Math.sin(pi2 * uClamped),
            pi2 * pi2 * Math.cos(pi2 * uClamped)
        ];
    },
    'Modified Sine': (u) => {
        // Standard VDI 2143 Modified Sine Motion Law
        const uC = Math.min(1, Math.max(0, u));
        const pi = Math.PI;
        const A = (pi * pi) / (4 + pi); // ~5.5280
        const v1_8 = A / (4 * pi);
        const s1_8 = (A / (4 * pi)) * (1 / 8) - A / (16 * pi * pi);

        if (uC <= 1 / 8) {
            const angle = 4 * pi * uC;
            const a = A * Math.sin(angle);
            const v = (A / (4 * pi)) * (1 - Math.cos(angle));
            const s = (A / (4 * pi)) * uC - (A / (16 * pi * pi)) * Math.sin(angle);
            const j = A * 4 * pi * Math.cos(angle);
            return [s, v, a, j];
        } else if (uC <= 7 / 8) {
            const du = uC - 1 / 8;
            const w = (4 * pi) / 3;
            const a = A * Math.cos(w * du);
            const v = v1_8 + (A / w) * Math.sin(w * du);
            const s = s1_8 + v1_8 * du + (A / (w * w)) * (1 - Math.cos(w * du));
            const j = -A * w * Math.sin(w * du);
            return [s, v, a, j];
        } else {
            const du = uC - 7 / 8;
            const angle = 4 * pi * du;
            const a = -A * Math.sin(angle);
            const v = (A / (4 * pi)) * (1 + Math.cos(angle));
            const s = 1 - (A / (4 * pi)) * (1 - uC) + (A / (16 * pi * pi)) * Math.sin(4 * pi * (1 - uC));
            const j = -A * 4 * pi * Math.cos(angle);
            return [Math.min(1, Math.max(0, s)), Math.max(0, v), a, j];
        }
    },
    'Modified Trapezoid': (u) => {
        // Standard VDI 2143 Modified Trapezoidal Motion Law
        const uC = Math.min(1, Math.max(0, u));
        const pi = Math.PI;
        // Normalized constant for Modified Trapezoid
        const C = 4 / (pi + 2); // ~0.7779
        const A = C * pi;       // Peak acceleration ~4.888
        
        if (uC <= 1 / 8) {
            const a = A * Math.sin(4 * pi * uC);
            const v = (A / (4 * pi)) * (1 - Math.cos(4 * pi * uC));
            const s = (A / (4 * pi)) * uC - (A / (16 * pi * pi)) * Math.sin(4 * pi * uC);
            const j = A * 4 * pi * Math.cos(4 * pi * uC);
            return [s, v, a, j];
        } else if (uC <= 3 / 8) {
            const du = uC - 1 / 8;
            const v0 = A / (4 * pi);
            const s0 = (A / (4 * pi)) * (1 / 8) - A / (16 * pi * pi);
            const a = A;
            const v = v0 + A * du;
            const s = s0 + v0 * du + 0.5 * A * du * du;
            return [s, v, a, 0];
        } else if (uC <= 5 / 8) {
            const du = uC - 3 / 8;
            const v0 = A / (4 * pi) + A * 0.25;
            const s0 = (A / (4 * pi)) * (1 / 8) - A / (16 * pi * pi) + (A / (4 * pi)) * 0.25 + 0.5 * A * 0.25 * 0.25;
            const a = A * Math.cos(4 * pi * du);
            const v = v0 + (A / (4 * pi)) * Math.sin(4 * pi * du);
            const s = s0 + v0 * du + (A / (16 * pi * pi)) * (1 - Math.cos(4 * pi * du));
            const j = -A * 4 * pi * Math.sin(4 * pi * du);
            return [s, v, a, j];
        } else if (uC <= 7 / 8) {
            const du = uC - 5 / 8;
            const v0 = A / (4 * pi) + A * 0.25;
            const s0 = 0.5;
            const a = -A;
            const v = v0 - A * du;
            const s = s0 + v0 * du - 0.5 * A * du * du;
            return [s, v, a, 0];
        } else {
            const du = uC - 7 / 8;
            const a = -A * Math.sin(4 * pi * (1 - uC));
            const v = (A / (4 * pi)) * (1 - Math.cos(4 * pi * (1 - uC)));
            const s = 1 - ((A / (4 * pi)) * (1 - uC) - (A / (16 * pi * pi)) * Math.sin(4 * pi * (1 - uC)));
            const j = A * 4 * pi * Math.cos(4 * pi * (1 - uC));
            return [Math.min(1, Math.max(0, s)), Math.max(0, v), a, j];
        }
    },
    'Cycloidal': (u) => {
        // VDI 2143 Standard Cycloidal Motion Law (Gutman)
        const uC = Math.min(1, Math.max(0, u));
        const pi2 = 2 * Math.PI;
        const s = uC - Math.sin(pi2 * uC) / pi2;
        const v = 1 - Math.cos(pi2 * uC);
        const a = pi2 * Math.sin(pi2 * uC);
        const j = pi2 * pi2 * Math.cos(pi2 * uC);
        return [s, v, a, j];
    },
    'Poly7': (u) => {
        // VDI 2143 4-5-6-7 Polynomial (Zero-Jerk at boundaries, smooth shock-free motion)
        const uC = Math.min(1, Math.max(0, u));
        const u2 = uC * uC;
        const u3 = u2 * uC;
        const u4 = u3 * uC;
        const u5 = u4 * uC;
        const u6 = u5 * uC;
        const u7 = u6 * uC;
        const s = 35 * u4 - 84 * u5 + 70 * u6 - 20 * u7;
        const v = 140 * u3 - 420 * u4 + 420 * u5 - 140 * u6;
        const a = 420 * u2 - 1680 * u3 + 2100 * u4 - 840 * u5;
        const j = 840 * uC - 5040 * u2 + 8400 * u3 - 4200 * u4;
        return [s, v, a, j];
    }
};

export interface SevenSegmentProfilePoint {
    time: number;
    pos: number;
    vel: number;
    acc: number;
    jerk: number;
    segment: 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/**
 * Generates an industrial 7-segment S-curve trajectory with finite, controlled Jerk:
 * Segment 1: Jerk ramp-up (+J)
 * Segment 2: Constant acceleration (a_max)
 * Segment 3: Jerk ramp-down (-J) to max velocity
 * Segment 4: Constant velocity (v_max)
 * Segment 5: Deceleration jerk ramp-down (-J)
 * Segment 6: Constant deceleration (-a_max)
 * Segment 7: Deceleration jerk ramp-up (+J) to zero velocity
 */
export function generate7SegmentSCurve(
    targetDistance: number = 100,
    maxVelocity: number = 500,
    maxAcceleration: number = 2500,
    jerkLimit: number = 25000,
    timeStep: number = 0.005
): { points: SevenSegmentProfilePoint[]; totalDuration: number; actualPeakVelocity: number } {
    const sTarget = Math.abs(targetDistance);
    const sign = targetDistance >= 0 ? 1 : -1;
    let vMax = Math.max(maxVelocity, 1);
    let aMax = Math.max(maxAcceleration, 1);
    const J = Math.max(jerkLimit, 10);

    // Tj is time in jerk phases
    let Tj = aMax / J;
    if (vMax < aMax * Tj) {
        Tj = Math.sqrt(vMax / J);
        aMax = J * Tj;
    }
    let Ta = (vMax - aMax * Tj) / aMax;
    if (Ta < 0) {
        Ta = 0;
        vMax = aMax * Tj;
    }

    // Displacement during acceleration phase:
    // s_acc = vMax * (Tj + 0.5 * Ta)
    let sAcc = vMax * (Tj + 0.5 * Ta);
    let Tv = 0;

    if (sTarget >= 2 * sAcc) {
        // Full profile with constant velocity phase
        Tv = (sTarget - 2 * sAcc) / vMax;
    } else {
        // Incomplete profile: vMax not reached
        Tv = 0;
        // Solve for achievable velocity:
        // sTarget = 2 * v * (Tj + 0.5 * Ta) = v * (2*Tj + Ta)
        // If Ta = 0 (pure jerk profile): sTarget = 2 * J * Tj^3 => Tj = (sTarget / (2*J))^(1/3)
        const TjPure = Math.cbrt(sTarget / (2 * J));
        if (TjPure * J <= aMax) {
            Tj = TjPure;
            Ta = 0;
            aMax = J * Tj;
            vMax = aMax * Tj;
        } else {
            // Reaches aMax, solve quadratic for Ta: aMax * (Tj + Ta) * (Tj + 0.5 * Ta) = 0.5 * sTarget
            Tj = aMax / J;
            const disc = Math.pow(Tj, 2) + 4 * (sTarget / aMax);
            Ta = Math.max(0, -Tj + 0.5 * Math.sqrt(disc));
            vMax = aMax * (Tj + Ta);
        }
        sAcc = 0.5 * sTarget;
    }

    const t1 = Tj;
    const t2 = t1 + Ta;
    const t3 = t2 + Tj;
    const t4 = t3 + Tv;
    const t5 = t4 + Tj;
    const t6 = t5 + Ta;
    const t7 = t6 + Tj;
    const totalDuration = t7;

    const points: SevenSegmentProfilePoint[] = [];
    const steps = Math.ceil(totalDuration / timeStep);

    for (let step = 0; step <= steps; step++) {
        const t = Math.min(step * timeStep, totalDuration);
        let curP = 0;
        let curV = 0;
        let curA = 0;
        let curJ = 0;
        let seg: 1 | 2 | 3 | 4 | 5 | 6 | 7 = 1;

        if (t <= t1) {
            seg = 1;
            curJ = J;
            curA = J * t;
            curV = 0.5 * J * t * t;
            curP = (1 / 6) * J * Math.pow(t, 3);
        } else if (t <= t2) {
            seg = 2;
            const dt = t - t1;
            const v1 = 0.5 * aMax * Tj;
            const p1 = (1 / 6) * aMax * Math.pow(Tj, 2);
            curJ = 0;
            curA = aMax;
            curV = v1 + aMax * dt;
            curP = p1 + v1 * dt + 0.5 * aMax * dt * dt;
        } else if (t <= t3) {
            seg = 3;
            const dt = t - t2;
            const v2 = 0.5 * aMax * Tj + aMax * Ta;
            const p2 = (1 / 6) * aMax * Math.pow(Tj, 2) + (0.5 * aMax * Tj) * Ta + 0.5 * aMax * Ta * Ta;
            curJ = -J;
            curA = aMax - J * dt;
            curV = v2 + aMax * dt - 0.5 * J * dt * dt;
            curP = p2 + v2 * dt + 0.5 * aMax * dt * dt - (1 / 6) * J * Math.pow(dt, 3);
        } else if (t <= t4) {
            seg = 4;
            const dt = t - t3;
            curJ = 0;
            curA = 0;
            curV = vMax;
            curP = sAcc + vMax * dt;
        } else if (t <= t5) {
            seg = 5;
            const dt = t - t4;
            const p4 = sAcc + vMax * Tv;
            curJ = -J;
            curA = -J * dt;
            curV = vMax - 0.5 * J * dt * dt;
            curP = p4 + vMax * dt - (1 / 6) * J * Math.pow(dt, 3);
        } else if (t <= t6) {
            seg = 6;
            const dt = t - t5;
            const v5 = vMax - 0.5 * aMax * Tj;
            const p5 = sAcc + vMax * Tv + vMax * Tj - (1 / 6) * aMax * Math.pow(Tj, 2);
            curJ = 0;
            curA = -aMax;
            curV = v5 - aMax * dt;
            curP = p5 + v5 * dt - 0.5 * aMax * dt * dt;
        } else {
            seg = 7;
            const dt = t - t6;
            const p6 = sTarget - (1 / 6) * aMax * Math.pow(Tj, 2);
            const v6 = 0.5 * aMax * Tj;
            curJ = J;
            curA = -aMax + J * dt;
            curV = v6 - aMax * dt + 0.5 * J * dt * dt;
            curP = p6 + v6 * dt - 0.5 * aMax * dt * dt + (1 / 6) * J * Math.pow(dt, 3);
        }

        // Clamp at final step
        if (step === steps) {
            curP = sTarget;
            curV = 0;
            curA = 0;
            curJ = 0;
        }

        points.push({
            time: parseFloat(t.toFixed(4)),
            pos: parseFloat((curP * sign).toFixed(3)),
            vel: parseFloat((curV * sign).toFixed(2)),
            acc: parseFloat((curA * sign).toFixed(2)),
            jerk: parseFloat((curJ * sign).toFixed(1)),
            segment: seg
        });
    }

    return {
        points,
        totalDuration: parseFloat(totalDuration.toFixed(3)),
        actualPeakVelocity: parseFloat((vMax * sign).toFixed(2))
    };
}
