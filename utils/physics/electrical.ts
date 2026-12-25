/**
 * Resolves the effective DC bus voltage for an axis using drive spec, axis overrides,
 * parent Power Group parameters, and mains AC supply voltage fallback (V_ac * 1.35).
 */
export function resolveAxisBusVoltage(
  axisParams?: Record<string, unknown>,
  groupParams?: Record<string, unknown>
): number {
  const candidates = [
    axisParams?.driveNominalBusVoltage,
    axisParams?.nominalBusVoltage,
    axisParams?.busVoltage,
    groupParams?.nominalBusVoltage,
    groupParams?.busVoltage
  ];
  for (const c of candidates) {
    const v = Number(c);
    if (Number.isFinite(v) && v >= 48) return v;
  }
  const ac = Number(axisParams?.driveSupplyVoltage || axisParams?.supplyVoltage || groupParams?.supplyVoltage);
  if (Number.isFinite(ac) && ac >= 48) return Math.round(ac * 1.35);
  return 540;
}

/**
 * Regenerative braking energy and Braking Resistor sizing for a motion profile.
 */
export function calculateRegenEnergyAndResistor(
  torquesNm: number[],
  speedsRpm: number[],
  dtSec: number,
  cycleTimeSec: number = 10,
  busVoltageV: number = 560,
  regenEfficiency: number = 0.85,
  installedBusCapacitanceUf: number = 0
): {
  totalRegenEnergyJoules: number;
  peakRegenPowerWatts: number;
  continuousRegenPowerWatts: number;
  recommendedResistorOhm: number;
  recommendedResistorPowerW: number;
  peakPulseEnergyJoules: number;
  resistorPulseCapacityJoules: number;
  pulseThermalUtilizationPercent: number;
  isPulseThermalSafe: boolean;
} {
  const safeDt = Math.max(1e-6, dtSec || 0);
  const nLen = Math.min(torquesNm.length, speedsRpm.length);
  const eff = Math.max(0.1, Math.min(1.0, regenEfficiency));

  // Braking chopper turns on typically at 1.25x nominal bus voltage (safe headroom above +10% high-line 400 VAC)
  const chopperVoltage = busVoltageV * 1.25;
  const busCapStorageJ = Math.max(
    0,
    0.5 * (Math.max(0, installedBusCapacitanceUf) * 1e-6) * Math.max(0, chopperVoltage * chopperVoltage - busVoltageV * busVoltageV)
  );

  let totalRegenJoules = 0;
  let peakRegenWatts = 0;
  let currentPulseJ = 0;
  let peakPulseEnergyJoules = 0;

  // Evaluate across 2 consecutive cycles so braking pulses straddling the cycle boundary stay intact
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < nLen; i++) {
      const t = torquesNm[i];
      const n = speedsRpm[i];
      const omega = (n * 2 * Math.PI) / 60;
      const mechPower = t * omega;

      if (mechPower < 0) {
        const regenWatts = Math.abs(mechPower) * eff;
        const stepJ = regenWatts * safeDt;
        if (pass === 0) {
          totalRegenJoules += stepJ;
          if (regenWatts > peakRegenWatts) peakRegenWatts = regenWatts;
        }
        currentPulseJ += stepJ;
        const surplusPulseJ = Math.max(0, currentPulseJ - busCapStorageJ);
        if (surplusPulseJ > peakPulseEnergyJoules) {
          peakPulseEnergyJoules = surplusPulseJ;
        }
      } else {
        currentPulseJ = 0;
      }
    }
  }

  const effectiveCycle = Math.max(cycleTimeSec, nLen * safeDt, 0.1);
  const continuousRegenWatts = totalRegenJoules / effectiveCycle;

  const recommendedOhm = peakRegenWatts > 10
    ? Math.max(1, Math.round((chopperVoltage * chopperVoltage) / (peakRegenWatts * 1.2)))
    : 50;
  const recommendedResistorPowerW = peakRegenWatts > 10
    ? Math.max(200, Math.ceil((continuousRegenWatts * 1.25) / 50) * 50)
    : 200;
  const resistorPulseCapacityJoules = recommendedResistorPowerW * 10;
  const pulseThermalUtilizationPercent = parseFloat(
    ((peakPulseEnergyJoules / Math.max(1, resistorPulseCapacityJoules)) * 100).toFixed(1)
  );
  const isPulseThermalSafe = peakPulseEnergyJoules <= resistorPulseCapacityJoules;

  return {
    totalRegenEnergyJoules: parseFloat(totalRegenJoules.toFixed(1)),
    peakRegenPowerWatts: parseFloat(peakRegenWatts.toFixed(1)),
    continuousRegenPowerWatts: parseFloat(continuousRegenWatts.toFixed(1)),
    recommendedResistorOhm: recommendedOhm,
    recommendedResistorPowerW,
    peakPulseEnergyJoules: parseFloat(peakPulseEnergyJoules.toFixed(1)),
    resistorPulseCapacityJoules: parseFloat(resistorPulseCapacityJoules.toFixed(1)),
    pulseThermalUtilizationPercent,
    isPulseThermalSafe
  };
}

