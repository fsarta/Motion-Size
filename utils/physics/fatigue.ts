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
 *
 * L10h = L10h_catalog * (n_catalog / n_avg) * (F_r_catalog / F_r_eq)^p
 *
 * where p = 3 for ball bearings (standard for servo motors and planetary output)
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

  const nAvg = Math.max(actualAverageSpeedRpm, 1);
  const nCat = Math.max(catalogSpeedRpm, 100);
  const frPerm = Math.max(catalogPermissibleRadialForceN, 1);
  const fr = Math.max(0, actualRadialForceN);
  const fa = Math.max(0, actualAxialForceN);

  // ISO 281 combined equivalent dynamic load P = X*Fr + Y*Fa
  let pEq = fr;
  if (fa > 0) {
    if (fr <= 0) {
      pEq = bearingType === 'ball' ? 1.45 * fa : 1.5 * fa;
    } else if (fa / fr > 0.25) {
      pEq = bearingType === 'ball' ? 0.56 * fr + 1.45 * fa : 0.67 * fr + 1.5 * fa;
    }
  }
  const frEq = Math.max(pEq, 1);

  // Speed factor: lower average speed increases bearing lifetime proportionally
  const speedFactor = nCat / nAvg;
  // Load factor: lifetime depends on the p-th power of load ratio
  const loadFactor = Math.pow(frPerm / frEq, p);

  let lifeHours = catalogNominalLifeHours * speedFactor * loadFactor;
  // Cap at grease/lubricant fatigue limit (100,000 h) without masking catastrophic overload
  lifeHours = Math.min(Math.max(lifeHours, 1), 100000);

  const lifeYears = parseFloat((lifeHours / 4000).toFixed(1)); // 4000 h/year = 16h/day * 250d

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
  eulerBucklingForceN: number;
  bucklingSafetyFactor: number;
  nutFatigueLifeHours: number;
  isSpeedSafe: boolean;
  isBucklingSafe: boolean;
  statusText: string;
}

