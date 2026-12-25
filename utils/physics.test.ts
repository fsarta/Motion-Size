import { describe, it, expect } from 'vitest';
import { 
  calculateInertiaPhysics, 
  InertiaComponent,
  calculateAxisDynamics,
  calculateThermalDerating,
  getDetailedThermalDerating,
  calculateOptimalGearboxRatio,
  calculateMaxStop,
  solveScaraIK,
  calculateEquivalentBearingLife,
  calculateTwoMassResonance,
  simulateDynamicThermalProfile,
  calculateMotorCableSizing,
  calculateSharedDcBusEnergy,
  findOptimalGearboxRatios,
  calculateBallScrewFatigue,
  calculateTimingBeltTension,
  calculateRackPinionFatigue,
  calculateLinearMotorDynamics,
  calculateFunctionalSafetyLimits,
  calculateHoldingBrakeVerification,
  calculatePwmAndCableEffects,
  calculateMotorLifeCycleCost,
  calculateVoltageSpeedEnvelope,
  calculateDriveCurrentVerification,
  calculateRegenEnergyAndResistor
} from './physics';
import { getDefaultUnitForSystem, getUnitsForType } from './unitConversion';
import { simulateFlyingShearProfile, simulateRotaryKnifeProfile } from './motionSynchronism';
import { MotionLaws, generate7SegmentSCurve } from './motionLaws';
import { simulateMotion } from '../engines/motionWorker';
import { evaluateAxisMotionProfile } from './motionSimulation';
import { generatePlcMotionCode } from './plcExport';
import { exportCustomCatalog, importCustomCatalog, defaultDriveCatalog } from '../catalogData';
import { parseScopeTraceCsv } from './traceIngestion';
import { exportCamTableToDXF, exportMotionProfileToCSV, exportProjectToCSV } from './exportUtils';
import { TreeNode } from '../types';

