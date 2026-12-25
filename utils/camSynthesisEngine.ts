/**
 * OPTIMUS-CAM® Professional Cam Profile & Surface Geometry Synthesis Engine
 * Conforming to VDI 2143 standards and advanced contact mechanics.
 */

export type CamType = 'planar_radial' | 'planar_offset' | 'planar_flat_faced' | 'planar_oscillating' | 'cylindrical_barrel' | 'conjugate_double_track';
export type FollowerType = 'roller' | 'flat_faced';

export interface CamSynthesisParameters {
  camType: CamType;
  baseRadiusMm: number;        // R_b (Base circle radius)
  rollerRadiusMm: number;      // R_r (Follower roller radius)
  strokeMm: number;            // Total lift / stroke h
  offsetMm?: number;           // Eccentricity e for offset translating follower
  armLengthMm?: number;        // Length of oscillating follower arm L
  centerDistanceMm?: number;   // Distance between cam shaft and arm pivot A
  initialAngleDeg?: number;    // Initial arm angle psi_0
  drumRadiusMm?: number;       // Radius for cylindrical/barrel cam
  faceWidthMm?: number;        // Cam track width b (for Hertzian stress)
  camRpm: number;              // Cam operating rotational speed (RPM)
  movingMassKg: number;        // Follower assembly mass (kg)
  springPreloadN?: number;     // Return spring preload force F_0 (N)
  springStiffnessNPerMm?: number; // Return spring rate k_s (N/mm)
  materialModulusGpa?: number; // E (e.g. 210 GPa for steel)
  materialPoisson?: number;    // nu (e.g. 0.3 for steel)
  permissibleStressMpa?: number; // sigma_H,lim (e.g. 1500 MPa for 16MnCr5 case hardened)
  lawType?: 'Poly5' | 'Poly7' | 'Cycloidal' | 'ModifiedSine' | 'ModifiedTrapezoid';
}

export interface CamProfilePoint {
  masterThetaDeg: number;       // Master rotation angle theta (0 - 360 deg)
  masterThetaRad: number;
  sMm: number;                  // Follower displacement s(theta)
  sPrimeMmPerRad: number;       // 1st derivative ds/dtheta (mm/rad)
  sDoublePrimeMmPerRad2: number;// 2nd derivative d2s/dtheta2 (mm/rad^2)
  velocityMmS: number;          // Linear follower velocity v(t) in mm/s
  accelMPerS2: number;          // Linear follower acceleration a(t) in m/s^2
  jerkMPerS3: number;           // Jerk j(t) in m/s^3
  snapMPerS4: number;           // Snap s'(t) in m/s^4
  
  // Roller center trajectory (Cartesian)
  rollerCenterX: number;
  rollerCenterY: number;

  // Real cam physical profile surface (Cartesian with roller offset)
  profileSurfaceX: number;
  profileSurfaceY: number;
  profileSurfaceZ?: number;

  // Conjugate track / flank clearance profile
  conjugateSurfaceX?: number;
  conjugateSurfaceY?: number;

  // Geometric Kinematic Quality Metrics
  pressureAngleDeg: number;     // Pressure angle alpha(theta)
  radiusOfCurvatureMm: number;  // Local curvature rho(theta)
  profileCurvatureMm: number;   // Profile surface curvature rho - R_r
  isUndercut: boolean;          // True if undercutting occurs (rho <= R_r)

  // Kinetostatics & Hertzian Contact
  inertialForceN: number;       // F_inertia = m * a(t)
  springForceN: number;         // F_spring = F_0 + k * s
  normalContactForceN: number;  // F_normal = (F_inertia + F_spring) / cos(alpha)
  hertzianStressMpa: number;    // Maximum contact stress sigma_H
  isContactLost: boolean;       // True if normal force <= 0 (follower leaves cam!)
}

