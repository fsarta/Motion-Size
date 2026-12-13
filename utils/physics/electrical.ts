/**
 * Regenerative braking energy and Braking Resistor sizing for a motion profile.
 */
export function calculateRegenEnergyAndResistor(
  torquesNm: number[],
  speedsRpm: number[],
  dtSec: number,
  cycleTimeSec: number = 10,
  busVoltageV: number = 560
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
  let totalRegenJoules = 0;
  let peakRegenWatts = 0;
  let currentPulseJ = 0;
  let peakPulseEnergyJoules = 0;

  for (let i = 0; i < torquesNm.length; i++) {
    const t = torquesNm[i];
    const n = speedsRpm[i];
    const omega = (n * 2 * Math.PI) / 60;
    const power = t * omega; // Watts (mechanical)

    // Negative power means motor is regenerating (acting as generator)
    if (power < 0) {
      const regenWatts = Math.abs(power);
      const stepJ = regenWatts * dtSec;
      totalRegenJoules += stepJ;
      currentPulseJ += stepJ;
      if (currentPulseJ > peakPulseEnergyJoules) {
        peakPulseEnergyJoules = currentPulseJ;
      }
      if (regenWatts > peakRegenWatts) {
        peakRegenWatts = regenWatts;
      }
    } else {
      currentPulseJ = 0;
    }
  }

  const effectiveCycle = Math.max(cycleTimeSec, torquesNm.length * dtSec, 0.1);
  const continuousRegenWatts = totalRegenJoules / effectiveCycle;

  // Braking chopper turns on typically at 1.15x nominal bus voltage
  const chopperVoltage = busVoltageV * 1.15;
  const recommendedOhm = peakRegenWatts > 10 ? Math.max(10, Math.round((chopperVoltage * chopperVoltage) / (peakRegenWatts * 1.2))) : 50;
  // Standard industrial wirewound braking resistor sizing: ≥ 1.25x continuous power, min 200 W frame
  const recommendedResistorPowerW = peakRegenWatts > 10
    ? Math.max(200, Math.ceil((continuousRegenWatts * 1.25) / 50) * 50)
    : 200;
  // Short-time single-pulse overload energy rating (typically 10x continuous power for 1 s equivalent)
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
  capacitiveLeakageCurrentA: number;
  copperHeatLossWatts: number;
  isCompliant: boolean;
  statusText: string;
}

/**
 * Calculates industrial motor power cable sizing, AC resistance, inductive reactance,
 * voltage drop (IEC 60204-1 / IEC 60364-5-52), and high-frequency PWM capacitive leakage.
 */
