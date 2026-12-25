/**
 * OPTIMUS-CAM® Spectral Dynamics & Elastodynamic Input Shaping Engine
 * Features:
 * 1. Radix-2 Cooley-Tukey FFT with zero-padding (never truncates 361-point cam signals).
 * 2. Harmonic resonance peak detector (including fundamental bin i = 1).
 * 3. Input Shaping (ZV / ZVD / ZVDD / EI) vibration cancellation convolvers.
 */

export interface FftSpectrumPoint {
  frequencyHz: number;
  magnitude: number;
  isHarmonicPeak: boolean;
}

export type ShaperType = 'ZV' | 'ZVD' | 'ZVDD' | 'EI';

export interface InputShaperResult {
  naturalFreqHz: number;
  dampingRatio: number;
  shaperType: ShaperType;
  impulseAmplitudes: number[];
  impulseTimesSec: number[];
  residualVibrationSuppressionPercent: number;
  shapedPoints: Array<{ t: number; pos: number; vel: number; acc: number }>;
}

/**
 * In-place radix-2 Cooley-Tukey Fast Fourier Transform (FFT) with zero-padding
 * so non-power-of-2 signals (e.g. 361-point cam profiles) retain the entire cycle.
 */
export function computeFftSpectrum(
  signal: number[],
  samplingRateHz: number
): FftSpectrumPoint[] {
  if (!signal || signal.length < 2 || samplingRateHz <= 0) {
    return [];
  }

  const origLen = signal.length;
  // Choose smallest power of 2 >= origLen (capped at 4096)
  let n = 1;
  while (n < origLen && n < 4096) {
    n *= 2;
  }
  const activeLen = Math.min(origLen, n);

  const real = new Float64Array(n);
  const imag = new Float64Array(n);

  for (let i = 0; i < activeLen; i++) {
    // Periodic Hann window (coherent gain = exactly 0.5)
    const window = 0.5 * (1 - Math.cos((2 * Math.PI * i) / activeLen));
    real[i] = signal[i] * window;
  }

  // Bit reversal permutation
  let j = 0;
  for (let i = 0; i < n - 1; i++) {
    if (i < j) {
      const tempR = real[i];
      real[i] = real[j];
      real[j] = tempR;

      const tempI = imag[i];
      imag[i] = imag[j];
      imag[j] = tempI;
    }
    let k = n / 2;
    while (k <= j) {
      j -= k;
      k /= 2;
    }
    j += k;
  }

  // Cooley-Tukey butterfly computation
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepR = Math.cos(angle);
    const wStepI = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wR = 1.0;
      let wI = 0.0;

      for (let k = 0; k < halfLen; k++) {
        const uR = real[i + k];
        const uI = imag[i + k];
        const vR = real[i + k + halfLen] * wR - imag[i + k + halfLen] * wI;
        const vI = real[i + k + halfLen] * wI + imag[i + k + halfLen] * wR;

        real[i + k] = uR + vR;
        imag[i + k] = uI + vI;
        real[i + k + halfLen] = uR - vR;
        imag[i + k + halfLen] = uI - vI;

        const nextWR = wR * wStepR - wI * wStepI;
        wI = wR * wStepI + wI * wStepR;
        wR = nextWR;
      }
    }
  }

  // Extract magnitude spectrum up to Nyquist (normalize by activeLen to compensate zero-padding)
  const numFreqs = n / 2;
  const spectrum: FftSpectrumPoint[] = [];
  const freqResolution = samplingRateHz / n;

  for (let i = 0; i < numFreqs; i++) {
    const rawMag = Math.sqrt(real[i] * real[i] + imag[i] * imag[i]) / activeLen;
    const mag = i === 0 ? rawMag * 2.0 : rawMag * 4.0;
    spectrum.push({
      frequencyHz: parseFloat((i * freqResolution).toFixed(1)),
      magnitude: parseFloat(mag.toFixed(3)),
      isHarmonicPeak: false
    });
  }

  const maxMag = spectrum.reduce((m, s) => Math.max(m, s.magnitude), 0);
  const peakThreshold = Math.max(0.05, maxMag * 0.12);

  // Detect local harmonic peaks starting at fundamental bin i = 1
  for (let i = 1; i < spectrum.length - 1; i++) {
    const cur = spectrum[i].magnitude;
    const leftOk = cur > spectrum[i - 1].magnitude && (i < 2 || cur > spectrum[i - 2].magnitude);
    const rightOk = cur > spectrum[i + 1].magnitude && (i + 2 >= spectrum.length || cur > spectrum[i + 2].magnitude);
    if (cur > peakThreshold && leftOk && rightOk) {
      spectrum[i].isHarmonicPeak = true;
    }
  }

  return spectrum;
}

/**
 * Generates ZV, ZVD, ZVDD, or EI (5% tolerance) Input Shaper and convolves the
 * motion trajectory using full unrounded floating-point weights to preserve DC gain = 1.
 */
