/**
 * OPTIMUS-CAM® Mechanism Kinematics & Linkage Solver (DAE Index 1/3)
 * Supports full Grashof classification, transmission angle monitoring,
 * dimensionless singularity analysis, and safe dimensional synthesis.
 */

export interface FourBarParameters {
  crankLengthMm: number;    // Link 2 (a)
  couplerLengthMm: number;  // Link 3 (b)
  rockerLengthMm: number;   // Link 4 (c)
  groundLengthMm: number;   // Link 1 (d)
  couplerPointXMm?: number;
  couplerPointYMm?: number;
  crankRpm: number;
}

export interface FourBarPoint {
  crankAngleDeg: number;
  crankAngleRad: number;
  couplerAngleDeg: number;
  rockerAngleDeg: number;
  transmissionAngleDeg: number;
  isSingular: boolean;
  isTransmissionSafe: boolean;

  crankPinX: number;
  crankPinY: number;
  rockerPinX: number;
  rockerPinY: number;
  tracerPointX: number;
  tracerPointY: number;

  rockerAngularVelRadS: number;
  rockerAngularAccRadS2: number;
  tracerVelocityMmS: number;
  tracerAccelMPerS2: number;
}

export type GrashofClass =
  | 'Crank-Rocker'
  | 'Rocker-Crank'
  | 'Double-Crank'
  | 'Double-Rocker'
  | 'Change-Point'
  | 'Unassemblable'
  | 'Non-Grashof (Triple-Rocker)';

export interface LinkageAnalysisResult {
  grashofClass: GrashofClass;
  points: FourBarPoint[];
  minTransmissionAngleDeg: number;
  maxTransmissionAngleDeg: number;
  isTransmissionAcceptable: boolean;
  hasSingularities: boolean;
  maxTracerVelocityMmS: number;
  maxTracerAccelMPerS2: number;
  recommendations: string[];
}

