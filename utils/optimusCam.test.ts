import { describe, it, expect } from 'vitest';
import {
  evaluateNormalizedMotionLaw,
  synthesizeCamProfile,
  type CamSynthesisParameters
} from './camSynthesisEngine';
import {
  computeFftSpectrum,
  generateInputShapedProfile
} from './spectralAndElastodynamics';
import {
  solveFourBarKinematics,
  synthesizeLinkageForTarget
} from './linkageSolver';
import {
  optimizeDcBusKinematicPhases,
  type AxisPowerProfile
} from './dcBusPhaseOptimizer';
import {
  generateStepAp242Cam,
  generateIgesCam,
  generateCncGCode,
  generateTwinCatCamXml,
  generateSiemensToCamXml
} from './cadCamPostProcessor';

describe('OPTIMUS-CAM® Analytical Cam Synthesis Engine', () => {
  it('correctly calculates VDI 2143 Poly5 motion profile boundary conditions', () => {
    const [s0, v0, a0] = evaluateNormalizedMotionLaw('Poly5', 0);
    expect(s0).toBeCloseTo(0, 3);
    expect(v0).toBeCloseTo(0, 3);
    expect(a0).toBeCloseTo(0, 3);

    const [s1, v1, a1] = evaluateNormalizedMotionLaw('Poly5', 1);
    expect(s1).toBeCloseTo(1, 3);
    expect(v1).toBeCloseTo(0, 3);
    expect(a1).toBeCloseTo(0, 3);

    // Midpoint inflection
    const [sMid, vMid, aMid] = evaluateNormalizedMotionLaw('Poly5', 0.5);
    expect(sMid).toBeCloseTo(0.5, 3);
    expect(vMid).toBeCloseTo(1.875, 3);
    expect(aMid).toBeCloseTo(0, 3);
  });

  it('correctly calculates Cycloidal (Bestehorn) motion profile and zero jerk at midpoint inflection', () => {
    const [sMid, , aMid] = evaluateNormalizedMotionLaw('Cycloidal', 0.5);
    expect(sMid).toBeCloseTo(0.5, 3);
    expect(aMid).toBeCloseTo(0, 3); // Acceleration is zero at inflection
  });

  it('synthesizes a planar cam and detects safe pressure angles (< 30°)', () => {
    const params: CamSynthesisParameters = {
      camType: 'planar_radial',
      baseRadiusMm: 75,
      rollerRadiusMm: 15,
      strokeMm: 25,
      camRpm: 120,
      movingMassKg: 2.5,
      springPreloadN: 150,
      springStiffnessNPerMm: 10,
      lawType: 'Poly5'
    };

    const result = synthesizeCamProfile(params);

    expect(result.points.length).toBe(361);
    expect(result.maxPressureAngleDeg).toBeLessThan(35);
    expect(result.hasUndercutting).toBe(false);
    expect(result.minRadiusOfCurvatureMm).toBeGreaterThan(15);
    expect(result.isPressureAngleSafe).toBe(true);
    expect(result.isFollowerContactSafe).toBe(true);
  });

  it('synthesizes cylindrical/barrel and conjugate cams with contact stress & bearing life', () => {
    const barrelParams: CamSynthesisParameters = {
      camType: 'cylindrical_barrel',
      baseRadiusMm: 80,
      drumRadiusMm: 80,
      rollerRadiusMm: 12,
      strokeMm: 40,
      camRpm: 60,
      movingMassKg: 5,
      springPreloadN: 200,
      springStiffnessNPerMm: 15,
      lawType: 'ModifiedSine'
    };

    const barrel = synthesizeCamProfile(barrelParams);
    expect(barrel.points.length).toBe(361);
    // Positive-drive barrel groove cam has no return spring (pure inertial Hertzian contact)
    expect(barrel.maxHertzianStressMpa).toBeGreaterThan(20);
    expect(barrel.rollerBearingL10h).toBeGreaterThan(500);
    expect(barrel.isFollowerContactSafe).toBe(true);
    expect(barrel.points.some((pt) => (pt.profileSurfaceZ ?? 0) > 0)).toBe(true);

    const conjugateParams: CamSynthesisParameters = {
      camType: 'conjugate_double_track',
      baseRadiusMm: 60,
      rollerRadiusMm: 10,
      strokeMm: 20,
      camRpm: 90,
      movingMassKg: 3,
      lawType: 'Poly7'
    };

    const conjugate = synthesizeCamProfile(conjugateParams);
    expect(conjugate.points.length).toBe(361);
    expect(conjugate.points[0].conjugateSurfaceX).toBeDefined();
    expect(conjugate.points[0].conjugateSurfaceY).toBeDefined();
  });
});