export interface CableSizingResult {
  cableLengthM: number;
  ratedCurrentA: number;
  recommendedSectionMm2: number;
  conductorResistanceOhm: number;
  voltageDropV: number;
  voltageDropPercent: number;
  peakVoltageDropPercent: number;
  capacitiveLeakageCurrentA: number;
  copperHeatLossWatts: number;
  isCompliant: boolean;
  statusText: string;
}

/**
 * Calculates industrial motor power cable sizing, AC resistance, inductive reactance,
 * voltage drop (IEC 60204-1 / IEC 60364-5-52), and 3-phase PWM common-mode capacitive earth leakage.
 */
export function calculateMotorCableSizing(
  ratedCurrentA: number = 8.5,
  peakCurrentA: number = 22.0,
  cableLengthM: number = 15.0,
  supplyVoltageV: number = 400.0,
  pwmFrequencyKhz: number = 8.0,
  ambientTempC: number = 40.0,
  cableType: 'PVC' | 'PUR_FLEX' = 'PUR_FLEX'
): CableSizingResult {
  const standardSections = [1.5, 2.5, 4.0, 6.0, 10.0, 16.0, 25.0, 35.0];
  const baseAmpacities = [17.5, 24.0, 32.0, 41.0, 57.0, 76.0, 101.0, 125.0];

  const safeVoltage = Math.max(50, supplyVoltageV || 400);
  const safeCurrent = Math.max(0, ratedCurrentA);
  const safePeak = Math.max(safeCurrent, peakCurrentA || safeCurrent);
  const safeLength = Math.max(0.5, cableLengthM);
  const isAmbientOverLimit = ambientTempC >= 70;

  // Thermal derating factor without unsafe 0.3 floor
  const tempDerating = isAmbientOverLimit
    ? 0
    : ambientTempC > 30
      ? Math.sqrt((70 - ambientTempC) / (70 - 30))
      : 1.0;
  const flexDerating = cableType === 'PUR_FLEX' ? 0.85 : 0.95;
  const netDerating = isAmbientOverLimit ? 0 : tempDerating * flexDerating;

  let selectedIdx = standardSections.length - 1;
  let ampacitySatisfied = false;
  if (!isAmbientOverLimit) {
    for (let i = 0; i < standardSections.length; i++) {
      const deratedCapacity = baseAmpacities[i] * netDerating;
      if (deratedCapacity >= safeCurrent) {
        selectedIdx = i;
        ampacitySatisfied = true;
        break;
      }
    }
  }

  const cosPhi = 0.82;
  const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
  const copperResistivity = 0.0178; // ohm * mm² / m at 20°C
  const operatingTempC = Math.min(70, Math.max(20, ambientTempC + 20));
  const tempCorrection = 1 + 0.00393 * (operatingTempC - 20);

  let sectionMm2 = standardSections[selectedIdx];
  let rCable = 0;
  let deltaU = 0;
  let deltaUPercent = 0;
  let peakDropPercent = 0;

  for (let i = selectedIdx; i < standardSections.length; i++) {
    sectionMm2 = standardSections[i];
    // Single-conductor phase resistance
    rCable = (copperResistivity * tempCorrection * safeLength) / sectionMm2;
    const xCable = 0.08e-3 * safeLength;
    deltaU = Math.sqrt(3) * safeCurrent * (rCable * cosPhi + xCable * sinPhi);
    deltaUPercent = (deltaU / safeVoltage) * 100;
    const deltaUPeak = Math.sqrt(3) * safePeak * (rCable * cosPhi + xCable * sinPhi);
    peakDropPercent = (deltaUPeak / safeVoltage) * 100;

    if (deltaUPercent <= 3.0) {
      break;
    }
  }

  // 3-phase PWM common-mode earth leakage (3 conductors in parallel to shield)
  const cableCapacitancePerM = 150e-12;
  const totalCapacitance = cableCapacitancePerM * safeLength;
  const capCurrent = 3 * 2 * Math.PI * (pwmFrequencyKhz * 1000) * totalCapacitance * (safeVoltage / Math.sqrt(3));

  // Conductor copper losses (3 phases): P_cu = 3 * I² * R_phase
  const copperHeatLossWatts = 3 * Math.pow(safeCurrent, 2) * rCable;

  const isCompliant = !isAmbientOverLimit && ampacitySatisfied && deltaUPercent <= 3.0;
  let statusText = `Conductor ${sectionMm2} mm² compliant (ΔU = ${deltaUPercent.toFixed(2)}% ≤ 3.0%).`;
  if (isAmbientOverLimit) {
    statusText = `THERMAL VIOLATION: Ambient temperature (${ambientTempC}°C) exceeds 70°C PVC/PUR cable jacket limit.`;
  } else if (!ampacitySatisfied) {
    statusText = `AMPACITY OVERLOAD: ${safeCurrent.toFixed(1)} A exceeds max 35 mm² derated capacity (${(baseAmpacities[baseAmpacities.length - 1] * netDerating).toFixed(1)} A). Use parallel cables or >35 mm².`;
  } else if (deltaUPercent > 3.0) {
    statusText = `Attention: Voltage drop (${deltaUPercent.toFixed(2)}%) exceeds 3.0% threshold. Larger conductor recommended.`;
  } else if (peakDropPercent > 8.0) {
    statusText = `Conductor ${sectionMm2} mm² RMS compliant (ΔU = ${deltaUPercent.toFixed(2)}%), but peak transient drop is ${peakDropPercent.toFixed(1)}% (>8%).`;
  }

  return {
    cableLengthM: safeLength,
    ratedCurrentA: safeCurrent,
    recommendedSectionMm2: sectionMm2,
    conductorResistanceOhm: parseFloat(rCable.toFixed(3)),
    voltageDropV: parseFloat(deltaU.toFixed(2)),
    voltageDropPercent: parseFloat(deltaUPercent.toFixed(2)),
    peakVoltageDropPercent: parseFloat(peakDropPercent.toFixed(2)),
    capacitiveLeakageCurrentA: parseFloat(capCurrent.toFixed(2)),
    copperHeatLossWatts: parseFloat(copperHeatLossWatts.toFixed(1)),
    isCompliant,
    statusText
  };
}