/**
 * Calculates Ball Screw critical whirling speed (resonance), Euler buckling
 * compression limit, and nut fatigue life (ISO 3408).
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
  // Screw root core diameter: d_root ≈ d_nom - 3.5 mm (fallback >= 5 mm)
  const rootDiameterMm = Math.max(nominalDiameterMm - 3.5, 5);
  const lengthM = Math.max(50, unsupportedLengthMm) / 1000;

  // Support boundary condition factors per ISO 3408 / Euler (d_root in mm, L in m):
  // Theoretical critical whirling speed: n_crit = fnCrit * d_root / L_m^2
  // Theoretical Euler buckling (E = 210 GPa): F_k = 0.101737 * fb * d_root^4 / L_m^2
  let fnCrit = 190.4; // fixed-simple (lambda1^2 = 15.42 -> 190.4)
  let fb = 2.046;     // fixed-simple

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

  // 1. Critical Whirling Speed (ISO 3408): n_crit [RPM] and permissible 80% limit
  const criticalWhirlingSpeedRpm = Math.round(fnCrit * (rootDiameterMm / (lengthM * lengthM)));
  const permissibleSpeedRpm = Math.round(criticalWhirlingSpeedRpm * 0.8);

  // 2. Euler Buckling Force: F_k = 0.101737 * fb * (d_root^4 / L_m²) [N]
  const eulerBucklingForceN = Math.round(0.101737 * fb * (Math.pow(rootDiameterMm, 4) / (lengthM * lengthM)));
  const bucklingSafetyFactor = parseFloat((eulerBucklingForceN / Math.max(axialForceMaxN, 1)).toFixed(2));

  // 3. Nut L10h Fatigue Life (ISO 3408): L10h = (10^6 / (60 * n_avg)) * (Ca / Fm)^3 [hours]
  const speed = Math.max(operatingSpeedRpm, 1);
  const loadRatio = dynamicLoadRatingCaN / Math.max(axialForceMeanN, 1);
  let nutLifeHours = (1e6 / (60 * speed)) * Math.pow(loadRatio, 3);
  nutLifeHours = Math.min(Math.max(Math.round(nutLifeHours), 100), 100000);

  const isSpeedSafe = operatingSpeedRpm <= permissibleSpeedRpm;
  const isBucklingSafe = bucklingSafetyFactor >= 2.0;

  let statusText = 'Ball screw operating within ISO 3408 critical speed and buckling limits.';
  if (!isSpeedSafe && !isBucklingSafe) {
    statusText = 'CRITICAL: Operating speed exceeds resonance limit and axial load exceeds buckling limit!';
  } else if (!isSpeedSafe) {
    statusText = `Speed warning: Operating speed (${operatingSpeedRpm} RPM) exceeds permissible limit (${permissibleSpeedRpm} RPM). Risk of severe whirling vibration.`;
  } else if (!isBucklingSafe) {
    statusText = `Buckling warning: Axial compressive load exceeds Euler stability limit (Safety factor ${bucklingSafetyFactor} < 2.0).`;
  }

  return {
    rootDiameterMm: parseFloat(rootDiameterMm.toFixed(1)),
    criticalWhirlingSpeedRpm,
    permissibleSpeedRpm,
    eulerBucklingForceN,
    bucklingSafetyFactor,
    nutFatigueLifeHours: nutLifeHours,
    isSpeedSafe,
    isBucklingSafe,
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
  linearMassPerMeterKg: number = 0.085 // ~85 g/m per 10mm width
): TimingBeltTensionResult {
  const pulleyRadiusM = pulleyPitchDiameterMm / 2 / 1000;
  const tangentialForceN = parseFloat((peakTorqueNm / Math.max(pulleyRadiusM, 0.005)).toFixed(1));

  // Preload rule of thumb: F_preload ≈ 1.15 * F_tangential to prevent tooth climbing/ratcheting
  const installationPreloadN = parseFloat(Math.max(tangentialForceN * 1.15, 120).toFixed(1));
  const maxDynamicTensionN = parseFloat((installationPreloadN + tangentialForceN).toFixed(1));

  // Acoustic natural frequency: f = (1 / (2 * L_span)) * sqrt(F_preload / m')
  const spanM = freeSpanLengthMm / 1000;
  const totalMassPerM = linearMassPerMeterKg * (beltWidthMm / 10);
  const acousticFrequencyHz = parseFloat(((1 / (2 * spanM)) * Math.sqrt(installationPreloadN / Math.max(totalMassPerM, 0.01))).toFixed(1));

  const maxPermissibleTensionN = 1800 * (beltWidthMm / 25);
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
 * Calculates Rack & Pinion tooth root bending stress (ISO 6336 SF)
 * and tooth flank contact pressure / pitting safety factor (SH).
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
  const pinionPitchDiameterMm = safeMod * safeZ;
  const radiusM = pinionPitchDiameterMm / 2 / 1000;
  const tangentialForceN = Math.abs(peakTorqueNm) / Math.max(radiusM, 0.005);
  const kApplication = 1.25; // KA * Kv combined dynamic application factor

  // ISO 6336 tooth root bending stress: sigma_F = (F_t * KA * Kv) / (b * m) * Y_F * Y_S
  const formFactorY = 2.8;
  const stressCorrYs = 1.5;
  const sigmaF = (tangentialForceN * kApplication * formFactorY * stressCorrYs) / (safeWidth * safeMod);
  const permissibleSigmaF = 420 * Math.max(0.7, materialHardnessHrc / 55); // MPa for case-hardened 16MnCr5
  const toothRootSafetySf = parseFloat((permissibleSigmaF / Math.max(sigmaF, 1)).toFixed(2));

  // ISO 6336 Hertzian flank contact pressure (pinion on rack, u = inf):
  // sigma_H = Z_H * Z_E * Z_eps * sqrt((F_t * KA * Kv) / (b * d_1)), Z_H*Z_E*Z_eps ≈ 416.7 MPa^0.5
  const sigmaH = 416.7 * Math.sqrt((tangentialForceN * kApplication) / (safeWidth * pinionPitchDiameterMm));
  const permissibleSigmaH = 1450 * Math.max(0.7, materialHardnessHrc / 55); // MPa scaled by hardness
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
