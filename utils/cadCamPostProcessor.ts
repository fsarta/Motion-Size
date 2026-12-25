/**
 * OPTIMUS-CAM® CAD/CAM & Motion Control Post-Processor Engine
 * Generates:
 * 1. STEP AP242 & IGES 5.3 CAD geometric exchange files
 * 2. CNC G-Code for Multi-Axis Milling & Wire EDM (ISO 6983, Sinumerik 840D, Heidenhain Klartext)
 * 3. PLC Cam Tables (Siemens S7-1500T TO_Cam XML, Beckhoff TwinCAT 3)
 */

export interface CncPostProcessorOptions {
  dialect: 'iso_standard' | 'sinumerik_840d' | 'heidenhain_klartext';
  toolRadiusMm?: number;
  feedRateMmPerMin?: number;
  spindleRpm?: number;
  includeCoolant?: boolean;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatHeidCoord(val: number, decimals: number = 4): string {
  const prefix = val >= 0 ? '+' : '-';
  return `${prefix}${Math.abs(val).toFixed(decimals)}`;
}

function hollerith(str: string): string {
  return `${str.length}H${str}`;
}

function wrapAtComma(str: string, maxLen: number): string[] {
  const lines: string[] = [];
  let remaining = str;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf(',', maxLen - 1);
    if (splitIdx <= 0) splitIdx = maxLen;
    else splitIdx += 1; // keep trailing comma on this line
    lines.push(remaining.slice(0, splitIdx));
    remaining = remaining.slice(splitIdx);
  }
  if (remaining.length > 0) lines.push(remaining);
  return lines;
}

function offsetContourOutward(
  pts: Array<{ x: number; y: number }>,
  offsetMm: number
): Array<{ x: number; y: number }> {
  if (!offsetMm || pts.length < 2) return pts;
  return pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const mag = Math.hypot(tx, ty);
    if (mag < 1e-6) return p;
    // Outward right-hand normal for CCW contour: (ty, -tx) / mag
    return { x: p.x + (ty / mag) * offsetMm, y: p.y - (tx / mag) * offsetMm };
  });
}

/**
 * Generates ISO 10303-21 STEP AP242 geometric definition with valid B-spline knot counts
 * and minimal product/representation assembly supporting full contours.
 */
