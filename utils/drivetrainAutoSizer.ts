import { CamTable, DriveSpec, GearboxSpec, MotorSpec, TreeNode } from '../types';
import {
  calculateDriveCurrentVerification,
  calculateMotorLifeCycleCost,
  calculatePwmAndCableEffects,
  calculateThermalDerating,
  calculateVoltageSpeedEnvelope,
  resolveAxisBusVoltage
} from './physics';
import { evaluateAxisMotionProfile } from './motionSimulation';

export type AutoSizerObjective = 'balanced' | 'energy' | 'compact' | 'dynamics';

export interface AutoSizerOptions {
  motorVendor?: string;
  gearboxVendor?: string;
  driveVendor?: string;
  sameVendorMotorDrive?: boolean;
  includeDirectDrive?: boolean;
  maxInertiaRatio?: number;
  minThermalHeadroomPercent?: number;
  requireHoldingBrake?: boolean;
  objective: AutoSizerObjective;
  maxResults?: number;
  operatingHoursPerYear?: number;
  electricityCostPerKwh?: number;
}

export interface AutoSizerCandidate {
  id: string;
  gearbox: GearboxSpec | null;
  motor: MotorSpec;
  drive: DriveSpec;
  ratio: number;
  rmsTorqueNm: number;
  peakTorqueNm: number;
  rmsSpeedRpm: number;
  peakSpeedRpm: number;
  thermalUtilizationPercent: number;
  peakTorqueUtilizationPercent: number;
  inertiaRatio: number;
  voltageMarginPercent: number;
  driveContinuousUtilPercent: number;
  drivePeakUtilPercent: number;
  gearboxLoadUtilPercent: number;
  tenYearEnergyCostEur: number;
  annualEnergyKwh: number;
  totalMassKg: number;
  costIndex: number;
  score: number;
  patch: Record<string, unknown>;
}

export interface AutoSizerLoadSummary {
  loadSideInertiaKgCm2: number;
  loadPeakSpeedRpm: number;
  loadPeakTorqueNm: number;
  staticHoldingTorqueNm: number;
  cycleTimeSec: number;
}

export interface AutoSizerResult {
  candidates: AutoSizerCandidate[];
  evaluatedCombinations: number;
  compliantCombinations: number;
  diagnostics: string[];
  loadSummary: AutoSizerLoadSummary;
}

function findParentGroup(nodes: TreeNode[], childId: string): TreeNode | undefined {
  for (const n of nodes) {
    if (n.type === 'group' && n.children?.some((c) => c.id === childId)) {
      return n;
    }
    if (n.children) {
      const hit = findParentGroup(n.children, childId);
      if (hit) return hit;
    }
  }
  return undefined;
}

