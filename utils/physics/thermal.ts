/**
 * Ambient temperature and altitude derating factor according to IEC 60034-1 standards.
 * Standard servo motors are rated for 40°C ambient and <= 1000m altitude.
 */
function getRatedWindingTemp(insulationClass: string = 'Class F (155°C)'): { maxTemp: number; ratedTemp: number; ratedRise: number } {
  if (insulationClass.includes('H')) {
    return { maxTemp: 180, ratedTemp: 165, ratedRise: 125 };
  }
  if (insulationClass.includes('B')) {
    return { maxTemp: 130, ratedTemp: 120, ratedRise: 80 };
  }
  return { maxTemp: 155, ratedTemp: 140, ratedRise: 100 };
}

export function calculateThermalDerating(
  ambientTempC: number = 40,
  altitudeM: number = 1000,
  insulationClass: string = 'Class F (155°C)'
): number {
  return getDetailedThermalDerating(ambientTempC, altitudeM, insulationClass).totalFactor;
}

export function getDetailedThermalDerating(
  ambientTempC: number = 40,
  altitudeM: number = 1000,
  insulationClass: string = 'Class F (155°C)'
) {
  const { ratedTemp } = getRatedWindingTemp(insulationClass);
  let kT = 1.0;
  if (ambientTempC >= ratedTemp) {
    kT = 0;
  } else if (ambientTempC > 40) {
    // Copper losses scale as I² ~ T², so permissible torque scales as sqrt((T_rated - T_amb)/(T_rated - 40))
    kT = Math.sqrt(Math.max(0, (ratedTemp - ambientTempC) / (ratedTemp - 40)));
  }

  let kh = 1.0;
  if (altitudeM > 1000) {
    kh = Math.max(0, 1.0 - 0.008 * ((altitudeM - 1000) / 100));
  }

  const total = kT * kh;
  return {
    totalFactor: parseFloat(total.toFixed(3)),
    tempFactor: parseFloat(kT.toFixed(3)),
    altitudeFactor: parseFloat(kh.toFixed(3))
  };
}

export interface ThermalSimulationResult {
  ambientTempC: number;
  windingLimitTempC: number;
  maxWindingTempC: number;
  maxFrameTempC: number;
  steadyStateWindingTempC: number;
  tempMarginC: number;
  maxI2tPercent: number;
  status: 'safe' | 'warning' | 'trip';
  timeSeries: Array<{
    timeSec: number;
    torqueNm: number;
    windingTempC: number;
    frameTempC: number;
    i2tPercent: number;
  }>;
  summaryMessage: string;
}

/**
 * Simulates dynamic thermal behavior of the servomotor using a 2-body lumped parameter model:
 * Body 1: Copper Winding (fast time constant tau_w ~ 35s)
 * Body 2: Stator/Frame & Casing (slow time constant tau_f ~ 450s or catalog thermalTimeConstant * 60)
 */