export function generateStepAp242Cam(
  points: Array<{ x: number; y: number; z?: number }>,
  camName: string = 'Cam_Part'
): string {
  const safeName = camName.replace(/[^a-zA-Z0-9_]/g, '_') || 'Cam_Part';
  // ISO-8601 timestamp YYYY-MM-DDTHH:MM:SS
  const timestamp = new Date().toISOString().slice(0, 19);

  const safePts = points.length >= 4 ? points.slice(0, 3600) : [
    ...points,
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 3, y: 0 }
  ].slice(0, 4);

  const degree = 3;
  const nCtrl = safePts.length;
  const firstPt = safePts[0];
  const lastPt = safePts[nCtrl - 1];
  const isClosed = Math.hypot(lastPt.x - firstPt.x, lastPt.y - firstPt.y, (lastPt.z || 0) - (firstPt.z || 0)) < 1e-3;
  const closedFlag = isClosed ? '.T.' : '.F.';

  // Open clamped uniform B-spline: sum(multiplicities) === nCtrl + degree + 1
  const nInterior = nCtrl - degree - 1;
  const multiplicities = [degree + 1, ...Array(nInterior).fill(1), degree + 1];
  const knotCount = multiplicities.length;
  const knots = multiplicities.map((_, k) =>
    knotCount > 1 ? (k / (knotCount - 1)).toFixed(6) : '0.'
  );

  let step = '';
  step += 'ISO-10303-21;\nHEADER;\n';
  step += `FILE_DESCRIPTION(('OPTIMUS-CAM STEP AP242 B-Rep Cam Surface Model'),'2;1');\n`;
  step += `FILE_NAME('${safeName}.stp','${timestamp}',('Motion-Size Lead Engineer'),('Advanced Mechatronics OEM'),'OPTIMUS-CAM Preprocessor v3.0','VDA-FS STEP','None');\n`;
  step += `FILE_SCHEMA(('AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF'));\nENDSEC;\n`;
  step += 'DATA;\n';
  step += `#1 = APPLICATION_CONTEXT('mechanical design');\n`;
  step += `#2 = APPLICATION_PROTOCOL_DEFINITION('international standard','ap242_managed_model_based_3d_engineering',2020,#1);\n`;
  step += `#3 = PRODUCT_CONTEXT('',#1,'mechanical');\n`;
  step += `#4 = PRODUCT('${safeName}','${safeName}','Cam Profile Component',(#3));\n`;
  step += `#5 = PRODUCT_DEFINITION_FORMATION('1','Initial',#4);\n`;
  step += `#6 = PRODUCT_DEFINITION_CONTEXT('part definition',#1,'design');\n`;
  step += `#7 = PRODUCT_DEFINITION('design','',#5,#6);\n`;
  step += `#8 = PRODUCT_DEFINITION_SHAPE('','',#7);\n`;
  step += `#10 = CARTESIAN_POINT('Origin',(0.,0.,0.));\n`;
  step += `#11 = DIRECTION('Z_Axis',(0.,0.,1.));\n`;
  step += `#12 = DIRECTION('X_Axis',(1.,0.,0.));\n`;
  step += `#13 = AXIS2_PLACEMENT_3D('Placement',#10,#11,#12);\n`;
  step += `#20 = ( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) );\n`;
  step += `#21 = ( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) );\n`;
  step += `#22 = ( NAMED_UNIT(*) SOLID_ANGLE_UNIT() SI_UNIT($,.STERADIAN.) );\n`;
  step += `#23 = UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),#20,'distance_accuracy_value','confusion accuracy');\n`;
  step += `#24 = ( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#23)) GLOBAL_UNIT_ASSIGNED_CONTEXT((#20,#21,#22)) REPRESENTATION_CONTEXT('Context #1','3D Context') );\n`;

  const stepIndices: number[] = [];
  for (let i = 0; i < nCtrl; i++) {
    const pt = safePts[i];
    const id = 100 + i;
    step += `#${id} = CARTESIAN_POINT('',(${pt.x.toFixed(4)},${pt.y.toFixed(4)},${(pt.z || 0).toFixed(4)}));\n`;
    stepIndices.push(id);
  }

  const curveEntityId = 100 + nCtrl + 10;
  const repEntityId = curveEntityId + 1;
  const shapeDefRepId = curveEntityId + 2;
  step += `#${curveEntityId} = B_SPLINE_CURVE_WITH_KNOTS('Cam_Contour',${degree},(${stepIndices
    .map((id) => `#${id}`)
    .join(',')}),.UNSPECIFIED.,${closedFlag},.F.,(${multiplicities.join(',')}),(${knots.join(
    ','
  )}),.UNSPECIFIED.);\n`;
  step += `#${repEntityId} = GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION('${safeName}',(#13,#${curveEntityId}),#24);\n`;
  step += `#${shapeDefRepId} = SHAPE_DEFINITION_REPRESENTATION(#8,#${repEntityId});\n`;
  step += 'ENDSEC;\nEND-ISO-10303-21;\n';
  return step;
}

/**
 * Generates IGES 5.3 2D/3D wireframe Entity 106 (Copious Data, Form 12 = XYZ triples)
 * preserving the full contour with comma-safe line wrapping and valid Hollerith strings.
 */
export function generateIgesCam(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Cam_Part'
): string {
  const pad = (s: string, len: number) => s.padEnd(len, ' ').slice(0, len);
  const safeName = (camName.replace(/[^a-zA-Z0-9_]/g, '_') || 'Cam_Part').slice(0, 16);
  const fullPts = points.length > 0 ? points : [{ x: 0, y: 0 }];
  const numPts = fullPts.length;

  let pStr = `106,2,${numPts}`;
  for (let i = 0; i < numPts; i++) {
    pStr += `,${fullPts[i].x.toFixed(4)},${fullPts[i].y.toFixed(4)},0.0`;
  }
  pStr += ';';

  // Wrap strictly at comma boundaries <= 64 chars with exact IGES 5.3 P-sequence suffix
  const pChunks = wrapAtComma(pStr, 64);
  const pLines = pChunks.map((chunk, idx) =>
    pad(chunk, 64) + String(1).padStart(8) + 'P' + String(idx + 1).padStart(7) + '\n'
  );
  const paramLineCount = pLines.length;

  // All 4 mandatory Global Hollerith strings before 32,38,6,308,15
  const globalStr = [
    hollerith(','),
    hollerith(';'),
    hollerith(safeName),
    hollerith(`${safeName}.igs`),
    hollerith('OPTIMUS-CAM'),
    hollerith('IGES 5.3'),
    '32', '38', '6', '308', '15',
    hollerith(safeName),
    '1.0', '2', hollerith('MM'), '1', '0.01'
  ].join(',') + ';';

  const gChunks = wrapAtComma(globalStr, 72);
  const gLines = gChunks.map((chunk, idx) =>
    pad(chunk, 72) + 'G' + String(idx + 1).padStart(7) + '\n'
  );
  const globalLineCount = gLines.length;

  let iges = '';
  iges += pad(`OPTIMUS-CAM IGES 5.3 Model of ${safeName}`, 72) + 'S      1\n';
  iges += gLines.join('');

  // Form 12 = 3D coordinate triples in Entity 106
  iges +=
    pad(
      `     106       1       0       0       0       0       0       000010001D      1`,
      80
    ) + '\n';
  iges +=
    pad(
      `     106       0       1${String(paramLineCount).padStart(8)}      12                               0D      2`,
      80
    ) + '\n';

  iges += pLines.join('');
  iges +=
    pad(`S      1G${String(globalLineCount).padStart(7)}D      2P${String(paramLineCount).padStart(7)}`, 72) + 'T      1\n';
  return iges;
}

