/**
 * OPTIMUS-CAM® Multi-Axis DC Bus Kinematic Phase Optimizer
 * Uses 2-pass cyclic coordinate descent (72 steps = 5° resolution) directly
 * minimizing net peak infeed power while accounting for DC bus capacitance.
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

export function optimizeDcBusKinematicPhases(
  profiles: AxisPowerProfile[],
  cycleTimeSec: number = 6.0,
  operatingHoursPerYear: number = 4000,
  installedBusCapacitanceUf: number = 0,
  nominalBusVoltageV: number = 540,
  chopperVoltageV: number = 680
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

  // Binary-search interpolation with proper dwell when an axis cycle is shorter than safeCycle
  const getAxisPower = (profile: AxisPowerProfile, tSec: number, shiftSec: number = 0): number => {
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
    const avgStep = span / (tp.length - 1);
    const isPeriodicFullCycle = span + avgStep * 1.5 >= safeCycle;

    if (tMod > span) {
      if (isPeriodicFullCycle) {
        const wrapSpan = Math.max(1e-6, safeCycle - span);
        const alpha = Math.min(1, (tMod - span) / wrapSpan);
        return pw[pw.length - 1] + alpha * (pw[0] - pw[pw.length - 1]);
      }
      return 0; // Dwell for shorter single-stroke axis
    }

    const tQuery = tp[0] + tMod;
    let lo = 0;
    let hi = tp.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (tp[mid] <= tQuery) lo = mid;
      else hi = mid;
    }
    const seg = tp[hi] - tp[lo];
    const alpha = seg > 1e-9 ? (tQuery - tp[lo]) / seg : 0;
    return pw[lo] + alpha * (pw[hi] - pw[lo]);
  };

  const evaluateShifts = (shiftsSec: number[]): { peakKw: number; curve: number[]; wastedRegenJ: number } => {
    const capStorageJ = Math.max(
      0,
      0.5 * (Math.max(0, installedBusCapacitanceUf) * 1e-6) * Math.max(0, chopperVoltageV * chopperVoltageV - nominalBusVoltageV * nominalBusVoltageV)
    );
    const curve: number[] = new Array(numSamples);
    let peakKw = -Infinity;
    for (let i = 0; i < numSamples; i++) {
      const t = timeGridSec[i];
      let netP = 0;
      for (let k = 0; k < profiles.length; k++) {
        netP += getAxisPower(profiles[k], t, shiftsSec[k]);
      }
      curve[i] = parseFloat(netP.toFixed(2));
      if (netP > peakKw) peakKw = netP;
    }

    let capJ = 0;
    let wastedRegenJ = 0;
    for (let i = 0; i < numSamples; i++) {
      const p = curve[i] * 1000;
      if (p < 0) {
        const surplusJ = Math.abs(p) * dt;
        const room = Math.max(0, capStorageJ - capJ);
        const absd = Math.min(surplusJ, room);
        capJ += absd;
        wastedRegenJ += surplusJ - absd;
      } else {
        capJ = Math.max(0, capJ - p * dt);
      }
    }
    return { peakKw: Math.max(0, peakKw), curve, wastedRegenJ };
  };

  const zeroShifts = profiles.map(() => 0);
  const baseline = evaluateShifts(zeroShifts);
  const bestShiftsSec = [...zeroShifts];

  // 2-pass cyclic coordinate descent (72 steps = 5° resolution) directly guarding against peak regression
  if (profiles.length > 1) {
    const numGridSteps = 72;
    for (let pass = 0; pass < 2; pass++) {
      for (let axisIdx = 1; axisIdx < profiles.length; axisIdx++) {
        const currentShift = bestShiftsSec[axisIdx];
        const currentEval = evaluateShifts(bestShiftsSec);
        let bestPeak = currentEval.peakKw;
        let bestRegen = currentEval.wastedRegenJ;
        let bestS = currentShift;

        for (let s = 0; s < numGridSteps; s++) {
          const cand = (s / numGridSteps) * safeCycle;
          bestShiftsSec[axisIdx] = cand;
          const ev = evaluateShifts(bestShiftsSec);
          if (
            ev.peakKw < bestPeak - 1e-4 ||
            (Math.abs(ev.peakKw - bestPeak) <= 1e-4 && ev.wastedRegenJ < bestRegen)
          ) {
            bestPeak = ev.peakKw;
            bestRegen = ev.wastedRegenJ;
            bestS = cand;
          }
        }
        bestShiftsSec[axisIdx] = bestS;
      }
    }
  }

  const aligned = evaluateShifts(bestShiftsSec);
  const unalignedPeakInfeedKw = baseline.peakKw;
  const alignedPeakInfeedKw = aligned.peakKw;

  const peakPowerReductionPercent = unalignedPeakInfeedKw > 1e-6
    ? parseFloat(Math.max(0, ((unalignedPeakInfeedKw - alignedPeakInfeedKw) / unalignedPeakInfeedKw) * 100).toFixed(1))
    : 0;

  const cyclesPerYear = (Math.max(0, operatingHoursPerYear) * 3600) / safeCycle;
  const unalignedRegenDissipatedKwhPerYear = Math.round((baseline.wastedRegenJ * cyclesPerYear) / 3.6e6);
  const alignedRegenDissipatedKwhPerYear = Math.round((aligned.wastedRegenJ * cyclesPerYear) / 3.6e6);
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
    unalignedTotalPowerKw: baseline.curve,
    alignedTotalPowerKw: aligned.curve
  };
}
