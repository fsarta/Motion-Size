/**
 * OPTIMUS-CAM® Multi-Axis DC Bus Kinematic Phase Optimizer
 * Evaluates bidirectional electrical power flows and optimizes angular/time phase shifts
 * between axes to maximize regenerative energy cancellation and minimize peak grid power.
 */

export interface AxisPowerProfile {
  axisId: string;
  axisName: string;
  timeSec: number[];
  powerKw: number[]; // Positive = motoring, Negative = regenerating
}

export interface OptimizedPhaseResult {
  axisId: string;
  axisName: string;
  optimalPhaseShiftSec: number;
  optimalPhaseShiftDeg: number;
}

export interface DcBusOptimizationSummary {
  cycleTimeSec: number;
  unalignedPeakInfeedKw: number;
  alignedPeakInfeedKw: number;
  peakPowerReductionPercent: number;
  unalignedRegenDissipatedKwhPerYear: number;
  alignedRegenDissipatedKwhPerYear: number;
  energySavedKwhPerYear: number;
  co2SavedKgPerYear: number;
  optimizedPhases: OptimizedPhaseResult[];
  timeGridSec: number[];
  unalignedTotalPowerKw: number[];
  alignedTotalPowerKw: number[];
}

/**
 * Optimizes the phase offsets between axes to minimize peak net motoring power on the shared DC bus.
 */