/**
 * Generates CNC G-Code post-processor output with optional outward tool radius offset,
 * safe Z-retract before rapid moves, lead-in/out compensation, and dynamic BLK FORM.
 */
export function generateCncGCode(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Cam_Profile',
  options: CncPostProcessorOptions = { dialect: 'iso_standard' }
): string {
  const {
    dialect = 'iso_standard',
    toolRadiusMm = 0,
    feedRateMmPerMin = 450,
    spindleRpm = 3500,
    includeCoolant = true
  } = options;

  const basePts = points.length > 0 ? points : [{ x: 0, y: 0 }];
  const safePts = toolRadiusMm > 0 ? offsetContourOutward(basePts, toolRadiusMm) : basePts;
  const xs = safePts.map(p => p.x);
  const ys = safePts.map(p => p.y);
  const margin = Math.max(10, toolRadiusMm * 2 + 10);
  const minX = Math.floor(Math.min(...xs) - margin);
  const maxX = Math.ceil(Math.max(...xs) + margin);
  const minY = Math.floor(Math.min(...ys) - margin);
  const maxY = Math.ceil(Math.max(...ys) + margin);
  const leadOffset = Math.max(2, toolRadiusMm + 2);
  const leadInX = safePts[0].x - leadOffset;
  const leadInY = safePts[0].y;
  let gcode = '';

  if (dialect === 'sinumerik_840d') {
    gcode += `; Siemens Sinumerik 840D Solution Line\n`;
    gcode += `; Component: ${camName}${toolRadiusMm > 0 ? ` | Tool R=${toolRadiusMm.toFixed(2)}mm offset applied` : ''}\n`;
    gcode += `G54 G90 G17 G710\n`;
    gcode += `T="END_MILL_R${Math.max(1, Math.round(toolRadiusMm || 6))}" M6\n`;
    gcode += `S${spindleRpm} M3 ${includeCoolant ? 'M8' : ''}\n`;
    gcode += `FFWOF SOFT COMPCAD\n`;
    gcode += `G0 Z50.0\n`;
    gcode += `G0 X${leadInX.toFixed(3)} Y${leadInY.toFixed(3)}\n`;
    gcode += `G1 Z-5.0 F${(feedRateMmPerMin * 0.4).toFixed(1)}\n`;
    gcode += `${toolRadiusMm > 0 ? 'G41 ' : ''}G1 X${safePts[0].x.toFixed(4)} Y${safePts[0].y.toFixed(4)} F${feedRateMmPerMin}\n`;

    safePts.slice(1).forEach((p) => {
      gcode += `G1 X${p.x.toFixed(4)} Y${p.y.toFixed(4)} F${feedRateMmPerMin}\n`;
    });

    if (toolRadiusMm > 0) {
      gcode += `G40 G1 X${leadInX.toFixed(3)} Y${leadInY.toFixed(3)} F${feedRateMmPerMin}\n`;
    }
    gcode += `G0 Z50.0\nM9 M5\nM30\n`;
  } else if (dialect === 'heidenhain_klartext') {
    const pgmName = (camName.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase() || 'CAM').slice(0, 8);
    const comp = toolRadiusMm > 0 ? 'RL' : 'R0';
    gcode += `0 BEGIN PGM ${pgmName} MM\n`;
    gcode += `1 BLK FORM 0.1 Z X${formatHeidCoord(minX, 0)} Y${formatHeidCoord(minY, 0)} Z-20\n`;
    gcode += `2 BLK FORM 0.2 X${formatHeidCoord(maxX, 0)} Y${formatHeidCoord(maxY, 0)} Z+0\n`;
    gcode += `3 TOOL CALL 5 Z S${spindleRpm} DL+0 DR+${toolRadiusMm.toFixed(2)}\n`;
    gcode += `4 L Z+50 R0 FMAX\n`;
    gcode += `5 L X${formatHeidCoord(leadInX, 3)} Y${formatHeidCoord(leadInY, 3)} R0 FMAX\n`;
    gcode += `6 L Z-5.0 F${Math.round(feedRateMmPerMin * 0.4)} ${includeCoolant ? 'M8' : ''}\n`;

    let lineNo = 7;
    gcode += `${lineNo++} L X${formatHeidCoord(safePts[0].x, 4)} Y${formatHeidCoord(safePts[0].y, 4)} ${comp} F${feedRateMmPerMin}\n`;
    safePts.slice(1).forEach((p) => {
      gcode += `${lineNo++} L X${formatHeidCoord(p.x, 4)} Y${formatHeidCoord(p.y, 4)} ${comp} F${feedRateMmPerMin}\n`;
    });

    if (toolRadiusMm > 0) {
      gcode += `${lineNo++} L X${formatHeidCoord(leadInX, 3)} Y${formatHeidCoord(leadInY, 3)} R0 F${feedRateMmPerMin}\n`;
    }
    gcode += `${lineNo++} L Z+50 R0 FMAX M9\n`;
    gcode += `${lineNo++} M30\n`;
    gcode += `${lineNo} END PGM ${pgmName} MM\n`;
  } else {
    gcode += `% (OPTIMUS-CAM ISO 6983 Post-Processor: ${camName}${toolRadiusMm > 0 ? ` | R=${toolRadiusMm.toFixed(2)}mm` : ''})\n`;
    gcode += `G21 G90 G40 G80\n`;
    gcode += `G00 Z50.0\n`;
    gcode += `G00 G54 X${leadInX.toFixed(3)} Y${leadInY.toFixed(3)} S${spindleRpm} M03\n`;
    gcode += `G43 H01 Z10.0 ${includeCoolant ? 'M08' : ''}\n`;
    gcode += `G01 Z-5.0 F${Math.round(feedRateMmPerMin * 0.4)}\n`;
    gcode += `${toolRadiusMm > 0 ? 'G41 ' : ''}G01 X${safePts[0].x.toFixed(4)} Y${safePts[0].y.toFixed(4)} F${feedRateMmPerMin}\n`;

    safePts.slice(1).forEach((p) => {
      gcode += `G01 X${p.x.toFixed(4)} Y${p.y.toFixed(4)} F${feedRateMmPerMin}\n`;
    });

    if (toolRadiusMm > 0) {
      gcode += `G40 G01 X${leadInX.toFixed(3)} Y${leadInY.toFixed(3)} F${feedRateMmPerMin}\n`;
    }
    gcode += `G00 Z50.0 M09\nM05\nM30\n%\n`;
  }

  return gcode;
}

