/**
 * Ambient temperature and altitude derating factor according to IEC 60034 standards.
 * Standard servo motors are rated for 40°C ambient and <= 1000m altitude.
 */
export function calculateThermalDerating(ambientTempC: number = 40, altitudeM: number = 1000): number {
  return getDetailedThermalDerating(ambientTempC, altitudeM).totalFactor;
}

export function getDetailedThermalDerating(ambientTempC: number = 40, altitudeM: number = 1000) {
  let kT = 1.0;
  if (ambientTempC >= 155) {
    kT = 0;
  } else if (ambientTempC > 40) {
    kT = Math.max(0.4, 1.0 - 0.012 * (ambientTempC - 40));
  }
  let kh = 1.0;
  if (altitudeM > 1000) {
    kh = Math.max(0.6, 1.0 - 0.008 * ((altitudeM - 1000) / 100));
  }
  const total = ambientTempC >= 155 ? 0 : Math.max(0.4, kT * kh);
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
 * Body 1: Copper Winding (fast time constant tau_w ~ 30s)
 * Body 2: Stator/Frame & Casing (slow time constant tau_f ~ 600s)
 */
export function simulateDynamicThermalProfile(
  ratedTorqueNm: number = 7.5,
  peakTorqueNm: number = 18.0,
  ambientTempC: number = 40,
  insulationClass: string = 'Class F (155°C)',
  cycleTimeSec: number = 5.0,
  torqueProfilePoints: Array<{ t: number; torqueNm: number }> = [],
  numberOfCycles: number = 4
): ThermalSimulationResult {
  const windingLimit = insulationClass.includes('H') ? 180 : insulationClass.includes('B') ? 130 : 155;
  const tauWindingSec = 35.0; // Winding thermal time constant
  const tauFrameSec = 450.0;  // Frame thermal time constant
  const ratedTempRise = 100.0; // Nominal steady-state rise at rated continuous torque (40 + 100 = 140°C <= 155°C)
  const safeCycleTime = Math.max(0.1, cycleTimeSec);
  const safeCycles = Math.max(1, Math.round(numberOfCycles));
  const safeRatedTorque = Math.max(ratedTorqueNm, 0.1);

  // If no detailed points provided, synthesize a representative trapezoidal torque profile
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

  const dt = 0.1; // 100ms simulation time step
  const totalTime = safeCycleTime * safeCycles;
  const steps = Math.ceil(totalTime / dt);

  const timeSeries: Array<{
    timeSec: number;
    torqueNm: number;
    windingTempC: number;
    frameTempC: number;
    i2tPercent: number;
  }> = [];

  let Tw = ambientTempC;
  let Tf = ambientTempC;
  let i2tAccumulator = 0; // Inverter I²t accumulator (0 to 100%)

  let maxWinding = Tw;
  let maxFrame = Tf;
  let maxI2t = 0;
  let lossRatioSum = 0;
  let lossSamples = 0;

  for (let step = 0; step <= steps; step++) {
    const t = step * dt;
    const cycleT = t % safeCycleTime;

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

    // Coupled 2-body thermal network:
    // At continuous steady state (L = 1): dTw/dt = 0 -> Tw - Tf = 45°C; dTf/dt = 0 -> Tf - Ta = 55°C => Tw = Ta + 100°C.
    const lossRatio = Math.pow(Math.abs(currentTorque) / safeRatedTorque, 2);
    if (t <= safeCycleTime + 1e-6) {
      lossRatioSum += lossRatio;
      lossSamples++;
    }
    const dTw = ((ratedTempRise * 0.45 * lossRatio - (Tw - Tf)) / tauWindingSec) * dt;
    const dTf = (((55 / 45) * (Tw - Tf) - (Tf - ambientTempC)) / tauFrameSec) * dt;
    Tw += dTw;
    Tf += dTf;

    // Inverter I²t accumulator simulation
    const currentRatio = Math.abs(currentTorque) / safeRatedTorque;
    if (currentRatio > 1.0) {
      i2tAccumulator += (Math.pow(currentRatio, 2) - 1.0) * (dt / 10.0) * 100;
    } else {
      i2tAccumulator -= (1.0 - Math.pow(currentRatio, 2)) * (dt / 15.0) * 100;
    }
    i2tAccumulator = Math.min(Math.max(i2tAccumulator, 0), 100);

    maxWinding = Math.max(maxWinding, Tw);
    maxFrame = Math.max(maxFrame, Tf);
    maxI2t = Math.max(maxI2t, i2tAccumulator);

    // Record data points (decimate for smooth UI performance)
    if (step % 2 === 0 || step === steps) {
      timeSeries.push({
        timeSec: parseFloat(t.toFixed(1)),
        torqueNm: parseFloat(currentTorque.toFixed(2)),
        windingTempC: parseFloat(Tw.toFixed(1)),
        frameTempC: parseFloat(Tf.toFixed(1)),
        i2tPercent: parseFloat(i2tAccumulator.toFixed(1))
      });
    }
  }

  const meanLossRatio = lossSamples > 0 ? lossRatioSum / lossSamples : 0;
  // Analytical cyclic steady-state winding temperature (t -> infinity)
  const steadyStateWindingTempC = parseFloat(Math.max(maxWinding, ambientTempC + ratedTempRise * meanLossRatio).toFixed(1));
  const governingTempC = Math.max(maxWinding, steadyStateWindingTempC);
  const tempMarginC = parseFloat((windingLimit - governingTempC).toFixed(1));
  let status: 'safe' | 'warning' | 'trip' = 'safe';
  let summaryMessage = 'Motor thermal equilibrium is within certified insulation class limits.';

  if (governingTempC >= windingLimit || maxI2t >= 95) {
    status = 'trip';
    summaryMessage = `THERMAL OVERLOAD: Steady-state winding temperature (${steadyStateWindingTempC.toFixed(0)}°C) exceeds ${insulationClass} limit (${windingLimit}°C).`;
  } else if (tempMarginC < 15 || maxI2t > 75) {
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
  const eff = Math.max(0.5, Math.min(0.99, efficiencyPercent / 100));
  const safeDuty = Math.max(0.05, Math.min(1.0, dutyFactor));

  const annualEnergyKwh = Math.round(((ratedPowerKw * safeDuty) / eff) * operatingHoursPerYear);
  const annualElectricityCostEuro = Math.round(annualEnergyKwh * electricityCostPerKwh);
  const total10YearEnergyCostEuro = annualElectricityCostEuro * yearsOfOperation;
  const totalMaintenance = annualMaintenanceEuro * yearsOfOperation;
  const totalLccEuro = purchaseCostEuro + total10YearEnergyCostEuro + totalMaintenance;

  const energyCostSharePercent = totalLccEuro > 0
    ? parseFloat(((total10YearEnergyCostEuro / totalLccEuro) * 100).toFixed(1))
    : 0;
  const annualCo2Kg = Math.round(annualEnergyKwh * 0.38);
  const estimated10YearCo2Tons = parseFloat(((annualCo2Kg * yearsOfOperation) / 1000).toFixed(1));

  let efficiencyClass: 'IE1' | 'IE2' | 'IE3' | 'IE4' | 'IE5';
  if (efficiencyPercent >= 94.0) efficiencyClass = 'IE5';
  else if (efficiencyPercent >= 91.5) efficiencyClass = 'IE4';
  else if (efficiencyPercent >= 88.0) efficiencyClass = 'IE3';
  else if (efficiencyPercent >= 84.0) efficiencyClass = 'IE2';
  else efficiencyClass = 'IE1';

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
