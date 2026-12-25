export interface BearingLifeResult {
  equivalentRadialForceN: number;
  averageSpeedRpm: number;
  lifeHours: number;
  lifeYears: number; // based on 4000 operating hours per year (2 shifts x 250 days)
  status: 'optimal' | 'acceptable' | 'critical';
  warningMessage?: string;
}

/**
 * Calculates bearing theoretical service life (L10h) based on ISO 281 dynamic load spectrum.
 * Uses monotonic X/Y transition threshold e where X + Y*e = 1.
 */
export function calculateEquivalentBearingLife(
  catalogNominalLifeHours: number = 20000,
  catalogPermissibleRadialForceN: number = 1000,
  catalogSpeedRpm: number = 3000,
  actualRadialForceN: number = 500,
  actualAverageSpeedRpm: number = 1500,
  bearingType: 'ball' | 'roller' = 'ball',
  actualAxialForceN: number = 0
): BearingLifeResult {
  const p = bearingType === 'ball' ? 3.0 : 10.0 / 3.0;

  const nAvg = Math.max(Math.abs(actualAverageSpeedRpm), 1);
  const nCat = Math.max(Math.abs(catalogSpeedRpm), 1);
  const frPerm = Math.max(catalogPermissibleRadialForceN, 1);
  const fr = Math.max(0, actualRadialForceN);
  const fa = Math.max(0, actualAxialForceN);

  // ISO 281 consistent combined dynamic load factors (X + Y*e = 1 -> strictly monotonic)
  const eThresh = bearingType === 'ball' ? 0.30 : 0.22;
  const xFactor = bearingType === 'ball' ? 0.56 : 0.67;
  const yFactor = bearingType === 'ball' ? 1.45 : 1.50;

  let pEq = fr;
  if (fa > 0) {
    if (fr <= 0) {
      pEq = yFactor * fa;
    } else if (fa / fr > eThresh) {
      pEq = Math.max(fr, xFactor * fr + yFactor * fa);
    }
  }
  const frEq = Math.max(pEq, 1);

  const speedFactor = nCat / nAvg;
  const loadFactor = Math.pow(frPerm / frEq, p);

  let lifeHours = Math.max(0, catalogNominalLifeHours) * speedFactor * loadFactor;
  lifeHours = Math.min(Math.max(lifeHours, 1), 100000);

  const lifeYears = parseFloat((lifeHours / 4000).toFixed(1));

  let status: 'optimal' | 'acceptable' | 'critical' = 'optimal';
  let warningMessage: string | undefined = undefined;

  if (lifeHours < 10000) {
    status = 'critical';
    warningMessage = 'Critical bearing life (< 10,000 h). Risk of premature fatigue; consider reducing radial load or selecting larger frame size.';
  } else if (lifeHours < 20000) {
    status = 'acceptable';
    warningMessage = 'Acceptable bearing life, but below 20,000 h standard industrial target. Periodic maintenance recommended.';
  }

  return {
    equivalentRadialForceN: parseFloat(frEq.toFixed(1)),
    averageSpeedRpm: parseFloat(nAvg.toFixed(0)),
    lifeHours: parseFloat(lifeHours.toFixed(0)),
    lifeYears,
    status,
    warningMessage
  };
}

export type ScrewBearingSupport = 'fixed-free' | 'simple-simple' | 'fixed-simple' | 'fixed-fixed';

export interface BallScrewFatigueResult {
  rootDiameterMm: number;
  criticalWhirlingSpeedRpm: number;
  permissibleSpeedRpm: number;
  dnValue: number;
  eulerBucklingForceN: number;
  bucklingSafetyFactor: number;
  nutFatigueLifeHours: number;
  isSpeedSafe: boolean;
  isBucklingSafe: boolean;
  isDnSafe: boolean;
  statusText: string;
}

/**
 * Calculates Ball Screw critical whirling speed (resonance), Euler buckling
 * compression limit (with short-column compressive yield cap), DN limit, and nut fatigue life (ISO 3408).
 */
