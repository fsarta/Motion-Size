import { TreeNode, TimePoint } from '../types';
import { calculateAxisDynamics } from './physics';

/** Escapes CSV values and prevents Excel/Sheets CSV formula injection. */
function escapeCsvCell(raw: string): string {
  const trimmed = raw.trimStart();
  const isPlainNumber = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(trimmed);
  const safe =
    !isPlainNumber && /^[=+\-@\t\r]/.test(trimmed) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportProjectToCSV(data: TreeNode[]): string {
  const headers = [
    'Axis Name',
    'Motion Type',
    'Mechanism',
    'Load Mass (kg)',
    'Gearbox Vendor',
    'Gearbox Model',
    'Gear Ratio',
    'Motor Vendor',
    'Motor Model',
    'Rated Torque (Nm)',
    'Peak Torque (Nm)',
    'Rated Speed (RPM)',
    'Inertia Ratio (JL/JM)',
    'Drive Vendor',
    'Drive Model',
    'Drive Max Current (A)'
  ];

  const rows: string[][] = [headers];

  const traverse = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === 'axis') {
        const p = node.parameters || {};
        const dyn = calculateAxisDynamics(p);

        rows.push(
          [
            node.label || '',
            p.axisUsage || 'Rotary',
            p.mechanismType || '',
            String(dyn.totalMovingMassKg),
            p.gearboxVendor || '',
            p.gearboxModel || '',
            String(dyn.gearboxRatio),
            p.motorVendor || '',
            p.motorModel || '',
            String(p.ratedTorque || ''),
            String(p.peakTorque || ''),
            String(p.ratedSpeed || ''),
            dyn.inertiaRatio.toFixed(2),
            p.driveVendor || '',
            p.driveModel || '',
            String(p.driveMaxCurrent || '')
          ].map(escapeCsvCell)
        );
      }
      if (node.children) {
        traverse(node.children);
      }
    }
  };

  traverse(data);

  return rows.map((r) => r.join(',')).join('\n');
}

/**
 * Exports complete high-resolution time-domain motion series to CSV.
 */
export function exportMotionProfileToCSV(
  timeSeries: TimePoint[],
  _axisName: string = 'Axis_1',
  units?: { pos?: string; vel?: string; acc?: string; jerk?: string; torque?: string }
): string {
  const headers = [
    'Time (s)',
    units?.pos ? `Position (${units.pos})` : 'Position',
    units?.vel ? `Velocity (${units.vel})` : 'Velocity',
    units?.acc ? `Acceleration (${units.acc})` : 'Acceleration',
    units?.jerk ? `Jerk (${units.jerk})` : 'Jerk',
    units?.torque ? `Motor Torque (${units.torque})` : 'Motor Torque (Nm)',
    'Master Position'
  ];

  const rows: string[][] = [headers];

  timeSeries.forEach((pt) => {
    rows.push([
      pt.t.toFixed(4),
      pt.pos.toFixed(4),
      pt.vel.toFixed(4),
      pt.acc.toFixed(4),
      pt.jerk.toFixed(4),
      pt.torque.toFixed(4),
      pt.masterPos !== undefined ? pt.masterPos.toFixed(4) : ''
    ]);
  });

  return rows.map((r) => r.join(',')).join('\n');
}

/**
 * Generates an industry-standard ASCII DXF vector file for CAD/CAM toolpaths
 * compatible with SolidWorks, AutoCAD, Siemens NX, and CNC wire EDM / milling.
 */
export function exportCamTableToDXF(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Cam_Profile',
  options: { isRotaryDiscCam?: boolean; baseRadiusMm?: number } = {}
): string {
  const { isRotaryDiscCam = false, baseRadiusMm = 50.0 } = options;
  const safeName = (camName.replace(/[^a-zA-Z0-9_]/g, '_') || 'Cam_Profile').slice(0, 31);

  const vertices: Array<{ x: number; y: number }> = [];

  if (isRotaryDiscCam) {
    points.forEach((pt) => {
      const thetaRad = (pt.x * Math.PI) / 180;
      const r = baseRadiusMm + pt.y;
      const cartX = parseFloat((r * Math.cos(thetaRad)).toFixed(4));
      const cartY = parseFloat((r * Math.sin(thetaRad)).toFixed(4));
      vertices.push({ x: cartX, y: cartY });
    });
    // Avoid closing seam duplicate vertex when DXF polyline flag 70 = 1 closes automatically
    if (vertices.length > 2) {
      const first = vertices[0];
      const last = vertices[vertices.length - 1];
      if (Math.hypot(last.x - first.x, last.y - first.y) < 1e-3) {
        vertices.pop();
      }
    }
  } else {
    points.forEach((pt) => {
      vertices.push({ x: parseFloat(pt.x.toFixed(4)), y: parseFloat(pt.y.toFixed(4)) });
    });
  }

  let dxf = '';
  dxf += '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n9\n$MEASUREMENT\n70\n1\n0\nENDSEC\n';
  dxf +=
    '0\nSECTION\n2\nTABLES\n' +
    '0\nTABLE\n2\nLTYPE\n70\n1\n0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n0\nENDTAB\n' +
    '0\nTABLE\n2\nLAYER\n70\n1\n0\nLAYER\n2\n' +
    safeName +
    '\n70\n0\n62\n7\n6\nCONTINUOUS\n0\nENDTAB\n0\nENDSEC\n';
  dxf += '0\nSECTION\n2\nBLOCKS\n0\nENDSEC\n';
  dxf += '0\nSECTION\n2\nENTITIES\n';

  dxf += '0\nPOLYLINE\n8\n' + safeName + '\n66\n1\n10\n0.0\n20\n0.0\n30\n0.0\n70\n' + (isRotaryDiscCam ? '1\n' : '0\n');
  vertices.forEach((v) => {
    dxf += '0\nVERTEX\n8\n' + safeName + '\n10\n' + v.x + '\n20\n' + v.y + '\n30\n0.0\n';
  });
  dxf += '0\nSEQEND\n8\n' + safeName + '\n';

  dxf += '0\nENDSEC\n0\nEOF\n';
  return dxf;
}

export function downloadFile(content: string, filename: string, mimeType: string = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCSV(csvContent: string, filename: string) {
  downloadFile(csvContent, filename, 'text/csv;charset=utf-8;');
}
