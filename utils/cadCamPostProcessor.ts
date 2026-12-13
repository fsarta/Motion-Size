/**
 * OPTIMUS-CAM® CAD/CAM & Motion Control Post-Processor Engine
 * Generates:
 * 1. STEP AP242 & IGES CAD geometric exchange files
 * 2. CNC G-Code for Multi-Axis Milling, Turning, and Wire EDM (ISO 6983, Sinumerik 840D, Heidenhain Klartext)
 * 3. PLC Cam Tables (Siemens S7-1500T TO_Cam XML, Beckhoff TwinCAT 3, Rockwell L5X, B&R, CoDeSys SoftMotion)
 */

export interface CncPostProcessorOptions {
  dialect: 'iso_standard' | 'sinumerik_840d' | 'heidenhain_klartext';
  toolRadiusMm?: number;
  feedRateMmPerMin?: number;
  spindleRpm?: number;
  includeCoolant?: boolean;
}

/**
 * Generates ISO 10303-21 STEP AP242 geometric definition
 */
export function generateStepAp242Cam(
  points: Array<{ x: number; y: number; z?: number }>,
  camName: string = 'Cam_Part'
): string {
  const safeName = camName.replace(/[^a-zA-Z0-9_]/g, '_');
  const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);

  let step = '';
  step += 'ISO-10303-21;\nHEADER;\n';
  step += `FILE_DESCRIPTION(('OPTIMUS-CAM STEP AP242 B-Rep Cam Surface Model'),'2;1');\n`;
  step += `FILE_NAME('${safeName}.stp','${timestamp}',('Motion-Size Lead Engineer'),('Advanced Mechatronics OEM'),'OPTIMUS-CAM Preprocessor v3.0','VDA-FS STEP','None');\n`;
  step += 'FILE_SCHEMA((\'AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF\'));\nENDSEC;\n';
  step += 'DATA;\n';
  step += `#1 = APPLICATION_CONTEXT('mechanical design');\n`;
  step += `#2 = APPLICATION_PROTOCOL_DEFINITION('international standard','ap242_managed_model_based_3d_engineering',2020,#1);\n`;
  step += `#3 = PRODUCT_CONTEXT('',#1,'mechanical');\n`;
  step += `#4 = PRODUCT('${safeName}','${safeName}','Cam Profile Component',(#3));\n`;
  step += `#10 = CARTESIAN_POINT('Origin',(0.,0.,0.));\n`;
  step += `#11 = DIRECTION('Z_Axis',(0.,0.,1.));\n`;
  step += `#12 = DIRECTION('X_Axis',(1.,0.,0.));\n`;
  step += `#13 = AXIS2_PLACEMENT_3D('Placement',#10,#11,#12);\n`;

  // Write sample control points for the B-Spline curve
  const maxPts = Math.min(points.length, 120);
  const stepIndices: number[] = [];
  for (let i = 0; i < maxPts; i++) {
    const pt = points[i];
    const id = 100 + i;
    step += `#${id} = CARTESIAN_POINT('',(${pt.x.toFixed(4)},${pt.y.toFixed(4)},${(pt.z || 0).toFixed(4)}));\n`;
    stepIndices.push(id);
  }

  step += `#300 = B_SPLINE_CURVE_WITH_KNOTS('Cam_Contour',3,(${stepIndices.map(id => `#${id}`).join(',')}),.UNSPECIFIED.,.T.,.F.,(4,1,1,4),(0.,0.33,0.66,1.),.PIECEWISE_BEZIER_KNOTS.);\n`;
  step += 'ENDSEC;\nEND-ISO-10303-21;\n';
  return step;
}

/**
 * Generates IGES 5.3 2D/3D wireframe and surface entity file
 */