export function solveFourBarKinematics(params: FourBarParameters): LinkageAnalysisResult {
  const {
    crankLengthMm: rawA,
    couplerLengthMm: rawB,
    rockerLengthMm: rawC,
    groundLengthMm: rawD,
    couplerPointXMm,
    couplerPointYMm = 20,
    crankRpm
  } = params;
  const a = Math.max(1, rawA);
  const b = Math.max(1, rawB);
  const c = Math.max(1, rawC);
  const d = Math.max(1, rawD);
  const cpX = couplerPointXMm ?? b / 2;
  const cpY = couplerPointYMm;

  const omega2 = (crankRpm * 2 * Math.PI) / 60;

  const links = [
    { len: a, name: 'crank' },
    { len: b, name: 'coupler' },
    { len: c, name: 'rocker' },
    { len: d, name: 'ground' }
  ].sort((x, y) => x.len - y.len);

  const s = links[0].len;
  const p = links[1].len;
  const q = links[2].len;
  const l = links[3].len;

  let grashofClass: GrashofClass = 'Non-Grashof (Triple-Rocker)';
  if (l > s + p + q) {
    grashofClass = 'Unassemblable';
  } else if (Math.abs(s + l - (p + q)) <= 1e-4) {
    grashofClass = 'Change-Point';
  } else if (s + l < p + q) {
    if (links[0].name === 'crank') grashofClass = 'Crank-Rocker';
    else if (links[0].name === 'rocker') grashofClass = 'Rocker-Crank';
    else if (links[0].name === 'ground') grashofClass = 'Double-Crank';
    else grashofClass = 'Double-Rocker';
  }

  const numSteps = 360;
  const points: FourBarPoint[] = [];

  let minMu = 180;
  let maxMu = 0;
  let hasSingularities = false;
  let maxTracerVel = 0;
  let maxTracerAcc = 0;

  for (let i = 0; i <= numSteps; i++) {
    const theta2Deg = i;
    const theta2 = (theta2Deg * Math.PI) / 180;

    const Ax = a * Math.cos(theta2);
    const Ay = a * Math.sin(theta2);

    const sDiagSq = (d - Ax) * (d - Ax) + Ay * Ay;
    const sDiag = Math.sqrt(Math.max(1e-6, sDiagSq));

    const cosMu = (b * b + c * c - sDiagSq) / (2 * b * c);
    let muRad: number;
    let isSingular = false;

    if (cosMu < -1 || cosMu > 1) {
      isSingular = true;
      hasSingularities = true;
      muRad = cosMu < -1 ? Math.PI : 0;
    } else {
      muRad = Math.acos(cosMu);
    }

    const muDeg = (muRad * 180) / Math.PI;
    if (!isSingular) {
      if (muDeg < minMu) minMu = muDeg;
      if (muDeg > maxMu) maxMu = muDeg;
    }

    const alphaD = Math.atan2(Ay, d - Ax);
    const cosGamma = Math.min(1, Math.max(-1, (c * c + sDiagSq - b * b) / (2 * c * sDiag)));
    const gamma = Math.acos(cosGamma);
    const theta4 = Math.PI - alphaD - gamma;

    const Bx = d + c * Math.cos(theta4);
    const By = c * Math.sin(theta4);
    const theta3 = Math.atan2(By - Ay, Bx - Ax);

    const Px = Ax + cpX * Math.cos(theta3) - cpY * Math.sin(theta3);
    const Py = Ay + cpX * Math.sin(theta3) + cpY * Math.cos(theta3);

    // Dimensionless singularity check on sin(theta4 - theta3)
    const sinDiff = Math.sin(theta4 - theta3);
    let omega3 = 0, omega4 = 0, alpha3 = 0, alpha4 = 0;

    if (!isSingular && Math.abs(sinDiff) > 1e-4) {
      omega3 = (a * omega2 * Math.sin(theta4 - theta2)) / (b * Math.sin(theta3 - theta4));
      omega4 = (a * omega2 * Math.sin(theta3 - theta2)) / (c * Math.sin(theta3 - theta4));

      const rhsX = a * omega2 * omega2 * Math.cos(theta2) + b * omega3 * omega3 * Math.cos(theta3) - c * omega4 * omega4 * Math.cos(theta4);
      const rhsY = a * omega2 * omega2 * Math.sin(theta2) + b * omega3 * omega3 * Math.sin(theta3) - c * omega4 * omega4 * Math.sin(theta4);
      const detFull = b * c * Math.sin(theta3 - theta4);
      if (Math.abs(Math.sin(theta3 - theta4)) > 1e-4) {
        alpha3 = (rhsX * (-c * Math.cos(theta4)) - c * Math.sin(theta4) * rhsY) / detFull;
        alpha4 = (-b * Math.sin(theta3) * rhsY - rhsX * (b * Math.cos(theta3))) / detFull;
      }
    }

    const vPx = isSingular ? 0 : -a * omega2 * Math.sin(theta2) - omega3 * (cpX * Math.sin(theta3) + cpY * Math.cos(theta3));
    const vPy = isSingular ? 0 : a * omega2 * Math.cos(theta2) + omega3 * (cpX * Math.cos(theta3) - cpY * Math.sin(theta3));
    const tracerVel = Math.sqrt(vPx * vPx + vPy * vPy);

    const aPx = isSingular
      ? 0
      : -a * omega2 * omega2 * Math.cos(theta2)
        - alpha3 * (cpX * Math.sin(theta3) + cpY * Math.cos(theta3))
        - omega3 * omega3 * (cpX * Math.cos(theta3) - cpY * Math.sin(theta3));
    const aPy = isSingular
      ? 0
      : -a * omega2 * omega2 * Math.sin(theta2)
        + alpha3 * (cpX * Math.cos(theta3) - cpY * Math.sin(theta3))
        - omega3 * omega3 * (cpX * Math.sin(theta3) + cpY * Math.cos(theta3));
    const tracerAcc = Math.sqrt(aPx * aPx + aPy * aPy) / 1000;

    if (!isSingular) {
      if (tracerVel > maxTracerVel) maxTracerVel = tracerVel;
      if (tracerAcc > maxTracerAcc) maxTracerAcc = tracerAcc;
    }

    const isTransmissionSafe = !isSingular && muDeg >= 45.0 && muDeg <= 135.0;

    points.push({
      crankAngleDeg: theta2Deg,
      crankAngleRad: theta2,
      couplerAngleDeg: parseFloat(((theta3 * 180) / Math.PI).toFixed(1)),
      rockerAngleDeg: parseFloat(((theta4 * 180) / Math.PI).toFixed(1)),
      transmissionAngleDeg: parseFloat(muDeg.toFixed(1)),
      isSingular,
      isTransmissionSafe,
      crankPinX: parseFloat(Ax.toFixed(2)),
      crankPinY: parseFloat(Ay.toFixed(2)),
      rockerPinX: parseFloat(Bx.toFixed(2)),
      rockerPinY: parseFloat(By.toFixed(2)),
      tracerPointX: parseFloat(Px.toFixed(2)),
      tracerPointY: parseFloat(Py.toFixed(2)),
      rockerAngularVelRadS: parseFloat(omega4.toFixed(2)),
      rockerAngularAccRadS2: parseFloat(alpha4.toFixed(2)),
      tracerVelocityMmS: parseFloat(tracerVel.toFixed(1)),
      tracerAccelMPerS2: parseFloat(tracerAcc.toFixed(2))
    });
  }

  if (minMu > maxMu) {
    minMu = 0;
    maxMu = 0;
  }

  const isTransmissionAcceptable = !hasSingularities && minMu >= 45.0 && maxMu <= 135.0;
  const recommendations: string[] = [];

  if (grashofClass === 'Unassemblable') {
    recommendations.push('Unassemblable geometry: Longest link exceeds the sum of the other three links.');
  } else if (grashofClass === 'Change-Point') {
    recommendations.push('Change-point linkage (s + l = p + q): Collinear dead points require inertia/flywheel or anti-phase pin to avoid reversal.');
  } else if (grashofClass === 'Rocker-Crank') {
    recommendations.push('Rocker-Crank geometry: Input crank cannot make full 360° turns (rocker is the shortest link).');
  } else if (grashofClass === 'Non-Grashof (Triple-Rocker)') {
    recommendations.push('Non-Grashof geometry: Crank cannot rotate full 360°. Limited to oscillating operation.');
  }

  if (minMu < 45.0 || maxMu > 135.0) {
    recommendations.push(`Transmission angle outside 45°–135° window (min=${minMu.toFixed(1)}°, max=${maxMu.toFixed(1)}°). Risk of high joint loads or jamming.`);
  } else if (!hasSingularities) {
    recommendations.push(`Optimal transmission quality: ${minMu.toFixed(1)}° ≤ μ ≤ ${maxMu.toFixed(1)}° (inside 45°–135° band).`);
  }

  return {
    grashofClass,
    points,
    minTransmissionAngleDeg: parseFloat(minMu.toFixed(1)),
    maxTransmissionAngleDeg: parseFloat(maxMu.toFixed(1)),
    isTransmissionAcceptable,
    hasSingularities,
    maxTracerVelocityMmS: parseFloat(maxTracerVel.toFixed(1)),
    maxTracerAccelMPerS2: parseFloat(maxTracerAcc.toFixed(2)),
    recommendations
  };
}

