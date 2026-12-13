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

  const numSamples = 120;
  const dt = cycleTimeSec / numSamples;
  const timeGridSec: number[] = [];
  for (let i = 0; i < numSamples; i++) {
    timeGridSec.push(parseFloat((i * dt).toFixed(3)));
  }

  // Interpolate single axis power at time t modulo cycle
  const getAxisPower = (profile: AxisPowerProfile, tSec: number, shiftSec: number = 0) => {
    const tMod = ((tSec - shiftSec) % cycleTimeSec + cycleTimeSec) % cycleTimeSec;
    if (profile.timeSec.length === 0) return 0;

    // Linear search or binary search
    const idx = Math.floor((tMod / cycleTimeSec) * profile.powerKw.length);
    const safeIdx = Math.min(Math.max(0, idx), profile.powerKw.length - 1);
    return profile.powerKw[safeIdx];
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
  const bestShiftsSec: number[] = profiles.map(() => 0);

  if (profiles.length > 1) {
    // Phase search steps (e.g. 24 candidate angles 0..360 deg)
    const numSteps = 24;
    for (let axisIdx = 1; axisIdx < profiles.length; axisIdx++) {
      let lowestPeak = Infinity;
      let optimalShift = 0;

      for (let s = 0; s < numSteps; s++) {
        const candidateShift = (s / numSteps) * cycleTimeSec;
        bestShiftsSec[axisIdx] = candidateShift;

        // Calculate candidate peak
        let maxPeak = -Infinity;
        for (let i = 0; i < numSamples; i++) {
          const t = timeGridSec[i];
          let pSum = 0;
          for (let k = 0; k <= axisIdx; k++) {
            pSum += getAxisPower(profiles[k], t, bestShiftsSec[k]);
          }
          if (pSum > maxPeak) maxPeak = pSum;
        }

        if (maxPeak < lowestPeak) {
          lowestPeak = maxPeak;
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

  const cyclesPerYear = (operatingHoursPerYear * 3600) / cycleTimeSec;
  const unalignedRegenDissipatedKwhPerYear = Math.round((unalignedRegenJoules * cyclesPerYear) / 3.6e6);
  const alignedRegenDissipatedKwhPerYear = Math.round((alignedRegenJoules * cyclesPerYear) / 3.6e6);
  const energySavedKwhPerYear = Math.max(0, unalignedRegenDissipatedKwhPerYear - alignedRegenDissipatedKwhPerYear);
  const co2SavedKgPerYear = Math.round(energySavedKwhPerYear * 0.38);

  const optimizedPhases: OptimizedPhaseResult[] = profiles.map((p, idx) => {
    const shiftSec = bestShiftsSec[idx];
    const shiftDeg = Math.round((shiftSec / cycleTimeSec) * 360);
    return {
      axisId: p.axisId,
      axisName: p.axisName,
      optimalPhaseShiftSec: parseFloat(shiftSec.toFixed(3)),
      optimalPhaseShiftDeg: shiftDeg
    };
  });

  return {
    cycleTimeSec,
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