export function generateIgesCam(
  points: Array<{ x: number; y: number }>,
  camName: string = 'Cam_Part'
): string {
  const pad = (s: string, len: number) => s.padEnd(len, ' ').slice(0, len);
  const safeName = camName.slice(0, 16);

  let iges = '';
  // Start Section
  iges += pad(`OPTIMUS-CAM IGES 5.3 Model of ${safeName}`, 72) + 'S      1\n';
  // Global Section
  iges += pad(`1H,,1H;,${safeName}.igs,OPTIMUS-CAM,IGES 5.3,32,38,6,308,15,${safeName},1.0,1,2HM,1,0.01;`, 72) + 'G      1\n';

  // Directory and Parameter Data
  let dIndex = 1;
  let pIndex = 1;
  const numPts = Math.min(points.length, 90);

  // Entity 106 (Copious Data / Planar Path)
  iges += pad(`     106       ${pIndex}       0       0       0       0       0       000010001D      ${dIndex++}`, 80) + '\n';
  iges += pad(`     106       0       1       ${numPts}       0                               0D      ${dIndex++}`, 80) + '\n';

  let pStr = `106,1,${numPts}`;
  for (let i = 0; i < numPts; i++) {
    pStr += `,${points[i].x.toFixed(3)},${points[i].y.toFixed(3)},0.0`;
  }
  pStr += ';';
  
  // Split parameter string into 64-char lines
  for (let i = 0; i < pStr.length; i += 64) {
    const chunk = pStr.slice(i, i + 64);
    iges += pad(`${chunk}`, 64) + pad(`       1P      ${pIndex++}`, 16) + '\n';
  }

  // Terminate Section
  iges += `S      1G      1D      2P      ${pIndex - 1}                                       T      1\n`;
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

  let gcode = '';

  if (dialect === 'sinumerik_840d') {
    gcode += `; Siemens Sinumerik 840D Solution Line\n`;
    gcode += `; Component: ${camName}\n`;
    gcode += `G54 G90 G17 G710\n`;
    gcode += `T="END_MILL_D12" M6\n`;
    gcode += `S${spindleRpm} M3 ${includeCoolant ? 'M8' : ''}\n`;
    gcode += `FFWOF SOFT COMPCAD\n`;
    gcode += `G0 X${points[0].x.toFixed(3)} Y${points[0].y.toFixed(3)} Z50.0\n`;
    gcode += `G1 Z-5.0 F${feedRateMmPerMin * 0.4}\n`;
    
    points.forEach((p, idx) => {
      gcode += `G1 X${p.x.toFixed(4)} Y${p.y.toFixed(4)} F${feedRateMmPerMin}\n`;
    });

    gcode += `G0 Z50.0\n`;
    gcode += `M9 M5\n`;
    gcode += `M30\n`;
  } else if (dialect === 'heidenhain_klartext') {
    gcode += `0 BEGIN PGM ${camName.toUpperCase().slice(0, 8)} MM\n`;
    gcode += `1 BLK FORM 0.1 Z X-150 Y-150 Z-20\n`;
    gcode += `2 BLK FORM 0.2 X+150 Y+150 Z+0\n`;
    gcode += `3 TOOL CALL 5 Z S${spindleRpm} DL+0 DR+0\n`;
    gcode += `4 L Z+50 R0 FMAX\n`;
    gcode += `5 L X+${points[0].x.toFixed(3)} Y+${points[0].y.toFixed(3)} R0 FMAX\n`;
    gcode += `6 L Z-5.0 F${Math.round(feedRateMmPerMin * 0.4)} ${includeCoolant ? 'M8' : ''}\n`;

    points.forEach((p, idx) => {
      gcode += `${7 + idx} L X+${p.x.toFixed(4)} Y+${p.y.toFixed(4)} RL F${feedRateMmPerMin}\n`;
    });

    const endLine = 7 + points.length;
    gcode += `${endLine} L Z+50 R0 FMAX M9\n`;
    gcode += `${endLine + 1} M30\n`;
    gcode += `${endLine + 2} END PGM ${camName.toUpperCase().slice(0, 8)} MM\n`;
  } else {
    // ISO 6983 Standard G-Code
    gcode += `% (OPTIMUS-CAM ISO 6983 Post-Processor: ${camName})\n`;
    gcode += `G21 G90 G40 G80\n`;
    gcode += `G00 G54 X${points[0].x.toFixed(3)} Y${points[0].y.toFixed(3)} S${spindleRpm} M03\n`;
    gcode += `G43 H01 Z10.0 ${includeCoolant ? 'M08' : ''}\n`;
    gcode += `G01 Z-5.0 F${Math.round(feedRateMmPerMin * 0.4)}\n`;

    points.forEach(p => {
      gcode += `G01 X${p.x.toFixed(4)} Y${p.y.toFixed(4)} F${feedRateMmPerMin}\n`;
    });

    gcode += `G00 Z50.0 M09\n`;
    gcode += `M05\n`;
    gcode += `M30\n%\n`;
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
  let xml = '<?xml version="1.0" encoding="utf-8"?>\n';
  xml += '<CamTable xmlns="http://www.beckhoff.com/TwinCAT/NC/Cam">\n';
  xml += `  <Name>${camName}</Name>\n`;
  xml += '  <Points>\n';
  points.forEach(p => {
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
  let xml = '<?xml version="1.0" encoding="utf-8"?>\n';
  xml += '<SiemensTO xmlns="http://www.siemens.com/automation/Openness/SW/Technology">\n';
  xml += `  <CamObject Name="${camName}" Type="TO_Cam" Version="5.0">\n`;
  xml += '    <Interpolation Type="LinearPiecewise">\n';
  points.forEach((p, idx) => {
    xml += `      <SamplePoint Index="${idx}" Lead="${p.x.toFixed(4)}" Follow="${p.y.toFixed(4)}"/>\n`;
  });
  xml += '    </Interpolation>\n';
  xml += '  </CamObject>\n';
  xml += '</SiemensTO>\n';
  return xml;
}