function buildDrivetrainPatch(
  gearbox: GearboxSpec | null,
  motor: MotorSpec,
  drive: DriveSpec
): Record<string, unknown> {
  const gearboxPatch: Record<string, unknown> = gearbox
    ? {
        gearboxVendor: gearbox.vendor,
        gearboxModel: gearbox.model,
        gearboxRatio: gearbox.ratio,
        gearboxEfficiency: gearbox.efficiency,
        gearboxInertia: gearbox.inertia,
        gearboxBacklash: gearbox.backlash,
        gearboxMaxInputSpeed: gearbox.maxInputSpeed,
        gearboxMass: gearbox.mass,
        gearboxNominalTorque: gearbox.nominalTorque,
        gearboxMaxTorque: gearbox.maxAccelerationTorque,
        gearboxMaxRadialForce: gearbox.maxRadialForce,
        gearboxMaxAxialForce: gearbox.maxAxialForce,
        gearboxTorsionalRigidity: gearbox.torsionalRigidity,
        gearboxOutputShaftDiameter: gearbox.outputShaftDiameter
      }
    : {
        gearboxVendor: 'Direct Drive',
        gearboxModel: '',
        gearboxRatio: 1,
        gearboxEfficiency: 100,
        gearboxInertia: 0,
        gearboxBacklash: 0,
        gearboxMaxInputSpeed: undefined,
        gearboxMass: 0,
        gearboxNominalTorque: undefined,
        gearboxMaxTorque: undefined
      };

  return {
    ...gearboxPatch,
    motorVendor: motor.vendor,
    motorModel: motor.model,
    ratedSpeed: motor.ratedSpeed,
    ratedTorque: motor.ratedTorque,
    ratedPower: motor.ratedPower,
    ratedCurrent: motor.ratedCurrent,
    motorEfficiency: motor.efficiency,
    powerFactor: motor.powerFactor,
    motorInertia: motor.inertia,
    peakTorque: motor.peakTorque,
    peakSpeed: motor.peakSpeed,
    stallTorque: motor.stallTorque,
    stallCurrent: motor.stallCurrent,
    peakCurrent: motor.peakCurrent,
    torqueConstant: motor.torqueConstant,
    voltageConstant: motor.voltageConstant,
    windingResistance: motor.windingResistance,
    windingInductance: motor.windingInductance,
    electricalTimeConstant: motor.electricalTimeConstant,
    mechanicalTimeConstant: motor.mechanicalTimeConstant,
    thermalTimeConstant: motor.thermalTimeConstant,
    polePairs: motor.polePairs,
    insulationClass: motor.insulationClass,
    coolingType: motor.coolingType,
    motorMass: motor.motorMass,
    flangeSize: motor.flangeSize,
    shaftDiameter: motor.shaftDiameter,
    shaftLength: motor.shaftLength,
    keyway: motor.keyway,
    maxRadialForce: motor.maxRadialForce,
    maxAxialForce: motor.maxAxialForce,
    protectionClass: motor.protectionClass,
    hasBrakeOption: motor.hasBrakeOption,
    brakeTorque: motor.brakeTorque,
    brakeInertia: motor.brakeInertia,
    allowableInertiaRatio: motor.allowableInertiaRatio,
    driveVendor: drive.vendor,
    driveModel: drive.model,
    driveSupplyVoltage: drive.supplyVoltage,
    driveMaxCurrent: drive.maxCurrent,
    pwmFrequency: drive.pwmFrequency,
    driveNominalBusVoltage: drive.nominalBusVoltage,
    driveInternalBusCapacitance: drive.internalBusCapacitance,
    driveRatedCurrent: drive.ratedOutputCurrent,
    driveDimensions: drive.dimensions,
    driveWeight: drive.weight
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function autoSizeDrivetrain(
  axisNode: TreeNode,
  allData: TreeNode[],
  camTables: CamTable[],
  catalogs: { motors: MotorSpec[]; gearboxes: GearboxSpec[]; drives: DriveSpec[] },
  options: AutoSizerOptions
): AutoSizerResult {
  const p = axisNode.parameters || {};
  const parentGroup = findParentGroup(allData, axisNode.id);
  const gp = parentGroup?.parameters || {};

  const evalRes = evaluateAxisMotionProfile(axisNode, allData, camTables);
  const dyn = evalRes.dynamics;
  const ts = evalRes.timeSeries;

  const currentRatio = Math.max(0.1, dyn.gearboxRatio || 1);
  const isLinear = p.axisUsage === 'Linear';
  const feed =
    dyn.linearFeedPerRevMm > 0
      ? dyn.linearFeedPerRevMm
      : Math.max(0.1, Number(p.feedConstant || p.screwLead || (isLinear ? 10 : 360)));
  const velToLoadOmega = isLinear ? (2 * Math.PI) / feed : Math.PI / 180;
  const loadSideInertiaKgCm2 = Math.max(0, dyn.loadSideInertiaKgCm2 || 0);
  const loadSideInertiaKgM2 = loadSideInertiaKgCm2 / 10000;
  const loadFrictionNm = Math.max(0, dyn.frictionTorqueNm * currentRatio);
  const loadStaticTorqueNm = dyn.staticLoadTorqueNm * currentRatio;
  const staticHoldingTorqueNm = Math.abs(loadStaticTorqueNm);

  // Precompute load-side sample arrays ONCE for fast O(N_samples) evaluation across all combos
  const nPts = ts.length;
  const dtArr = new Float64Array(Math.max(0, nPts - 1));
  const loadRpmArr = new Float64Array(nPts);
  const loadOmegaArr = new Float64Array(nPts);
  const loadAlphaArr = new Float64Array(nPts);
  const loadTorqueOutArr = new Float64Array(nPts);

  let totalDt = 0;
  let loadPeakSpeedRpm = 0;
  let loadPeakTorqueNm = 0;
  let sumOutSpeedCubedTorqueDt = 0;
  let sumOutSpeedAbsDt = 0;

  for (let k = 0; k < nPts; k++) {
    const pt = ts[k];
    const loadOmega = pt.vel * velToLoadOmega;
    const loadAlpha = pt.acc * velToLoadOmega;
    const loadRpm = (Math.abs(loadOmega) * 60) / (2 * Math.PI);
    const signVel = pt.vel > 1e-4 ? 1 : pt.vel < -1e-4 ? -1 : 0;
    const loadT = loadSideInertiaKgM2 * loadAlpha + loadFrictionNm * signVel + loadStaticTorqueNm;

    loadOmegaArr[k] = loadOmega;
    loadAlphaArr[k] = loadAlpha;
    loadRpmArr[k] = loadRpm;
    loadTorqueOutArr[k] = loadT;

    if (loadRpm > loadPeakSpeedRpm) loadPeakSpeedRpm = loadRpm;
    const absT = Math.abs(loadT);
    if (absT > loadPeakTorqueNm) loadPeakTorqueNm = absT;

    if (k < nPts - 1) {
      const dt = Math.max(0, ts[k + 1].t - pt.t);
      dtArr[k] = dt;
      totalDt += dt;
    }
  }

  for (let k = 0; k < nPts - 1; k++) {
    const dt = dtArr[k];
    if (dt <= 0) continue;
    const w0 = loadRpmArr[k];
    const w1 = loadRpmArr[k + 1];
    const t0 = Math.abs(loadTorqueOutArr[k]);
    const t1 = Math.abs(loadTorqueOutArr[k + 1]);
    sumOutSpeedCubedTorqueDt += 0.5 * (w0 * t0 * t0 * t0 + w1 * t1 * t1 * t1) * dt;
    sumOutSpeedAbsDt += 0.5 * (w0 + w1) * dt;
  }

  const denom = Math.max(totalDt, 1e-5);
  const gearboxEqTorqueNm =
    sumOutSpeedAbsDt > 1e-4 ? Math.cbrt(sumOutSpeedCubedTorqueDt / sumOutSpeedAbsDt) : loadPeakTorqueNm * 0.5;

  const loadSummary: AutoSizerLoadSummary = {
    loadSideInertiaKgCm2: parseFloat(loadSideInertiaKgCm2.toFixed(2)),
    loadPeakSpeedRpm: parseFloat(loadPeakSpeedRpm.toFixed(1)),
    loadPeakTorqueNm: parseFloat(loadPeakTorqueNm.toFixed(2)),
    staticHoldingTorqueNm: parseFloat(staticHoldingTorqueNm.toFixed(2)),
    cycleTimeSec: parseFloat(evalRes.cycleTimeSec.toFixed(3))
  };

  // Resolve environment & electrical parameters
  const ambientTemp = p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40;
  const altitude = Number(p.altitude) || 1000;
  const axisSupplyV = Number(p.supplyVoltage || gp.supplyVoltage || 400);
  const fallbackBusV = resolveAxisBusVoltage(p, gp);
  const cableLenM = Number(p.cableLength) || 25;
  const cableSecMm2 = Number(p.cableCrossSection) || 2.5;
  const hoursPerYear = Math.max(100, options.operatingHoursPerYear ?? Number(gp.operatingHoursPerYear || 4000));
  const elecRate = Math.max(0.01, options.electricityCostPerKwh ?? Number(gp.electricityCostPerKwh || 0.22));
  const maxInertiaRatio = Math.max(0.5, options.maxInertiaRatio ?? 10);
  const minThermalHeadroom = Math.max(0, Math.min(80, options.minThermalHeadroomPercent ?? 15));
  const includeDirect = options.includeDirectDrive !== false;
  const maxResults = Math.max(1, options.maxResults ?? 12);

  // Filter catalog subsets
  const motors = catalogs.motors.filter(
    (m) => !options.motorVendor || options.motorVendor === 'All' || m.vendor === options.motorVendor
  );
  const filteredGearboxes = catalogs.gearboxes.filter(
    (g) =>
      g.vendor !== 'Direct Drive' &&
      (!options.gearboxVendor || options.gearboxVendor === 'All' || g.vendor === options.gearboxVendor)
  );
  const gearboxChoices: Array<GearboxSpec | null> = includeDirect
    ? [null, ...filteredGearboxes]
    : filteredGearboxes;
  const drives = catalogs.drives.filter(
    (d) => !options.driveVendor || options.driveVendor === 'All' || d.vendor === options.driveVendor
  );

  // Precompute thermal derating by insulation class + pre-filter eligible drives by supply voltage
  const deratingCache = new Map<string, number>();
  const getDerating = (insClass?: string) => {
    const key = insClass || 'Class F (155°C)';
    let val = deratingCache.get(key);
    if (val === undefined) {
      val = calculateThermalDerating(ambientTemp, altitude, key);
      deratingCache.set(key, val);
    }
    return val;
  };

  const voltageMatchedDrives = drives
    .filter((d) => !d.supplyVoltage || Math.abs(d.supplyVoltage - axisSupplyV) <= 80)
    .sort((a, b) => (a.ratedOutputCurrent || a.maxCurrent * 0.45) - (b.ratedOutputCurrent || b.maxCurrent * 0.45));

  // Bottleneck tracking for actionable empty-state diagnostics
  let evaluatedCombinations = 0;
  let rejectedGearbox = 0;
  let rejectedSpeed = 0;
  let rejectedThermal = 0;
  let rejectedPeakTorque = 0;
  let rejectedInertia = 0;
  let rejectedBrake = 0;
  let rejectedVoltage = 0;
  let rejectedDrive = 0;

  const rawCandidates: Array<Omit<AutoSizerCandidate, 'score'>> = [];

  for (let gIdx = 0; gIdx < gearboxChoices.length; gIdx++) {
    const gb = gearboxChoices[gIdx];
    const ratio = gb ? Math.max(0.1, gb.ratio) : 1;
    const eff = gb ? Math.max(0.3, Math.min(1, gb.efficiency / 100)) : 1;
    const gbInertiaKgCm2 = gb ? Math.max(0, gb.inertia || 0) : 0;
    const gbInertiaKgM2 = gbInertiaKgCm2 / 10000;
    const peakMotorSpeedRpm = loadPeakSpeedRpm * ratio;

    // Fast gearbox mechanical pre-checks
    if (gb) {
      if (gb.maxInputSpeed && peakMotorSpeedRpm > gb.maxInputSpeed) {
        rejectedGearbox += motors.length;
        continue;
      }
      if (gb.nominalTorque && gearboxEqTorqueNm > gb.nominalTorque) {
        rejectedGearbox += motors.length;
        continue;
      }
      if (gb.maxAccelerationTorque && loadPeakTorqueNm > gb.maxAccelerationTorque) {
        rejectedGearbox += motors.length;
        continue;
      }
    }

    const reflectedLoadKgCm2 = loadSideInertiaKgCm2 / (ratio * ratio);
    const totalReflectedWithoutMotorKgCm2 = reflectedLoadKgCm2 + gbInertiaKgCm2;

    // Precompute load-reflected torque at motor shaft (excluding motor rotor inertia)
    const loadReflTorqueArr = new Float64Array(nPts);
    for (let k = 0; k < nPts; k++) {
      const tOut = loadTorqueOutArr[k];
      const w = loadOmegaArr[k];
      const pOut = tOut * w;
      loadReflTorqueArr[k] = pOut >= 0 ? tOut / (ratio * eff) : (tOut * eff) / ratio;
    }

    const gbLoadUtilPercent =
      gb && gb.nominalTorque
        ? (gearboxEqTorqueNm / gb.nominalTorque) * 100
        : gb && gb.maxAccelerationTorque
          ? (loadPeakTorqueNm / gb.maxAccelerationTorque) * 100
          : 0;

    for (let mIdx = 0; mIdx < motors.length; mIdx++) {
      const motor = motors[mIdx];
      evaluatedCombinations++;

      if (peakMotorSpeedRpm > motor.peakSpeed) {
        rejectedSpeed++;
        continue;
      }

      const brakeInertiaKgCm2 = motor.hasBrakeOption ? Math.max(0, motor.brakeInertia || 0) : 0;
      const motorTotalInertiaKgCm2 = Math.max(0.01, motor.inertia + brakeInertiaKgCm2);
      const inertiaRatio = totalReflectedWithoutMotorKgCm2 / motorTotalInertiaKgCm2;
      const allowedInertia = Math.min(maxInertiaRatio, motor.allowableInertiaRatio || maxInertiaRatio);
      if (inertiaRatio > allowedInertia) {
        rejectedInertia++;
        continue;
      }

      if (options.requireHoldingBrake) {
        const reqBrakeTorque = (staticHoldingTorqueNm / (ratio * Math.max(0.3, eff))) * 1.5;
        if (!motor.hasBrakeOption || (motor.brakeTorque || 0) < reqBrakeTorque) {
          rejectedBrake++;
          continue;
        }
      }

      // Compute exact motor shaft torque waveform with motor + gearbox inertia
      const jRotKgM2 = motorTotalInertiaKgCm2 / 10000 + gbInertiaKgM2;
      let sumTSqDt = 0;
      let sumSpeedSqDt = 0;
      let peakTorqueNm = 0;
      let sumMotorPowerW = 0;

      for (let k = 0; k < nPts; k++) {
        const alphaMotor = loadAlphaArr[k] * ratio;
        const tMotor = loadReflTorqueArr[k] + jRotKgM2 * alphaMotor;
        const absT = Math.abs(tMotor);
        if (absT > peakTorqueNm) peakTorqueNm = absT;

        if (k < nPts - 1) {
          const dt = dtArr[k];
          if (dt <= 0) continue;
          const alphaNext = loadAlphaArr[k + 1] * ratio;
          const tNext = loadReflTorqueArr[k + 1] + jRotKgM2 * alphaNext;
          const spd0 = loadRpmArr[k] * ratio;
          const spd1 = loadRpmArr[k + 1] * ratio;
          sumTSqDt += 0.5 * (tMotor * tMotor + tNext * tNext) * dt;
          sumSpeedSqDt += 0.5 * (spd0 * spd0 + spd1 * spd1) * dt;
          const p0 = Math.max(0, tMotor * loadOmegaArr[k] * ratio);
          const p1 = Math.max(0, tNext * loadOmegaArr[k + 1] * ratio);
          sumMotorPowerW += 0.5 * (p0 + p1) * dt;
        }
      }

      const rmsTorqueNm = Math.sqrt(sumTSqDt / denom);
      const rmsSpeedRpm = Math.sqrt(sumSpeedSqDt / denom);

      if (peakTorqueNm > motor.peakTorque) {
        rejectedPeakTorque++;
        continue;
      }

      const derating = getDerating(motor.insulationClass);
      const deratedRatedTorque = motor.ratedTorque * derating;
      const thermalLimitTorque = deratedRatedTorque * (1 - minThermalHeadroom / 100);
      if (rmsTorqueNm > thermalLimitTorque) {
        rejectedThermal++;
        continue;
      }

      // Find smallest adequate drive (preferring same vendor when requested or as tie-breaker)
      const driveCandidates = options.sameVendorMotorDrive
        ? voltageMatchedDrives.filter((d) => d.vendor === motor.vendor)
        : voltageMatchedDrives;

      let chosenDrive: DriveSpec | null = null;
      let chosenDriveCheck: ReturnType<typeof calculateDriveCurrentVerification> | null = null;

      // Two-pass preference: same vendor first, then any vendor (unless strict sameVendorMotorDrive)
      const passes = options.sameVendorMotorDrive ? [true] : [true, false];
      for (const sameOnly of passes) {
        for (let dIdx = 0; dIdx < driveCandidates.length; dIdx++) {
          const drv = driveCandidates[dIdx];
          if (sameOnly && drv.vendor !== motor.vendor) continue;
          if (!sameOnly && drv.vendor === motor.vendor) continue;
          const pwmKhz = drv.pwmFrequency ?? 8;
          const check = calculateDriveCurrentVerification(
            motor,
            drv,
            rmsTorqueNm,
            peakTorqueNm,
            pwmKhz,
            ambientTemp,
            altitude
          );
          if (check.isContinuousPass && check.isPeakPass) {
            chosenDrive = drv;
            chosenDriveCheck = check;
            break;
          }
        }
        if (chosenDrive) break;
      }

      if (!chosenDrive || !chosenDriveCheck) {
        rejectedDrive++;
        continue;
      }

      const resolvedBusV =
        chosenDrive.nominalBusVoltage && chosenDrive.nominalBusVoltage >= 48
          ? chosenDrive.nominalBusVoltage
          : fallbackBusV;
      const cableResOhm = calculatePwmAndCableEffects(
        chosenDrive.ratedOutputCurrent || chosenDrive.maxCurrent * 0.45,
        chosenDrive.pwmFrequency ?? 8,
        cableLenM,
        cableSecMm2,
        resolvedBusV
      ).cableResistanceOhm;

      const envCheck = calculateVoltageSpeedEnvelope(
        motor,
        resolvedBusV,
        peakMotorSpeedRpm,
        peakTorqueNm,
        cableResOhm
      );
      if (!envCheck.isVoltageCompliant) {
        rejectedVoltage++;
        continue;
      }

      const avgDutyKw = sumMotorPowerW / denom / 1000;
      const dutyFactor = Math.max(0.05, Math.min(1, avgDutyKw / Math.max(0.1, motor.ratedPower)));
      const purchaseCostEst =
        (motor.costIndex || 1.0) * 850 + (gb ? 550 : 0) + (chosenDrive.ratedOutputCurrent || 5) * 45;
      const lcc = calculateMotorLifeCycleCost(
        motor.ratedPower,
        motor.efficiency,
        hoursPerYear,
        10,
        elecRate,
        purchaseCostEst,
        40,
        dutyFactor
      );

      const totalMassKg = (motor.motorMass || 0) + (gb?.mass || 0) + (chosenDrive.weight || 0);
      const costIndex = (motor.costIndex || 1.0) + (gb ? 0.65 : 0) + (chosenDrive.ratedOutputCurrent || 5) * 0.04;
      const thermalUtilizationPercent = deratedRatedTorque > 0 ? (rmsTorqueNm / deratedRatedTorque) * 100 : 999;
      const peakTorqueUtilizationPercent = motor.peakTorque > 0 ? (peakTorqueNm / motor.peakTorque) * 100 : 999;

      rawCandidates.push({
        id: `${gb ? gb.model : 'DIRECT'}__${motor.model}__${chosenDrive.model}`,
        gearbox: gb,
        motor,
        drive: chosenDrive,
        ratio,
        rmsTorqueNm: parseFloat(rmsTorqueNm.toFixed(2)),
        peakTorqueNm: parseFloat(peakTorqueNm.toFixed(2)),
        rmsSpeedRpm: Math.round(rmsSpeedRpm),
        peakSpeedRpm: Math.round(peakMotorSpeedRpm),
        thermalUtilizationPercent: parseFloat(thermalUtilizationPercent.toFixed(1)),
        peakTorqueUtilizationPercent: parseFloat(peakTorqueUtilizationPercent.toFixed(1)),
        inertiaRatio: parseFloat(inertiaRatio.toFixed(2)),
        voltageMarginPercent: envCheck.voltageMarginPercent,
        driveContinuousUtilPercent: parseFloat(chosenDriveCheck.continuousUtilizationPercent.toFixed(1)),
        drivePeakUtilPercent: parseFloat(chosenDriveCheck.peakUtilizationPercent.toFixed(1)),
        gearboxLoadUtilPercent: parseFloat(gbLoadUtilPercent.toFixed(1)),
        tenYearEnergyCostEur: lcc.total10YearEnergyCostEuro,
        annualEnergyKwh: lcc.annualEnergyKwh,
        totalMassKg: parseFloat(totalMassKg.toFixed(2)),
        costIndex: parseFloat(costIndex.toFixed(2)),
        patch: buildDrivetrainPatch(gb, motor, chosenDrive)
      });
    }
  }

  // Score compliant candidates (0-100) using objective weights
  const minEnergy = rawCandidates.reduce((m, c) => Math.min(m, c.tenYearEnergyCostEur), Infinity);
  const maxEnergy = rawCandidates.reduce((m, c) => Math.max(m, c.tenYearEnergyCostEur), 0);
  const minCost = rawCandidates.reduce((m, c) => Math.min(m, c.costIndex), Infinity);
  const maxCost = rawCandidates.reduce((m, c) => Math.max(m, c.costIndex), 0);
  const minMass = rawCandidates.reduce((m, c) => Math.min(m, c.totalMassKg), Infinity);
  const maxMass = rawCandidates.reduce((m, c) => Math.max(m, c.totalMassKg), 0);

  const weights: Record<AutoSizerObjective, { thermal: number; inertia: number; energy: number; compact: number; margin: number }> = {
    balanced: { thermal: 0.25, inertia: 0.25, energy: 0.2, compact: 0.15, margin: 0.15 },
    energy: { thermal: 0.15, inertia: 0.15, energy: 0.5, compact: 0.1, margin: 0.1 },
    compact: { thermal: 0.15, inertia: 0.15, energy: 0.1, compact: 0.5, margin: 0.1 },
    dynamics: { thermal: 0.15, inertia: 0.5, energy: 0.1, compact: 0.05, margin: 0.2 }
  };
  const w = weights[options.objective];

  const scored: AutoSizerCandidate[] = rawCandidates
    .map((c) => {
      // Ideal thermal utilization around 60-75% (not dangerously near 100%, not grossly oversized at 5%)
      const thermalScore = clamp01(1 - Math.abs(c.thermalUtilizationPercent - 68) / 68);
      // Ideal inertia ratio near 1.0 - 3.0
      const inertiaScore = c.inertiaRatio <= 3 ? 1 - Math.abs(c.inertiaRatio - 1) * 0.05 : clamp01(1 - (c.inertiaRatio - 3) / 10);
      const energySpan = Math.max(1, maxEnergy - minEnergy);
      const energyScore = maxEnergy > minEnergy ? clamp01(1 - (c.tenYearEnergyCostEur - minEnergy) / energySpan) : 1;
      const costSpan = Math.max(0.01, maxCost - minCost);
      const massSpan = Math.max(0.1, maxMass - minMass);
      const compactScore =
        0.6 * (maxCost > minCost ? clamp01(1 - (c.costIndex - minCost) / costSpan) : 1) +
        0.4 * (maxMass > minMass ? clamp01(1 - (c.totalMassKg - minMass) / massSpan) : 1);
      const marginScore = clamp01(Math.min(c.voltageMarginPercent, 40) / 40);

      const score = Math.round(
        100 *
          (w.thermal * thermalScore +
            w.inertia * inertiaScore +
            w.energy * energyScore +
            w.compact * compactScore +
            w.margin * marginScore)
      );
      return { ...c, score: Math.max(0, Math.min(100, score)) };
    })
    .sort((a, b) => b.score - a.score || a.costIndex - b.costIndex);

  const diagnostics: string[] = [];
  if (scored.length === 0) {
    if (evaluatedCombinations === 0 && rejectedGearbox > 0) {
      diagnostics.push('All gearboxes exceeded speed, nominal torque (T2N), or acceleration torque (T2B) limits.');
    }
    if (rejectedThermal > 0) {
      diagnostics.push(`${rejectedThermal} pairs failed S1 thermal torque limit (try lowering min thermal headroom or increasing ratio).`);
    }
    if (rejectedPeakTorque > 0) {
      diagnostics.push(`${rejectedPeakTorque} pairs exceeded motor S3 peak torque limit.`);
    }
    if (rejectedInertia > 0) {
      diagnostics.push(`${rejectedInertia} pairs exceeded max inertia mismatch ratio (JL/JM <= ${maxInertiaRatio}:1).`);
    }
    if (rejectedSpeed > 0) {
      diagnostics.push(`${rejectedSpeed} pairs exceeded motor peak speed rating.`);
    }
    if (rejectedVoltage > 0) {
      diagnostics.push(`${rejectedVoltage} pairs exceeded DC bus voltage-speed envelope (${fallbackBusV} Vdc).`);
    }
    if (rejectedDrive > 0) {
      diagnostics.push(`${rejectedDrive} pairs had no compliant servo drive in the selected vendor/voltage range.`);
    }
    if (rejectedBrake > 0) {
      diagnostics.push(`${rejectedBrake} pairs failed the vertical holding brake safety factor (S >= 1.5).`);
    }
    if (diagnostics.length === 0) {
      diagnostics.push('No drivetrain combination satisfied all selected constraints.');
    }
  }

  return {
    candidates: scored.slice(0, maxResults),
    evaluatedCombinations,
    compliantCombinations: scored.length,
    diagnostics,
    loadSummary
  };
}
