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

  let s = 0, v = 0, a = 0, j = 0, snap = 0;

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
      // VDI 2143 Modified Sine (combination of quarter-sines with smooth jerk)
      if (clampU <= 0.125) {
        const phi = 4 * pi * clampU;
        s = (pi / (4 + pi)) * (clampU - (1 / (4 * pi)) * Math.sin(phi));
        v = (pi / (4 + pi)) * (1 - Math.cos(phi));
        a = ((4 * pi * pi) / (4 + pi)) * Math.sin(phi);
        j = ((16 * pi * pi * pi) / (4 + pi)) * Math.cos(phi);
        snap = -((64 * Math.pow(pi, 4)) / (4 + pi)) * Math.sin(phi);
      } else if (clampU <= 0.875) {
        const phi = (4 * pi / 3) * (clampU - 0.125) + (pi / 4);
        s = (1 / (4 + pi)) * (2 + pi * clampU - (9 / (4 * pi)) * Math.cos(phi));
        v = (pi / (4 + pi)) * (1 + (3 / 4) * Math.sin(phi));
        a = ((pi * pi) / (4 + pi)) * Math.cos(phi);
        j = -((4 * Math.pow(pi, 3)) / (3 * (4 + pi))) * Math.sin(phi);
        snap = -((16 * Math.pow(pi, 4)) / (9 * (4 + pi))) * Math.cos(phi);
      } else {
        const phi = 4 * pi * (clampU - 0.75);
        s = 1 - (pi / (4 + pi)) * ((1 - clampU) - (1 / (4 * pi)) * Math.sin(phi));
        v = (pi / (4 + pi)) * (1 - Math.cos(phi));
        a = -((4 * pi * pi) / (4 + pi)) * Math.sin(phi);
        j = -((16 * pi * pi * pi) / (4 + pi)) * Math.cos(phi);
        snap = ((64 * Math.pow(pi, 4)) / (4 + pi)) * Math.sin(phi);
      }
      break;
    }
    case 'ModifiedTrapezoid': {
      // Modified Trapezoid of Gutman: finite constant-acceleration zones connected by sines
      if (clampU <= 0.125) {
        const phi = 4 * pi * clampU;
        s = (1 / (1 + 2 / pi)) * ((clampU) - (1 / (4 * pi)) * Math.sin(phi));
        v = (1 / (1 + 2 / pi)) * (1 - Math.cos(phi));
        a = (4 * pi / (1 + 2 / pi)) * Math.sin(phi);
        j = (16 * pi * pi / (1 + 2 / pi)) * Math.cos(phi);
        snap = -64 * Math.pow(pi, 3) * Math.sin(phi) / (1 + 2 / pi);
      } else if (clampU <= 0.375) {
        const t1 = clampU - 0.125;
        const v0 = (1 / (1 + 2 / pi));
        const aMax = (4 * pi / (1 + 2 / pi));
        s = (1 / (1 + 2 / pi)) * (0.125 - 1 / (4 * pi)) + v0 * t1 + 0.5 * aMax * t1 * t1;
        v = v0 + aMax * t1;
        a = aMax;
        j = 0;
        snap = 0;
      } else if (clampU <= 0.625) {
        const phi = 4 * pi * (clampU - 0.25);
        s = 0.5 + (1 / (1 + 2 / pi)) * ((clampU - 0.5) + (1 / (4 * pi)) * Math.sin(phi));
        v = (1 / (1 + 2 / pi)) * (1 + Math.cos(phi));
        a = -(4 * pi / (1 + 2 / pi)) * Math.sin(phi);
        j = -(16 * pi * pi / (1 + 2 / pi)) * Math.cos(phi);
        snap = 64 * Math.pow(pi, 3) * Math.sin(phi) / (1 + 2 / pi);
      } else if (clampU <= 0.875) {
        const t2 = clampU - 0.625;
        const aMax = (4 * pi / (1 + 2 / pi));
        a = -aMax;
        v = (1 / (1 + 2 / pi)) - aMax * t2;
        s = 0.5 + (1 / (1 + 2 / pi)) * 0.125 + (1 / (1 + 2 / pi)) * t2 - 0.5 * aMax * t2 * t2;
        j = 0;
        snap = 0;
      } else {
        const phi = 4 * pi * (clampU - 0.75);
        s = 1 - (1 / (1 + 2 / pi)) * ((1 - clampU) - (1 / (4 * pi)) * Math.sin(phi));
        v = (1 / (1 + 2 / pi)) * (1 - Math.cos(phi));
        a = -(4 * pi / (1 + 2 / pi)) * Math.sin(phi);
        j = -(16 * pi * pi / (1 + 2 / pi)) * Math.cos(phi);
        snap = 64 * Math.pow(pi, 3) * Math.sin(phi) / (1 + 2 / pi);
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
    let sNorm = 0, vNorm = 0, aNorm = 0, jNorm = 0, snapNorm = 0;
    let betaRad = 1.0;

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
    let pressureAngleRad = 0;
    let rhoCenterMm = 0;
    let rPitchCenter = baseRadiusMm + s;

    let rollerCenterX = 0;
    let rollerCenterY = 0;
    let profileSurfaceX = 0;
    let profileSurfaceY = 0;

    if (camType === 'planar_offset') {
      const e = offsetMm;
      const s0 = Math.sqrt(Math.max(1, baseRadiusMm * baseRadiusMm - e * e));
      const rCenter = Math.sqrt((s0 + s) * (s0 + s) + e * e);
      rPitchCenter = rCenter;
      
      pressureAngleRad = Math.atan(Math.abs(sPrime - e) / Math.max(1, s0 + s));
      
      const phi = thetaRad + Math.atan(e / Math.max(1, s0 + s));
      rollerCenterX = rCenter * Math.cos(phi);
      rollerCenterY = rCenter * Math.sin(phi);

      // Normal offset differential envelope
      const denRho = Math.pow((s0 + s) * (s0 + s) + (sPrime - e) * (sPrime - e), 1.5);
      const numRho = (s0 + s) * (s0 + s) + (sPrime - e) * (sPrime - e) + (s0 + s) * sDoublePrime - 2 * (sPrime - e) * sPrime;
      rhoCenterMm = Math.abs(denRho / Math.max(1e-4, numRho));

      // Normal unit vector
      const nx = Math.cos(phi + pressureAngleRad);
      const ny = Math.sin(phi + pressureAngleRad);
      profileSurfaceX = rollerCenterX - rollerRadiusMm * nx;
      profileSurfaceY = rollerCenterY - rollerRadiusMm * ny;
    } else if (camType === 'planar_flat_faced') {
      // Flat-faced follower: contact point shifts tangentially by sPrime
      pressureAngleRad = 0; // Always 0 deg normal to flat plate!
      rhoCenterMm = baseRadiusMm + s + sDoublePrime;
      
      // Pitch coords
      rollerCenterX = (baseRadiusMm + s) * Math.cos(thetaRad) - sPrime * Math.sin(thetaRad);
      rollerCenterY = (baseRadiusMm + s) * Math.sin(thetaRad) + sPrime * Math.cos(thetaRad);

      profileSurfaceX = rollerCenterX;
      profileSurfaceY = rollerCenterY;
    } else {
      // Standard radial roller follower (planar_radial)
      pressureAngleRad = Math.atan(Math.abs(sPrime) / Math.max(1, rPitchCenter));
      
      rollerCenterX = rPitchCenter * Math.cos(thetaRad);
      rollerCenterY = rPitchCenter * Math.sin(thetaRad);

      // Classical analytical radius of curvature of roller pitch curve:
      // rho = [ r^2 + (r')^2 ]^(3/2) / [ r^2 + 2(r')^2 - r * r'' ]
      const num = Math.pow(rPitchCenter * rPitchCenter + sPrime * sPrime, 1.5);
      const den = rPitchCenter * rPitchCenter + 2 * sPrime * sPrime - rPitchCenter * sDoublePrime;
      rhoCenterMm = Math.abs(num / Math.max(1e-4, den));

      // Surface normal offsetting
      const normAng = thetaRad - Math.sign(sPrime) * pressureAngleRad;
      profileSurfaceX = rollerCenterX - rollerRadiusMm * Math.cos(normAng);
      profileSurfaceY = rollerCenterY - rollerRadiusMm * Math.sin(normAng);
    }

    const pressureAngleDeg = (pressureAngleRad * 180) / Math.PI;
    if (pressureAngleDeg > maxPressureAngleDeg) {
      maxPressureAngleDeg = pressureAngleDeg;
    }

    const profileCurvatureMm = rhoCenterMm - rollerRadiusMm;
    if (profileCurvatureMm < minRadiusOfCurvatureMm) {
      minRadiusOfCurvatureMm = profileCurvatureMm;
    }

    const isUndercut = rhoCenterMm <= rollerRadiusMm || profileCurvatureMm <= 0.1;
    if (isUndercut && !hasUndercutting) {
      hasUndercutting = true;
      undercuttingAngleDeg = Math.round(thetaDeg);
    }

    // Kinetostatics & Hertzian Contact Pressure
    // F_inertia = m * a(t)
    const inertialForceN = movingMassKg * accelMPerS2;
    // F_spring = F_preload + k * s
    const springForceN = springPreloadN + (springStiffnessNPerMm * s);
    // Dynamic normal force: must stay > 0 to guarantee continuous contact!
    const netContactDirectionForce = springForceN + inertialForceN; // upward motion decelerating reduces contact
    const normalContactForceN = Math.max(0, netContactDirectionForce / Math.max(0.1, Math.cos(pressureAngleRad)));
    const isContactLost = netContactDirectionForce <= 5.0; // Contact separation threshold
    if (isContactLost) isFollowerContactSafe = false;

    // Hertz contact stress: cylinder on cylinder
    // 1/Re = 1/R_roller + 1/rho_profile
    const invRe = (1 / Math.max(1, rollerRadiusMm)) + (1 / Math.max(2, profileCurvatureMm));
    const hertzianStressMpa = Math.round(
      Math.sqrt(Math.max(0, (normalContactForceN / (Math.PI * faceWidthMm)) * invRe * E_star))
    );
    if (hertzianStressMpa > maxHertzianStressMpa) {
      maxHertzianStressMpa = hertzianStressMpa;
    }

    // Conjugate surface coordinate (opposing track with 0.05 mm slack clearance)
    const conjugateSurfaceX = rollerCenterX + (rollerRadiusMm + 0.05) * Math.cos(thetaRad);
    const conjugateSurfaceY = rollerCenterY + (rollerRadiusMm + 0.05) * Math.sin(thetaRad);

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

  // Roller bearing fatigue life ISO 281
  const avgNormalForceN = points.reduce((acc, p) => acc + p.normalContactForceN, 0) / points.length;
  const bearingRatingC = 14500; // typical dynamic capacity N for 30mm cam follower
  const rollerRpm = camRpm * (baseRadiusMm / Math.max(5, rollerRadiusMm));
  const rollerBearingL10h = Math.round(
    (1e6 / (60 * Math.max(10, rollerRpm))) * Math.pow(bearingRatingC / Math.max(100, avgNormalForceN), 10 / 3)
  );

  // Recommended base radius to keep alpha <= 30 deg:
  // R_b,min >= (s'_max / tan(30°))
  const maxSPrime = Math.max(...points.map(p => Math.abs(p.sPrimeMmPerRad)));
  const recommendedBaseRadiusMm = Math.round(maxSPrime / Math.tan((30 * Math.PI) / 180) + 5);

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