describe('Physics Utilities', () => {
  it('calculates solid cylinder inertia correctly', () => {
    const comp: InertiaComponent = {
      id: '1', name: 'Cyl', type: 'Solid Cylinder', quantity: 1, ratio: 1,
      mass: 0, volume: 0, material: 'Steel', density: 7850,
      d1: 10, d2: 0, h: 100, w: 0, l: 0, r_offset: 0, inertia: 0
    };
    const result = calculateInertiaPhysics(comp);
    expect(result.mass).toBeGreaterThan(0);
    expect(result.inertia).toBeGreaterThan(0);
    expect(result.inertia).toBeCloseTo(0.007706, 3);
  });

  it('calculates hollow cylinder inertia correctly', () => {
    const comp: InertiaComponent = {
      id: '2', name: 'HCyl', type: 'Hollow Cylinder', quantity: 1, ratio: 1,
      mass: 0, volume: 0, material: 'Steel', density: 7850,
      d1: 20, d2: 10, h: 100, w: 0, l: 0, r_offset: 0, inertia: 0
    };
    const result = calculateInertiaPhysics(comp);
    expect(result.inertia).toBeGreaterThan(0);
  });

  it('calculates block inertia correctly', () => {
    const comp: InertiaComponent = {
      id: '3', name: 'Block', type: 'Cuboid', quantity: 1, ratio: 1,
      mass: 0, volume: 0, material: 'Steel', density: 7850,
      d1: 0, d2: 0, h: 50, w: 50, l: 100, r_offset: 0, inertia: 0
    };
    const result = calculateInertiaPhysics(comp);
    expect(result.inertia).toBeGreaterThan(0);
  });

  it('correctly reflects translating linear mass to rotary inertia for ball screw', () => {
    // 50 kg mass on a 10 mm/rev ball screw with a 5:1 gearbox
    // r_eff = 0.010 / (2 * pi) = 0.00159155 m
    // J_mass_load_side = 50 * (0.00159155)^2 = 0.00012665 kg*m^2 = 1.2665 kg*cm^2
    // With gearbox ratio 5:1 -> J_refl = 1.2665 / 25 = 0.05066 kg*cm^2
    const dynamics = calculateAxisDynamics({
      axisUsage: 'Linear',
      mechanismType: 'Ball Screw',
      screwLead: 10,
      massLoad: 50,
      gearboxRatio: 5,
      motorInertia: 1.0,
      gearboxInertia: 0.1
    });

    expect(dynamics.massInertiaKgCm2).toBeCloseTo(1.2665, 3);
    expect(dynamics.reflectedLoadInertiaKgCm2).toBeCloseTo(1.2665 / 25, 3);
    expect(dynamics.totalInertiaKgCm2).toBeGreaterThan(1.1); // motor + gb + load
    expect(dynamics.totalInertiaKgM2).toBeCloseTo(dynamics.totalInertiaKgCm2 * 0.0001, 6);
  });

  it('calculates gravitational torque for vertical axis', () => {
    // 10 kg mass on vertical axis (inclineAngle = 90 deg)
    // Ball screw lead = 10 mm, gearbox = 1:1
    // F_gravity = 10 * 9.80665 = 98.0665 N
    // r_eff = 0.01 / (2*pi) = 0.0015915 m
    // T_gravity = 98.0665 * 0.0015915 = 0.156 Nm
    const dynamics = calculateAxisDynamics({
      axisUsage: 'Linear',
      mechanismType: 'Ball Screw',
      screwLead: 10,
      massLoad: 10,
      inclineAngle: 90,
      gearboxRatio: 1
    });

    expect(dynamics.gravityForceN).toBeCloseTo(98.07, 1);
    expect(dynamics.gravityTorqueNm).toBeCloseTo(0.156, 3);
  });

  it('evaluates thermal derating above 40 C', () => {
    expect(calculateThermalDerating(40)).toBe(1.0);
    expect(calculateThermalDerating(30)).toBe(1.0);
    // IEC 60034-1 Class F (rated 140°C): sqrt((140-T)/100)
    expect(calculateThermalDerating(50)).toBeCloseTo(0.949, 2);
    expect(calculateThermalDerating(60)).toBeCloseTo(0.894, 2);
  });

  it('calculates max-stop stopping distance and time', () => {
    const result = calculateMaxStop(0.005, 3000, 15, 0.5, 10, 5, true);
    expect(result.stopTimeSec).toBeGreaterThan(0);
    expect(result.stopDistanceMm).toBeGreaterThan(0);
    expect(result.stopTimeSec).toBeLessThan(1.0); // stopping in fractions of a second
  });

  it('calculates SCARA inverse kinematics accurately', () => {
    const l1 = 300, l2 = 250;
    // Test point at (x=300, y=250)
    const ik = solveScaraIK(300, 250, 50, 0, l1, l2);
    expect(ik.reachable).toBe(true);
    expect(ik.zMm).toBe(50);
  });

  it('validates VDI 2143 motion laws boundary conditions', () => {
    // Poly5 at start and end
    const [s0, v0, a0] = MotionLaws['Poly5'](0);
    expect(s0).toBe(0);
    expect(v0).toBe(0);
    expect(a0).toBe(0);

    const [s1, v1, a1] = MotionLaws['Poly5'](1);
    expect(s1).toBeCloseTo(1, 4);
    expect(v1).toBeCloseTo(0, 4);
    expect(a1).toBeCloseTo(0, 4);

    // Modified Trapezoid at start and end
    const [mtS0, mtV0] = MotionLaws['Modified Trapezoid'](0);
    expect(mtS0).toBe(0);
    expect(mtV0).toBe(0);

    const [mtS1, mtV1] = MotionLaws['Modified Trapezoid'](1);
    expect(mtS1).toBeCloseTo(1, 4);
    expect(mtV1).toBeCloseTo(0, 4);
  });

  it('verifies S-Curve ends at rest when moving point to point', () => {
    const points = simulateMotion(
      [{ id: '1', type: 'S-Curve', duration: 1, distance: 100, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'velocity' }],
      0.005, 'Time Based', 1, null, 0.1, 0.95, 0, undefined, 'Linear', 10
    );

    expect(points.length).toBeGreaterThan(10);
    const startPoint = points[0];
    const endPoint = points[points.length - 1];

    expect(startPoint.vel).toBeCloseTo(0, 3);
    expect(endPoint.vel).toBeCloseTo(0, 3);
    expect(endPoint.pos).toBeCloseTo(100, 1);
  });

  it('calculates ISO 281 theoretical bearing life (L10h) correctly', () => {
    // When operating at catalog radial load and speed, life equals nominal catalog life
    const nominalRes = calculateEquivalentBearingLife(20000, 1000, 3000, 1000, 3000, 'ball');
    expect(nominalRes.lifeHours).toBe(20000);
    expect(nominalRes.status).toBe('optimal');

    // When operating at half the permissible radial load, life increases by (1000/500)^3 = 8x
    const halfLoadRes = calculateEquivalentBearingLife(10000, 1000, 3000, 500, 3000, 'ball');
    expect(halfLoadRes.lifeHours).toBe(80000);

    // When severely overloaded, life drops below 10000h and triggers critical status
    const overloadedRes = calculateEquivalentBearingLife(20000, 1000, 3000, 2000, 3000, 'ball');
    expect(overloadedRes.lifeHours).toBeLessThan(5000);
    expect(overloadedRes.status).toBe('critical');
    expect(overloadedRes.warningMessage).toBeDefined();
  });

  it('calculates 2-mass resonance and notch filter frequencies correctly', () => {
    // 2.5 kg·cm² motor, 7.5 kg·cm² load, 10 Nm/arcmin stiffness
    const res = calculateTwoMassResonance(2.5, 7.5, 10);
    expect(res.inertiaRatio).toBe(3);
    expect(res.resonanceFreqHz).toBeGreaterThan(res.antiResonanceFreqHz);
    expect(res.notchFilter.centerFrequencyHz).toBe(res.resonanceFreqHz);
    expect(res.frequencyResponse.length).toBeGreaterThan(20);
    expect(res.status).toBeDefined();
  });

  it('simulates dynamic thermal 2-body ODE model correctly', () => {
    const therm = simulateDynamicThermalProfile(
      7.5, // rated torque
      18.0, // peak torque
      40, // ambient
      'Class F (155°C)',
      5.0
    );
    expect(therm.timeSeries.length).toBeGreaterThan(10);
    expect(therm.maxWindingTempC).toBeGreaterThan(40);
    expect(therm.maxWindingTempC).toBeGreaterThan(therm.maxFrameTempC); // winding warms faster than frame
    expect(therm.tempMarginC).toBeDefined();
  });

  it('calculates industrial motor cable sizing and voltage drop', () => {
    const cable = calculateMotorCableSizing(8.5, 22.0, 20.0, 400.0, 8.0, 40.0);
    expect(cable.recommendedSectionMm2).toBeGreaterThanOrEqual(1.5);
    expect(cable.voltageDropPercent).toBeLessThan(3.0);
    expect(cable.isCompliant).toBe(true);
    expect(cable.copperHeatLossWatts).toBeGreaterThan(0);
  });

  it('calculates shared DC bus multi-axis power and capacitor sizing', () => {
    const axisA = { axisName: 'Axis 1', timePoints: [0, 1, 2], powerWatts: [1500, 2000, -1800] };
    const axisB = { axisName: 'Axis 2', timePoints: [0, 1, 2], powerWatts: [-600, 1200, -900] };
    const busRes = calculateSharedDcBusEnergy([axisA, axisB], 2.0);

    expect(busRes.totalMotoringEnergyKj).toBeGreaterThan(0);
    expect(busRes.totalBrakingEnergyKj).toBeGreaterThan(0);
    expect(busRes.requiredCapacitorModuleUf).toBeGreaterThan(0);
    expect(busRes.annualEnergySavedKwh).toBeGreaterThanOrEqual(0);
  });

  it('finds optimal gearbox ratios via automated scanner', () => {
    const dummyCatalog = [
      { vendor: 'Wittenstein', model: 'NP015S-3', ratio: 3, efficiency: 97, mass: 1.5, nominalTorque: 50, maxAccelerationTorque: 80, maxInputSpeed: 6000 },
      { vendor: 'Wittenstein', model: 'NP015S-5', ratio: 5, efficiency: 97, mass: 1.5, nominalTorque: 60, maxAccelerationTorque: 95, maxInputSpeed: 6000 },
      { vendor: 'Wittenstein', model: 'NP015S-10', ratio: 10, efficiency: 97, mass: 1.8, nominalTorque: 70, maxAccelerationTorque: 110, maxInputSpeed: 6000 },
    ];
    const opts = findOptimalGearboxRatios(dummyCatalog, 50, 2.5, 1000, 2000, 15);
    expect(opts.length).toBeGreaterThan(0);
    expect(opts[0].overallScore).toBeGreaterThan(0);
    expect(opts[0].badge).toBe('Best Overall');
  });

  it('calculates ball screw critical whirling speed and buckling load (ISO 3408)', () => {
    const bs = calculateBallScrewFatigue(25, 10, 800, 'fixed-simple', 2500, 900, 2000, 18500);
    expect(bs.criticalWhirlingSpeedRpm).toBeGreaterThan(1500);
    expect(bs.permissibleSpeedRpm).toBeLessThan(bs.criticalWhirlingSpeedRpm);
    expect(bs.eulerBucklingForceN).toBeGreaterThan(2500);
    expect(bs.bucklingSafetyFactor).toBeGreaterThan(1.0);
    expect(bs.nutFatigueLifeHours).toBeGreaterThan(1000);
  });

  it('calculates timing belt mounting preload and acoustic sonic frequency', () => {
    const belt = calculateTimingBeltTension(12.0, 60.0, 450.0, 32.0);
    expect(belt.tangentialForceN).toBeGreaterThan(0);
    expect(belt.installationPreloadN).toBeGreaterThan(belt.tangentialForceN);
    expect(belt.acousticFrequencyHz).toBeGreaterThan(10);
    expect(belt.safetyMarginPercent).toBeGreaterThan(0);
  });

  it('calculates rack and pinion fatigue safety factors (ISO 6336)', () => {
    const rp = calculateRackPinionFatigue(45.0, 2.0, 20, 24.0, 55);
    expect(rp.toothRootSafetySf).toBeGreaterThan(1.0);
    expect(rp.toothFlankPittingSafetySh).toBeGreaterThan(1.0);
    expect(rp.pinionPitchDiameterMm).toBe(40);
  });

  it('calculates direct-drive linear motor thrust and magnetic attraction', () => {
    const lin = calculateLinearMotorDynamics(25.0, 3.0, 25.0, 40.0);
    expect(lin.peakThrustN).toBeGreaterThan(lin.continuousThrustN);
    expect(lin.magneticAttractionForceN).toBeGreaterThan(lin.continuousThrustN * 2);
    expect(lin.linearGuideExtraLoadPercent).toBeGreaterThan(0);
  });

  it('calculates functional safety motion limits (ISO 13849-1 / IEC 62061)', () => {
    const safe = calculateFunctionalSafetyLimits(800.0, 45.0, 6000.0, 65.0, 18.0, 40.0);
    expect(safe.stoCoastingDistanceMm).toBeGreaterThan(safe.ss1StoppingDistanceMm); // STO coasts longer than active SS1
    expect(safe.brakeAbsorbedEnergyJoules).toBeGreaterThan(0);
    expect(safe.recommendedSafetyZoneMm).toBeGreaterThan(safe.ss1StoppingDistanceMm);
  });

  it('simulates flying shear and rotary knife electronic cam profiles', () => {
    const shear = simulateFlyingShearProfile(500, 600, 150, 0.15);
    expect(shear.slaveProfile.length).toBeGreaterThan(20);
    expect(shear.maxSlaveVelocityMmS).toBeGreaterThanOrEqual(600);

    const knife = simulateRotaryKnifeProfile(300, 400, 800);
    expect(knife.profile.length).toBeGreaterThan(20);
    expect(knife.maxAngularVelocityRpm).toBeGreaterThan(0);
  });

  it('evaluates VDI 2143 Cycloidal and Poly7 motion laws at boundaries', () => {
    const [s0, v0] = MotionLaws['Cycloidal'](0);
    expect(s0).toBeCloseTo(0, 4);
    expect(v0).toBeCloseTo(0, 4);

    const [s1, v1] = MotionLaws['Cycloidal'](1);
    expect(s1).toBeCloseTo(1, 4);
    expect(v1).toBeCloseTo(0, 4);

    const [sp0, vp0, ap0, jp0] = MotionLaws['Poly7'](0);
    expect(sp0).toBeCloseTo(0, 4);
    expect(vp0).toBeCloseTo(0, 4);
    expect(ap0).toBeCloseTo(0, 4);
    expect(jp0).toBeCloseTo(0, 4); // Zero jerk at start
  });

  it('generates an industrial 7-segment S-curve profile with limited jerk', () => {
    const res = generate7SegmentSCurve(150, 600, 3000, 30000, 0.005);
    expect(res.points.length).toBeGreaterThan(10);
    expect(res.totalDuration).toBeGreaterThan(0);
    expect(res.actualPeakVelocity).toBeGreaterThan(0);

    const lastPoint = res.points[res.points.length - 1];
    expect(lastPoint.pos).toBeCloseTo(150, 0);
    expect(lastPoint.vel).toBeCloseTo(0, 1);
  });

  it('calculates optimal gearbox ratio for dynamic inertia matching', () => {
    // JL = 25 kg*cm2, JM = 1.0 kg*cm2 -> exactDynamicRatio = sqrt(25/1) = 5.0
    const opt = calculateOptimalGearboxRatio(25, 1.0, 500, 3000);
    expect(opt.exactDynamicRatio).toBe(5.0);
    expect(opt.recommendedCatalogRatios.length).toBeGreaterThan(0);
    
    // Check that ratio 5 has the highest score
    const best = opt.recommendedCatalogRatios[0];
    expect(best.ratio).toBe(5);
    expect(best.inertiaRatio).toBe(1.0);
    expect(best.score).toBe(100);
  });

  it('evaluates IEC 60034 thermal derating with ambient temperature and altitude', () => {
    const derateStandard = getDetailedThermalDerating(40, 1000);
    expect(derateStandard.totalFactor).toBe(1.0);

    const derateHighAltitude = getDetailedThermalDerating(50, 2000);
    expect(derateHighAltitude.tempFactor).toBeLessThan(1.0);
    expect(derateHighAltitude.altitudeFactor).toBeLessThan(1.0);
    // Class F: sqrt(90/100) * (1 - 0.08) ≈ 0.873
    expect(derateHighAltitude.totalFactor).toBeLessThan(0.90);
  });

  it('exports and imports OEM custom component catalog in JSON format', () => {
    const jsonStr = exportCustomCatalog();
    expect(jsonStr).toContain('MotionSize-OEM-Catalog');

    const imported = importCustomCatalog(jsonStr);
    expect(imported.success).toBe(true);
    expect(imported.error).toBeUndefined();
  });

  it('verifies holding brake safety and emergency stopping distance (EN ISO 13849 / EN 81)', () => {
    const res = calculateHoldingBrakeVerification(3.5, 10.0, 3000, 0.005, 10, 5, 2000, 40);
    expect(res.safetyFactor).toBeCloseTo(2.86, 1);
    expect(res.isBrakeSafe).toBe(true);
    expect(res.freeCoastingDistanceMm).toBeGreaterThan(0);
    expect(res.totalEmergencyStoppingDistanceMm).toBeGreaterThan(res.freeCoastingDistanceMm);
    expect(res.isThermalSafe).toBe(true);

    // Unsafe brake scenario: required 8 Nm, brake rated 10 Nm -> S = 1.25 < 2.0
    const unsafe = calculateHoldingBrakeVerification(8.0, 10.0);
    expect(unsafe.isBrakeSafe).toBe(false);
  });

  it('evaluates PWM inverter derating, cable voltage drop, and reflection dV/dt (IEC 60034-18-41)', () => {
    const cableShort = calculatePwmAndCableEffects(10.0, 4.0, 10.0, 2.5, 540);
    expect(cableShort.pwmDeratingFactor).toBe(1.0);
    expect(cableShort.effectiveContinuousCurrentA).toBe(10.0);
    expect(cableShort.isVoltageDropAcceptable).toBe(true);
    expect(cableShort.isPeakVoltageSafe).toBe(true);

    const cableLong = calculatePwmAndCableEffects(10.0, 16.0, 80.0, 2.5, 540);
    expect(cableLong.pwmDeratingFactor).toBeLessThan(0.7);
    expect(cableLong.effectiveContinuousCurrentA).toBeLessThan(7.0);
    expect(cableLong.filterRecommendation).toContain('Sinusoidal');
  });

  it('calculates 10-year motor life cycle cost and efficiency class (IEC 60034-30-2)', () => {
    const lcc = calculateMotorLifeCycleCost(4.0, 93.0, 4000, 10, 0.20, 1200, 50);
    expect(lcc.efficiencyClass).toBe('IE5');
    const lccIe4 = calculateMotorLifeCycleCost(4.0, 91.5, 4000, 10, 0.20, 1200, 50);
    expect(lccIe4.efficiencyClass).toBe('IE4');
    expect(lcc.annualEnergyKwh).toBeGreaterThan(0);
    expect(lcc.totalLccEuro).toBeGreaterThan(lcc.annualElectricityCostEuro);
    expect(lcc.energyCostSharePercent).toBeGreaterThan(80); // Typically >80% is electricity
  });

  it('generates CAD DXF vector profiles and time-series CSV', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 90, y: 25 },
      { x: 180, y: 50 },
      { x: 270, y: 25 },
      { x: 360, y: 0 }
    ];
    const dxf = exportCamTableToDXF(points, 'Cam_Test', { isRotaryDiscCam: true, baseRadiusMm: 50 });
    expect(dxf).toContain('SECTION');
    expect(dxf).toContain('POLYLINE');
    expect(dxf).toContain('Cam_Test');
    expect(dxf).toContain('EOF');

    const csv = exportMotionProfileToCSV([
      { t: 0, masterPos: 0, pos: 0, vel: 0, acc: 0, jerk: 0, torque: 0 },
      { t: 0.1, masterPos: 3.6, pos: 5, vel: 50, acc: 500, jerk: 5000, torque: 3.2 }
    ], 'Axis_Test');
    expect(csv).toContain('Time (s)');
    expect(csv).toContain('Position');
    expect(csv).toContain('Motor Torque (Nm)');
  });

  it('evaluates centralized axis motion profiles with 4-quadrant efficiency and rotary/linear scaling', () => {
    const rotaryNode: TreeNode = {
      id: 'ax-rot',
      label: 'RotaryAxis',
      icon: 'axis',
      type: 'axis',
      parameters: {
        axisUsage: 'Rotary',
        mechanismType: 'Rotary Table',
        massLoad: 15,
        tableDiameter: 200,
        gearboxRatio: 10,
        gearboxEfficiency: 90,
        ratedTorque: 5,
        peakTorque: 15,
        ratedSpeed: 3000,
        peakSpeed: 5000,
        motorInertia: 1.5,
        motorRatedCurrent: 4,
        motionProfileData: JSON.stringify([
          { id: '1', type: 'S-Curve', duration: 0.5, distance: 180, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
          { id: '2', type: 'Dwell/Traverse', duration: 0.5, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
        ])
      }
    };

    const evalRot = evaluateAxisMotionProfile(rotaryNode, [rotaryNode], []);
    expect(evalRot.cycleTimeSec).toBeCloseTo(1.0, 2);
    expect(evalRot.metrics.peakSpeed).toBeGreaterThan(100);
    expect(evalRot.metrics.rmsTorque).toBeGreaterThan(0);
    expect(evalRot.rmsCurrentA).toBeGreaterThan(0);

    // 4-quadrant efficiency: regenerating load torque is attenuated by efficiency (< 1)
    const regenIdeal = simulateMotion(
      [{ id: '1', type: 'Dwell/Traverse', duration: 1, distance: 100, velocity: 100, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'velocity' }],
      0.005, 'Time Based', 5, null, 0, 1.0, -4.0, undefined, 'Linear', 10
    );
    const regenWithLoss = simulateMotion(
      [{ id: '1', type: 'Dwell/Traverse', duration: 1, distance: 100, velocity: 100, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'velocity' }],
      0.005, 'Time Based', 5, null, 0, 0.8, -4.0, undefined, 'Linear', 10
    );
    const midIdx = Math.floor(regenIdeal.length / 2);
    expect(Math.abs(regenWithLoss[midIdx].torque)).toBeLessThan(Math.abs(regenIdeal[midIdx].torque));
  });

  it('verifies voltage-speed saturation envelope, drive currents, gearbox resonance ratio & gravity-assist holding brake', () => {
    const motor = {
      ratedSpeed: 3000,
      peakSpeed: 6000,
      ratedTorque: 4.5,
      peakTorque: 14.0,
      ratedCurrent: 3.8,
      voltageConstant: 95,
      windingResistance: 1.8,
      windingInductance: 9.0,
      polePairs: 4
    };
    const lowSpeedEnv = calculateVoltageSpeedEnvelope(motor, 540, 1500, 8.0, 0.2, 0.9);
    expect(lowSpeedEnv.isVoltageCompliant).toBe(true);
    const highSpeedSat = calculateVoltageSpeedEnvelope(motor, 400, 5800, 13.0, 0.8, 0.85);
    expect(highSpeedSat.isVoltageCompliant).toBe(false);

    const driveCheckOk = calculateDriveCurrentVerification(motor, { ratedOutputCurrent: 6, maxCurrent: 15, pwmFrequency: 8 }, 3.2, 10.0, 8, 40);
    expect(driveCheckOk.isContinuousPass).toBe(true);
    expect(driveCheckOk.isPeakPass).toBe(true);

    const driveCheckDeratedFail = calculateDriveCurrentVerification(motor, { ratedOutputCurrent: 4.5, maxCurrent: 10, pwmFrequency: 4 }, 4.6, 12.0, 16, 55);
    expect(driveCheckDeratedFail.deratedContinuousCurrentA).toBeLessThan(4.5);
    expect(driveCheckDeratedFail.isContinuousPass).toBe(false);
    expect(driveCheckDeratedFail.isPeakPass).toBe(false);

    const resDirect = calculateTwoMassResonance(2.5, 25.0, 12.0, 0.05, 1);
    const resGeared = calculateTwoMassResonance(2.5, 25.0, 12.0, 0.05, 5);
    expect(resDirect.resonanceFreqHz).toBeGreaterThan(0);
    expect(resGeared.resonanceFreqHz).not.toBeCloseTo(resDirect.resonanceFreqHz, 1);

    // Vertical gravity-assisted holding brake: required 6 Nm vs 8 Nm brake -> S = 1.33 < 2.0 (unsafe)
    const unsafeBrake = calculateHoldingBrakeVerification(6.0, 8.0);
    const safeBrake = calculateHoldingBrakeVerification(6.0, 15.0);
    expect(unsafeBrake.isBrakeSafe).toBe(false);
    expect(safeBrake.isBrakeSafe).toBe(true);
  });

  it('generates valid PLC motion code across Siemens, Beckhoff, Rockwell & PLCopen and neutralizes CSV formulas', () => {
    const axisNode: TreeNode = {
      id: 'ax-plc',
      label: 'Z & <Gantry>',
      icon: 'axis',
      type: 'axis',
      parameters: {
        axisUsage: 'Linear',
        feedConstant: 10,
        gearboxRatio: 5,
        ratedSpeed: 3000,
        ratedTorque: 5.5,
        peakTorque: 16.0,
        motionProfileData: JSON.stringify([
          { id: '1', type: 'Trapezoidal', duration: 0.4, distance: 120, velocity: 400, accel: 2000, decel: 2000, jerk: 0, payload: 5, calcTarget: 'distance' }
        ])
      }
    };

    const siemens = generatePlcMotionCode(axisNode, 'siemens');
    expect(siemens.code).toContain('TO_PositioningAxis');

    const beckhoff = generatePlcMotionCode(axisNode, 'beckhoff');
    expect(beckhoff.code).toContain('<TcMotionPackage xmlns=');
    expect(beckhoff.code).toContain('</TcMotionPackage>');
    expect(beckhoff.code).toContain('PROGRAM PRG_');
    expect(beckhoff.code).not.toContain('END_PROGRAM');

    const rockwell = generatePlcMotionCode(axisNode, 'rockwell');
    expect(rockwell.code).toContain('<Programs Use="Context">');
    expect(rockwell.code).toContain('<Program Use="Context"');
    expect(rockwell.code).toContain('<Routines Use="Context">');
    expect(rockwell.code).toContain('MSO(Z____Gantry_,MS_Z____Gantry__Power);');
    expect(rockwell.code).toContain('MAM(Z____Gantry_,MS_Z____Gantry__Move,');

    const plcopen = generatePlcMotionCode(axisNode, 'plcopen');
    expect(plcopen.code).toContain('<inOutVars>');
    expect(plcopen.code).toContain('http://www.w3.org/1999/xhtml');

    const dangerousNode: TreeNode = {
      id: 'ax-csv',
      label: '=SUM(A1)',
      icon: 'axis',
      type: 'axis',
      parameters: {
        axisUsage: 'Linear',
        mechanismType: '+cmd|calc',
        motorVendor: '@evil',
        driveVendor: '-1+2'
      }
    };
    const csvOut = exportProjectToCSV([dangerousNode]);
    expect(csvOut).toContain(`"'=SUM(A1)"`);
    expect(csvOut).toContain(`"'+cmd|calc"`);
    expect(csvOut).toContain(`"'@evil"`);
    expect(csvOut).toContain(`"'-1+2"`);
  });

  it('checks single-pulse braking resistor overload in regen and shared DC bus calculators', () => {
    // High-power short braking pulse -> triggers single-pulse thermal overload
    const torques = Array(20).fill(-45);
    const speeds = Array(20).fill(3000); // P_regen ≈ 14.1 kW * 1s = 14,137 J in 10s cycle => P_cont = 1,414 W, E_pulse_cap ≈ 18 kJ
    const safePulse = calculateRegenEnergyAndResistor(torques, speeds, 0.05, 10, 560);
    expect(safePulse.peakPulseEnergyJoules).toBeGreaterThan(10000);
    expect(safePulse.recommendedResistorPowerW).toBeGreaterThanOrEqual(200);
    expect(safePulse.resistorPulseCapacityJoules).toBe(safePulse.recommendedResistorPowerW * 10);

    // Extreme single braking pulse on long cycle -> continuous average stays small (~200W) while 1 pulse exceeds 2000J cap
    const extremeTorques = Array(5).fill(-50);
    const extremeSpeeds = Array(5).fill(3000);
    const unsafePulse = calculateRegenEnergyAndResistor(extremeTorques, extremeSpeeds, 0.2, 60, 560);
    expect(unsafePulse.peakPulseEnergyJoules).toBeGreaterThan(unsafePulse.resistorPulseCapacityJoules);
    expect(unsafePulse.isPulseThermalSafe).toBe(false);
    expect(unsafePulse.pulseThermalUtilizationPercent).toBeGreaterThan(100);

    // Shared DC bus single-pulse reduction when installed bus capacitance absorbs excursion
    const axisCurves = [{ axisName: 'Lift', timePoints: [0, 0.5, 1.0, 5.0], powerWatts: [-8000, -8000, 1000, 1000] }];
    const noCap = calculateSharedDcBusEnergy(axisCurves, 5.0, 540, 680, 4000, 0.22, 0);
    const bigCap = calculateSharedDcBusEnergy(axisCurves, 5.0, 540, 680, 4000, 0.22, 100000);
    expect(noCap.peakPulseEnergyJoules).toBeGreaterThan(bigCap.peakPulseEnergyJoules);
    expect(bigCap.isPulseThermalSafe).toBe(true);
  });

  it('resolves SI/US global unit defaults and supports in/s³ linear jerk', () => {
    expect(getDefaultUnitForSystem('length', 'metric')).toBe('mm');
    expect(getDefaultUnitForSystem('length', 'imperial')).toBe('in');
    expect(getDefaultUnitForSystem('mass', 'imperial')).toBe('lb');
    expect(getDefaultUnitForSystem('torque', 'imperial')).toBe('lb-in');
    expect(getUnitsForType('linearJerk')).toContain('in/s³');
  });

  it('Wave 3 regressions: inertia ratio reflection, runaway max-stop, monotonic bearing life & voltage ceiling', () => {
    // 1. calculateInertiaPhysics divides by ratio^2
    const comp1: InertiaComponent = {
      id: 'r1', name: 'Cyl', type: 'Solid Cylinder', quantity: 1, ratio: 1,
      mass: 0, volume: 0, material: 'Steel', density: 7850,
      d1: 100, d2: 0, h: 100, w: 0, l: 0, r_offset: 0, inertia: 0
    };
    const comp2 = { ...comp1, id: 'r2', ratio: 2 };
    const j1 = calculateInertiaPhysics(comp1).inertia;
    const j2 = calculateInertiaPhysics(comp2).inertia;
    expect(j2).toBeCloseTo(j1 / 4, 4);

    // 2. calculateMaxStop returns Infinity on gravity runaway
    const runaway = calculateMaxStop(0.01, 1000, 2, 0.5, 10, 1, true, 5);
    expect(runaway.stopTimeSec).toBe(Infinity);
    expect(runaway.stopDistanceMm).toBe(Infinity);

    // 3. calculateEquivalentBearingLife is strictly monotonic across fa/fr = e
    const lifeBelow = calculateEquivalentBearingLife(20000, 1000, 3000, 500, 1500, 'ball', 149);
    const lifeAbove = calculateEquivalentBearingLife(20000, 1000, 3000, 500, 1500, 'ball', 151);
    expect(lifeAbove.equivalentRadialForceN).toBeGreaterThanOrEqual(lifeBelow.equivalentRadialForceN);
    expect(lifeAbove.lifeHours).toBeLessThanOrEqual(lifeBelow.lifeHours);

    // 4. calculateVoltageSpeedEnvelope returns 0 Nm when back-EMF exceeds available bus voltage
    const env = calculateVoltageSpeedEnvelope(
      { ratedTorque: 5, peakTorque: 15, ratedSpeed: 3000, peakSpeed: 10000, ratedCurrent: 4, voltageConstant: 120, torqueConstant: 1.5, windingResistance: 1, windingInductance: 5, polePairs: 4 },
      230,
      10000,
      5
    );
    expect(env.maxTorqueAtPeakSpeedNm).toBe(0);
    expect(env.isVoltageCompliant).toBe(false);
  });

  it('Wave 3 regressions: rest-to-rest S-Curve, Virtual Master camming, rotary knife, scope trace & Fanuc drives', () => {
    // Rest-to-rest S-Curve starts & ends at 0 velocity without mid-loop branch flip
    const scPts = simulateMotion(
      [{ id: 's1', type: 'S-Curve', duration: 1.0, distance: 200, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' }],
      0.01,
      'Time Based',
      1,
      null,
      0,
      1,
      0,
      undefined,
      'Linear',
      10
    );
    expect(scPts[0].vel).toBeCloseTo(0, 3);
    expect(scPts[scPts.length - 1].vel).toBeCloseTo(0, 3);
    expect(scPts[scPts.length - 1].pos).toBeCloseTo(200, 1);

    // Virtual Master Camming works when masterProfileData === null
    const vmPts = simulateMotion(
      [{ id: 'c1', type: 'Dwell/Traverse', duration: 1.0, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }],
      0.01,
      'Camming',
      1,
      null,
      0,
      1,
      0,
      {
        id: 'cam1',
        name: 'TestCam',
        masterRange: 360,
        sectors: [{ id: 'sec1', masterStart: 0, masterEnd: 360, slaveStart: 0, slaveEnd: 100, law: 'Poly5' }]
      },
      'Linear',
      10
    );
    expect(vmPts.length).toBeGreaterThan(10);
    expect(vmPts[0].pos).toBeCloseTo(0, 2);
    expect(vmPts[vmPts.length - 1].pos).toBeCloseTo(100, 1);

    // Rotary knife matches L/C ratios < 1 and > 2 with sync zone
    const rkShort = simulateRotaryKnifeProfile(200, 400, 600);
    const rkLong = simulateRotaryKnifeProfile(900, 400, 600);
    expect(rkShort.profile.some((pt) => pt.isSyncZone)).toBe(true);
    expect(rkLong.profile.some((pt) => pt.isSyncZone)).toBe(true);
    expect(rkShort.maxAngularVelocityRpm).toBeGreaterThan(rkLong.maxAngularVelocityRpm);

    // Scope trace converts m/s to motor RPM and populates warnings
    const csv = `time_s,vel [m/s]\n0,0\n0.1,1.0\n0.2,1.0\n0.3,0`;
    const trace = parseScopeTraceCsv(csv, 'test.csv', 10, 5);
    expect(trace.warnings.length).toBeGreaterThan(0);
    expect(trace.peakVelocityRpm).toBeCloseTo((1000 * 60 * 5) / 10, -1);

    // Also converts mm/s to motor RPM
    const csvMm = `time [s],speed (mm/s)\n0,0\n0.1,100\n0.2,100\n0.3,0`;
    const traceMm = parseScopeTraceCsv(csvMm, 'test_mm.csv', 10, 5);
    expect(traceMm.peakVelocityRpm).toBeCloseTo((100 * 60 * 5) / 10, -1);

    // Fanuc servo drives present in defaultDriveCatalog
    expect(defaultDriveCatalog.some((d) => d.vendor === 'Fanuc')).toBe(true);
  });
});
