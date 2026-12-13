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

/**
 * Generates ISO 10303-21 STEP AP242 geometric definition with valid B-spline knot counts
 * supporting full contours (degree = 3 uniform open B-spline).
 */
export function generateStepAp242Cam(
  points: Array<{ x: number; y: number; z?: number }>,
  camName: string = 'Cam_Part'
): string {
  const safeName = camName.replace(/[^a-zA-Z0-9_]/g, '_');
  const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

  const safePts = points.length >= 4 ? points.slice(0, 3600) : [
    ...points,
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 3, y: 0 }
  ].slice(0, 4);

  const degree = 3;
  const nCtrl = safePts.length;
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
  step += `#10 = CARTESIAN_POINT('Origin',(0.,0.,0.));\n`;
  step += `#11 = DIRECTION('Z_Axis',(0.,0.,1.));\n`;
  step += `#12 = DIRECTION('X_Axis',(1.,0.,0.));\n`;
  step += `#13 = AXIS2_PLACEMENT_3D('Placement',#10,#11,#12);\n`;

  const stepIndices: number[] = [];
  for (let i = 0; i < nCtrl; i++) {
    const pt = safePts[i];
    const id = 100 + i;
    step += `#${id} = CARTESIAN_POINT('',(${pt.x.toFixed(4)},${pt.y.toFixed(4)},${(pt.z || 0).toFixed(4)}));\n`;
    stepIndices.push(id);
  }

  const curveEntityId = 100 + nCtrl + 10;
  step += `#${curveEntityId} = B_SPLINE_CURVE_WITH_KNOTS('Cam_Contour',${degree},(${stepIndices
    .map((id) => `#${id}`)
    .join(',')}),.UNSPECIFIED.,.T.,.F.,(${multiplicities.join(',')}),(${knots.join(
    ','
  )}),.UNSPECIFIED.);\n`;
  step += 'ENDSEC;\nEND-ISO-10303-21;\n';
  return step;
}

/**
 * Generates IGES 5.3 2D/3D wireframe Entity 106 (Copious Data, Form 12 = XYZ triples)
 * preserving the full contour without truncating points.
 */
export function generateIgesCam(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Cam_Part'
): string {
  const pad = (s: string, len: number) => s.padEnd(len, ' ').slice(0, len);
  const safeName = camName.slice(0, 16);
  const fullPts = points.length > 0 ? points : [{ x: 0, y: 0 }];
  const numPts = fullPts.length;

  let pStr = `106,2,${numPts}`;
  for (let i = 0; i < numPts; i++) {
    pStr += `,${fullPts[i].x.toFixed(4)},${fullPts[i].y.toFixed(4)},0.0`;
  }
  pStr += ';';

  // Split parameter string into 64-char lines
  const pLines: string[] = [];
  let pIndex = 1;
  for (let i = 0; i < pStr.length; i += 64) {
    const chunk = pStr.slice(i, i + 64);
    pLines.push(pad(chunk, 64) + pad(`       1P      ${pIndex++}`, 16) + '\n');
  }
  const paramLineCount = pLines.length;

  let iges = '';
  iges += pad(`OPTIMUS-CAM IGES 5.3 Model of ${safeName}`, 72) + 'S      1\n';
  iges +=
    pad(
      `1H,,1H;,${safeName}.igs,OPTIMUS-CAM,IGES 5.3,32,38,6,308,15,${safeName},1.0,2,2HMM,1,0.01;`,
      72
    ) + 'G      1\n';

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
    pad(`S      1G      1D      2P${String(paramLineCount).padStart(7)}`, 72) + 'T      1\n';
  return iges;
}

/**
 * Generates CNC G-Code post-processor output
 */
export function generateCncGCode(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Cam_Profile',
  options: CncPostProcessorOptions = { dialect: 'iso_standard' }
): string {
  const {
    dialect = 'iso_standard',
    feedRateMmPerMin = 450,
    spindleRpm = 3500,
    includeCoolant = true
  } = options;

  const safePts = points.length > 0 ? points : [{ x: 0, y: 0 }];
  let gcode = '';

  if (dialect === 'sinumerik_840d') {
    gcode += `; Siemens Sinumerik 840D Solution Line\n`;
    gcode += `; Component: ${camName}\n`;
    gcode += `G54 G90 G17 G710\n`;
    gcode += `T="END_MILL_D12" M6\n`;
    gcode += `S${spindleRpm} M3 ${includeCoolant ? 'M8' : ''}\n`;
    gcode += `FFWOF SOFT COMPCAD\n`;
    gcode += `G0 X${safePts[0].x.toFixed(3)} Y${safePts[0].y.toFixed(3)} Z50.0\n`;
    gcode += `G1 Z-5.0 F${(feedRateMmPerMin * 0.4).toFixed(1)}\n`;

    safePts.forEach((p) => {
      gcode += `G1 X${p.x.toFixed(4)} Y${p.y.toFixed(4)} F${feedRateMmPerMin}\n`;
    });

    gcode += `G0 Z50.0\nM9 M5\nM30\n`;
  } else if (dialect === 'heidenhain_klartext') {
    const pgmName = camName.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase().slice(0, 8);
    gcode += `0 BEGIN PGM ${pgmName} MM\n`;
    gcode += `1 BLK FORM 0.1 Z X-150 Y-150 Z-20\n`;
    gcode += `2 BLK FORM 0.2 X+150 Y+150 Z+0\n`;
    gcode += `3 TOOL CALL 5 Z S${spindleRpm} DL+0 DR+0\n`;
    gcode += `4 L Z+50 R0 FMAX\n`;
    gcode += `5 L X${formatHeidCoord(safePts[0].x, 3)} Y${formatHeidCoord(safePts[0].y, 3)} R0 FMAX\n`;
    gcode += `6 L Z-5.0 F${Math.round(feedRateMmPerMin * 0.4)} ${includeCoolant ? 'M8' : ''}\n`;

    safePts.forEach((p, idx) => {
      gcode += `${7 + idx} L X${formatHeidCoord(p.x, 4)} Y${formatHeidCoord(p.y, 4)} RL F${feedRateMmPerMin}\n`;
    });

    const endLine = 7 + safePts.length;
    gcode += `${endLine} L Z+50 R0 FMAX M9\n`;
    gcode += `${endLine + 1} M30\n`;
    gcode += `${endLine + 2} END PGM ${pgmName} MM\n`;
  } else {
    gcode += `% (OPTIMUS-CAM ISO 6983 Post-Processor: ${camName})\n`;
    gcode += `G21 G90 G40 G80\n`;
    gcode += `G00 G54 X${safePts[0].x.toFixed(3)} Y${safePts[0].y.toFixed(3)} S${spindleRpm} M03\n`;
    gcode += `G43 H01 Z10.0 ${includeCoolant ? 'M08' : ''}\n`;
    gcode += `G01 Z-5.0 F${Math.round(feedRateMmPerMin * 0.4)}\n`;

    safePts.forEach((p) => {
      gcode += `G01 X${p.x.toFixed(4)} Y${p.y.toFixed(4)} F${feedRateMmPerMin}\n`;
    });

    gcode += `G00 Z50.0 M09\nM05\nM30\n%\n`;
  }

  return gcode;
}

/**
 * Generates Beckhoff TwinCAT 3 NC-Cam XML Table
 */
export function generateTwinCatCamXml(
  points: Array<{ x: number; y: number }>,
  camName: string = 'TwinCAT_Cam'
): string {
  const safeName = escapeXml(camName);
  let xml = '<?xml version="1.0" encoding="utf-8"?>\n';
  xml += '<CamTable xmlns="http://www.beckhoff.com/TwinCAT/NC/Cam">\n';
  xml += `  <Name>${safeName}</Name>\n`;
  xml += '  <Points>\n';
  points.forEach((p) => {
    xml += `    <Point Master="${p.x.toFixed(4)}" Slave="${p.y.toFixed(4)}" Law="Poly5"/>\n`;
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
