/**
 * OPTIMUS-CAM® Spectral Dynamics & Elastodynamic Input Shaping Engine
 * Features:
 * 1. Radix-2 Cooley-Tukey FFT for acceleration frequency spectrum analysis.
 * 2. Harmonic resonance peak detector.
 * 3. Input Shaping (ZV / ZVD) vibration cancellation convolvers for flexible machine structures.
 */

export interface FftSpectrumPoint {
  frequencyHz: number;
  magnitude: number;
  isHarmonicPeak: boolean;
}

export interface InputShaperResult {
  naturalFreqHz: number;
  dampingRatio: number;
  shaperType: 'ZV' | 'ZVD';
  impulseAmplitudes: number[];
  impulseTimesSec: number[];
  residualVibrationSuppressionPercent: number;
  shapedPoints: Array<{ t: number; pos: number; vel: number; acc: number }>;
}

/**
 * In-place radix-2 Cooley-Tukey Fast Fourier Transform (FFT)
 */
export function computeFftSpectrum(
  signal: number[],
  samplingRateHz: number
): FftSpectrumPoint[] {
  if (!signal || signal.length < 2 || samplingRateHz <= 0) {
    return [];
  }

  // Find nearest power of 2 <= signal.length (supports up to 2048 samples)
  let n = 1;
  while (n * 2 <= signal.length && n * 2 <= 2048) {
    n *= 2;
  }

  const real = new Float64Array(n);
  const imag = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    // Apply Hann window to minimize spectral leakage
    const window = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    real[i] = signal[i] * window;
    imag[i] = 0;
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

  // Extract magnitude spectrum up to Nyquist frequency (N/2)
  const numFreqs = n / 2;
  const spectrum: FftSpectrumPoint[] = [];
  const freqResolution = samplingRateHz / n;

  for (let i = 0; i < numFreqs; i++) {
    // Hann coherent gain compensation (* 2.0) and proper DC (i = 0) scaling (no *2 factor)
    const rawMag = Math.sqrt(real[i] * real[i] + imag[i] * imag[i]) / n;
    const mag = i === 0 ? rawMag * 2.0 : rawMag * 4.0;
    spectrum.push({
      frequencyHz: parseFloat((i * freqResolution).toFixed(1)),
      magnitude: parseFloat(mag.toFixed(3)),
      isHarmonicPeak: false
    });
  }

  const maxMag = spectrum.reduce((m, s) => Math.max(m, s.magnitude), 0);
  const peakThreshold = Math.max(0.05, maxMag * 0.12);

  // Detect local harmonic peaks
  for (let i = 2; i < spectrum.length - 2; i++) {
    const cur = spectrum[i].magnitude;
    if (
      cur > peakThreshold &&
      cur > spectrum[i - 1].magnitude &&
      cur > spectrum[i + 1].magnitude &&
      cur > spectrum[i - 2].magnitude &&
      cur > spectrum[i + 2].magnitude
    ) {
      spectrum[i].isHarmonicPeak = true;
    }
  }

  return spectrum;
}

/**
 * Generates Zero Vibration (ZV) or Zero Vibration Derivative (ZVD) Input Shaper
 * Convolves the raw motion trajectory to eliminate resonant oscillations at f_n.
 */
export function generateInputShapedProfile(
  rawPoints: Array<{ t: number; pos: number; vel: number; acc: number }>,
  naturalFreqHz: number = 25.0,
  dampingRatio: number = 0.05,
  shaperType: 'ZV' | 'ZVD' = 'ZVD'
): InputShaperResult {
  const safeFreq = Math.max(0.5, naturalFreqHz);
  const safeZeta = Math.min(0.95, Math.max(0, dampingRatio));
  const sqrtZeta = Math.sqrt(Math.max(0.01, 1 - safeZeta * safeZeta));
  const omegaD = 2 * Math.PI * safeFreq * sqrtZeta;
  const deltaTSec = Math.PI / omegaD;
  const K = Math.exp((-safeZeta * Math.PI) / sqrtZeta);

  let impulseAmplitudes: number[];
  let impulseTimesSec: number[];

  if (shaperType === 'ZV') {
    const A1 = 1 / (1 + K);
    const A2 = K / (1 + K);
    impulseAmplitudes = [parseFloat(A1.toFixed(4)), parseFloat(A2.toFixed(4))];
    impulseTimesSec = [0, parseFloat(deltaTSec.toFixed(4))];
  } else {
    const den = Math.pow(1 + K, 2);
    const A1 = 1 / den;
    const A2 = (2 * K) / den;
    const A3 = (K * K) / den;
    impulseAmplitudes = [parseFloat(A1.toFixed(4)), parseFloat(A2.toFixed(4)), parseFloat(A3.toFixed(4))];
    impulseTimesSec = [0, parseFloat(deltaTSec.toFixed(4)), parseFloat((2 * deltaTSec).toFixed(4))];
  }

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

  // Discrete convolution supporting arbitrary/non-uniform timestamps
  const shapedPoints: Array<{ t: number; pos: number; vel: number; acc: number }> = [];
  const tStart = rawPoints[0].t;
  const tEnd = rawPoints[rawPoints.length - 1].t;
  const rawSpan = Math.max(0.01, tEnd - tStart);
  const dtRaw = rawPoints.length > 1 ? (rawPoints[1].t - rawPoints[0].t) : 0.01;
  const dt = Math.max(0.001, Math.min(0.02, dtRaw > 0 ? dtRaw : rawSpan / Math.max(10, rawPoints.length)));
  const totalExtraTime = impulseTimesSec[impulseTimesSec.length - 1];
  const totalShapedDuration = tEnd + totalExtraTime;
  const numSteps = Math.max(1, Math.min(20000, Math.ceil((totalShapedDuration - tStart) / dt)));

  const getInterpolated = (tTarget: number) => {
    if (tTarget <= tStart) return rawPoints[0];
    if (tTarget >= tEnd) return rawPoints[rawPoints.length - 1];
    // Binary search for segment containing tTarget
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
    const t = tStart + i * dt;
    let sPos = 0, sVel = 0, sAcc = 0;

    for (let k = 0; k < impulseAmplitudes.length; k++) {
      const Ai = impulseAmplitudes[k];
      const ti = impulseTimesSec[k];
      // Evaluate clamped initial state for t - ti < tStart so non-zero initial pos has no step jump
      const pt = getInterpolated(t - ti);
      sPos += Ai * pt.pos;
      sVel += Ai * pt.vel;
      sAcc += Ai * pt.acc;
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
  for (const r of freqErrors) {
    const wTest = 2 * Math.PI * safeFreq * r * sqrtZeta;
    const sigmaTest = safeZeta * 2 * Math.PI * safeFreq * r;
    const tLast = impulseTimesSec[impulseTimesSec.length - 1];
    let cSum = 0, sSum = 0;
    for (let k = 0; k < impulseAmplitudes.length; k++) {
      const decay = Math.exp(-sigmaTest * (tLast - impulseTimesSec[k]));
      cSum += impulseAmplitudes[k] * decay * Math.cos(wTest * impulseTimesSec[k]);
      sSum += impulseAmplitudes[k] * decay * Math.sin(wTest * impulseTimesSec[k]);
    }
    const vRes = Math.sqrt(cSum * cSum + sSum * sSum);
    maxResidual = Math.max(maxResidual, vRes);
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