export function calculateBallScrewFatigue(
  nominalDiameterMm: number = 25,
  _leadMm: number = 10,
  unsupportedLengthMm: number = 800,
  supportType: ScrewBearingSupport = 'fixed-simple',
  axialForceMaxN: number = 2500,
  axialForceMeanN: number = 900,
  operatingSpeedRpm: number = 2000,
  dynamicLoadRatingCaN: number = 18500
): BallScrewFatigueResult {
  const safeNom = Math.max(6, nominalDiameterMm);
  // Generic ISO 3408 root core diameter scaling (d_root ≈ 0.84 * d_nom)
  const rootDiameterMm = Math.max(4, safeNom * 0.84);
  const lengthM = Math.max(50, unsupportedLengthMm) / 1000;
  const speed = Math.max(Math.abs(operatingSpeedRpm), 1);

  let fnCrit = 190.4; // fixed-simple
  let fb = 2.046;

  if (supportType === 'fixed-free') {
    fnCrit = 43.4;
    fb = 0.25;
  } else if (supportType === 'simple-simple') {
    fnCrit = 121.9;
    fb = 1.0;
  } else if (supportType === 'fixed-fixed') {
    fnCrit = 276.3;
    fb = 4.0;
  }

  // 1. Critical Whirling Speed (ISO 3408) and permissible 80% limit
  const criticalWhirlingSpeedRpm = Math.round(fnCrit * (rootDiameterMm / (lengthM * lengthM)));
  const permissibleSpeedRpm = Math.round(criticalWhirlingSpeedRpm * 0.8);
  const dnValue = Math.round(safeNom * speed);
  const isDnSafe = dnValue <= 120000;

  // 2. Euler Buckling Force capped by short-column steel compressive yield (σ_y ≈ 500 MPa)
  const rawEulerN = 0.101737 * fb * (Math.pow(rootDiameterMm, 4) / (lengthM * lengthM));
  const yieldCapN = 0.25 * Math.PI * rootDiameterMm * rootDiameterMm * 500;
  const eulerBucklingForceN = Math.round(Math.min(rawEulerN, yieldCapN));
  const bucklingSafetyFactor = parseFloat((eulerBucklingForceN / Math.max(Math.abs(axialForceMaxN), 1)).toFixed(2));

  // 3. Nut L10h Fatigue Life (ISO 3408) — no artificial 100 h floor masking severe overload
  const loadRatio = Math.max(0.01, dynamicLoadRatingCaN) / Math.max(Math.abs(axialForceMeanN), 1);
  let nutLifeHours = (1e6 / (60 * speed)) * Math.pow(loadRatio, 3);
  nutLifeHours = Math.min(Math.max(Math.round(nutLifeHours), 1), 100000);

  const isSpeedSafe = speed <= permissibleSpeedRpm;
  const isBucklingSafe = bucklingSafetyFactor >= 2.0;

  let statusText = 'Ball screw operating within ISO 3408 critical speed, buckling, and nut life limits.';
  if (!isSpeedSafe && !isBucklingSafe) {
    statusText = 'CRITICAL: Operating speed exceeds resonance limit and axial load exceeds buckling limit!';
  } else if (!isSpeedSafe) {
    statusText = `Speed warning: Operating speed (${Math.round(speed)} RPM) exceeds permissible limit (${permissibleSpeedRpm} RPM). Risk of severe whirling vibration.`;
  } else if (!isBucklingSafe) {
    statusText = `Buckling warning: Axial compressive load exceeds Euler stability limit (Safety factor ${bucklingSafetyFactor} < 2.0).`;
  } else if (!isDnSafe) {
    statusText = `DN limit warning: d×n = ${dnValue.toLocaleString()} exceeds standard 120,000 ball recirculation limit.`;
  } else if (nutLifeHours < 10000) {
    statusText = `Nut life warning: Estimated L10h (${nutLifeHours.toLocaleString()} h) is below 10,000 h industrial target.`;
  }

  return {
    rootDiameterMm: parseFloat(rootDiameterMm.toFixed(1)),
    criticalWhirlingSpeedRpm,
    permissibleSpeedRpm,
    dnValue,
    eulerBucklingForceN,
    bucklingSafetyFactor,
    nutFatigueLifeHours: nutLifeHours,
    isSpeedSafe,
    isBucklingSafe,
    isDnSafe,
    statusText
  };
}

export interface TimingBeltTensionResult {
  tangentialForceN: number;
  installationPreloadN: number;
  maxDynamicTensionN: number;
  acousticFrequencyHz: number;
  safetyMarginPercent: number;
  statusText: string;
}

/**
 * Calculates Timing Belt mounting preload, dynamic tooth load,
 * and acoustic vibration frequency for optical/acoustic sonic tension meters.
 */