export function generateInputShapedProfile(
  rawPoints: Array<{ t: number; pos: number; vel: number; acc: number }>,
  naturalFreqHz: number = 25.0,
  dampingRatio: number = 0.05,
  shaperType: ShaperType = 'ZVD',
  eiVibrationTolerance: number = 0.05
): InputShaperResult {
  const safeFreq = Math.max(0.5, naturalFreqHz);
  const safeZeta = Math.min(0.95, Math.max(0, dampingRatio));
  const sqrtZeta = Math.sqrt(Math.max(0.01, 1 - safeZeta * safeZeta));
  const omegaD = 2 * Math.PI * safeFreq * sqrtZeta;
  const deltaTSec = Math.PI / omegaD;
  const K = Math.exp((-safeZeta * Math.PI) / sqrtZeta);

  let rawAmps: number[];
  let rawTimes: number[];

  if (shaperType === 'ZV') {
    rawAmps = [1 / (1 + K), K / (1 + K)];
    rawTimes = [0, deltaTSec];
  } else if (shaperType === 'ZVDD') {
    const den = Math.pow(1 + K, 3);
    rawAmps = [1 / den, (3 * K) / den, (3 * K * K) / den, (K * K * K) / den];
    rawTimes = [0, deltaTSec, 2 * deltaTSec, 3 * deltaTSec];
  } else if (shaperType === 'EI') {
    // Extra-Insensitive 3-impulse shaper (Singhose et al., generalized damped form)
    const vTol = Math.max(0.01, Math.min(0.2, eiVibrationTolerance));
    const a1 = (1 + vTol) / 4;
    const a2 = ((1 - vTol) / 2) * K;
    const a3 = ((1 + vTol) / 4) * K * K;
    const norm = a1 + a2 + a3;
    rawAmps = [a1 / norm, a2 / norm, a3 / norm];
    rawTimes = [0, deltaTSec, 2 * deltaTSec];
  } else {
    // ZVD
    const den = Math.pow(1 + K, 2);
    rawAmps = [1 / den, (2 * K) / den, (K * K) / den];
    rawTimes = [0, deltaTSec, 2 * deltaTSec];
  }

  const impulseAmplitudes = rawAmps.map((a) => parseFloat(a.toFixed(4)));
  const impulseTimesSec = rawTimes.map((t) => parseFloat(t.toFixed(4)));

  if (!rawPoints || rawPoints.length === 0) {
    return {
      naturalFreqHz: safeFreq,
      dampingRatio: safeZeta,
      shaperType,
      impulseAmplitudes,
      impulseTimesSec,
      residualVibrationSuppressionPercent: 0,
      shapedPoints: []
    };
  }

  const shapedPoints: Array<{ t: number; pos: number; vel: number; acc: number }> = [];
  const tStart = rawPoints[0].t;
  const tEnd = rawPoints[rawPoints.length - 1].t;
  const rawSpan = Math.max(1e-4, tEnd - tStart);
  const dtRaw = rawPoints.length > 1 ? rawPoints[1].t - rawPoints[0].t : 0.01;
  const dt = Math.max(1e-4, Math.min(0.02, dtRaw > 0 ? dtRaw : rawSpan / Math.max(10, rawPoints.length)));
  const totalExtraTime = rawTimes[rawTimes.length - 1];
  const totalShapedDuration = tEnd + totalExtraTime;
  const numSteps = Math.max(1, Math.min(20000, Math.ceil((totalShapedDuration - tStart) / dt)));
  const actualDt = (totalShapedDuration - tStart) / numSteps;

  const getInterpolated = (tTarget: number) => {
    if (tTarget <= tStart) return { pos: rawPoints[0].pos, vel: 0, acc: 0 };
    if (tTarget >= tEnd) return { pos: rawPoints[rawPoints.length - 1].pos, vel: 0, acc: 0 };
    let lo = 0;
    let hi = rawPoints.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (rawPoints[mid].t <= tTarget) lo = mid;
      else hi = mid;
    }
    const p0 = rawPoints[lo];
    const p1 = rawPoints[hi];
    const span = p1.t - p0.t;
    const frac = span > 1e-9 ? (tTarget - p0.t) / span : 0;
    return {
      pos: p0.pos + frac * (p1.pos - p0.pos),
      vel: p0.vel + frac * (p1.vel - p0.vel),
      acc: p0.acc + frac * (p1.acc - p0.acc)
    };
  };

  for (let i = 0; i <= numSteps; i++) {
    const t = i === numSteps ? totalShapedDuration : tStart + i * actualDt;
    let sPos = 0, sVel = 0, sAcc = 0;

    for (let k = 0; k < rawAmps.length; k++) {
      const pt = getInterpolated(t - rawTimes[k]);
      sPos += rawAmps[k] * pt.pos;
      sVel += rawAmps[k] * pt.vel;
      sAcc += rawAmps[k] * pt.acc;
    }

    shapedPoints.push({
      t: parseFloat(t.toFixed(4)),
      pos: parseFloat(sPos.toFixed(3)),
      vel: parseFloat(sVel.toFixed(3)),
      acc: parseFloat(sAcc.toFixed(3))
    });
  }

  // Analytical residual vibration sensitivity across +/- 5% natural frequency mismatch
  const freqErrors = [0.95, 1.0, 1.05];
  let maxResidual = 0;
  const tLast = rawTimes[rawTimes.length - 1];
  for (const r of freqErrors) {
    const wTest = 2 * Math.PI * safeFreq * r * sqrtZeta;
    const sigmaTest = safeZeta * 2 * Math.PI * safeFreq * r;
    let cSum = 0, sSum = 0;
    for (let k = 0; k < rawAmps.length; k++) {
      const decay = Math.exp(-sigmaTest * (tLast - rawTimes[k]));
      cSum += rawAmps[k] * decay * Math.cos(wTest * rawTimes[k]);
      sSum += rawAmps[k] * decay * Math.sin(wTest * rawTimes[k]);
    }
    maxResidual = Math.max(maxResidual, Math.sqrt(cSum * cSum + sSum * sSum));
  }
  const suppressionPct = parseFloat(Math.max(0, Math.min(99.9, (1 - maxResidual) * 100)).toFixed(1));

  return {
    naturalFreqHz: safeFreq,
    dampingRatio: safeZeta,
    shaperType,
    impulseAmplitudes,
    impulseTimesSec,
    residualVibrationSuppressionPercent: suppressionPct,
    shapedPoints
  };
}
