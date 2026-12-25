import { describe, expect, it } from 'vitest';
import {
  defaultDriveCatalog,
  defaultGearboxCatalog,
  defaultMotorCatalog
} from '../catalogData';
import { autoSizeDrivetrain } from './drivetrainAutoSizer';
import { calculateSharedDcBusEnergy } from './physics';
import { PROJECT_TEMPLATES, buildTemplateProject } from './projectTemplates';
import { escapeHtml, generateStandaloneReportHtml } from './reportHtmlExport';
import { evaluateAxisMotionProfile } from './motionSimulation';
import { initialData } from '../initialData';
import { TreeNode } from '../types';

const catalogs = {
  motors: defaultMotorCatalog,
  drives: defaultDriveCatalog,
  gearboxes: defaultGearboxCatalog
};

function makeBallScrewAxis(overrides: Record<string, unknown> = {}): TreeNode {
  return {
    id: 'test_axis',
    label: 'Test Screw Axis',
    icon: 'axis',
    type: 'axis',
    expanded: true,
    parameters: {
      axisName: 'Test Screw Axis',
      axisUsage: 'Linear',
      mechanismType: 'Ball Screw',
      feedConstant: 10,
      screwLead: 10,
      screwDiameter: 25,
      screwLength: 700,
      screwSupport: 'fixed-supported',
      massLoad: 25,
      frictionCoeff: 0.05,
      inclineAngle: 0,
      ambientTemp: 40,
      altitude: 1000,
      supplyVoltage: 400,
      motionProfileData: JSON.stringify([
        { id: '1', type: 'S-Curve', duration: 0.8, distance: 120, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
        { id: '2', type: 'Dwell/Traverse', duration: 0.4, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
        { id: '3', type: 'S-Curve', duration: 0.8, distance: -120, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' }
      ]),
      ...overrides
    }
  };
}

describe('autoSizeDrivetrain', () => {
  it('returns sorted fully compliant drivetrain combinations for a standard ball-screw axis', () => {
    const axis = makeBallScrewAxis();
    const res = autoSizeDrivetrain(axis, [{ id: 'g', label: 'G', icon: 'group', type: 'group', expanded: true, parameters: { supplyVoltage: 400, nominalBusVoltage: 540 }, children: [axis] }], [], catalogs, {
      objective: 'balanced',
      maxInertiaRatio: 10,
      minThermalHeadroomPercent: 15,
      includeDirectDrive: true,
      maxResults: 10
    });

    expect(res.evaluatedCombinations).toBeGreaterThan(100);
    expect(res.compliantCombinations).toBeGreaterThan(0);
    expect(res.candidates.length).toBeGreaterThan(0);

    for (let i = 0; i < res.candidates.length; i++) {
      const c = res.candidates[i];
      expect(c.thermalUtilizationPercent).toBeLessThanOrEqual(85.1);
      expect(c.peakTorqueUtilizationPercent).toBeLessThanOrEqual(100.1);
      expect(c.inertiaRatio).toBeLessThanOrEqual(10.01);
      expect(c.driveContinuousUtilPercent).toBeLessThanOrEqual(100.1);
      expect(c.drivePeakUtilPercent).toBeLessThanOrEqual(100.1);
      expect(c.patch.motorModel).toBe(c.motor.model);
      expect(c.patch.driveModel).toBe(c.drive.model);
      if (i > 0) {
        expect(res.candidates[i - 1].score).toBeGreaterThanOrEqual(c.score);
      }
    }
  });

  it('filters vertical axes with requireHoldingBrake to brake-equipped motors only', () => {
    const axis = makeBallScrewAxis({ inclineAngle: 90, massLoad: 40 });
    const res = autoSizeDrivetrain(axis, [{ id: 'g', label: 'G', icon: 'group', type: 'group', expanded: true, parameters: { supplyVoltage: 400, nominalBusVoltage: 540 }, children: [axis] }], [], catalogs, {
      objective: 'dynamics',
      requireHoldingBrake: true,
      maxInertiaRatio: 12,
      minThermalHeadroomPercent: 10
    });

    expect(res.compliantCombinations).toBeGreaterThan(0);
    for (const c of res.candidates) {
      expect(c.motor.hasBrakeOption).toBe(true);
      expect((c.motor.brakeTorque || 0)).toBeGreaterThan(0);
    }
  });

  it('returns zero candidates and actionable diagnostics for an impossible load', () => {
    const axis = makeBallScrewAxis({ massLoad: 100000 });
    const res = autoSizeDrivetrain(axis, [axis], [], catalogs, {
      objective: 'balanced',
      maxInertiaRatio: 5,
      minThermalHeadroomPercent: 20
    });

    expect(res.compliantCombinations).toBe(0);
    expect(res.candidates).toEqual([]);
    expect(res.diagnostics.length).toBeGreaterThan(0);
  });

  it('respects vendor filter and sameVendorMotorDrive matching', () => {
    const axis = makeBallScrewAxis();
    const res = autoSizeDrivetrain(axis, [axis], [], catalogs, {
      objective: 'energy',
      motorVendor: 'Siemens',
      sameVendorMotorDrive: true,
      maxInertiaRatio: 15,
      minThermalHeadroomPercent: 10
    });

    expect(res.compliantCombinations).toBeGreaterThan(0);
    for (const c of res.candidates) {
      expect(c.motor.vendor).toBe('Siemens');
      expect(c.drive.vendor).toBe('Siemens');
    }
  });
});

describe('calculateSharedDcBusEnergy with phaseOffsetSec', () => {
  it('reduces peak net motoring draw when an identical periodic pulse is shifted by half a cycle', () => {
    const t = [0, 0.25, 0.5, 0.75, 1.0, 2.0, 3.0, 4.0];
    const p = [0, 4000, 4000, -3000, 0, 0, 0, 0];

    const aligned = calculateSharedDcBusEnergy(
      [
        { axisName: 'A1', timePoints: t, powerWatts: p, phaseOffsetSec: 0 },
        { axisName: 'A2', timePoints: t, powerWatts: p, phaseOffsetSec: 0 }
      ],
      4.0,
      540,
      680,
      4000,
      0.22,
      1100
    );
    const shifted = calculateSharedDcBusEnergy(
      [
        { axisName: 'A1', timePoints: t, powerWatts: p, phaseOffsetSec: 0 },
        { axisName: 'A2', timePoints: t, powerWatts: p, phaseOffsetSec: 2.0 }
      ],
      4.0,
      540,
      680,
      4000,
      0.22,
      1100
    );

    const alignedPeak = Math.max(...aligned.timeSeries.map((pt) => pt.netBusPowerKw));
    const shiftedPeak = Math.max(...shifted.timeSeries.map((pt) => pt.netBusPowerKw));
    expect(shiftedPeak).toBeLessThan(alignedPeak);
    expect(shiftedPeak).toBeCloseTo(alignedPeak / 2, 1);
  });
});

describe('projectTemplates hydration', () => {
  it('hydrates all 5 industrial templates from catalogs and evaluates finite motion metrics', () => {
    expect(PROJECT_TEMPLATES.length).toBe(5);
    for (const meta of PROJECT_TEMPLATES) {
      const built = buildTemplateProject(meta.id, catalogs);
      expect(built.data.length).toBeGreaterThan(0);
      const axes: TreeNode[] = [];
      const walk = (nodes: TreeNode[]) => {
        for (const n of nodes) {
          if (n.type === 'axis') axes.push(n);
          if (n.children) walk(n.children);
        }
      };
      walk(built.data);
      expect(axes.length).toBe(meta.axesCount);

      for (const ax of axes) {
        expect(ax.parameters?.motorModel).toBeTruthy();
        expect(ax.parameters?.driveModel).toBeTruthy();
        const ev = evaluateAxisMotionProfile(ax, built.data, built.camTables);
        expect(Number.isFinite(ev.metrics.rmsTorque)).toBe(true);
        expect(ev.metrics.rmsTorque).toBeGreaterThan(0);
      }
    }
  });
});

describe('reportHtmlExport', () => {
  it('generates valid standalone HTML with inline SVGs, Italian labels, US units, and XSS escaping', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    const cloned = JSON.parse(JSON.stringify(initialData)) as TreeNode[];
    cloned[0].parameters = {
      ...cloned[0].parameters,
      projectTitle: 'Report <script>alert(1)</script>'
    };
    const html = generateStandaloneReportHtml({
      data: cloned,
      camTables: [],
      lang: 'it',
      unitSystem: 'imperial'
    });

    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('lang="it"');
    expect(html).toContain('RELAZIONE DI CALCOLO UFFICIALE');
    expect(html).toContain('lb-in');
    expect(html).toContain('<svg ');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toMatch(/2-Mass f_res.*?(\d+(?:\.\d+)?) Hz/);
    const lifeMatches = Array.from(html.matchAll(/Bearing L₁₀ₕ<\/th><td class="mono">([\d.,]+) h/g));
    expect(lifeMatches.length).toBeGreaterThan(0);
    for (const m of lifeMatches) {
      const hours = Number(m[1].replace(/[.,]/g, ''));
      expect(hours).toBeGreaterThan(5000);
    }
  });
});
