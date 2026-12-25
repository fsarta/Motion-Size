import { CamTable, DriveSpec, GearboxSpec, MotorSpec, NodeParameters, TreeNode } from '../types';

export type ProjectTemplateId =
  | 'pick_place_gantry'
  | 'packaging_line'
  | 'vertical_hoist'
  | 'cnc_gantry'
  | 'blank_starter';

export interface ProjectTemplateMeta {
  id: ProjectTemplateId;
  titleKey: string;
  descKey: string;
  axesCount: number;
  busType: string;
  highlightKey: string;
  vendors: string;
}

export const PROJECT_TEMPLATES: ProjectTemplateMeta[] = [
  {
    id: 'pick_place_gantry',
    titleKey: 'templates.gantry.title',
    descKey: 'templates.gantry.desc',
    axesCount: 3,
    busType: '400V Shared DC',
    highlightKey: 'templates.gantry.highlight',
    vendors: 'Siemens / Wittenstein'
  },
  {
    id: 'packaging_line',
    titleKey: 'templates.packaging.title',
    descKey: 'templates.packaging.desc',
    axesCount: 3,
    busType: '400V Shared DC',
    highlightKey: 'templates.packaging.highlight',
    vendors: 'Siemens / Neugart'
  },
  {
    id: 'vertical_hoist',
    titleKey: 'templates.hoist.title',
    descKey: 'templates.hoist.desc',
    axesCount: 2,
    busType: '400V Shared DC + Cap Bank',
    highlightKey: 'templates.hoist.highlight',
    vendors: 'Siemens / Wittenstein'
  },
  {
    id: 'cnc_gantry',
    titleKey: 'templates.cnc.title',
    descKey: 'templates.cnc.desc',
    axesCount: 2,
    busType: '400V Multi-Axis',
    highlightKey: 'templates.cnc.highlight',
    vendors: 'Fanuc / Direct & Screw'
  },
  {
    id: 'blank_starter',
    titleKey: 'templates.starter.title',
    descKey: 'templates.starter.desc',
    axesCount: 1,
    busType: '400V Baseline',
    highlightKey: 'templates.starter.highlight',
    vendors: 'Siemens / Wittenstein'
  }
];

function applyMotorSpec(catalogs: { motors: MotorSpec[] }, vendor: string, model: string): Partial<NodeParameters> {
  const m =
    catalogs.motors.find((x) => x.vendor === vendor && x.model === model) ||
    catalogs.motors.find((x) => x.model === model) ||
    catalogs.motors[0];
  if (!m) return {};
  return {
    motorVendor: m.vendor,
    motorModel: m.model,
    ratedSpeed: m.ratedSpeed,
    ratedTorque: m.ratedTorque,
    ratedPower: m.ratedPower,
    ratedCurrent: m.ratedCurrent,
    motorEfficiency: m.efficiency,
    powerFactor: m.powerFactor,
    motorInertia: m.inertia,
    peakTorque: m.peakTorque,
    peakSpeed: m.peakSpeed,
    stallTorque: m.stallTorque,
    stallCurrent: m.stallCurrent,
    peakCurrent: m.peakCurrent,
    torqueConstant: m.torqueConstant,
    voltageConstant: m.voltageConstant,
    windingResistance: m.windingResistance,
    windingInductance: m.windingInductance,
    electricalTimeConstant: m.electricalTimeConstant,
    mechanicalTimeConstant: m.mechanicalTimeConstant,
    thermalTimeConstant: m.thermalTimeConstant,
    polePairs: m.polePairs,
    insulationClass: m.insulationClass,
    coolingType: m.coolingType,
    motorMass: m.motorMass,
    flangeSize: m.flangeSize,
    shaftDiameter: m.shaftDiameter,
    shaftLength: m.shaftLength,
    keyway: m.keyway,
    maxRadialForce: m.maxRadialForce,
    maxAxialForce: m.maxAxialForce,
    protectionClass: m.protectionClass,
    hasBrakeOption: m.hasBrakeOption,
    brakeTorque: m.brakeTorque,
    brakeInertia: m.brakeInertia,
    allowableInertiaRatio: m.allowableInertiaRatio
  };
}