export function optimizeDcBusKinematicPhases(
  profiles: AxisPowerProfile[],
  cycleTimeSec: number = 6.0,
  operatingHoursPerYear: number = 4000
): DcBusOptimizationSummary {
  if (profiles.length === 0) {
    return {
      cycleTimeSec,
      unalignedPeakInfeedKw: 0,
      alignedPeakInfeedKw: 0,
      peakPowerReductionPercent: 0,
      unalignedRegenDissipatedKwhPerYear: 0,
      alignedRegenDissipatedKwhPerYear: 0,
      energySavedKwhPerYear: 0,
      co2SavedKgPerYear: 0,
      optimizedPhases: [],
      timeGridSec: [],
      unalignedTotalPowerKw: [],
      alignedTotalPowerKw: []
    };
  }

  const safeCycle = Math.max(0.1, cycleTimeSec);
  const numSamples = 120;
  const dt = safeCycle / numSamples;
  const timeGridSec: number[] = [];
  for (let i = 0; i < numSamples; i++) {
    timeGridSec.push(parseFloat((i * dt).toFixed(3)));
  }

  // Interpolate single axis power at time t modulo cycle using actual timeSec timestamps
  const getAxisPower = (profile: AxisPowerProfile, tSec: number, shiftSec: number = 0) => {
    const pw = profile.powerKw;
    if (!pw || pw.length === 0) return 0;
    const tp = profile.timeSec;
    const tMod = ((tSec - shiftSec) % safeCycle + safeCycle) % safeCycle;
    if (!tp || tp.length !== pw.length || tp.length < 2) {
      const idx = Math.floor((tMod / safeCycle) * pw.length);
      return pw[Math.min(Math.max(0, idx), pw.length - 1)] || 0;
    }
    const span = tp[tp.length - 1] - tp[0];
    if (span <= 0) return pw[0] || 0;
    const tQuery = tp[0] + (tMod % span);
    for (let i = 0; i < tp.length - 1; i++) {
      if (tQuery >= tp[i] && tQuery <= tp[i + 1]) {
        const seg = tp[i + 1] - tp[i];
        const alpha = seg > 0 ? (tQuery - tp[i]) / seg : 0;
        return pw[i] + alpha * (pw[i + 1] - pw[i]);
      }
    }
    return pw[pw.length - 1] || 0;
  };

  // 1. Unaligned Baseline (shift = 0 for all axes)
  const unalignedTotalPowerKw: number[] = [];
  for (let i = 0; i < numSamples; i++) {
    const t = timeGridSec[i];
    let netP = 0;
    profiles.forEach(p => {
      netP += getAxisPower(p, t, 0);
    });
    unalignedTotalPowerKw.push(parseFloat(netP.toFixed(2)));
  }
  const unalignedPeakInfeedKw = Math.max(0.1, ...unalignedTotalPowerKw);

  // 2. Global Phase Optimization (Axis 1 fixed at 0, search best shifts for axes 2..n)
  // Objective: minimize peak infeed power while also penalizing wasted net regenerative energy
  const bestShiftsSec: number[] = profiles.map(() => 0);

  if (profiles.length > 1) {
    const numSteps = 24;
    for (let axisIdx = 1; axisIdx < profiles.length; axisIdx++) {
      let bestCost = Infinity;
      let optimalShift = 0;

      for (let s = 0; s < numSteps; s++) {
        const candidateShift = (s / numSteps) * safeCycle;
        bestShiftsSec[axisIdx] = candidateShift;

        let maxPeak = -Infinity;
        let wastedRegenKw = 0;
        for (let i = 0; i < numSamples; i++) {
          const t = timeGridSec[i];
          let pSum = 0;
          for (let k = 0; k <= axisIdx; k++) {
            pSum += getAxisPower(profiles[k], t, bestShiftsSec[k]);
          }
          if (pSum > maxPeak) maxPeak = pSum;
          if (pSum < 0) wastedRegenKw += -pSum;
        }
        const cost = maxPeak + 0.15 * (wastedRegenKw / numSamples);

        if (cost < bestCost) {
          bestCost = cost;
          optimalShift = candidateShift;
        }
      }
      bestShiftsSec[axisIdx] = optimalShift;
    }
  }

  // 3. Aligned Total Power Curve
  const alignedTotalPowerKw: number[] = [];
  for (let i = 0; i < numSamples; i++) {
    const t = timeGridSec[i];
    let netP = 0;
    profiles.forEach((p, idx) => {
      netP += getAxisPower(p, t, bestShiftsSec[idx]);
    });
    alignedTotalPowerKw.push(parseFloat(netP.toFixed(2)));
  }
  const alignedPeakInfeedKw = Math.max(0.1, ...alignedTotalPowerKw);

  const peakPowerReductionPercent = parseFloat(
    Math.max(0, ((unalignedPeakInfeedKw - alignedPeakInfeedKw) / unalignedPeakInfeedKw) * 100).toFixed(1)
  );

  // Energy calculations
  // Braking energy wasted: sum of negative powers in unaligned vs aligned
  const unalignedRegenJoules = unalignedTotalPowerKw.reduce((acc, p) => acc + Math.max(0, -p) * 1000 * dt, 0);
  const alignedRegenJoules = alignedTotalPowerKw.reduce((acc, p) => acc + Math.max(0, -p) * 1000 * dt, 0);

  const cyclesPerYear = (operatingHoursPerYear * 3600) / safeCycle;
  const unalignedRegenDissipatedKwhPerYear = Math.round((unalignedRegenJoules * cyclesPerYear) / 3.6e6);
  const alignedRegenDissipatedKwhPerYear = Math.round((alignedRegenJoules * cyclesPerYear) / 3.6e6);
  const energySavedKwhPerYear = Math.max(0, unalignedRegenDissipatedKwhPerYear - alignedRegenDissipatedKwhPerYear);
  const co2SavedKgPerYear = Math.round(energySavedKwhPerYear * 0.38);

  const optimizedPhases: OptimizedPhaseResult[] = profiles.map((p, idx) => {
    const shiftSec = bestShiftsSec[idx];
    const shiftDeg = Math.round((shiftSec / safeCycle) * 360);
    return {
      axisId: p.axisId,
      axisName: p.axisName,
      optimalPhaseShiftSec: parseFloat(shiftSec.toFixed(3)),
      optimalPhaseShiftDeg: shiftDeg
    };
  });

  return {
    cycleTimeSec: safeCycle,
    unalignedPeakInfeedKw: parseFloat(unalignedPeakInfeedKw.toFixed(2)),
    alignedPeakInfeedKw: parseFloat(alignedPeakInfeedKw.toFixed(2)),
    peakPowerReductionPercent,
    unalignedRegenDissipatedKwhPerYear,
    alignedRegenDissipatedKwhPerYear,
    energySavedKwhPerYear,
    co2SavedKgPerYear,
    optimizedPhases,
    timeGridSec,
    unalignedTotalPowerKw,
    alignedTotalPowerKw
  };
}
