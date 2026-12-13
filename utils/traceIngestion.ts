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

  // Detect column mapping with priority for exact / word-boundary matches
  const matchHeader = (patterns: RegExp[]) => {
    for (const pat of patterns) {
      const idx = headers.findIndex(h => pat.test(h));
      if (idx !== -1) return idx;
    }
    return -1;
  };
  let timeIdx = matchHeader([/^t$/, /\b(time|zeit|sec)\b/, /\bms\b/, /(time|zeit)/]);
  const posIdx = matchHeader([/^(s|x)$/, /(pos|dist|position)/, /\b(mm|deg)\b/]);
  const velIdx = matchHeader([/^v$/, /(vel|speed)/, /\b(rpm|m\/s)\b/]);
  const torqueIdx = headers.findIndex((h, idx) => idx !== timeIdx && (/^(torque|trq)$/.test(h) || /(torq|coppia)/.test(h) || /\b(nm|cur|amp)\b/.test(h)));

  if (timeIdx === -1) timeIdx = 0; // Default first column to time
  const timeHeader = headers[timeIdx] || '';
  const safeFeed = Math.max(0.001, fallbackFeedConstant || 10);
  const safeRatio = Math.max(0.001, fallbackGearRatio || 1);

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
      t,
      pos: pos !== undefined && !isNaN(pos) ? pos : undefined,
      vel: vel !== undefined && !isNaN(vel) ? vel : undefined,
      torque: torque !== undefined && !isNaN(torque) ? torque : undefined
    });
  }

  if (rawPoints.length === 0) {
    throw new Error('No valid numeric trace rows found in file.');
  }

  // Sort by time first, then decide globally if timestamps are in milliseconds
  rawPoints.sort((a, b) => a.t - b.t);
  const maxT = rawPoints[rawPoints.length - 1].t;
  const medianDt = rawPoints.length > 2
    ? (rawPoints[rawPoints.length - 1].t - rawPoints[0].t) / (rawPoints.length - 1)
    : 0;
  const isMilliseconds = /\bms\b|\[ms\]|\(ms\)/.test(timeHeader) || maxT > 1000 || medianDt > 5;
  if (isMilliseconds) {
    for (const pt of rawPoints) pt.t = pt.t / 1000;
  }

  const durationSec = rawPoints[rawPoints.length - 1].t - rawPoints[0].t;
  const dtAvg = rawPoints.length > 1 ? durationSec / (rawPoints.length - 1) : 0.01;

  // Derive velocity, acceleration, position, and torque where missing
  const points: ParsedTracePoint[] = [];
  let sumVelSqDt = 0;
  let sumTorqueSqDt = 0;
  let sumTotalDt = 0;
  let peakVel = 0;
  let peakTorque = 0;
  let peakPower = 0;
  let integratedPosMm = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const cur = rawPoints[i];
    const prev = rawPoints[Math.max(0, i - 1)];
    const next = rawPoints[Math.min(rawPoints.length - 1, i + 1)];
    const dtSpan = Math.max(next.t - prev.t, 1e-4);
    const dtStep = i > 0 ? Math.max(cur.t - prev.t, 0) : 0;

    let velocityRpm = 0;
    if (cur.vel !== undefined) {
      velocityRpm = cur.vel;
    } else if (cur.pos !== undefined && next.pos !== undefined && prev.pos !== undefined) {
      const vMmS = (next.pos - prev.pos) / dtSpan;
      velocityRpm = (vMmS * 60 * safeRatio) / safeFeed;
    }

    // Acceleration via central difference on velocity (including safeRatio)
    const prevVel = prev.vel !== undefined
      ? prev.vel
      : (cur.pos !== undefined && prev.pos !== undefined
        ? (((cur.pos - prev.pos) / Math.max(cur.t - prev.t, 1e-4)) * 60 * safeRatio) / safeFeed
        : velocityRpm);
    const nextVel = next.vel !== undefined
      ? next.vel
      : (next.pos !== undefined && cur.pos !== undefined
        ? (((next.pos - cur.pos) / Math.max(next.t - cur.t, 1e-4)) * 60 * safeRatio) / safeFeed
        : velocityRpm);
    const velDt = (cur.vel !== undefined && next.vel !== undefined && prev.vel !== undefined)
      ? dtSpan
      : Math.max(0.5 * dtSpan, 1e-4);
    const accelRpmS = rawPoints.length > 1 ? (nextVel - prevVel) / velDt : 0;
    const accelRadS2 = accelRpmS * (2 * Math.PI / 60);

    let torqueNm = cur.torque !== undefined ? cur.torque : 0;
    if (cur.torque === undefined) {
      const estimatedJ = 5e-4; // kg·m²
      torqueNm = estimatedJ * accelRadS2;
    }

    if (cur.pos === undefined && i > 0) {
      const avgVelRpm = 0.5 * (prevVel + velocityRpm);
      const vLinearMmS = (avgVelRpm / safeRatio / 60) * safeFeed;
      integratedPosMm += vLinearMmS * dtStep;
    }

    const omegaRadS = velocityRpm * (2 * Math.PI / 60);
    const powerW = torqueNm * omegaRadS; // signed 4-quadrant mechanical power

    points.push({
      timeSec: parseFloat(cur.t.toFixed(4)),
      positionMm: cur.pos !== undefined ? parseFloat(cur.pos.toFixed(2)) : parseFloat(integratedPosMm.toFixed(2)),
      velocityRpm: parseFloat(velocityRpm.toFixed(1)),
      accelerationRadS2: parseFloat(accelRadS2.toFixed(1)),
      torqueNm: parseFloat(torqueNm.toFixed(2)),
      powerWatts: parseFloat(powerW.toFixed(1))
    });

    const wDt = i < rawPoints.length - 1 ? Math.max(next.t - cur.t, 1e-4) : Math.max(dtAvg, 1e-4);
    sumVelSqDt += velocityRpm * velocityRpm * wDt;
    sumTorqueSqDt += torqueNm * torqueNm * wDt;
    sumTotalDt += wDt;
    peakVel = Math.max(peakVel, Math.abs(velocityRpm));
    peakTorque = Math.max(peakTorque, Math.abs(torqueNm));
    peakPower = Math.max(peakPower, Math.abs(powerW));
  }

  const n = points.length;
  const rmsVel = Math.sqrt(sumVelSqDt / Math.max(sumTotalDt, 1e-4));
  const rmsTorque = Math.sqrt(sumTorqueSqDt / Math.max(sumTotalDt, 1e-4));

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