/**
 * Generative Linkage Synthesis (safe dimensional synthesis avoiding empty arrays / singularities)
 */
export function synthesizeLinkageForTarget(
  targetPoints: Array<{ x: number; y: number }>,
  baseGroundLengthMm: number = 200
): FourBarParameters {
  const ground = Math.max(40, baseGroundLengthMm);
  if (!targetPoints || targetPoints.length === 0) {
    const crank = parseFloat((ground * 0.25).toFixed(1));
    const coupler = parseFloat((ground * 0.85).toFixed(1));
    const rocker = parseFloat((ground * 0.65).toFixed(1));
    return {
      crankLengthMm: crank,
      couplerLengthMm: coupler,
      rockerLengthMm: rocker,
      groundLengthMm: ground,
      couplerPointXMm: coupler / 2,
      couplerPointYMm: 35,
      crankRpm: 60
    };
  }

  const minX = Math.min(...targetPoints.map((p) => p.x));
  const maxX = Math.max(...targetPoints.map((p) => p.x));
  const minY = Math.min(...targetPoints.map((p) => p.y));
  const maxY = Math.max(...targetPoints.map((p) => p.y));

  const strokeX = Math.max(20, maxX - minX);
  const strokeY = Math.max(20, maxY - minY);
  const totalStroke = Math.sqrt(strokeX * strokeX + strokeY * strokeY);

  const crank = parseFloat(Math.min(ground * 0.35, Math.max(15, totalStroke * 0.30)).toFixed(1));
  const coupler = parseFloat(Math.max(crank + 20, totalStroke * 0.90, ground * 0.80).toFixed(1));
  // Ensure Grashof Crank-Rocker feasibility with safe transmission margins
  const minRocker = Math.max(crank + 15, Math.abs(ground - coupler) + crank + 18, totalStroke * 0.80);
  const maxRocker = ground + coupler - crank - 10;
  const rocker = parseFloat(Math.min(maxRocker, minRocker).toFixed(1));

  return {
    crankLengthMm: crank,
    couplerLengthMm: coupler,
    rockerLengthMm: Math.max(crank + 10, rocker),
    groundLengthMm: ground,
    couplerPointXMm: coupler / 2,
    couplerPointYMm: 35,
    crankRpm: 60
  };
}