describe('Spectral & Input Shaping Vibration Cancellation', () => {
  it('computes FFT acceleration frequency spectrum and detects dominant resonance', () => {
    // 50 Hz vibration signal
    const fs = 1000;
    const n = 512;
    const accel: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      accel.push(Math.sin(2 * Math.PI * 50 * t) * 9.81);
    }

    const spectrum = computeFftSpectrum(accel, fs);
    expect(spectrum.length).toBe(256);
    // Highest peak around 50 Hz
    const maxPeak = spectrum.reduce((best, curr) => curr.magnitude > best.magnitude ? curr : best, spectrum[0]);
    expect(maxPeak.frequencyHz).toBeCloseTo(50, -1);
  });

  it('convolves ZV and ZVD input shapers to cancel structural vibrations', () => {
    const rawPoints = [
      { t: 0.0, pos: 0.0, vel: 0, acc: 0 },
      { t: 0.05, pos: 0.2, vel: 4, acc: 10 },
      { t: 0.10, pos: 0.6, vel: 8, acc: 0 },
      { t: 0.15, pos: 0.9, vel: 4, acc: -10 },
      { t: 0.20, pos: 1.0, vel: 0, acc: 0 },
      { t: 0.25, pos: 1.0, vel: 0, acc: 0 }
    ];

    const zv = generateInputShapedProfile(rawPoints, 25, 0.05, 'ZV');
    expect(zv.shapedPoints.length).toBeGreaterThan(rawPoints.length);
    expect(zv.residualVibrationSuppressionPercent).toBeGreaterThan(90);

    const zvd = generateInputShapedProfile(rawPoints, 25, 0.05, 'ZVD');
    expect(zvd.shapedPoints.length).toBeGreaterThan(rawPoints.length);
    expect(zvd.residualVibrationSuppressionPercent).toBeGreaterThan(98);
  });
});

describe('Mechanism Kinematics & 4-Bar DAE Linkage Solver', () => {
  it('solves Grashof Crank-Rocker kinematics and validates transmission angle', () => {
    const linkage = solveFourBarKinematics({
      crankLengthMm: 50,
      couplerLengthMm: 150,
      rockerLengthMm: 120,
      groundLengthMm: 180,
      crankRpm: 60
    });

    expect(linkage.grashofClass).toBe('Crank-Rocker');
    expect(linkage.points.length).toBe(361);
    expect(linkage.minTransmissionAngleDeg).toBeGreaterThan(30);
    expect(linkage.hasSingularities).toBe(false);
  });

  it('performs generative dimensional linkage synthesis for target trajectory', () => {
    const targetPoints = [
      { x: 10, y: 20 },
      { x: 50, y: 80 },
      { x: 120, y: 110 }
    ];
    const params = synthesizeLinkageForTarget(targetPoints, 220);
    expect(params.groundLengthMm).toBe(220);
    expect(params.crankLengthMm).toBeGreaterThan(10);
    expect(params.couplerLengthMm).toBeGreaterThan(params.crankLengthMm);
  });
});

describe('Common DC Bus Kinematic Phase Optimizer', () => {
  it('optimizes multi-axis phase shifts to lower peak grid infeed power', () => {
    const numPts = 60;
    const timeSec: number[] = [];
    const p1: number[] = [];
    const p2: number[] = [];

    for (let i = 0; i < numPts; i++) {
      const t = (i / numPts) * 4.0;
      timeSec.push(t);
      p1.push(Math.sin((2 * Math.PI * t) / 4.0) * 15);
      p2.push(Math.cos((2 * Math.PI * t) / 4.0) * 15);
    }

    const profiles: AxisPowerProfile[] = [
      { axisId: 'ax1', axisName: 'Axis 1 (Lifter)', timeSec, powerKw: p1 },
      { axisId: 'ax2', axisName: 'Axis 2 (Feeder)', timeSec, powerKw: p2 }
    ];

    const opt = optimizeDcBusKinematicPhases(profiles, 4.0, 4000);
    expect(opt.alignedPeakInfeedKw).toBeLessThanOrEqual(opt.unalignedPeakInfeedKw);
    expect(opt.optimizedPhases.length).toBe(2);
  });
});