export function simulateDynamicThermalProfile(
  ratedTorqueNm: number = 7.5,
  peakTorqueNm: number = 18.0,
  ambientTempC: number = 40,
  insulationClass: string = 'Class F (155°C)',
  cycleTimeSec: number = 5.0,
  torqueProfilePoints: Array<{ t: number; torqueNm: number }> = [],
  numberOfCycles: number = 4,
  thermalTimeConstantMin?: number
): ThermalSimulationResult {
  const { maxTemp: windingLimit, ratedRise: ratedTempRise } = getRatedWindingTemp(insulationClass);
  const tauWindingSec = 35.0;
  const tauFrameSec = thermalTimeConstantMin && thermalTimeConstantMin > 0
    ? Math.max(60, thermalTimeConstantMin * 60)
    : 450.0;
  const tauI2tSec = 15.0;
  const safeCycleTime = Math.max(0.1, cycleTimeSec);
  const safeCycles = Math.max(1, Math.round(numberOfCycles));
  const safeRatedTorque = Math.max(ratedTorqueNm, 0.1);

  let basePoints = torqueProfilePoints;
  if (!basePoints || basePoints.length < 2) {
    basePoints = [
      { t: 0, torqueNm: peakTorqueNm * 0.8 },
      { t: safeCycleTime * 0.2, torqueNm: ratedTorqueNm * 0.6 },
      { t: safeCycleTime * 0.6, torqueNm: -peakTorqueNm * 0.7 },
      { t: safeCycleTime * 0.8, torqueNm: 0 },
      { t: safeCycleTime, torqueNm: 0 }
    ];
  }

  // Adaptive step size avoids aliasing short cycles and ensures Euler stability for small tau
  const dt = Math.min(0.1, safeCycleTime / 40, tauWindingSec / 20);
  const totalTime = safeCycleTime * safeCycles;
  const steps = Math.min(20000, Math.max(1, Math.ceil(totalTime / dt)));
  const actualDt = totalTime / steps;

  const timeSeries: Array<{
    timeSec: number;
    torqueNm: number;
    windingTempC: number;
    frameTempC: number;
    i2tPercent: number;
  }> = [];

  let Tw = ambientTempC;
  let Tf = ambientTempC;
  let i2tState = 0; // First-order dimensionless thermal load theta (1.0 == 100% continuous trip)

  let maxWinding = Tw;
  let maxFrame = Tf;
  let maxI2t = 0;
  let lossRatioSum = 0;
  let lossSamples = 0;
  const decimateStep = Math.max(1, Math.floor(steps / 400));

  for (let step = 0; step <= steps; step++) {
    const t = step * actualDt;
    const cycleT = step === steps ? safeCycleTime : t % safeCycleTime;

    // Interpolate torque at current cycle time
    let currentTorque = basePoints[basePoints.length - 1].torqueNm;
    for (let i = 0; i < basePoints.length - 1; i++) {
      if (cycleT >= basePoints[i].t && cycleT <= basePoints[i + 1].t) {
        const segSpan = basePoints[i + 1].t - basePoints[i].t;
        const alpha = segSpan > 0 ? (cycleT - basePoints[i].t) / segSpan : 0;
        currentTorque = basePoints[i].torqueNm + alpha * (basePoints[i + 1].torqueNm - basePoints[i].torqueNm);
        break;
      }
    }

    const baseLossRatio = Math.pow(Math.abs(currentTorque) / safeRatedTorque, 2);
    // Copper resistance rises linearly with winding temperature relative to rated winding temp
    const copperResRatio = Math.max(0.75, (234.5 + Tw) / (234.5 + ambientTempC + ratedTempRise));
    const lossRatio = baseLossRatio * copperResRatio;

    if (t < safeCycleTime - 1e-9) {
      lossRatioSum += baseLossRatio;
      lossSamples++;
    }

    // Coupled 2-body thermal network: at steady state (L=1), Tw-Tf = 0.45*R, Tf-Ta = 0.55*R => Tw = Ta + R
    const dTw = ((ratedTempRise * 0.45 * lossRatio - (Tw - Tf)) / tauWindingSec) * actualDt;
    const dTf = (((55 / 45) * (Tw - Tf) - (Tf - ambientTempC)) / tauFrameSec) * actualDt;
    Tw += dTw;
    Tf += dTf;

    // Symmetric first-order thermal I²t ODE: dTheta/dt = (L - Theta) / tau_i2t
    // Guarantees that any cyclic profile with I_rms < I_N stays strictly below 100%
    const dI2t = ((baseLossRatio - i2tState) / tauI2tSec) * actualDt;
    i2tState = Math.max(0, i2tState + dI2t);
    const i2tPct = Math.min(100, i2tState * 100);

    maxWinding = Math.max(maxWinding, Tw);
    maxFrame = Math.max(maxFrame, Tf);
    maxI2t = Math.max(maxI2t, i2tPct);

    if (step % decimateStep === 0 || step === steps) {
      timeSeries.push({
        timeSec: parseFloat(t.toFixed(2)),
        torqueNm: parseFloat(currentTorque.toFixed(2)),
        windingTempC: parseFloat(Tw.toFixed(1)),
        frameTempC: parseFloat(Tf.toFixed(1)),
        i2tPercent: parseFloat(i2tPct.toFixed(1))
      });
    }
  }

  const meanLossRatio = lossSamples > 0 ? lossRatioSum / lossSamples : 0;
  const steadyStateWindingTempC = parseFloat(
    Math.max(maxWinding, ambientTempC + ratedTempRise * meanLossRatio).toFixed(1)
  );
  const governingTempC = Math.max(maxWinding, steadyStateWindingTempC);
  const tempMarginC = parseFloat((windingLimit - governingTempC).toFixed(1));
  let status: 'safe' | 'warning' | 'trip' = 'safe';
  let summaryMessage = 'Motor thermal equilibrium is within certified insulation class limits.';

  if (governingTempC >= windingLimit || maxI2t >= 99.5) {
    status = 'trip';
    summaryMessage = `THERMAL OVERLOAD: Steady-state winding temperature (${steadyStateWindingTempC.toFixed(0)}°C) exceeds ${insulationClass} limit (${windingLimit}°C).`;
  } else if (tempMarginC < 15 || maxI2t > 80) {
    status = 'warning';
    summaryMessage = `Thermal warning: Low steady-state safety margin (${tempMarginC}°C to ${windingLimit}°C limit). Consider forced cooling or longer dwell.`;
  }

  return {
    ambientTempC,
    windingLimitTempC: windingLimit,
    maxWindingTempC: parseFloat(maxWinding.toFixed(1)),
    maxFrameTempC: parseFloat(maxFrame.toFixed(1)),
    steadyStateWindingTempC,
    tempMarginC,
    maxI2tPercent: parseFloat(maxI2t.toFixed(1)),
    status,
    timeSeries,
    summaryMessage
  };
}