export function calculateTimingBeltTension(
  peakTorqueNm: number = 12.0,
  pulleyPitchDiameterMm: number = 60.0,
  freeSpanLengthMm: number = 450.0,
  beltWidthMm: number = 32.0,
  specificMassKgPerMPer10mm: number = 0.085
): TimingBeltTensionResult {
  const safeDia = Math.max(5, pulleyPitchDiameterMm);
  const safeSpan = Math.max(10, freeSpanLengthMm);
  const safeWidth = Math.max(2, beltWidthMm);
  const pulleyRadiusM = safeDia / 2 / 1000;
  const tangentialForceN = parseFloat((Math.abs(peakTorqueNm) / pulleyRadiusM).toFixed(1));

  // Preload rule of thumb: F_preload ≈ 1.15 * F_tangential to prevent tooth climbing/ratcheting
  const installationPreloadN = parseFloat(Math.max(tangentialForceN * 1.15, 120).toFixed(1));
  const maxDynamicTensionN = parseFloat((installationPreloadN + tangentialForceN).toFixed(1));

  // Acoustic natural frequency: f = (1 / (2 * L_span)) * sqrt(F_preload / m')
  const spanM = safeSpan / 1000;
  const totalMassPerM = Math.max(0.005, specificMassKgPerMPer10mm) * (safeWidth / 10);
  const acousticFrequencyHz = parseFloat(((1 / (2 * spanM)) * Math.sqrt(installationPreloadN / Math.max(totalMassPerM, 0.005))).toFixed(1));

  const maxPermissibleTensionN = 1800 * (safeWidth / 25);
  const safetyMarginPercent = parseFloat((((maxPermissibleTensionN - maxDynamicTensionN) / maxPermissibleTensionN) * 100).toFixed(1));

  const statusText = safetyMarginPercent >= 20
    ? `Optimal belt tension. Tune free span acoustic frequency to ${acousticFrequencyHz} Hz with sonic tension meter.`
    : 'Attention: Peak tension approaching belt tensile cord fatigue limit.';

  return {
    tangentialForceN,
    installationPreloadN,
    maxDynamicTensionN,
    acousticFrequencyHz,
    safetyMarginPercent,
    statusText
  };
}

export interface RackPinionFatigueResult {
  tangentialForceN: number;
  pinionPitchDiameterMm: number;
  toothRootSafetySf: number;
  toothFlankPittingSafetySh: number;
  isCompliant: boolean;
  statusText: string;
}

/**
 * Calculates Rack & Pinion tooth root bending stress (ISO 6336-3 SF with Y_ST=2.0)
 * and tooth flank contact pressure / pitting safety factor (ISO 6336-2 SH).
 */
export function calculateRackPinionFatigue(
  peakTorqueNm: number = 45.0,
  moduleM: number = 2.0,
  numberOfTeethZ: number = 20,
  rackFaceWidthMm: number = 24.0,
  materialHardnessHrc: number = 55
): RackPinionFatigueResult {
  const safeMod = Math.max(0.5, moduleM);
  const safeZ = Math.max(8, numberOfTeethZ);
  const safeWidth = Math.max(4, rackFaceWidthMm);
  const safeHrc = Math.max(20, Math.min(62, materialHardnessHrc));
  const pinionPitchDiameterMm = safeMod * safeZ;
  const radiusM = pinionPitchDiameterMm / 2 / 1000;
  const tangentialForceN = Math.abs(peakTorqueNm) / Math.max(radiusM, 0.001);
  const kApplication = 1.25; // KA * Kv combined dynamic application factor

  // Hardness scaling relative to 55 HRC case-hardened steel (clamped smoothly across 20..62 HRC)
  const hardnessFactor = Math.max(0.38, Math.min(1.12, safeHrc / 55));

  // ISO 6336-3 tooth root bending stress with tooth-count dependent form factor Y_F
  const formFactorY = 2.1 + 14 / safeZ; // z=20 -> 2.80
  const stressCorrYs = 1.5;
  const ySt = 2.0; // ISO 6336-3 notch sensitivity reference factor
  const yReversed = 0.7; // Bidirectional servo duty reversed bending factor
  const sigmaF = (tangentialForceN * kApplication * formFactorY * stressCorrYs) / (safeWidth * safeMod);
  const permissibleSigmaF = 420 * ySt * yReversed * hardnessFactor;
  const toothRootSafetySf = parseFloat((permissibleSigmaF / Math.max(sigmaF, 1)).toFixed(2));

  // ISO 6336-2 Hertzian flank contact pressure (pinion on rack, u = inf):
  const sigmaH = 416.7 * Math.sqrt((tangentialForceN * kApplication) / (safeWidth * pinionPitchDiameterMm));
  const permissibleSigmaH = 1450 * hardnessFactor;
  const toothFlankPittingSafetySh = parseFloat((permissibleSigmaH / Math.max(sigmaH, 1)).toFixed(2));

  const isCompliant = toothRootSafetySf >= 1.4 && toothFlankPittingSafetySh >= 1.2;
  const statusText = isCompliant
    ? `ISO 6336 Gear Safety Satisfied: Tooth Root SF = ${toothRootSafetySf} (≥1.4), Flank Pitting SH = ${toothFlankPittingSafetySh} (≥1.2).`
    : 'Attention: Gear fatigue safety factor below standard threshold. Consider increasing module or face width.';

  return {
    tangentialForceN: parseFloat(tangentialForceN.toFixed(1)),
    pinionPitchDiameterMm,
    toothRootSafetySf,
    toothFlankPittingSafetySh,
    isCompliant,
    statusText
  };
}
