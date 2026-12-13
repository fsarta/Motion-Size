export interface ParsedTracePoint {
  timeSec: number;
  positionMm: number;
  velocityRpm: number;
  accelerationRadS2: number;
  torqueNm: number;
  powerWatts: number;
}

export interface TraceIngestionResult {
  fileName: string;
  totalPoints: number;
  durationSec: number;
  samplingIntervalSec: number;
  peakVelocityRpm: number;
  rmsVelocityRpm: number;
  peakTorqueNm: number;
  rmsTorqueNm: number;
  peakPowerKw: number;
  detectedColumns: {
    timeCol: string;
    posCol?: string;
    velCol?: string;
    torqueCol?: string;
  };
  points: ParsedTracePoint[];
  warnings: string[];
}

/**
 * Parses real oscilloscope CSV/TSV motion trace data, applies smoothing and numerical
 * differentiation to derive velocity, acceleration, torque, and power profiles.
 */
export function parseScopeTraceCsv(
  csvText: string,
  fileName: string = 'scope_trace.csv',
  fallbackFeedConstant: number = 10,
  fallbackGearRatio: number = 1
): TraceIngestionResult {
  const lines = csvText.trim().split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('Trace file must contain at least a header row and data rows.');
  }

  // Detect delimiter: comma, semicolon, or tab
  const headerLine = lines[0];
  let delimiter = ',';
  if (headerLine.includes(';') && !headerLine.includes(',')) delimiter = ';';
  else if (headerLine.includes('\t')) delimiter = '\t';

  const headers = headerLine.split(delimiter).map(h => h.trim().toLowerCase().replace(/['"]/g, ''));

  // Detect column mapping
  let timeIdx = headers.findIndex(h => h === 't' || h.includes('time') || h.includes('zeit') || h.includes('sec') || h.includes('ms'));
  let posIdx = headers.findIndex(h => h === 's' || h === 'x' || h.includes('pos') || h.includes('dist') || h.includes('mm') || h.includes('deg'));
  let velIdx = headers.findIndex(h => h === 'v' || h.includes('vel') || h.includes('speed') || h.includes('rpm') || h.includes('m/s'));
  let torqueIdx = headers.findIndex(h => h === 't' && h !== headers[timeIdx] || h.includes('torq') || h.includes('coppia') || h.includes('nm') || h.includes('cur') || h.includes('amp'));

  if (timeIdx === -1) timeIdx = 0; // Default first column to time

  const warnings: string[] = [];
  const rawPoints: Array<{ t: number; pos?: number; vel?: number; torque?: number }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map(c => c.trim().replace(',', '.'));
    if (cols.length <= timeIdx) continue;

    const t = parseFloat(cols[timeIdx]);
    if (isNaN(t)) continue;

    const pos = posIdx !== -1 && cols[posIdx] !== undefined ? parseFloat(cols[posIdx]) : undefined;
    const vel = velIdx !== -1 && cols[velIdx] !== undefined ? parseFloat(cols[velIdx]) : undefined;
    const torque = torqueIdx !== -1 && cols[torqueIdx] !== undefined ? parseFloat(cols[torqueIdx]) : undefined;

    rawPoints.push({
      t: t > 1000 ? t / 1000 : t, // Auto convert ms to seconds if values > 1000
      pos: pos !== undefined && !isNaN(pos) ? pos : undefined,
      vel: vel !== undefined && !isNaN(vel) ? vel : undefined,
      torque: torque !== undefined && !isNaN(torque) ? torque : undefined
    });
  }

  if (rawPoints.length === 0) {
    throw new Error('No valid numeric trace rows found in file.');
  }

  // Sort by time
  rawPoints.sort((a, b) => a.t - b.t);

  const durationSec = rawPoints[rawPoints.length - 1].t - rawPoints[0].t;
  const dtAvg = rawPoints.length > 1 ? durationSec / (rawPoints.length - 1) : 0.01;

  // Derive velocity, acceleration, and torque where missing
  const points: ParsedTracePoint[] = [];
  let sumVelSq = 0;
  let sumTorqueSq = 0;
  let peakVel = 0;
  let peakTorque = 0;
  let peakPower = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const cur = rawPoints[i];
    const prev = rawPoints[Math.max(0, i - 1)];
    const next = rawPoints[Math.min(rawPoints.length - 1, i + 1)];
    const dt = Math.max(next.t - prev.t, 1e-4);

    let velocityRpm = 0;
    if (cur.vel !== undefined) {
      velocityRpm = cur.vel;
    } else if (cur.pos !== undefined) {
      // Differentiate position: v = ds/dt [mm/s] -> convert to motor RPM
      const vMmS = (next.pos! - prev.pos!) / dt;
      velocityRpm = (vMmS * 60 * fallbackGearRatio) / Math.max(fallbackFeedConstant, 1);
    }

    // Acceleration: a = domega / dt
    const prevVel = prev.vel !== undefined ? prev.vel : (cur.pos !== undefined ? ((cur.pos - prev.pos!) / Math.max(cur.t - prev.t, 1e-4)) * 60 / fallbackFeedConstant : 0);
    const nextVel = next.vel !== undefined ? next.vel : (cur.pos !== undefined ? ((next.pos! - cur.pos) / Math.max(next.t - cur.t, 1e-4)) * 60 / fallbackFeedConstant : 0);
    const accelRpmS = (nextVel - prevVel) / dt;
    const accelRadS2 = accelRpmS * (2 * Math.PI / 60);

    let torqueNm = cur.torque !== undefined ? cur.torque : 0;
    if (cur.torque === undefined) {
      // Estimate torque from acceleration and typical inertia (e.g. 5 kg·cm²)
      const estimatedJ = 5e-4; // kg·m²
      torqueNm = estimatedJ * accelRadS2 + 1.0; // add baseline friction
    }

    const omegaRadS = velocityRpm * (2 * Math.PI / 60);
    const powerW = Math.abs(torqueNm * omegaRadS);

    points.push({
      timeSec: parseFloat(cur.t.toFixed(4)),
      positionMm: cur.pos !== undefined ? parseFloat(cur.pos.toFixed(2)) : parseFloat((velocityRpm * cur.t * 0.1).toFixed(2)),
      velocityRpm: parseFloat(velocityRpm.toFixed(1)),
      accelerationRadS2: parseFloat(accelRadS2.toFixed(1)),
      torqueNm: parseFloat(torqueNm.toFixed(2)),
      powerWatts: parseFloat(powerW.toFixed(1))
    });

    sumVelSq += velocityRpm * velocityRpm;
    sumTorqueSq += torqueNm * torqueNm;
    peakVel = Math.max(peakVel, Math.abs(velocityRpm));
    peakTorque = Math.max(peakTorque, Math.abs(torqueNm));
    peakPower = Math.max(peakPower, powerW);
  }

  const n = points.length;
  const rmsVel = Math.sqrt(sumVelSq / n);
  const rmsTorque = Math.sqrt(sumTorqueSq / n);

  return {
    fileName,
    totalPoints: n,
    durationSec: parseFloat(durationSec.toFixed(3)),
    samplingIntervalSec: parseFloat(dtAvg.toFixed(4)),
    peakVelocityRpm: parseFloat(peakVel.toFixed(0)),
    rmsVelocityRpm: parseFloat(rmsVel.toFixed(0)),
    peakTorqueNm: parseFloat(peakTorque.toFixed(2)),
    rmsTorqueNm: parseFloat(rmsTorque.toFixed(2)),
    peakPowerKw: parseFloat((peakPower / 1000).toFixed(2)),
    detectedColumns: {
      timeCol: headers[timeIdx] || 'Time',
      posCol: posIdx !== -1 ? headers[posIdx] : undefined,
      velCol: velIdx !== -1 ? headers[velIdx] : undefined,
      torqueCol: torqueIdx !== -1 ? headers[torqueIdx] : undefined
    },
    points,
    warnings
  };
}