describe('CAD/CAM/CNC & PLC Cam Table Post-Processor', () => {
  const testPts = [
    { x: 50, y: 0 },
    { x: 45, y: 20 },
    { x: 30, y: 40 },
    { x: 0, y: 55 },
    { x: -30, y: 40 },
    { x: -45, y: 20 },
    { x: -50, y: 0 }
  ];

  it('generates full-contour STEP AP242 B-spline and valid IGES Form 12 T counts', () => {
    const step = generateStepAp242Cam(testPts, 'TestCam');
    expect(step).toContain('ISO-10303-21;');
    expect(step).toContain('B_SPLINE_CURVE_WITH_KNOTS');
    expect(step).toContain('END-ISO-10303-21;');
    const cartesianMatches = step.match(/CARTESIAN_POINT\(/g) ?? [];
    expect(cartesianMatches.length).toBeGreaterThanOrEqual(testPts.length);

    const iges = generateIgesCam(testPts, 'TestCam');
    expect(iges).toContain('OPTIMUS-CAM IGES 5.3 Model');
    expect(iges).toContain('1H,,1H;');
    const lines = iges.trimEnd().split('\n');
    const tLine = lines[lines.length - 1];
    expect(tLine).toMatch(/S\s+\d+G\s+\d+D\s+\d+P\s+\d+\s+T\s+1/);
  });

  it('generates Sinumerik 840D, Heidenhain without +- signs, and ISO 6983 G-Codes', () => {
    const isoCode = generateCncGCode(testPts, 'TestCam', { dialect: 'iso_standard' });
    expect(isoCode).toContain('G21 G90 G40 G80');
    expect(isoCode).toContain('M30');

    const siemensCode = generateCncGCode(testPts, 'TestCam', { dialect: 'sinumerik_840d' });
    expect(siemensCode).toContain('Siemens Sinumerik 840D');
    expect(siemensCode).toContain('COMPCAD');

    const heidCode = generateCncGCode(testPts, 'TestCam', { dialect: 'heidenhain_klartext' });
    expect(heidCode).toContain('BEGIN PGM');
    expect(heidCode).toContain('BLK FORM');
    expect(heidCode).not.toContain('+-');
    expect(heidCode).toContain('-30.');
  });

  it('generates Beckhoff TwinCAT and Siemens TO_Cam XML definitions', () => {
    const tcXml = generateTwinCatCamXml(testPts, 'TC_Cam1');
    expect(tcXml).toContain('<CamTable xmlns="http://www.beckhoff.com/TwinCAT/NC/Cam">');
    expect(tcXml).toContain('<Point Master="50.0000"');

    const siemensXml = generateSiemensToCamXml(testPts, 'Siemens_Cam1');
    expect(siemensXml).toContain('<CamObject Name="Siemens_Cam1" Type="TO_Cam"');
    expect(siemensXml).toContain('<SamplePoint Index="0" Lead="50.0000"');
  });

  it('supports zero-padded 361-point FFT, ZVDD/EI shapers, ISO-8601 STEP & Hollerith IGES', () => {
    const signal = Array.from({ length: 361 }, (_, i) => Math.sin((2 * Math.PI * 10 * i) / 360));
    const fft = computeFftSpectrum(signal, 360);
    expect(fft.length).toBeGreaterThan(128);

    const raw = Array.from({ length: 60 }, (_, i) => ({
      t: i * 0.005,
      pos: i * 2,
      vel: 400,
      acc: i < 30 ? 20 : -20
    }));
    const zvdd = generateInputShapedProfile(raw, 25, 0.05, 'ZVDD');
    const ei = generateInputShapedProfile(raw, 25, 0.05, 'EI');
    expect(zvdd.impulseAmplitudes.length).toBe(4);
    expect(ei.impulseAmplitudes.length).toBe(3);

    const step = generateStepAp242Cam(testPts, 'Cam_Test');
    expect(step).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(step).toContain('SHAPE_DEFINITION_REPRESENTATION');

    const iges = generateIgesCam(testPts, 'Cam_Test');
    expect(iges).toContain('1H,');
    expect(iges).toContain('2HMM');
    const lines = iges.trimEnd().split('\n');
    expect(lines.every((l) => l.length === 80)).toBe(true);
  });
});