export interface MotorLifeCycleCostResult {
  efficiencyClass: 'IE1' | 'IE2' | 'IE3' | 'IE4' | 'IE5';
  annualEnergyKwh: number;
  annualElectricityCostEuro: number;
  total10YearEnergyCostEuro: number;
  totalLccEuro: number;
  energyCostSharePercent: number;
  annualCo2Kg: number;
  estimated10YearCo2Tons: number;
}

/**
 * Interpolated IEC 60034-30-1 / 30-2 IE3 efficiency reference curve (4-pole, 50 Hz) vs rated power (kW).
 */
function classifyIecEfficiency(ratedPowerKw: number, efficiencyPercent: number): 'IE1' | 'IE2' | 'IE3' | 'IE4' | 'IE5' {
  const table: Array<[number, number]> = [
    [0.12, 64.8],
    [0.37, 73.0],
    [0.75, 82.5],
    [1.5, 85.3],
    [3.0, 87.7],
    [5.5, 89.6],
    [11.0, 91.4],
    [22.0, 93.0],
    [45.0, 94.2],
    [100.0, 95.4]
  ];
  const p = Math.max(0.12, Math.min(100, ratedPowerKw));
  let ie3Ref = table[table.length - 1][1];
  for (let i = 0; i < table.length - 1; i++) {
    const [p0, e0] = table[i];
    const [p1, e1] = table[i + 1];
    if (p >= p0 && p <= p1) {
      const alpha = (Math.log(p) - Math.log(p0)) / (Math.log(p1) - Math.log(p0));
      ie3Ref = e0 + alpha * (e1 - e0);
      break;
    }
  }
  const lossMargin = (100 - efficiencyPercent) / Math.max(0.1, 100 - ie3Ref);
  if (lossMargin <= 0.68) return 'IE5';
  if (lossMargin <= 0.85) return 'IE4';
  if (efficiencyPercent >= ie3Ref - 0.1) return 'IE3';
  if (lossMargin <= 1.25) return 'IE2';
  return 'IE1';
}

export function calculateMotorLifeCycleCost(
  ratedPowerKw: number = 3.0,
  efficiencyPercent: number = 92.5,
  operatingHoursPerYear: number = 4000,
  yearsOfOperation: number = 10,
  electricityCostPerKwh: number = 0.22,
  purchaseCostEuro: number = 950,
  annualMaintenanceEuro: number = 40,
  dutyFactor: number = 0.45
): MotorLifeCycleCostResult {
  const safePower = Math.max(0, ratedPowerKw);
  const safeHours = Math.max(0, operatingHoursPerYear);
  const safeYears = Math.max(0, yearsOfOperation);
  const eff = Math.max(0.5, Math.min(0.99, efficiencyPercent / 100));
  const safeDuty = Math.max(0.05, Math.min(1.0, dutyFactor));

  const exactAnnualKwh = ((safePower * safeDuty) / eff) * safeHours;
  const exactAnnualCostEur = exactAnnualKwh * Math.max(0, electricityCostPerKwh);
  const annualEnergyKwh = Math.round(exactAnnualKwh);
  const annualElectricityCostEuro = Math.round(exactAnnualCostEur);
  const total10YearEnergyCostEuro = Math.round(exactAnnualCostEur * safeYears);
  const totalMaintenance = Math.max(0, annualMaintenanceEuro) * safeYears;
  const totalLccEuro = Math.round(Math.max(0, purchaseCostEuro) + exactAnnualCostEur * safeYears + totalMaintenance);

  const energyCostSharePercent = totalLccEuro > 0
    ? parseFloat(((total10YearEnergyCostEuro / totalLccEuro) * 100).toFixed(1))
    : 0;
  const exactAnnualCo2Kg = exactAnnualKwh * 0.38;
  const annualCo2Kg = Math.round(exactAnnualCo2Kg);
  const estimated10YearCo2Tons = parseFloat(((exactAnnualCo2Kg * safeYears) / 1000).toFixed(1));

  const efficiencyClass = classifyIecEfficiency(safePower, efficiencyPercent);

  return {
    efficiencyClass,
    annualEnergyKwh,
    annualElectricityCostEuro,
    total10YearEnergyCostEuro,
    totalLccEuro,
    energyCostSharePercent,
    annualCo2Kg,
    estimated10YearCo2Tons
  };
}
