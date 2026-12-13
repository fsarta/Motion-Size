export interface TwoMassResonanceResult {
  inertiaRatio: number;
  antiResonanceFreqHz: number;
  resonanceFreqHz: number;
  recommendedBandwidthHz: number;
  dampingRatio: number;
  notchFilter: {
    centerFrequencyHz: number;
    widthHz: number;
    attenuationDb: number;
    qualityFactorQ: number;
  };
  frequencyResponse: Array<{
    frequencyHz: number;
    magnitudeDb: number;
    phaseDeg: number;
  }>;
  status: 'stiff' | 'moderate' | 'flexible' | 'critical';
  recommendations: string[];
}

/**
 * Computes 2-mass mechanical resonance and anti-resonance frequencies,
 * Bode magnitude/phase response, and recommended drive notch filter parameters.
 */
export function calculateTwoMassResonance(
  motorInertiaKgCm2: number = 2.5,
  reflectedLoadInertiaKgCm2: number = 7.5,
  torsionalStiffnessNmPerArcmin: number = 10,
  dampingCoeff: number = 0.05,
  gearboxRatio: number = 1
): TwoMassResonanceResult {
  // Convert kg·cm² to kg·m²
  const Jm = Math.max(motorInertiaKgCm2 * 1e-4, 1e-6);
  const Jl = Math.max(reflectedLoadInertiaKgCm2 * 1e-4, 1e-6);
  const ratio = Math.max(0.001, gearboxRatio);
  // Output-side stiffness reflected to motor shaft scales by 1 / i²
  const CtOut = Math.max(torsionalStiffnessNmPerArcmin * (180 * 60 / Math.PI), 10);
  const Ct = CtOut / (ratio * ratio);

  const inertiaRatio = parseFloat((Jl / Jm).toFixed(2));

  // Anti-resonance: omega_anti = sqrt(Ct / Jl)
  const omegaAnti = Math.sqrt(Ct / Jl);
  const fAnti = parseFloat((omegaAnti / (2 * Math.PI)).toFixed(1));

  // Resonance: omega_res = sqrt(Ct * (Jm + Jl) / (Jm * Jl))
  const omegaRes = Math.sqrt(Ct * (Jm + Jl) / (Jm * Jl));
  const fRes = parseFloat((omegaRes / (2 * Math.PI)).toFixed(1));

  // Modal viscous damping coefficient: bt = 2 * zeta * sqrt(Ct * Jm * Jl / (Jm + Jl))
  const bt = 2 * Math.max(0.002, dampingCoeff) * Math.sqrt((Ct * Jm * Jl) / (Jm + Jl));

  // Recommended velocity loop bandwidth (typically bounded by anti-resonance / 3)
  const recommendedBandwidthHz = parseFloat(Math.min(fAnti / 3, 120).toFixed(1));

  // Notch filter parameters
  const notchWidthHz = parseFloat(Math.max(5, fRes * 0.2).toFixed(1));
  const qualityFactorQ = parseFloat((fRes / notchWidthHz).toFixed(2));
  const attenuationDb = -18; // standard notch suppression depth

  // Dynamic logarithmic sweep covering below anti-resonance up to well above resonance
  const frequencyResponse: Array<{ frequencyHz: number; magnitudeDb: number; phaseDeg: number }> = [];
  const minFreq = Math.max(5, Math.min(10, Math.floor(fAnti / 5)));
  const maxFreq = Math.max(1500, Math.ceil(fRes * 2.5));
  const numPoints = 90;

  for (let i = 0; i <= numPoints; i++) {
    const freq = parseFloat((minFreq * Math.pow(maxFreq / minFreq, i / numPoints)).toFixed(1));
    const omega = 2 * Math.PI * freq;
    const w2 = omega * omega;

    // Exact 2-mass position transfer function:
    // G(jw) = Theta_m(jw)/T_m(jw) = [(Ct - Jl*w^2) + j*(bt*w)] / [ -w^2 * ((Ct*(Jm+Jl) - Jm*Jl*w^2) + j*bt*(Jm+Jl)*w) ]
    const numR = Ct - Jl * w2;
    const numI = bt * omega;
    const denInnerR = Ct * (Jm + Jl) - Jm * Jl * w2;
    const denInnerI = bt * (Jm + Jl) * omega;
    const denR = -w2 * denInnerR;
    const denI = -w2 * denInnerI;

    const denMagSq = denR * denR + denI * denI + 1e-18;
    const magRatio = Math.sqrt(numR * numR + numI * numI) / Math.sqrt(denMagSq);
    // Normalize gain relative to rigid-body reference at 10 Hz
    const refGain = 1 / ((Jm + Jl) * Math.pow(2 * Math.PI * 10, 2));
    const magDb = parseFloat((20 * Math.log10(Math.max(magRatio / refGain, 1e-4))).toFixed(1));

    const numPhase = Math.atan2(numI, numR);
    // -w^2 gives -180 deg phase shift; inner denominator phase is atan2(denInnerI, denInnerR)
    const denInnerPhase = Math.atan2(denInnerI, denInnerR);
    let phaseDeg = (-Math.PI + numPhase - denInnerPhase) * (180 / Math.PI);
    while (phaseDeg > 0) phaseDeg -= 360;
    while (phaseDeg < -360) phaseDeg += 360;

    frequencyResponse.push({ frequencyHz: freq, magnitudeDb: magDb, phaseDeg: parseFloat(phaseDeg.toFixed(1)) });
  }

  // Assess mechanical coupling stiffness
  let status: 'stiff' | 'moderate' | 'flexible' | 'critical';
  const recommendations: string[] = [];

  if (fRes < 80) {
    status = 'critical';
    recommendations.push(`Critical resonance frequency (${fRes} Hz < 80 Hz). High risk of mechanical self-oscillation.`);
    recommendations.push('Increase transmission rigidity (e.g. larger gearbox frame size, shorter belt or direct coupling).');
  } else if (fRes < 200) {
    status = 'flexible';
    recommendations.push(`Flexible mechanical drivetrain (${fRes} Hz). Velocity loop bandwidth restricted to ~${recommendedBandwidthHz} Hz.`);
    recommendations.push(`Configure Drive Notch Filter at ${fRes} Hz (Q=${qualityFactorQ}, depth -18 dB).`);
  } else if (fRes < 450) {
    status = 'moderate';
    recommendations.push(`Moderate rigidity system. Achievable bandwidth: ${recommendedBandwidthHz} Hz.`);
    recommendations.push(`Optional low-pass / notch filter at ${fRes} Hz to prevent acoustic noise.`);
  } else {
    status = 'stiff';
    recommendations.push(`Highly rigid direct electromechanical coupling (${fRes} Hz). Excellent dynamic response.`);
  }

  return {
    inertiaRatio,
    antiResonanceFreqHz: fAnti,
    resonanceFreqHz: fRes,
    recommendedBandwidthHz,
    dampingRatio: dampingCoeff,
    notchFilter: {
      centerFrequencyHz: fRes,
      widthHz: notchWidthHz,
      attenuationDb,
      qualityFactorQ
    },
    frequencyResponse,
    status,
    recommendations
  };
}