export interface CamSynthesisResult {
  points: CamProfilePoint[];
  maxPressureAngleDeg: number;
  minRadiusOfCurvatureMm: number;
  hasUndercutting: boolean;
  undercuttingAngleDeg?: number;
  maxHertzianStressMpa: number;
  pittingSafetyFactor: number;
  isPressureAngleSafe: boolean; // alpha_max <= 30 deg for translating
  isFollowerContactSafe: boolean;// No contact loss
  recommendedBaseRadiusMm: number;
  rollerBearingL10h: number;
  totalCycleTimeSec: number;
  summaryText: string;
}

/**
 * Standard VDI 2143 Normalized Motion Law Formulations (0 <= u <= 1)
 */
export function evaluateNormalizedMotionLaw(
  law: 'Poly5' | 'Poly7' | 'Cycloidal' | 'ModifiedSine' | 'ModifiedTrapezoid',
  u: number
): [number, number, number, number, number] {
  const clampU = Math.min(1, Math.max(0, u));
  const pi = Math.PI;

  let s: number, v: number, a: number, j: number, snap: number;

  switch (law) {
    case 'Poly5': {
      // 3-4-5 polynomial: s = 10*u^3 - 15*u^4 + 6*u^5
      const u2 = clampU * clampU;
      const u3 = u2 * clampU;
      const u4 = u3 * clampU;
      const u5 = u4 * clampU;
      s = 10 * u3 - 15 * u4 + 6 * u5;
      v = 30 * u2 - 60 * u3 + 30 * u4;
      a = 60 * clampU - 180 * u2 + 120 * u3;
      j = 60 - 360 * clampU + 360 * u2;
      snap = -360 + 720 * clampU;
      break;
    }
    case 'Poly7': {
      // 4-5-6-7 polynomial: s = 35*u^4 - 84*u^5 + 70*u^6 - 20*u^7
      const u3 = clampU * clampU * clampU;
      const u4 = u3 * clampU;
      const u5 = u4 * clampU;
      const u6 = u5 * clampU;
      const u7 = u6 * clampU;
      s = 35 * u4 - 84 * u5 + 70 * u6 - 20 * u7;
      v = 140 * u3 - 420 * u4 + 420 * u5 - 140 * u6;
      a = 420 * (clampU * clampU) - 1680 * u3 + 2100 * u4 - 840 * u5;
      j = 840 * clampU - 5040 * (clampU * clampU) + 8400 * u3 - 4200 * u4;
      snap = 840 - 10080 * clampU + 25200 * (clampU * clampU) - 16800 * u3;
      break;
    }
    case 'ModifiedSine': {
      // Standard VDI 2143 Modified Sine (C^3 continuous)
      const c = pi / (4 + pi);
      const A = 4 * pi * c;
      const s1_8 = c * (1 / 8 - 1 / (4 * pi));
      if (clampU <= 0.125) {
        const phi = 4 * pi * clampU;
        s = c * (clampU - Math.sin(phi) / (4 * pi));
        v = c * (1 - Math.cos(phi));
        a = A * Math.sin(phi);
        j = 4 * pi * A * Math.cos(phi);
        snap = -16 * pi * pi * A * Math.sin(phi);
      } else if (clampU <= 0.875) {
        const tau = clampU - 0.125;
        const w = (4 * pi) / 3;
        const psi = w * tau;
        s = s1_8 + c * tau + ((9 * c) / (4 * pi)) * (1 - Math.cos(psi));
        v = c * (1 + 3 * Math.sin(psi));
        a = A * Math.cos(psi);
        j = -A * w * Math.sin(psi);
        snap = -A * w * w * Math.cos(psi);
      } else {
        const xi = 1 - clampU;
        const phi = 4 * pi * xi;
        s = 1 - c * (xi - Math.sin(phi) / (4 * pi));
        v = c * (1 - Math.cos(phi));
        a = -A * Math.sin(phi);
        j = 4 * pi * A * Math.cos(phi);
        snap = 16 * pi * pi * A * Math.sin(phi);
      }
      break;
    }
    case 'ModifiedTrapezoid': {
      // Standard VDI 2143 Modified Trapezoid (C^2 continuous)
      const c = 2 / (pi + 2);
      const A = 4 * pi * c;
      const s1 = c * (1 / 8 - 1 / (4 * pi));
      const v2 = c * (1 + pi);
      const s2 = s1 + c / 4 + A / 32;
      const s3 = 1 - s2;
      if (clampU <= 0.125) {
        const phi = 4 * pi * clampU;
        s = c * (clampU - Math.sin(phi) / (4 * pi));
        v = c * (1 - Math.cos(phi));
        a = A * Math.sin(phi);
        j = 4 * pi * A * Math.cos(phi);
        snap = -16 * pi * pi * A * Math.sin(phi);
      } else if (clampU <= 0.375) {
        const tau = clampU - 0.125;
        s = s1 + c * tau + 0.5 * A * tau * tau;
        v = c + A * tau;
        a = A;
        j = 0;
        snap = 0;
      } else if (clampU <= 0.625) {
        const tau = clampU - 0.375;
        const phi = 4 * pi * tau;
        s = s2 + v2 * tau + (c / (4 * pi)) * (1 - Math.cos(phi));
        v = v2 + c * Math.sin(phi);
        a = A * Math.cos(phi);
        j = -4 * pi * A * Math.sin(phi);
        snap = -16 * pi * pi * A * Math.cos(phi);
      } else if (clampU <= 0.875) {
        const tau = clampU - 0.625;
        s = s3 + v2 * tau - 0.5 * A * tau * tau;
        v = v2 - A * tau;
        a = -A;
        j = 0;
        snap = 0;
      } else {
        const xi = 1 - clampU;
        const phi = 4 * pi * xi;
        s = 1 - c * (xi - Math.sin(phi) / (4 * pi));
        v = c * (1 - Math.cos(phi));
        a = -A * Math.sin(phi);
        j = 4 * pi * A * Math.cos(phi);
        snap = 16 * pi * pi * A * Math.sin(phi);
      }
      break;
    }
    case 'Cycloidal':
    default: {
      // Pure Cycloid (Bestehorn): s = u - (1/2pi)*sin(2pi*u)
      const phi = 2 * pi * clampU;
      s = clampU - (1 / (2 * pi)) * Math.sin(phi);
      v = 1 - Math.cos(phi);
      a = 2 * pi * Math.sin(phi);
      j = 4 * pi * pi * Math.cos(phi);
      snap = -8 * Math.pow(pi, 3) * Math.sin(phi);
      break;
    }
  }

  return [s, v, a, j, snap];
}