export function calculateMotorCableSizing(
  ratedCurrentA: number = 8.5,
  _peakCurrentA: number = 22.0,
  cableLengthM: number = 15.0,
  supplyVoltageV: number = 400.0,
  pwmFrequencyKhz: number = 8.0,
  ambientTempC: number = 40.0,
  cableType: 'PVC' | 'PUR_FLEX' = 'PUR_FLEX'
): CableSizingResult {
  // Standard metric conductor cross-sections (mm²)
  const standardSections = [1.5, 2.5, 4.0, 6.0, 10.0, 16.0, 25.0, 35.0];
  // Base current carrying capacity in free air / cable track at 30°C (Amps)
  const baseAmpacities = [17.5, 24.0, 32.0, 41.0, 57.0, 76.0, 101.0, 125.0];

  const safeVoltage = Math.max(50, supplyVoltageV || 400);
  const safeCurrent = Math.max(0, ratedCurrentA);
  const safeLength = Math.max(0.5, cableLengthM);
  const isAmbientOverLimit = ambientTempC >= 70;

  // Thermal derating factor for ambient temperature (guard >= 70°C to prevent NaN)
  const tempDerating = isAmbientOverLimit
    ? 0
    : ambientTempC > 30
      ? Math.sqrt((70 - ambientTempC) / (70 - 30))
      : 1.0;
  // Cable carrier chain continuous flex derating
  const flexDerating = cableType === 'PUR_FLEX' ? 0.85 : 0.95;
  const netDerating = isAmbientOverLimit ? 0 : Math.max(tempDerating * flexDerating, 0.3);

  // Find minimum conductor section satisfying continuous thermal limit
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

  // Check voltage drop constraint (must be <= 3.0% under continuous rated current)
  const cosPhi = 0.82;
  const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
  const copperResistivity = 0.0178; // ohm * mm² / m at 20°C
  const operatingTempC = Math.min(70, Math.max(20, ambientTempC + 20));
  const tempCorrection = 1 + 0.00393 * (operatingTempC - 20);

  let sectionMm2 = standardSections[selectedIdx];
  let rCable = 0;
  let deltaU = 0;
  let deltaUPercent = 0;

  for (let i = selectedIdx; i < standardSections.length; i++) {
    sectionMm2 = standardSections[i];
    rCable = (copperResistivity * tempCorrection * safeLength) / sectionMm2;
    const xCable = 0.08e-3 * safeLength; // Reactance ~ 0.08 mOhm/m
    // Three-phase voltage drop: Delta U = sqrt(3) * I * (R*cosPhi + X*sinPhi)
    deltaU = Math.sqrt(3) * safeCurrent * (rCable * cosPhi + xCable * sinPhi);
    deltaUPercent = (deltaU / safeVoltage) * 100;

    if (deltaUPercent <= 3.0) {
      break;
    }
  }

  // Capacitive charging current from PWM switching: I_cap = 2 * pi * f_pwm * C_cable * U / sqrt(3)
  const cableCapacitancePerM = 150e-12; // ~150 pF/m for shielded 4-core servo cable
  const totalCapacitance = cableCapacitancePerM * safeLength;
  const capCurrent = 2 * Math.PI * (pwmFrequencyKhz * 1000) * totalCapacitance * (safeVoltage / Math.sqrt(3));

  // Conductor copper losses (3 phases): P_cu = 3 * I² * R
  const copperHeatLossWatts = 3 * Math.pow(safeCurrent, 2) * rCable;

  const isCompliant = !isAmbientOverLimit && ampacitySatisfied && deltaUPercent <= 3.0;
  let statusText = `Conductor ${sectionMm2} mm² compliant (ΔU = ${deltaUPercent.toFixed(2)}% ≤ 3.0%).`;
  if (isAmbientOverLimit) {
    statusText = `THERMAL VIOLATION: Ambient temperature (${ambientTempC}°C) exceeds 70°C PVC/PUR cable jacket limit.`;
  } else if (!ampacitySatisfied) {
    statusText = `AMPACITY OVERLOAD: ${safeCurrent.toFixed(1)} A exceeds max 35 mm² derated capacity (${(baseAmpacities[baseAmpacities.length - 1] * netDerating).toFixed(1)} A). Use parallel cables or >35 mm².`;
  } else if (deltaUPercent > 3.0) {
    statusText = `Attention: Voltage drop (${deltaUPercent.toFixed(2)}%) exceeds 3.0% threshold. Larger conductor recommended.`;
  }

  return {
    cableLengthM: safeLength,
    ratedCurrentA: safeCurrent,
    recommendedSectionMm2: sectionMm2,
    conductorResistanceOhm: parseFloat(rCable.toFixed(3)),
    voltageDropV: parseFloat(deltaU.toFixed(2)),
    voltageDropPercent: parseFloat(deltaUPercent.toFixed(2)),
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
 * Computes multi-axis aggregate DC bus power balance, energy shared directly between
 * motoring and regenerating axes, capacitor module sizing, and annual Green Motion savings.
 */
export function calculateSharedDcBusEnergy(
  axisPowerCurves: Array<{ axisName: string; timePoints: number[]; powerWatts: number[] }>,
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

  // Interpolate axis power at cycle time t using actual timePoints if available
  const sampleAxisPowerAtTime = (axis: { timePoints: number[]; powerWatts: number[] }, t: number): number => {
    const pw = axis.powerWatts;
    if (!pw || pw.length === 0) return 0;
    const tp = axis.timePoints;
    if (!tp || tp.length !== pw.length || tp.length < 2) {
      const idx = Math.min(Math.floor((t / safeCycle) * pw.length), pw.length - 1);
      return pw[Math.max(0, idx)] || 0;
    }
    const axisSpan = tp[tp.length - 1] - tp[0];
    if (axisSpan <= 0) return pw[0] || 0;
    const tQuery = tp[0] + (t % axisSpan);
    for (let i = 0; i < tp.length - 1; i++) {
      if (tQuery >= tp[i] && tQuery <= tp[i + 1]) {
        const span = tp[i + 1] - tp[i];
        const alpha = span > 0 ? (tQuery - tp[i]) / span : 0;
        return pw[i] + alpha * (pw[i + 1] - pw[i]);
      }
    }
    return pw[pw.length - 1] || 0;
  };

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
  // Track maximum continuous net braking energy excursion E_C(t) for accurate capacitor sizing
  let capEnergyAccumJ = 0;
  let maxCapExcursionJ = 0;

  for (let s = 0; s <= steps; s++) {
    const t = s * actualDt;
    let stepMotoringW = 0;
    let stepBrakingW = 0;

    for (const axis of axisPowerCurves) {
      const p = sampleAxisPowerAtTime(axis, t);
      if (p > 0) stepMotoringW += p;
      else stepBrakingW += Math.abs(p);
    }

    // Net power on DC bus (positive = net draw from grid, negative = surplus braking)
    const netPowerW = stepMotoringW - stepBrakingW;

    if (s < steps) {
      totalMotoringJoules += stepMotoringW * actualDt;
      totalBrakingJoules += stepBrakingW * actualDt;
      netEnergyJoules += Math.max(netPowerW, 0) * actualDt;

      // Integrate net surplus braking energy into DC bus capacitor bank
      if (netPowerW < 0) {
        capEnergyAccumJ += Math.abs(netPowerW) * actualDt;
        maxCapExcursionJ = Math.max(maxCapExcursionJ, capEnergyAccumJ);
      } else {
        capEnergyAccumJ = Math.max(0, capEnergyAccumJ - netPowerW * actualDt);
      }
    }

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

  // Energy directly exchanged between braking and motoring axes
  const independentConsumptionJoules = totalMotoringJoules;
  const sharedConsumptionJoules = netEnergyJoules;
  const sharedReusedJoules = Math.max(0, independentConsumptionJoules - sharedConsumptionJoules);
  const directExchangePercent = totalBrakingJoules > 0
    ? parseFloat(Math.min((sharedReusedJoules / totalBrakingJoules) * 100, 100).toFixed(1))
    : 0;

  // External capacitance needed to absorb max single continuous surplus excursion without chopper trip:
  // Delta E = 0.5 * C * (V_chopper² - V_bus²)
  const deltaV2 = Math.pow(chopperBrakingVoltageV, 2) - Math.pow(nominalBusVoltageV, 2);
  const busCapStorageJ = Math.max(
    0,
    0.5 * (Math.max(0, installedBusCapacitanceUf) * 1e-6) * Math.max(0, deltaV2)
  );
  const totalNeededFarads = deltaV2 > 0 ? (2 * maxCapExcursionJ) / deltaV2 : 0;
  const externalNeededUf = Math.max(0, totalNeededFarads * 1e6 - Math.max(0, installedBusCapacitanceUf));
  const requiredCapacitanceUf = parseFloat(externalNeededUf.toFixed(0));

  // Braking resistor single-pulse thermal overload check (surplus excursion above DC cap absorption)
  const peakPulseEnergyJoules = Math.max(0, maxCapExcursionJ - busCapStorageJ);
  const surplusBrakingJoules = Math.max(0, totalBrakingJoules - sharedReusedJoules);
  const continuousBrakingPowerW = Math.round(surplusBrakingJoules / safeCycle);
  const resistorNominalW = surplusBrakingJoules > 1
    ? Math.max(250, Math.ceil((continuousBrakingPowerW * 1.25) / 50) * 50)
    : 250;
  const resistorPulseCapacityJoules = resistorNominalW * 10;
  const pulseThermalUtilizationPercent = parseFloat(
    ((peakPulseEnergyJoules / Math.max(1, resistorPulseCapacityJoules)) * 100).toFixed(1)
  );
  const isPulseThermalSafe = peakPulseEnergyJoules <= resistorPulseCapacityJoules;

  // Annual savings calculation
  const cyclesPerHour = 3600 / safeCycle;
  const annualEnergySavedKwh = parseFloat(((sharedReusedJoules * cyclesPerHour * operatingHoursPerYear) / 3.6e6).toFixed(1));
  const annualCostSavedEur = parseFloat((annualEnergySavedKwh * electricityCostPerKwh).toFixed(2));
  const annualCo2AvoidedKg = parseFloat((annualEnergySavedKwh * 0.38).toFixed(1)); // 0.38 kg CO2/kWh EU grid average

  const summaryMessage = directExchangePercent > 0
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
  cableResistanceOhm: number;
  voltageDropV: number;
  voltageDropPercent: number;
  reflectionPeakVoltageV: number;
  filterRecommendation: string;
  isVoltageDropAcceptable: boolean;
  isPeakVoltageSafe: boolean;
}

export function calculatePwmAndCableEffects(
  ratedDriveCurrentA: number = 10.0,
  pwmFrequencyKhz: number = 8.0,
  cableLengthM: number = 25.0,
  cableCrossSectionMm2: number = 2.5,
  nominalBusVoltageV: number = 540.0
): PwmAndCableEffectsResult {
  // 1. Continuous smooth PWM Inverter derating curve (4kHz=100%, 8kHz=85%, 12kHz=72%, 16kHz=60%)
  let pwmDeratingFactor = 1.0;
  if (pwmFrequencyKhz > 4) {
    if (pwmFrequencyKhz <= 8) {
      pwmDeratingFactor = 1.0 - 0.0375 * (pwmFrequencyKhz - 4); // 8kHz -> 0.85
    } else if (pwmFrequencyKhz <= 12) {
      pwmDeratingFactor = 0.85 - 0.0325 * (pwmFrequencyKhz - 8); // 12kHz -> 0.72
    } else {
      pwmDeratingFactor = Math.max(0.45, 0.72 - 0.03 * (pwmFrequencyKhz - 12)); // 16kHz -> 0.60
    }
  }
  const effectiveContinuousCurrentA = parseFloat((ratedDriveCurrentA * pwmDeratingFactor).toFixed(2));

  // 2. Cable loop resistance: Copper rho ≈ 0.0178 Ohm*mm2/m
  const copperResistivity = 0.0178;
  const safeLength = Math.max(0.5, cableLengthM);
  const cableResistanceOhm = parseFloat(((2 * safeLength * copperResistivity) / Math.max(0.5, cableCrossSectionMm2)).toFixed(3));

  // 3. Voltage drop along the 3-phase line relative to actual AC line voltage (V_dc / 1.35)
  const lineVoltageV = Math.max(100, nominalBusVoltageV / 1.35);
  const voltageDropV = parseFloat((Math.sqrt(3) * effectiveContinuousCurrentA * (cableResistanceOhm / 2)).toFixed(2));
  const voltageDropPercent = parseFloat(((voltageDropV / lineVoltageV) * 100).toFixed(2));
  const isVoltageDropAcceptable = voltageDropPercent <= 3.0; // IEC 60364-5-52 3% limit

  // 4. Transmission line wave reflection: U_peak at motor terminals
  const reflectionFactor = safeLength <= 5 ? 1.15 : safeLength <= 15 ? 1.45 : safeLength <= 30 ? 1.80 : 1.95;
  const reflectionPeakVoltageV = parseFloat((nominalBusVoltageV * reflectionFactor).toFixed(0));
  const isPeakVoltageSafe = reflectionPeakVoltageV <= 1100; // Standard Class F motor insulation limit

  // 5. Output filter recommendation per IEC 60034-18-41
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
 * Computes true PMSM voltage-limited torque-speed envelope from Back-EMF (Ke),
 * phase impedance (R, L), pole pairs (p), and available DC bus voltage.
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
  cableResistanceOhm: number = 0,
  lowLineFactor: number = 0.9
): VoltageSpeedEnvelopeResult {
  const availableLineVoltageV = Math.max(50, (busVoltageV * lowLineFactor * 0.95) / Math.SQRT2);
  const kt = Math.max(0.1, motor.torqueConstant || (motor.ratedTorque / Math.max(0.5, motor.ratedCurrent)));
  const kePerKrpm = Math.max(5, motor.voltageConstant || (kt * 60.4));
  const rPhPh = Math.max(0.05, motor.windingResistance || 1.2) + 2 * Math.max(0, cableResistanceOhm);
  const rPhase = rPhPh / 2;
  const lPhaseH = (Math.max(0.5, motor.windingInductance || 8.0) / 2) * 1e-3;
  const polePairs = Math.max(1, motor.polePairs || 4);

  const maxSpeed = Math.max(motor.peakSpeed, reqPeakSpeedRpm, 1000);
  const numSteps = 32;
  const curve: VoltageSpeedEnvelopePoint[] = [];

  const maxTorqueAtSpeed = (spdRpm: number): { maxT: number; reqV: number } => {
    const eBackEmf = kePerKrpm * (spdRpm / 1000);
    const omegaElec = (spdRpm * 2 * Math.PI / 60) * polePairs;
    const xPhase = omegaElec * lPhaseH;
    const iPeakMotor = motor.peakTorque / kt;
    const reqVAtPeak = Math.sqrt(
      Math.pow(eBackEmf + Math.sqrt(3) * iPeakMotor * rPhase, 2) +
      Math.pow(Math.sqrt(3) * iPeakMotor * xPhase, 2)
    );

    if (reqVAtPeak <= availableLineVoltageV) {
      return { maxT: motor.peakTorque, reqV: reqVAtPeak };
    }
    const zPhase = Math.sqrt(rPhase * rPhase + xPhase * xPhase);
    const vMargin = Math.max(0, availableLineVoltageV - eBackEmf * 0.96);
    const iMaxAvail = Math.min(iPeakMotor, vMargin / (Math.sqrt(3) * Math.max(0.05, zPhase)));
    const maxT = Math.max(0, Math.min(motor.peakTorque, iMaxAvail * kt));
    return { maxT, reqV: reqVAtPeak };
  };

  let cornerSpeedRpm = motor.peakSpeed;
  let foundCorner = false;
  for (let i = 0; i <= numSteps; i++) {
    const spd = (maxSpeed / numSteps) * i;
    const { maxT, reqV } = maxTorqueAtSpeed(spd);
    if (!foundCorner && maxT < motor.peakTorque * 0.98) {
      cornerSpeedRpm = spd;
      foundCorner = true;
    }
    curve.push({
      speedRpm: Math.round(spd),
      maxTorqueNm: parseFloat(maxT.toFixed(2)),
      requiredLineVoltageV: Math.round(reqV)
    });
  }

  const atReqPeak = maxTorqueAtSpeed(reqPeakSpeedRpm);
  const isVoltageCompliant = reqPeakTorqueNm <= atReqPeak.maxT + 1e-6;
  const voltageMarginPercent = atReqPeak.maxT > 0
    ? Math.round(((atReqPeak.maxT - reqPeakTorqueNm) / atReqPeak.maxT) * 100)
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
 * Verifies Servo Drive continuous and peak current limits against motor torque demand.
 */
export function calculateDriveCurrentVerification(
  motor: { ratedTorque: number; ratedCurrent: number; torqueConstant?: number },
  drive: { ratedOutputCurrent?: number; maxCurrent: number; pwmFrequency?: number },
  rmsTorqueNm: number,
  peakTorqueNm: number,
  pwmFrequencyKhz?: number,
  ambientTempC: number = 40
): DriveCurrentVerificationResult {
  const kt = Math.max(0.1, motor.torqueConstant || (motor.ratedTorque / Math.max(0.5, motor.ratedCurrent)));
  const rmsCurrentA = rmsTorqueNm / kt;
  const peakCurrentA = peakTorqueNm / (kt * 0.95);

  const pwm = pwmFrequencyKhz ?? drive.pwmFrequency ?? 8;
  const pwmEff = calculatePwmAndCableEffects(drive.ratedOutputCurrent || drive.maxCurrent * 0.45, pwm).pwmDeratingFactor;
  const tempFactor = ambientTempC > 40 ? Math.max(0.6, 1 - 0.015 * (ambientTempC - 40)) : 1.0;

  const nominalDriveCont = drive.ratedOutputCurrent || drive.maxCurrent * 0.45;
  const deratedContinuousCurrentA = nominalDriveCont * pwmEff * tempFactor;
  const driveMaxCurrentA = Math.max(0.5, drive.maxCurrent);

  const continuousUtilizationPercent = deratedContinuousCurrentA > 0
    ? (rmsCurrentA / deratedContinuousCurrentA) * 100
    : 999;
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