function applyDriveSpec(catalogs: { drives: DriveSpec[] }, vendor: string, model: string): Partial<NodeParameters> {
  const d =
    catalogs.drives.find((x) => x.vendor === vendor && x.model === model) ||
    catalogs.drives.find((x) => x.model === model) ||
    catalogs.drives[0];
  if (!d) return {};
  return {
    driveVendor: d.vendor,
    driveModel: d.model,
    driveSupplyVoltage: d.supplyVoltage,
    driveMaxCurrent: d.maxCurrent,
    pwmFrequency: d.pwmFrequency,
    driveNominalBusVoltage: d.nominalBusVoltage,
    driveInternalBusCapacitance: d.internalBusCapacitance,
    driveRatedCurrent: d.ratedOutputCurrent,
    driveDimensions: d.dimensions,
    driveWeight: d.weight
  };
}

function applyGearboxSpec(
  catalogs: { gearboxes: GearboxSpec[] },
  vendor: string,
  model: string
): Partial<NodeParameters> {
  const g =
    catalogs.gearboxes.find((x) => x.vendor === vendor && x.model === model) ||
    catalogs.gearboxes.find((x) => x.model === model);
  if (!g) return {};
  return {
    gearboxVendor: g.vendor,
    gearboxModel: g.model,
    gearboxRatio: g.ratio,
    gearboxEfficiency: g.efficiency,
    gearboxInertia: g.inertia,
    gearboxBacklash: g.backlash,
    gearboxMaxInputSpeed: g.maxInputSpeed,
    gearboxMass: g.mass,
    gearboxNominalTorque: g.nominalTorque,
    gearboxMaxTorque: g.maxAccelerationTorque,
    gearboxMaxRadialForce: g.maxRadialForce,
    gearboxMaxAxialForce: g.maxAxialForce,
    gearboxTorsionalRigidity: g.torsionalRigidity,
    gearboxOutputShaftDiameter: g.outputShaftDiameter
  };
}

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function buildTemplateProject(
  templateId: ProjectTemplateId,
  catalogs: { motors: MotorSpec[]; drives: DriveSpec[]; gearboxes: GearboxSpec[] }
): { data: TreeNode[]; camTables: CamTable[]; name: string } {
  const today = new Date().toISOString().split('T')[0];

  if (templateId === 'pick_place_gantry') {
    const groupId = uid('grp');
    return {
      name: '3-Axis Cartesian Pick & Place Gantry',
      camTables: [],
      data: [
        {
          id: groupId,
          label: 'Gantry Power Group (400V DC)',
          icon: 'group',
          type: 'group',
          expanded: true,
          parameters: {
            projectTitle: '3-Axis Cartesian Pick & Place Gantry',
            projectAuthor: 'Motion Engineering',
            projectCompany: 'Motion-Size Template Library',
            projectDate: today,
            projectNotes: 'High-speed X/Y/Z pick-and-place cell with staggered phase shifts to share Z regen energy on the common DC bus.',
            cycleTime: 2.0,
            configuration: 'Multi-Axis',
            supplyVoltage: 400,
            supplyPhase: 3,
            nominalBusVoltage: 540,
            infeedPeakPower: 18.0,
            externalBusCapacitance: 1100,
            operatingHoursPerYear: 4800,
            electricityCostPerKwh: 0.22
          },
          children: [
            {
              id: uid('ax'),
              label: 'Axis X (Belt Bridge)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Axis X (Belt Bridge)',
                axisUsage: 'Linear',
                mechanismType: 'Belt',
                feedConstant: 120,
                driverDiameter: 38.2,
                massLoad: 32,
                beltMass: 3.0,
                frictionCoeff: 0.08,
                inclineAngle: 0,
                profileType: 'Time Based',
                phaseOffsetSec: 0,
                ...applyGearboxSpec(catalogs, 'Wittenstein', 'LP+ 090 (i=5)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7063-2AC71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-9A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'S-Curve', duration: 0.6, distance: 450, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.4, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: 'S-Curve', duration: 0.6, distance: -450, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.4, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            },
            {
              id: uid('ax'),
              label: 'Axis Y (Ball Screw)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Axis Y (Ball Screw)',
                axisUsage: 'Linear',
                mechanismType: 'Ball Screw',
                feedConstant: 16,
                screwLead: 16,
                screwDiameter: 25,
                screwLength: 750,
                screwSupport: 'fixed-supported',
                massLoad: 24,
                frictionCoeff: 0.05,
                inclineAngle: 0,
                profileType: 'Time Based',
                phaseOffsetSec: 0.2,
                ...applyGearboxSpec(catalogs, 'Wittenstein', 'LP+ 070 (i=3)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7060-2AC71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-5A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'S-Curve', duration: 0.5, distance: 220, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.5, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: 'S-Curve', duration: 0.5, distance: -220, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.5, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            },
            {
              id: uid('ax'),
              label: 'Axis Z (Vertical Hoist)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Axis Z (Vertical Hoist)',
                axisUsage: 'Linear',
                mechanismType: 'Ball Screw',
                feedConstant: 10,
                screwLead: 10,
                screwDiameter: 20,
                screwLength: 550,
                screwSupport: 'fixed-fixed',
                massLoad: 18,
                frictionCoeff: 0.05,
                inclineAngle: 90,
                profileType: 'Time Based',
                phaseOffsetSec: 0.6,
                ...applyGearboxSpec(catalogs, 'Wittenstein', 'LP+ 070 (i=3)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7060-2AC71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-5A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'Trapezoid', duration: 0.35, distance: 180, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.65, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: 'Trapezoid', duration: 0.35, distance: -180, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.65, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            }
          ]
        }
      ]
    };
  }

  if (templateId === 'packaging_line') {
    const camId = uid('cam');
    const masterId = uid('ax');
    return {
      name: 'Packaging Line: Flying Shear & Indexer',
      camTables: [
        {
          id: camId,
          name: 'Packaging_Seal_Cam',
          masterRange: 360,
          sectors: [
            { id: '1', masterStart: 0, masterEnd: 100, slaveStart: 0, slaveEnd: 120, law: 'Poly5' },
            { id: '2', masterStart: 100, masterEnd: 220, slaveStart: 120, slaveEnd: 260, law: 'Straight Line' },
            { id: '3', masterStart: 220, masterEnd: 360, slaveStart: 260, slaveEnd: 0, law: 'Modified Sine' }
          ]
        }
      ],
      data: [
        {
          id: uid('grp'),
          label: 'Packaging Cell (400V DC)',
          icon: 'group',
          type: 'group',
          expanded: true,
          parameters: {
            projectTitle: 'Packaging Line: Flying Shear & Rotary Indexer',
            projectAuthor: 'Motion Engineering',
            projectCompany: 'Motion-Size Template Library',
            projectDate: today,
            projectNotes: 'Continuous web feed master synchronized with electronic-cam flying shear and rotary indexing turret.',
            cycleTime: 1.5,
            configuration: 'Multi-Axis',
            supplyVoltage: 400,
            supplyPhase: 3,
            nominalBusVoltage: 540,
            infeedPeakPower: 15.0,
            operatingHoursPerYear: 6000,
            electricityCostPerKwh: 0.24
          },
          children: [
            {
              id: masterId,
              label: 'Web Feed Master',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Web Feed Master',
                axisUsage: 'Linear',
                mechanismType: 'Belt',
                feedConstant: 150,
                driverDiameter: 47.75,
                massLoad: 15,
                beltMass: 1.5,
                frictionCoeff: 0.1,
                profileType: 'Time Based',
                ...applyGearboxSpec(catalogs, 'Neugart', 'PLE060 (i=5)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7044-2AF71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-5A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'Dwell/Traverse', duration: 1.5, distance: 360, velocity: 240, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'velocity' }
                ])
              }
            },
            {
              id: uid('ax'),
              label: 'Flying Shear Carriage',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Flying Shear Carriage',
                axisUsage: 'Linear',
                mechanismType: 'Rack and Pinion',
                gearModule: 3,
                gearTeeth: 24,
                rackFaceWidth: 25,
                pinionPCD: 72,
                feedConstant: 226.2,
                massLoad: 28,
                rackMass: 4.0,
                frictionCoeff: 0.06,
                profileType: 'Camming',
                masterAxis: 'Packaging Cell (400V DC) > Web Feed Master',
                camTableId: camId,
                gearRatioNum: 1,
                gearRatioDen: 1,
                ...applyGearboxSpec(catalogs, 'Wittenstein', 'SP+ 075 (i=5)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7080-2AF71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-9A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'S-Curve', duration: 0.45, distance: 260, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.35, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: 'S-Curve', duration: 0.45, distance: -260, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.25, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            },
            {
              id: uid('ax'),
              label: 'Rotary Indexing Turret',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Rotary Indexing Turret',
                axisUsage: 'Rotary',
                mechanismType: 'Rotation Table',
                feedConstant: 360,
                rotatingInertia: 120,
                frictionCoeff: 0.08,
                profileType: 'Time Based',
                phaseOffsetSec: 0.35,
                ...applyGearboxSpec(catalogs, 'Neugart', 'PLE080 (i=10)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7083-2AF71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-18A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'Poly7', duration: 0.5, distance: 90, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 1.0, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            }
          ]
        }
      ]
    };
  }

  if (templateId === 'vertical_hoist') {
    return {
      name: 'Heavy Vertical Hoist & Shuttle',
      camTables: [],
      data: [
        {
          id: uid('grp'),
          label: 'Hoist & Shuttle Group (Shared DC)',
          icon: 'group',
          type: 'group',
          expanded: true,
          parameters: {
            projectTitle: 'Heavy Vertical Hoist & Regen-Absorbing Shuttle',
            projectAuthor: 'Motion Engineering',
            projectCompany: 'Motion-Size Template Library',
            projectDate: today,
            projectNotes: '90° counterweighted vertical screw paired with an external 2200 µF DC bus capacitor bank and phase-shifted transfer shuttle.',
            cycleTime: 4.0,
            configuration: 'Multi-Axis',
            supplyVoltage: 400,
            supplyPhase: 3,
            nominalBusVoltage: 540,
            infeedPeakPower: 22.0,
            externalBusCapacitance: 2200,
            operatingHoursPerYear: 4500,
            electricityCostPerKwh: 0.23
          },
          children: [
            {
              id: uid('ax'),
              label: 'Vertical Lift Hoist (90°)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Vertical Lift Hoist (90°)',
                axisUsage: 'Linear',
                mechanismType: 'Ball Screw',
                feedConstant: 12,
                screwLead: 12,
                screwDiameter: 32,
                screwLength: 1400,
                screwSupport: 'fixed-fixed',
                massLoad: 180,
                cwMass: 90,
                inclineAngle: 90,
                frictionCoeff: 0.05,
                profileType: 'Time Based',
                phaseOffsetSec: 0,
                ...applyGearboxSpec(catalogs, 'Wittenstein', 'LP+ 120 (i=5)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7101-2AF71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-18A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'Trapezoid', duration: 1.2, distance: 800, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.8, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: 'Trapezoid', duration: 1.2, distance: -800, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.8, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            },
            {
              id: uid('ax'),
              label: 'Transfer Shuttle (Regen Sink)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'Transfer Shuttle (Regen Sink)',
                axisUsage: 'Linear',
                mechanismType: 'Belt',
                feedConstant: 125.66,
                driverDiameter: 40,
                massLoad: 95,
                beltMass: 4.5,
                frictionCoeff: 0.1,
                inclineAngle: 0,
                profileType: 'Time Based',
                phaseOffsetSec: 2.0,
                ...applyGearboxSpec(catalogs, 'Wittenstein', 'LP+ 120 (i=5)'),
                ...applyMotorSpec(catalogs, 'Siemens', '1FK7083-2AF71'),
                ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-18A'),
                motionProfileData: JSON.stringify([
                  { id: '1', type: 'S-Curve', duration: 1.2, distance: 1100, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.8, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: 'S-Curve', duration: 1.2, distance: -1100, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.8, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            }
          ]
        }
      ]
    };
  }

  if (templateId === 'cnc_gantry') {
    return {
      name: 'High-Speed CNC Gantry (Fanuc)',
      camTables: [],
      data: [
        {
          id: uid('grp'),
          label: 'CNC Machining Cell (Fanuc αi)',
          icon: 'group',
          type: 'group',
          expanded: true,
          parameters: {
            projectTitle: 'High-Speed CNC Gantry (Fanuc αi Series)',
            projectAuthor: 'Motion Engineering',
            projectCompany: 'Motion-Size Template Library',
            projectDate: today,
            projectNotes: 'Dual-axis high-rigidity ball screw gantry using 7-Segment S-Curve finite-jerk trajectories and Fanuc αiSV servo drives.',
            cycleTime: 3.0,
            configuration: 'Multi-Axis',
            supplyVoltage: 400,
            supplyPhase: 3,
            nominalBusVoltage: 540,
            infeedPeakPower: 25.0,
            operatingHoursPerYear: 5000,
            electricityCostPerKwh: 0.22
          },
          children: [
            {
              id: uid('ax'),
              label: 'CNC Axis X (Ball Screw)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'CNC Axis X (Ball Screw)',
                axisUsage: 'Linear',
                mechanismType: 'Ball Screw',
                feedConstant: 12,
                screwLead: 12,
                screwDiameter: 32,
                screwLength: 1000,
                screwSupport: 'fixed-fixed',
                massLoad: 120,
                frictionCoeff: 0.04,
                profileType: 'Time Based',
                ...applyMotorSpec(catalogs, 'Fanuc', 'alpha 12/3000i-B'),
                ...applyDriveSpec(catalogs, 'Fanuc', 'aiSV 40-B (A06B-6240-H105)'),
                gearboxVendor: 'Direct Drive',
                gearboxRatio: 1,
                gearboxEfficiency: 100,
                motionProfileData: JSON.stringify([
                  { id: '1', type: '7-Segment S-Curve', duration: 1.0, distance: 400, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.5, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: '7-Segment S-Curve', duration: 1.0, distance: -400, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.5, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            },
            {
              id: uid('ax'),
              label: 'CNC Axis Y (Ball Screw)',
              icon: 'axis',
              type: 'axis',
              expanded: true,
              parameters: {
                axisName: 'CNC Axis Y (Ball Screw)',
                axisUsage: 'Linear',
                mechanismType: 'Ball Screw',
                feedConstant: 10,
                screwLead: 10,
                screwDiameter: 25,
                screwLength: 800,
                screwSupport: 'fixed-fixed',
                massLoad: 65,
                frictionCoeff: 0.04,
                profileType: 'Time Based',
                phaseOffsetSec: 0.25,
                ...applyMotorSpec(catalogs, 'Fanuc', 'alpha 8/3000i-B'),
                ...applyDriveSpec(catalogs, 'Fanuc', 'aiSV 20-B (A06B-6240-H103)'),
                gearboxVendor: 'Direct Drive',
                gearboxRatio: 1,
                gearboxEfficiency: 100,
                motionProfileData: JSON.stringify([
                  { id: '1', type: '7-Segment S-Curve', duration: 0.9, distance: 260, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '2', type: 'Dwell/Traverse', duration: 0.6, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                  { id: '3', type: '7-Segment S-Curve', duration: 0.9, distance: -260, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                  { id: '4', type: 'Dwell/Traverse', duration: 0.6, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' }
                ])
              }
            }
          ]
        }
      ]
    };
  }

  // Default: blank_starter
  return {
    name: 'Clean Industrial Starter',
    camTables: [],
    data: [
      {
        id: uid('grp'),
        label: 'Power Group 1',
        icon: 'group',
        type: 'group',
        expanded: true,
        parameters: {
          projectTitle: 'New Motion Sizing Project',
          projectAuthor: 'Lead Motion Engineer',
          projectCompany: 'Automation Engineering',
          projectDate: today,
          projectNotes: '',
          cycleTime: 2.0,
          configuration: 'Multi-Axis',
          supplyVoltage: 400,
          supplyPhase: 3,
          nominalBusVoltage: 540
        },
        children: [
          {
            id: uid('ax'),
            label: 'Axis 1',
            icon: 'axis',
            type: 'axis',
            expanded: true,
            parameters: {
              axisName: 'Axis 1',
              axisUsage: 'Linear',
              mechanismType: 'Ball Screw',
              feedConstant: 10,
              screwLead: 10,
              screwDiameter: 25,
              screwLength: 800,
              screwSupport: 'fixed-supported',
              massLoad: 25,
              frictionCoeff: 0.05,
              inclineAngle: 0,
              profileType: 'Time Based',
              ...applyGearboxSpec(catalogs, 'Wittenstein', 'LP+ 070 (i=5)'),
              ...applyMotorSpec(catalogs, 'Siemens', '1FK7060-2AC71'),
              ...applyDriveSpec(catalogs, 'Siemens', 'S120-Booksize-5A'),
              motionProfileData: JSON.stringify([
                { id: '1', type: 'S-Curve', duration: 0.8, distance: 250, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' },
                { id: '2', type: 'Dwell/Traverse', duration: 0.4, distance: 0, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'duration' },
                { id: '3', type: 'S-Curve', duration: 0.8, distance: -250, velocity: 0, accel: 0, decel: 0, jerk: 0, payload: 0, calcTarget: 'distance' }
              ])
            }
          }
        ]
      }
    ]
  };
}