/**
 * Generates Beckhoff TwinCAT 3 NC-Cam XML Table
 */
export function generateTwinCatCamXml(
  points: Array<{ x: number; y: number }>,
  camName: string = 'TwinCAT_Cam',
  law: 'Linear' | 'Poly5' = 'Linear'
): string {
  const safeName = escapeXml(camName);
  let xml = '<?xml version="1.0" encoding="utf-8"?>\n';
  xml += '<CamTable xmlns="http://www.beckhoff.com/TwinCAT/NC/Cam">\n';
  xml += `  <Name>${safeName}</Name>\n`;
  xml += '  <Points>\n';
  points.forEach((p) => {
    xml += `    <Point Master="${p.x.toFixed(4)}" Slave="${p.y.toFixed(4)}" Law="${law}"/>\n`;
  });
  xml += '  </Points>\n';
  xml += '</CamTable>\n';
  return xml;
}

/**
 * Generates Siemens TIA Portal S7-1500T TO_Cam XML Definition
 */
export function generateSiemensToCamXml(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Siemens_TO_Cam'
): string {
  const safeName = escapeXml(camName);
  let xml = '<?xml version="1.0" encoding="utf-8"?>\n';
  xml += '<SiemensTO xmlns="http://www.siemens.com/automation/Openness/SW/Technology">\n';
  xml += `  <CamObject Name="${safeName}" Type="TO_Cam" Version="5.0">\n`;
  xml += '    <Interpolation Type="LinearPiecewise">\n';
  points.forEach((p, idx) => {
    xml += `      <SamplePoint Index="${idx}" Lead="${p.x.toFixed(4)}" Follow="${p.y.toFixed(4)}"/>\n`;
  });
  xml += '    </Interpolation>\n';
  xml += '  </CamObject>\n';
  xml += '</SiemensTO>\n';
  return xml;
}