export interface SharedDcBusResult {
  totalMotoringEnergyKj: number;
  totalBrakingEnergyKj: number;
  sharedReusedEnergyKj: number;
  directExchangePercent: number;
  peakMotoringPowerKw: number;
  peakRegenerativePowerKw: number;
  requiredCapacitorModuleUf: number;
  peakPulseEnergyJoules: number;
  continuousBrakingPowerW: number;
  resistorPulseCapacityJoules: number;
  pulseThermalUtilizationPercent: number;
  isPulseThermalSafe: boolean;
  annualEnergySavedKwh: number;
  annualCostSavedEur: number;
  annualCo2AvoidedKg: number;
  timeSeries: Array<{
    timeSec: number;
    motoringPowerKw: number;
    regenerativePowerKw: number;
    netBusPowerKw: number;
  }>;
  summaryMessage: string;
}

/**
 * Computes multi-axis aggregate DC bus power balance over 2 cyclic passes so
 * boundary-straddling braking pulses are captured accurately.
 */
export function calculateSharedDcBusEnergy(
  axisPowerCurves: Array<{
    axisName: string;
    timePoints: number[];
    powerWatts: number[];
    phaseOffsetSec?: number;
  }>,
  cycleTimeSec: number = 5.0,
  nominalBusVoltageV: number = 540.0,
  chopperBrakingVoltageV: number = 680.0,
  operatingHoursPerYear: number = 4000.0,
  electricityCostPerKwh: number = 0.22,
  installedBusCapacitanceUf: number = 0
): SharedDcBusResult {
  const safeCycle = Math.max(0.1, cycleTimeSec);
  const dt = Math.min(0.05, safeCycle / 40);
  const steps = Math.max(10, Math.round(safeCycle / dt));
  const actualDt = safeCycle / steps;

  const sampleAxisPowerAtTime = (
    axis: { timePoints: number[]; powerWatts: number[]; phaseOffsetSec?: number },
    t: number
  ): number => {
    const pw = axis.powerWatts;
    if (!pw || pw.length === 0) return 0;
    const tp = axis.timePoints;
    const shift = Number.isFinite(axis.phaseOffsetSec) ? (axis.phaseOffsetSec as number) : 0;
    const tMod = (((t - shift) % safeCycle) + safeCycle) % safeCycle;
    if (!tp || tp.length !== pw.length || tp.length < 2) {
      const idx = Math.min(Math.floor((tMod / safeCycle) * pw.length), pw.length - 1);
      return pw[Math.max(0, idx)] || 0;
    }
    const axisSpan = tp[tp.length - 1] - tp[0];
    if (axisSpan <= 0) return pw[0] || 0;
    if (tMod > axisSpan + actualDt * 0.5) return 0;
    if (tMod >= axisSpan) return pw[pw.length - 1] || 0;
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

  const invalidChopperWindow = chopperBrakingVoltageV <= nominalBusVoltageV;
  const deltaV2 = Math.max(0, chopperBrakingVoltageV * chopperBrakingVoltageV - nominalBusVoltageV * nominalBusVoltageV);
  const busCapStorageJ = 0.5 * (Math.max(0, installedBusCapacitanceUf) * 1e-6) * deltaV2;

  const timeSeries: Array<{
    timeSec: number;
    motoringPowerKw: number;
    regenerativePowerKw: number;
    netBusPowerKw: number;
  }> = [];

  let totalMotoringJoules = 0;
  let totalBrakingJoules = 0;
  let netEnergyJoules = 0;
  let peakMotoringW = 0;
  let peakBrakingW = 0;
  let idealCapAccumJ = 0;
  let maxIdealCapExcursionJ = 0;
  let realCapAccumJ = 0;
  let resistorPulseAccumJ = 0;
  let peakPulseEnergyJoules = 0;

  // Simulate 2 cycles: pass 0 warms cyclic capacitor state; pass 1 records steady-state cycle metrics
  for (let pass = 0; pass < 2; pass++) {
    for (let s = 0; s <= steps; s++) {
      const t = s * actualDt;
      let stepMotoringW = 0;
      let stepBrakingW = 0;

      for (const axis of axisPowerCurves) {
        const p = sampleAxisPowerAtTime(axis, t);
        if (p > 0) stepMotoringW += p;
        else stepBrakingW += Math.abs(p);
      }

      const netPowerW = stepMotoringW - stepBrakingW;

      if (s < steps) {
        if (netPowerW < 0) {
          const surplusJ = Math.abs(netPowerW) * actualDt;
          idealCapAccumJ += surplusJ;
          maxIdealCapExcursionJ = Math.max(maxIdealCapExcursionJ, pass === 1 ? idealCapAccumJ : 0);

          const roomJ = Math.max(0, busCapStorageJ - realCapAccumJ);
          const absorbedJ = Math.min(surplusJ, roomJ);
          const spilledJ = surplusJ - absorbedJ;
          realCapAccumJ += absorbedJ;
          if (spilledJ > 0) {
            resistorPulseAccumJ += spilledJ;
            if (pass === 1) peakPulseEnergyJoules = Math.max(peakPulseEnergyJoules, resistorPulseAccumJ);
          }
        } else {
          const drawJ = netPowerW * actualDt;
          idealCapAccumJ = Math.max(0, idealCapAccumJ - drawJ);
          realCapAccumJ = Math.max(0, realCapAccumJ - drawJ);
          resistorPulseAccumJ = 0;
        }

        if (pass === 1) {
          totalMotoringJoules += stepMotoringW * actualDt;
          totalBrakingJoules += stepBrakingW * actualDt;
          netEnergyJoules += Math.max(netPowerW, 0) * actualDt;
        }
      }

      if (pass === 1) {
        peakMotoringW = Math.max(peakMotoringW, stepMotoringW);
        peakBrakingW = Math.max(peakBrakingW, stepBrakingW);
        if (s % 2 === 0 || s === steps) {
          timeSeries.push({
            timeSec: parseFloat(t.toFixed(2)),
            motoringPowerKw: parseFloat((stepMotoringW / 1000).toFixed(2)),
            regenerativePowerKw: parseFloat((stepBrakingW / 1000).toFixed(2)),
            netBusPowerKw: parseFloat((netPowerW / 1000).toFixed(2))
          });
        }
      }
    }
  }

  const sharedReusedJoules = Math.max(0, totalMotoringJoules - netEnergyJoules);
  const directExchangePercent = totalBrakingJoules > 0
    ? parseFloat(Math.min((sharedReusedJoules / totalBrakingJoules) * 100, 100).toFixed(1))
    : 0;

  let requiredCapacitanceUf: number;
  if (invalidChopperWindow) {
    requiredCapacitanceUf = maxIdealCapExcursionJ > 0 ? Infinity : 0;
  } else {
    const totalNeededFarads = (2 * maxIdealCapExcursionJ) / deltaV2;
    const externalNeededUf = Math.max(0, totalNeededFarads * 1e6 - Math.max(0, installedBusCapacitanceUf));
    requiredCapacitanceUf = parseFloat(externalNeededUf.toFixed(0));
  }

  const surplusBrakingJoules = Math.max(0, totalBrakingJoules - sharedReusedJoules);
  const continuousBrakingPowerW = Math.round(surplusBrakingJoules / safeCycle);
  const resistorNominalW = surplusBrakingJoules > 1
    ? Math.max(250, Math.ceil((continuousBrakingPowerW * 1.25) / 50) * 50)
    : 250;
  const resistorPulseCapacityJoules = resistorNominalW * 10;
  const pulseThermalUtilizationPercent = parseFloat(
    ((peakPulseEnergyJoules / Math.max(1, resistorPulseCapacityJoules)) * 100).toFixed(1)
  );
  const isPulseThermalSafe = !invalidChopperWindow && peakPulseEnergyJoules <= resistorPulseCapacityJoules;

  const cyclesPerHour = 3600 / safeCycle;
  const annualEnergySavedKwh = parseFloat(((sharedReusedJoules * cyclesPerHour * Math.max(0, operatingHoursPerYear)) / 3.6e6).toFixed(1));
  const annualCostSavedEur = parseFloat((annualEnergySavedKwh * Math.max(0, electricityCostPerKwh)).toFixed(2));
  const annualCo2AvoidedKg = parseFloat((annualEnergySavedKwh * 0.38).toFixed(1));

  const summaryMessage = invalidChopperWindow
    ? 'Invalid DC bus voltage window: Chopper threshold must exceed nominal DC bus voltage.'
    : directExchangePercent > 0
      ? `Shared DC Bus allows ${directExchangePercent}% of regeneration energy to be directly reused by motoring axes, saving ${annualEnergySavedKwh.toLocaleString()} kWh/year.`
      : 'No temporal overlap between motoring and regenerating axes. External capacitor module or brake resistor recommended.';

  return {
    totalMotoringEnergyKj: parseFloat((totalMotoringJoules / 1000).toFixed(1)),
    totalBrakingEnergyKj: parseFloat((totalBrakingJoules / 1000).toFixed(1)),
    sharedReusedEnergyKj: parseFloat((sharedReusedJoules / 1000).toFixed(1)),
    directExchangePercent,
    peakMotoringPowerKw: parseFloat((peakMotoringW / 1000).toFixed(2)),
    peakRegenerativePowerKw: parseFloat((peakBrakingW / 1000).toFixed(2)),
    requiredCapacitorModuleUf: requiredCapacitanceUf,
    peakPulseEnergyJoules: parseFloat(peakPulseEnergyJoules.toFixed(1)),
    continuousBrakingPowerW,
    resistorPulseCapacityJoules,
    pulseThermalUtilizationPercent,
    isPulseThermalSafe,
    annualEnergySavedKwh,
    annualCostSavedEur,
    annualCo2AvoidedKg,
    timeSeries,
    summaryMessage
  };
}

export interface PwmAndCableEffectsResult {
  pwmFrequencyKhz: number;
  pwmDeratingFactor: number;
  effectiveContinuousCurrentA: number;
  cableResistanceOhm: number; // Single-conductor phase resistance (R_phase)
  voltageDropV: number;
  voltageDropPercent: number;
  reflectionPeakVoltageV: number;
  filterRecommendation: string;
  isVoltageDropAcceptable: boolean;
  isPeakVoltageSafe: boolean;
}

/**
 * Computes PWM inverter derating and motor cable voltage drop/reflection.
 * Standardizes cableResistanceOhm as SINGLE-CONDUCTOR phase resistance (R_phase)
 * so callers (e.g. calculateVoltageSpeedEnvelope) compute R_ph-ph = R_motor + 2 * R_phase.
 */
export function calculatePwmAndCableEffects(
  ratedDriveCurrentA: number = 10.0,
  pwmFrequencyKhz: number = 8.0,
  cableLengthM: number = 25.0,
  cableCrossSectionMm2: number = 2.5,
  nominalBusVoltageV: number = 540.0,
  actualLoadCurrentA?: number,
  ambientTempC: number = 40.0
): PwmAndCableEffectsResult {
  let pwmDeratingFactor = 1.0;
  if (pwmFrequencyKhz > 4) {
    if (pwmFrequencyKhz <= 8) {
      pwmDeratingFactor = 1.0 - 0.0375 * (pwmFrequencyKhz - 4);
    } else if (pwmFrequencyKhz <= 12) {
      pwmDeratingFactor = 0.85 - 0.0325 * (pwmFrequencyKhz - 8);
    } else {
      pwmDeratingFactor = Math.max(0.45, 0.72 - 0.03 * (pwmFrequencyKhz - 12));
    }
  }
  const effectiveContinuousCurrentA = parseFloat((Math.max(0, ratedDriveCurrentA) * pwmDeratingFactor).toFixed(2));

  // Single-conductor phase resistance with temperature correction (20°C base + 20°C rise)
  const copperResistivity = 0.0178;
  const operatingTempC = Math.min(70, Math.max(20, ambientTempC + 20));
  const tempCorrection = 1 + 0.00393 * (operatingTempC - 20);
  const safeLength = Math.max(0.5, cableLengthM);
  const safeSection = Math.max(0.5, cableCrossSectionMm2);
  const cableResistanceOhm = parseFloat(((safeLength * copperResistivity * tempCorrection) / safeSection).toFixed(3));

  // Voltage drop using actual load current when available (raising PWM must not lower reported drop)
  const dropCurrentA = Math.max(0, actualLoadCurrentA !== undefined ? actualLoadCurrentA : effectiveContinuousCurrentA);
  const cosPhi = 0.85;
  const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
  const xPhase = 0.08e-3 * safeLength;
  const lineVoltageV = Math.max(100, nominalBusVoltageV / 1.35);
  const voltageDropV = parseFloat((Math.sqrt(3) * dropCurrentA * (cableResistanceOhm * cosPhi + xPhase * sinPhi)).toFixed(2));
  const voltageDropPercent = parseFloat(((voltageDropV / lineVoltageV) * 100).toFixed(2));
  const isVoltageDropAcceptable = voltageDropPercent <= 3.0;

  const reflectionFactor = safeLength <= 5 ? 1.15 : safeLength <= 15 ? 1.45 : safeLength <= 30 ? 1.80 : 1.95;
  const reflectionPeakVoltageV = parseFloat((nominalBusVoltageV * reflectionFactor).toFixed(0));
  const isPeakVoltageSafe = reflectionPeakVoltageV <= 1100;

  let filterRecommendation = 'Standard: Direct connection (no filter required).';
  if (safeLength > 50) {
    filterRecommendation = 'Mandatory: Sinusoidal output filter (sine filter) to prevent motor insulation breakdown and eliminate capacitive earth leakage currents.';
  } else if (safeLength > 25 || reflectionPeakVoltageV > 1000) {
    filterRecommendation = 'Recommended: dU/dt filter or motor reactor (choke) to suppress edge steepness below 500 V/µs.';
  }

  return {
    pwmFrequencyKhz,
    pwmDeratingFactor: parseFloat(pwmDeratingFactor.toFixed(3)),
    effectiveContinuousCurrentA,
    cableResistanceOhm,
    voltageDropV,
    voltageDropPercent,
    reflectionPeakVoltageV,
    filterRecommendation,
    isVoltageDropAcceptable,
    isPeakVoltageSafe
  };
}

export interface VoltageSpeedEnvelopePoint {
  speedRpm: number;
  maxTorqueNm: number;
  requiredLineVoltageV: number;
}

export interface VoltageSpeedEnvelopeResult {
  cornerSpeedRpm: number;
  availableLineVoltageV: number;
  curve: VoltageSpeedEnvelopePoint[];
  maxTorqueAtPeakSpeedNm: number;
  isVoltageCompliant: boolean;
  voltageMarginPercent: number;
}

/**
 * Computes exact SPMSM (I_d = 0) voltage-limited torque-speed envelope by solving
 * (E + sqrt(3) * R * I)^2 + (sqrt(3) * X * I)^2 = V_avail^2 directly.
 */
export function calculateVoltageSpeedEnvelope(
  motor: {
    ratedSpeed: number;
    peakSpeed: number;
    ratedTorque: number;
    peakTorque: number;
    ratedCurrent: number;
    torqueConstant?: number;
    voltageConstant?: number;
    windingResistance?: number;
    windingInductance?: number;
    polePairs?: number;
  },
  busVoltageV: number = 540,
  reqPeakSpeedRpm: number = 0,
  reqPeakTorqueNm: number = 0,
  cableResistanceOhm: number = 0, // Single-conductor phase resistance R_phase
  lowLineFactor: number = 0.9
): VoltageSpeedEnvelopeResult {
  const availableLineVoltageV = Math.max(50, (busVoltageV * lowLineFactor * 0.95) / Math.SQRT2);
  const kt = Math.max(0.1, motor.torqueConstant || motor.ratedTorque / Math.max(0.5, motor.ratedCurrent));
  const kePerKrpm = Math.max(5, motor.voltageConstant || kt * 60.4);
  // Standardize: total R_ph-ph = R_motor_ph-ph + 2 * R_cable_phase
  const rPhPh = Math.max(0.05, motor.windingResistance || 1.2) + 2 * Math.max(0, cableResistanceOhm);
  const rPhase = rPhPh / 2;
  const lPhaseH = (Math.max(0.5, motor.windingInductance || 8.0) / 2) * 1e-3;
  const polePairs = Math.max(1, motor.polePairs || 4);
  const iPeakMotor = motor.peakTorque / kt;

  const maxSpeed = Math.max(motor.peakSpeed, reqPeakSpeedRpm, 1000);
  const numSteps = 64;
  const curve: VoltageSpeedEnvelopePoint[] = [];

  const maxTorqueAtSpeed = (spdRpm: number): { maxT: number; reqV: number } => {
    const safeSpd = Math.abs(spdRpm);
    const eBackEmf = kePerKrpm * (safeSpd / 1000);
    const omegaElec = ((safeSpd * 2 * Math.PI) / 60) * polePairs;
    const xPhase = omegaElec * lPhaseH;

    const reqVAtPeak = Math.sqrt(
      Math.pow(eBackEmf + Math.sqrt(3) * iPeakMotor * rPhase, 2) +
      Math.pow(Math.sqrt(3) * iPeakMotor * xPhase, 2)
    );

    if (reqVAtPeak <= availableLineVoltageV) {
      return { maxT: motor.peakTorque, reqV: reqVAtPeak };
    }
    if (eBackEmf >= availableLineVoltageV) {
      return { maxT: 0, reqV: reqVAtPeak };
    }

    const zSq = rPhase * rPhase + xPhase * xPhase;
    const disc = zSq * availableLineVoltageV * availableLineVoltageV - eBackEmf * eBackEmf * xPhase * xPhase;
    if (disc <= 0 || zSq <= 1e-12) {
      return { maxT: 0, reqV: reqVAtPeak };
    }

    const iMaxAvail = Math.min(
      iPeakMotor,
      Math.max(0, (-eBackEmf * rPhase + Math.sqrt(disc)) / (Math.sqrt(3) * zSq))
    );
    const maxT = Math.max(0, Math.min(motor.peakTorque, iMaxAvail * kt));
    return { maxT, reqV: reqVAtPeak };
  };

  let prevSpd = 0;
  let cornerSpeedRpm = motor.peakSpeed;
  let foundCorner = false;

  for (let i = 0; i <= numSteps; i++) {
    const spd = (maxSpeed / numSteps) * i;
    const { maxT, reqV } = maxTorqueAtSpeed(spd);
    if (!foundCorner && maxT < motor.peakTorque - 1e-4) {
      // Refine corner speed via bisection between prevSpd and spd
      let lo = prevSpd;
      let hi = spd;
      for (let b = 0; b < 16; b++) {
        const mid = 0.5 * (lo + hi);
        if (maxTorqueAtSpeed(mid).maxT < motor.peakTorque - 1e-4) hi = mid;
        else lo = mid;
      }
      cornerSpeedRpm = 0.5 * (lo + hi);
      foundCorner = true;
    }
    prevSpd = spd;
    curve.push({
      speedRpm: Math.round(spd),
      maxTorqueNm: parseFloat(maxT.toFixed(2)),
      requiredLineVoltageV: Math.round(reqV)
    });
  }

  const atReqPeak = maxTorqueAtSpeed(reqPeakSpeedRpm);
  const absReqPeakTorque = Math.abs(reqPeakTorqueNm);
  const isVoltageCompliant = absReqPeakTorque <= atReqPeak.maxT + 1e-6;
  const voltageMarginPercent = atReqPeak.maxT > 0
    ? Math.round(((atReqPeak.maxT - absReqPeakTorque) / atReqPeak.maxT) * 100)
    : -100;

  return {
    cornerSpeedRpm: Math.round(cornerSpeedRpm),
    availableLineVoltageV: Math.round(availableLineVoltageV),
    curve,
    maxTorqueAtPeakSpeedNm: parseFloat(atReqPeak.maxT.toFixed(2)),
    isVoltageCompliant,
    voltageMarginPercent
  };
}

export interface DriveCurrentVerificationResult {
  rmsCurrentA: number;
  peakCurrentA: number;
  deratedContinuousCurrentA: number;
  driveMaxCurrentA: number;
  continuousUtilizationPercent: number;
  peakUtilizationPercent: number;
  isContinuousPass: boolean;
  isPeakPass: boolean;
}

/**
 * Verifies Servo Drive continuous and peak current limits against motor torque demand,
 * including PWM frequency, ambient temperature (no unsafe 0.6 floor), and IEC 61800-2 altitude derating.
 */
export function calculateDriveCurrentVerification(
  motor: { ratedTorque: number; ratedCurrent: number; torqueConstant?: number },
  drive: { ratedOutputCurrent?: number; maxCurrent: number; pwmFrequency?: number },
  rmsTorqueNm: number,
  peakTorqueNm: number,
  pwmFrequencyKhz?: number,
  ambientTempC: number = 40,
  altitudeM: number = 1000
): DriveCurrentVerificationResult {
  const kt = Math.max(0.1, motor.torqueConstant || motor.ratedTorque / Math.max(0.5, motor.ratedCurrent));
  const rmsCurrentA = Math.abs(rmsTorqueNm) / kt;
  const peakCurrentA = Math.abs(peakTorqueNm) / (kt * 0.95);

  const pwm = pwmFrequencyKhz ?? drive.pwmFrequency ?? 8;
  const pwmEff = calculatePwmAndCableEffects(drive.ratedOutputCurrent || drive.maxCurrent * 0.45, pwm).pwmDeratingFactor;
  // Standard inverter derating: 2.0%/°C above 40°C down to 0 at 65°C, plus 1.0%/100m above 1000m
  const tempFactor = ambientTempC >= 65
    ? 0
    : ambientTempC > 40
      ? Math.max(0, 1 - 0.02 * (ambientTempC - 40))
      : 1.0;
  const altitudeFactor = altitudeM > 1000
    ? Math.max(0, 1 - 0.01 * ((altitudeM - 1000) / 100))
    : 1.0;

  const nominalDriveCont = drive.ratedOutputCurrent || drive.maxCurrent * 0.45;
  const deratedContinuousCurrentA = nominalDriveCont * pwmEff * tempFactor * altitudeFactor;
  const driveMaxCurrentA = Math.max(0.5, drive.maxCurrent);

  const continuousUtilizationPercent = deratedContinuousCurrentA > 0
    ? (rmsCurrentA / deratedContinuousCurrentA) * 100
    : rmsCurrentA > 0 ? 999 : 0;
  const peakUtilizationPercent = (peakCurrentA / driveMaxCurrentA) * 100;

  return {
    rmsCurrentA: parseFloat(rmsCurrentA.toFixed(2)),
    peakCurrentA: parseFloat(peakCurrentA.toFixed(2)),
    deratedContinuousCurrentA: parseFloat(deratedContinuousCurrentA.toFixed(2)),
    driveMaxCurrentA: parseFloat(driveMaxCurrentA.toFixed(2)),
    continuousUtilizationPercent: parseFloat(continuousUtilizationPercent.toFixed(1)),
    peakUtilizationPercent: parseFloat(peakUtilizationPercent.toFixed(1)),
    isContinuousPass: rmsCurrentA <= deratedContinuousCurrentA,
    isPeakPass: peakCurrentA <= driveMaxCurrentA
  };
}