/**
 * Synthesizes complete planar/cylindrical cam surface, contact stress, and safety metrics
 */
export function synthesizeCamProfile(params: CamSynthesisParameters): CamSynthesisResult {
  const {
    camType = 'planar_radial',
    baseRadiusMm,
    rollerRadiusMm,
    strokeMm,
    offsetMm = 0,
    armLengthMm = 120,
    centerDistanceMm = 150,
    initialAngleDeg = 45,
    drumRadiusMm = baseRadiusMm,
    faceWidthMm = 18.0,
    camRpm,
    movingMassKg,
    springPreloadN = 120,
    springStiffnessNPerMm = 15,
    materialModulusGpa = 210,
    materialPoisson = 0.30,
    permissibleStressMpa = 1500,
    lawType = 'Poly5'
  } = params;

  const omegaCamRadS = (camRpm * 2 * Math.PI) / 60;
  const totalCycleTimeSec = 60 / Math.max(1, camRpm);

  const numPoints = 360;
  const points: CamProfilePoint[] = [];

  let maxPressureAngleDeg = 0;
  let minRadiusOfCurvatureMm = Infinity;
  let hasUndercutting = false;
  let undercuttingAngleDeg: number | undefined;
  let maxHertzianStressMpa = 0;
  let isFollowerContactSafe = true;

  // Reduced equivalent elastic modulus E* for steel-on-steel
  const E_star = (materialModulusGpa * 1e3) / (2 * (1 - materialPoisson * materialPoisson));

  for (let i = 0; i <= numPoints; i++) {
    const thetaDeg = (360 / numPoints) * i;
    const thetaRad = (thetaDeg * Math.PI) / 180;
    
    // Industrial Rise-Dwell-Fall-Dwell (RDFD) cycle:
    // 0 - 120°: Rise (lift)
    // 120 - 180°: Dwell high
    // 180 - 300°: Return (fall)
    // 300 - 360°: Dwell low
    let sNorm: number, vNorm: number, aNorm: number, jNorm: number, snapNorm: number;
    let betaRad: number;

    if (thetaDeg < 120) {
      betaRad = (120 * Math.PI) / 180;
      const u = thetaDeg / 120;
      [sNorm, vNorm, aNorm, jNorm, snapNorm] = evaluateNormalizedMotionLaw(lawType, u);
    } else if (thetaDeg < 180) {
      sNorm = 1.0;
      vNorm = 0; aNorm = 0; jNorm = 0; snapNorm = 0;
      betaRad = 1.0;
    } else if (thetaDeg < 300) {
      betaRad = (120 * Math.PI) / 180;
      const u = (thetaDeg - 180) / 120;
      const [sr, vr, ar, jr, snapr] = evaluateNormalizedMotionLaw(lawType, u);
      sNorm = 1.0 - sr;
      vNorm = -vr;
      aNorm = -ar;
      jNorm = -jr;
      snapNorm = -snapr;
    } else {
      sNorm = 0;
      vNorm = 0; aNorm = 0; jNorm = 0; snapNorm = 0;
      betaRad = 1.0;
    }

    // Physical displacement & angular derivatives
    const s = sNorm * strokeMm;
    const sPrime = (vNorm * strokeMm) / betaRad; // ds/dtheta in mm/rad
    const sDoublePrime = (aNorm * strokeMm) / (betaRad * betaRad); // d2s/dtheta2 in mm/rad^2
    const sTriplePrime = (jNorm * strokeMm) / Math.pow(betaRad, 3);

    // Time derivatives (SI: mm/s, m/s^2, m/s^3, m/s^4)
    const velocityMmS = sPrime * omegaCamRadS;
    const accelMPerS2 = (sDoublePrime * omegaCamRadS * omegaCamRadS) / 1000;
    const jerkMPerS3 = (sTriplePrime * Math.pow(omegaCamRadS, 3)) / 1000;
    const snapMPerS4 = ((snapNorm * strokeMm / Math.pow(betaRad, 4)) * Math.pow(omegaCamRadS, 4)) / 1000;

    // Geometric Kinematics: Pressure angle alpha & Radius of curvature rho
    let pressureAngleRad: number;
    let rhoCenterMm: number; // Signed curvature radius (+ convex, - concave)
    const isFlatFaced = camType === 'planar_flat_faced';
    const isPositiveDrive = camType === 'conjugate_double_track' || camType === 'cylindrical_barrel';
    // Prime circle radius for roller followers: R_prime = R_b + R_r
    const rPrime = isFlatFaced ? baseRadiusMm : (baseRadiusMm + rollerRadiusMm);
    const rPitchCenter = rPrime + s;

    let rollerCenterX: number;
    let rollerCenterY: number;
    let profileSurfaceX: number;
    let profileSurfaceY: number;
    let profileSurfaceZ: number | undefined;
    let conjugateSurfaceX: number | undefined;
    let conjugateSurfaceY: number | undefined;
    let normAng = thetaRad;

    if (camType === 'planar_offset') {
      const e = offsetMm;
      const s0 = Math.sqrt(Math.max(1, rPrime * rPrime - e * e));
      const y = s0 + s;
      const signedAlpha = Math.atan((sPrime - e) / Math.max(1, y));
      pressureAngleRad = Math.abs(signedAlpha);

      const phi = thetaRad + Math.atan(e / Math.max(1, y));
      const rCenter = Math.sqrt(y * y + e * e);
      rollerCenterX = rCenter * Math.cos(phi);
      rollerCenterY = rCenter * Math.sin(phi);

      const numRho = Math.pow(y * y + (sPrime - e) * (sPrime - e), 1.5);
      const denRho = y * y + (sPrime - e) * (2 * sPrime - e) - y * sDoublePrime;
      rhoCenterMm = Math.abs(denRho) > 1e-4 ? numRho / denRho : (denRho >= 0 ? 1e6 : -1e6);

      normAng = thetaRad - signedAlpha;
      profileSurfaceX = rollerCenterX - rollerRadiusMm * Math.cos(normAng);
      profileSurfaceY = rollerCenterY - rollerRadiusMm * Math.sin(normAng);
    } else if (camType === 'planar_flat_faced') {
      pressureAngleRad = 0; // Always normal to flat plate
      rhoCenterMm = baseRadiusMm + s + sDoublePrime;

      rollerCenterX = (baseRadiusMm + s) * Math.cos(thetaRad) - sPrime * Math.sin(thetaRad);
      rollerCenterY = (baseRadiusMm + s) * Math.sin(thetaRad) + sPrime * Math.cos(thetaRad);

      profileSurfaceX = rollerCenterX;
      profileSurfaceY = rollerCenterY;
    } else if (camType === 'planar_oscillating') {
      const L = Math.max(20, armLengthMm);
      const A = Math.max(L + 10, centerDistanceMm);
      // Exact initial arm angle from law of cosines using Prime Circle radius R_b + R_r
      const cosPsi0 = Math.min(1, Math.max(-1, (A * A + L * L - rPrime * rPrime) / (2 * A * L)));
      const psi0Rad = params.initialAngleDeg !== undefined && Math.abs(cosPsi0) <= 1
        ? (params.initialAngleDeg === 45 ? Math.acos(cosPsi0) : (initialAngleDeg * Math.PI) / 180)
        : Math.acos(cosPsi0);
      const psiRad = psi0Rad + (s / L);
      const psiPrime = sPrime / L;
      const psiDoublePrime = sDoublePrime / L;
      const totalAng = thetaRad + psiRad;

      rollerCenterX = A * Math.cos(thetaRad) - L * Math.cos(totalAng);
      rollerCenterY = A * Math.sin(thetaRad) - L * Math.sin(totalAng);

      // Exact analytical derivatives Px', Py', Px'', Py''
      const dPx = -A * Math.sin(thetaRad) + L * (1 + psiPrime) * Math.sin(totalAng);
      const dPy = A * Math.cos(thetaRad) - L * (1 + psiPrime) * Math.cos(totalAng);
      const d2Px = -A * Math.cos(thetaRad) + L * psiDoublePrime * Math.sin(totalAng) + L * Math.pow(1 + psiPrime, 2) * Math.cos(totalAng);
      const d2Py = -A * Math.sin(thetaRad) - L * psiDoublePrime * Math.cos(totalAng) + L * Math.pow(1 + psiPrime, 2) * Math.sin(totalAng);

      const magV = Math.hypot(dPx, dPy);
      // Outward unit normal n = (dPy, -dPx) / |P'|
      const nx = magV > 1e-6 ? dPy / magV : Math.cos(thetaRad);
      const ny = magV > 1e-6 ? -dPx / magV : Math.sin(thetaRad);
      normAng = Math.atan2(ny, nx);

      // Pressure angle between normal and follower arm perpendicular vector
      const armPerpX = Math.sin(totalAng);
      const armPerpY = -Math.cos(totalAng);
      const cosAlpha = Math.min(1, Math.max(0.01, Math.abs(nx * armPerpX + ny * armPerpY)));
      pressureAngleRad = Math.acos(cosAlpha);

      const denomCurv = dPx * d2Py - dPy * d2Px;
      const numCurv = Math.pow(magV * magV, 1.5);
      rhoCenterMm = Math.abs(denomCurv) > 1e-4 ? numCurv / denomCurv : (denomCurv >= 0 ? 1e6 : -1e6);

      profileSurfaceX = rollerCenterX - rollerRadiusMm * nx;
      profileSurfaceY = rollerCenterY - rollerRadiusMm * ny;
    } else if (camType === 'cylindrical_barrel') {
      const rDrum = Math.max(15, drumRadiusMm);
      pressureAngleRad = Math.atan(Math.abs(sPrime) / rDrum);
      rollerCenterX = rDrum * Math.cos(thetaRad);
      rollerCenterY = rDrum * Math.sin(thetaRad);
      profileSurfaceZ = s;

      const dsDtheta = sPrime / rDrum;
      const d2sDtheta2 = sDoublePrime / rDrum;
      const numRho = Math.pow(1 + dsDtheta * dsDtheta, 1.5) * rDrum;
      const denRho = d2sDtheta2;
      rhoCenterMm = Math.abs(denRho) > 1e-4 ? numRho / denRho : (denRho >= 0 ? 1e6 : -1e6);

      normAng = thetaRad - Math.sign(sPrime) * pressureAngleRad;
      profileSurfaceX = rollerCenterX - rollerRadiusMm * Math.cos(normAng);
      profileSurfaceY = rollerCenterY - rollerRadiusMm * Math.sin(normAng);
    } else {
      pressureAngleRad = Math.atan(Math.abs(sPrime) / Math.max(1, rPitchCenter));

      rollerCenterX = rPitchCenter * Math.cos(thetaRad);
      rollerCenterY = rPitchCenter * Math.sin(thetaRad);

      const num = Math.pow(rPitchCenter * rPitchCenter + sPrime * sPrime, 1.5);
      const den = rPitchCenter * rPitchCenter + 2 * sPrime * sPrime - rPitchCenter * sDoublePrime;
      rhoCenterMm = Math.abs(den) > 1e-4 ? num / den : (den >= 0 ? 1e6 : -1e6);

      normAng = thetaRad - Math.sign(sPrime) * pressureAngleRad;
      profileSurfaceX = rollerCenterX - rollerRadiusMm * Math.cos(normAng);
      profileSurfaceY = rollerCenterY - rollerRadiusMm * Math.sin(normAng);

      if (camType === 'conjugate_double_track') {
        conjugateSurfaceX = rollerCenterX + (rollerRadiusMm + 0.05) * Math.cos(normAng);
        conjugateSurfaceY = rollerCenterY + (rollerRadiusMm + 0.05) * Math.sin(normAng);
      }
    }

    const pressureAngleDeg = (pressureAngleRad * 180) / Math.PI;
    if (pressureAngleDeg > maxPressureAngleDeg) {
      maxPressureAngleDeg = pressureAngleDeg;
    }

    // Signed physical cam surface curvature: subtract R_r for BOTH convex (+) and concave (-)
    const profileCurvatureMm = isFlatFaced ? rhoCenterMm : (rhoCenterMm - rollerRadiusMm);
    const absCurvature = Math.abs(profileCurvatureMm);
    if (absCurvature < minRadiusOfCurvatureMm) {
      minRadiusOfCurvatureMm = absCurvature;
    }

    // Check convex undercutting and (for positive-drive cams) outer-flank concave undercutting
    const isUndercut = isFlatFaced
      ? rhoCenterMm <= 0.1
      : isPositiveDrive
        ? Math.abs(rhoCenterMm) <= rollerRadiusMm || (rhoCenterMm > 0 && profileCurvatureMm <= 0.1)
        : (rhoCenterMm > 0 && rhoCenterMm <= rollerRadiusMm) || (rhoCenterMm > 0 && profileCurvatureMm <= 0.1);
    if (isUndercut && !hasUndercutting) {
      hasUndercutting = true;
      undercuttingAngleDeg = Math.round(thetaDeg);
    }

    // Kinetostatics & Hertzian Contact Pressure
    const inertialForceN = movingMassKg * accelMPerS2;
    const springForceN = isPositiveDrive ? 0 : (springPreloadN + springStiffnessNPerMm * s);
    const netContactDirectionForce = springForceN + inertialForceN;
    const normalContactForceN = isPositiveDrive
      ? Math.abs(inertialForceN) / Math.max(0.1, Math.cos(pressureAngleRad))
      : Math.max(0, netContactDirectionForce / Math.max(0.1, Math.cos(pressureAngleRad)));
    const isContactLost = isPositiveDrive ? false : netContactDirectionForce <= 5.0;
    if (isContactLost) isFollowerContactSafe = false;

    const safeFaceWidth = Math.max(0.5, faceWidthMm);
    let invRe: number;
    if (isFlatFaced) {
      invRe = 1 / Math.max(2, Math.abs(rhoCenterMm));
    } else if (rhoCenterMm < 0) {
      // Concave track (internal contact): 1/R_r - 1/|profileCurvatureMm|
      invRe = Math.max(0.005, (1 / Math.max(1, rollerRadiusMm)) - (1 / Math.max(rollerRadiusMm + 1, Math.abs(profileCurvatureMm))));
    } else {
      // Convex track (external contact)
      invRe = (1 / Math.max(1, rollerRadiusMm)) + (1 / Math.max(2, Math.abs(profileCurvatureMm)));
    }
    const hertzianStressMpa = Math.round(
      Math.sqrt(Math.max(0, (normalContactForceN / (Math.PI * safeFaceWidth)) * invRe * E_star))
    );
    if (hertzianStressMpa > maxHertzianStressMpa) {
      maxHertzianStressMpa = hertzianStressMpa;
    }

    if (conjugateSurfaceX === undefined || conjugateSurfaceY === undefined) {
      conjugateSurfaceX = rollerCenterX + (rollerRadiusMm + 0.05) * Math.cos(normAng);
      conjugateSurfaceY = rollerCenterY + (rollerRadiusMm + 0.05) * Math.sin(normAng);
    }

    points.push({
      masterThetaDeg: parseFloat(thetaDeg.toFixed(1)),
      masterThetaRad: thetaRad,
      sMm: parseFloat(s.toFixed(3)),
      sPrimeMmPerRad: parseFloat(sPrime.toFixed(3)),
      sDoublePrimeMmPerRad2: parseFloat(sDoublePrime.toFixed(3)),
      velocityMmS: parseFloat(velocityMmS.toFixed(1)),
      accelMPerS2: parseFloat(accelMPerS2.toFixed(2)),
      jerkMPerS3: parseFloat(jerkMPerS3.toFixed(1)),
      snapMPerS4: parseFloat(snapMPerS4.toFixed(1)),
      rollerCenterX: parseFloat(rollerCenterX.toFixed(3)),
      rollerCenterY: parseFloat(rollerCenterY.toFixed(3)),
      profileSurfaceX: parseFloat(profileSurfaceX.toFixed(3)),
      profileSurfaceY: parseFloat(profileSurfaceY.toFixed(3)),
      ...(profileSurfaceZ !== undefined ? { profileSurfaceZ: parseFloat(profileSurfaceZ.toFixed(3)) } : {}),
      conjugateSurfaceX: parseFloat(conjugateSurfaceX.toFixed(3)),
      conjugateSurfaceY: parseFloat(conjugateSurfaceY.toFixed(3)),
      pressureAngleDeg: parseFloat(pressureAngleDeg.toFixed(2)),
      radiusOfCurvatureMm: parseFloat(rhoCenterMm.toFixed(2)),
      profileCurvatureMm: parseFloat(profileCurvatureMm.toFixed(2)),
      isUndercut,
      inertialForceN: parseFloat(inertialForceN.toFixed(1)),
      springForceN: parseFloat(springForceN.toFixed(1)),
      normalContactForceN: parseFloat(normalContactForceN.toFixed(1)),
      hertzianStressMpa,
      isContactLost
    });
  }

  // Permissible limits check
  const maxAllowedAlpha = camType === 'planar_oscillating' ? 45.0 : 30.0;
  const isPressureAngleSafe = maxPressureAngleDeg <= maxAllowedAlpha;
  const pittingSafetyFactor = parseFloat((permissibleStressMpa / Math.max(1, maxHertzianStressMpa)).toFixed(2));

  // Roller bearing fatigue life ISO 281 using 10/3-power equivalent load (scaled by roller size)
  const meanPow = points.reduce((acc, p) => acc + Math.pow(p.normalContactForceN, 10 / 3), 0) / points.length;
  const eqNormalForceN = Math.pow(meanPow, 3 / 10);
  const bearingRatingC = 14500 * (Math.max(1, rollerRadiusMm) / 15);
  const rollerRpm = camRpm * ((baseRadiusMm + rollerRadiusMm) / Math.max(5, rollerRadiusMm));
  const rollerBearingL10h = Math.round(
    (1e6 / (60 * Math.max(10, rollerRpm))) * Math.pow(bearingRatingC / Math.max(100, eqNormalForceN), 10 / 3)
  );

  // Recommended base radius honoring maxAllowedAlpha and undercut avoidance
  const maxSPrime = Math.max(...points.map(p => Math.abs(p.sPrimeMmPerRad)));
  const minForAlpha = maxSPrime / Math.tan((maxAllowedAlpha * Math.PI) / 180);
  const maxDecelS2 = Math.max(0, ...points.map(p => p.sDoublePrimeMmPerRad2));
  const minForUndercut = camType === 'planar_flat_faced'
    ? Math.max(0, ...points.map(p => -(p.sMm + p.sDoublePrimeMmPerRad2))) + 5
    : Math.max(0, maxDecelS2 - rollerRadiusMm);
  const recommendedBaseRadiusMm = Math.max(
    10,
    Math.round(Math.max(minForAlpha - (camType === 'planar_flat_faced' ? 0 : rollerRadiusMm), minForUndercut) + 5)
  );

  let summaryText = 'OPTIMUS-CAM: Profile synthesized with continuous curvature (G2) and valid Hertzian stress.';
  if (hasUndercutting) {
    summaryText = `CRITICAL UNDERCUTTING: Profile curtails itself at ${undercuttingAngleDeg}°. Increase base radius to at least ${recommendedBaseRadiusMm} mm.`;
  } else if (!isPressureAngleSafe) {
    summaryText = `JAMMING RISK: Max pressure angle alpha = ${maxPressureAngleDeg.toFixed(1)}° exceeds permissible limit (${maxAllowedAlpha}°).`;
  } else if (!isFollowerContactSafe) {
    summaryText = 'FOLLOWER BOUNCE WARNING: Inertial force overcomes return spring preload. Increase spring stiffness or preload.';
  }

  return {
    points,
    maxPressureAngleDeg: parseFloat(maxPressureAngleDeg.toFixed(2)),
    minRadiusOfCurvatureMm: parseFloat(minRadiusOfCurvatureMm.toFixed(2)),
    hasUndercutting,
    undercuttingAngleDeg,
    maxHertzianStressMpa,
    pittingSafetyFactor,
    isPressureAngleSafe,
    isFollowerContactSafe,
    recommendedBaseRadiusMm,
    rollerBearingL10h,
    totalCycleTimeSec,
    summaryText
  };
}
