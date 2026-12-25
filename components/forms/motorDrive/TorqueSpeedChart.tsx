import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, CheckCircle2, XCircle } from 'lucide-react';
import { MotorSpec } from '../../../types';
import { calculateVoltageSpeedEnvelope } from '../../../utils/physics';
import { useUnitSystem } from '../../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../../utils/unitConversion';
import { useI18n } from '../../../i18n/I18nContext';

export interface TorqueSpeedRequirement {
  ratedTorque: number;
  peakTorque: number;
  ratedSpeed: number;
  peakSpeed: number;
}

export interface OperatingPoint {
  t: number;
  speedRpm: number;
  torqueNm: number;
}

interface TorqueSpeedChartProps {
  motor?: MotorSpec;
  req: TorqueSpeedRequirement;
  derating?: number;
  ambientTemp?: number;
  altitude?: number;
  initialBusVoltage?: number;
  cableResistanceOhm?: number;
  operatingPoints?: OperatingPoint[];
}

export const TorqueSpeedChart: React.FC<TorqueSpeedChartProps> = ({
  motor,
  req,
  derating = 1.0,
  ambientTemp = 40,
  altitude = 1000,
  initialBusVoltage = 540,
  cableResistanceOhm = 0,
  operatingPoints = []
}) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const tempUnit = getDefaultUnitForSystem('temperature', unitSystem);
  const fmtT = (nm: number, digits = 1) => Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(digits);
  const fmtTemp = (c: number) => `${Number(toDisplay(c, 'temperature', tempUnit)).toFixed(0)}${tempUnit}`;

  const [busVoltage, setBusVoltage] = useState<number>(initialBusVoltage);
  const [hover, setHover] = useState<{
    svgX: number;
    svgY: number;
    speedRpm: number;
    s1LimitNm: number;
    s3LimitNm: number;
    voltLimitNm: number;
    snapped?: OperatingPoint;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    setBusVoltage(initialBusVoltage);
  }, [initialBusVoltage]);

  const envelope = useMemo(() => {
    if (!motor) return null;
    return calculateVoltageSpeedEnvelope(
      motor,
      busVoltage,
      req.peakSpeed,
      req.peakTorque,
      cableResistanceOhm
    );
  }, [motor, busVoltage, req.peakSpeed, req.peakTorque, cableResistanceOhm]);

  if (!motor || !envelope) return null;

  const effectiveRatedTorque = motor.ratedTorque * derating;
  const maxOpSpeed = operatingPoints.reduce((m, pt) => Math.max(m, pt.speedRpm), 0);
  const maxOpTorque = operatingPoints.reduce((m, pt) => Math.max(m, pt.torqueNm), 0);
  const maxPlotSpeed = Math.max(motor.peakSpeed * 1.15, req.peakSpeed * 1.15, maxOpSpeed * 1.1, 4000);
  const maxPlotTorque = Math.max(motor.peakTorque * 1.2, req.peakTorque * 1.2, maxOpTorque * 1.15, 10);
  const cornerSpeed = envelope.cornerSpeedRpm;

  const w = 500;
  const h = 225;
  const padL = 48;
  const padB = 30;
  const padT = 20;
  const padR = 24;

  const scaleX = (spd: number) => padL + (spd / maxPlotSpeed) * (w - padL - padR);
  const scaleY = (trq: number) => h - padB - (trq / maxPlotTorque) * (h - padT - padB);
  const invX = (px: number) => ((px - padL) / (w - padL - padR)) * maxPlotSpeed;

  const getS1At = (spd: number) => {
    if (spd <= 0) return effectiveRatedTorque;
    if (spd > motor.peakSpeed) return 0;
    if (spd <= motor.ratedSpeed) return effectiveRatedTorque;
    const endT = effectiveRatedTorque * (motor.ratedSpeed / Math.max(1, motor.peakSpeed));
    const alpha = (spd - motor.ratedSpeed) / Math.max(1, motor.peakSpeed - motor.ratedSpeed);
    return effectiveRatedTorque + alpha * (endT - effectiveRatedTorque);
  };

  const getS3At = (spd: number) => {
    if (spd <= 0) return motor.peakTorque;
    if (spd > motor.peakSpeed) return 0;
    if (spd <= motor.ratedSpeed * 0.9) return motor.peakTorque;
    const endT = motor.peakTorque * (motor.ratedSpeed / Math.max(1, motor.peakSpeed));
    const alpha = (spd - motor.ratedSpeed * 0.9) / Math.max(1, motor.peakSpeed - motor.ratedSpeed * 0.9);
    return motor.peakTorque + alpha * (endT - motor.peakTorque);
  };

  const getVoltAt = (spd: number) => {
    const curve = envelope.curve;
    if (curve.length === 0) return motor.peakTorque;
    if (spd <= curve[0].speedRpm) return curve[0].maxTorqueNm;
    for (let i = 0; i < curve.length - 1; i++) {
      if (spd >= curve[i].speedRpm && spd <= curve[i + 1].speedRpm) {
        const span = curve[i + 1].speedRpm - curve[i].speedRpm;
        const a = span > 0 ? (spd - curve[i].speedRpm) / span : 0;
        return curve[i].maxTorqueNm + a * (curve[i + 1].maxTorqueNm - curve[i].maxTorqueNm);
      }
    }
    return 0;
  };

  const pS1_0 = [scaleX(0), scaleY(effectiveRatedTorque)];
  const pS1_rated = [scaleX(motor.ratedSpeed), scaleY(effectiveRatedTorque)];
  const s1EndTorque = effectiveRatedTorque * (motor.ratedSpeed / Math.max(1, motor.peakSpeed));
  const pS1_peak = [scaleX(motor.peakSpeed), scaleY(s1EndTorque)];
  const pS1_base = [scaleX(motor.peakSpeed), scaleY(0)];
  const pS1_origin = [scaleX(0), scaleY(0)];
  const pathS1 = `M ${pS1_0[0]} ${pS1_0[1]} L ${pS1_rated[0]} ${pS1_rated[1]} L ${pS1_peak[0]} ${pS1_peak[1]} L ${pS1_base[0]} ${pS1_base[1]} L ${pS1_origin[0]} ${pS1_origin[1]} Z`;

  const pS3_0 = [scaleX(0), scaleY(motor.peakTorque)];
  const pS3_rated = [scaleX(motor.ratedSpeed * 0.9), scaleY(motor.peakTorque)];
  const s3EndTorque = motor.peakTorque * (motor.ratedSpeed / Math.max(1, motor.peakSpeed));
  const pS3_peak = [scaleX(motor.peakSpeed), scaleY(s3EndTorque)];
  const pathS3 = `M ${pS3_0[0]} ${pS3_0[1]} L ${pS3_rated[0]} ${pS3_rated[1]} L ${pS3_peak[0]} ${pS3_peak[1]} L ${pS1_peak[0]} ${pS1_peak[1]} L ${pS1_rated[0]} ${pS1_rated[1]} L ${pS1_0[0]} ${pS1_0[1]} Z`;

  const voltLimitPoints: Array<[number, number]> = envelope.curve.map((pt) => [
    scaleX(Math.min(pt.speedRpm, maxPlotSpeed)),
    scaleY(pt.maxTorqueNm)
  ]);
  const pathVoltLimit =
    voltLimitPoints.length > 0
      ? `M ${voltLimitPoints.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L ')}`
      : '';

  const trajPath =
    operatingPoints.length > 1
      ? `M ${operatingPoints.map((pt) => `${scaleX(pt.speedRpm).toFixed(1)},${scaleY(pt.torqueNm).toFixed(1)}`).join(' L ')}`
      : '';

  const rmsX = scaleX(req.ratedSpeed);
  const rmsY = scaleY(req.ratedTorque);
  const peakX = scaleX(req.peakSpeed);
  const peakY = scaleY(req.peakTorque);

  const labelsClose = Math.abs(rmsY - peakY) < 22 && Math.abs(rmsX - peakX) < 180;
  const rmsDy = labelsClose ? (rmsY >= peakY ? 14 : -9) : -7;
  const peakDy = labelsClose ? (peakY <= rmsY ? -9 : 14) : -7;
  const rmsAnchorEnd = rmsX > w - 165;
  const peakAnchorEnd = peakX > w - 165;

  const isRmsPass = req.ratedTorque <= effectiveRatedTorque && req.ratedSpeed <= motor.ratedSpeed;
  const isPeakPass = req.peakTorque <= motor.peakTorque && req.peakSpeed <= motor.peakSpeed;
  const isVoltagePass = envelope.isVoltageCompliant;
  const voltageMarginPct = envelope.voltageMarginPercent;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((e.clientX - rect.left) / rect.width) * w;
    const sy = ((e.clientY - rect.top) / rect.height) * h;
    if (sx < padL || sx > w - padR || sy < padT || sy > h - padB) {
      setHover(null);
      return;
    }

    let snapped: OperatingPoint | undefined;
    let bestDist = 16;
    for (const pt of operatingPoints) {
      const px = scaleX(pt.speedRpm);
      const py = scaleY(pt.torqueNm);
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestDist) {
        bestDist = d;
        snapped = pt;
      }
    }

    const speedRpm = snapped ? snapped.speedRpm : Math.max(0, Math.min(maxPlotSpeed, invX(sx)));
    setHover({
      svgX: snapped ? scaleX(snapped.speedRpm) : sx,
      svgY: snapped ? scaleY(snapped.torqueNm) : sy,
      speedRpm,
      s1LimitNm: getS1At(speedRpm),
      s3LimitNm: getS3At(speedRpm),
      voltLimitNm: getVoltAt(speedRpm),
      snapped
    });
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 mb-2 flex flex-col lg:flex-row items-stretch lg:items-center gap-3 shadow-sm shrink-0">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
          <span className="flex items-center">
            <Activity size={14} className="mr-1 text-sky-600 dark:text-sky-400 shrink-0" />
            {t('tn.title')} — {motor.model}
          </span>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <div className="flex items-center space-x-1 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 shrink-0">
              <span className="text-slate-600 dark:text-slate-300 font-bold whitespace-nowrap">{t('tn.dcBus')}:</span>
              <select
                aria-label="DC Bus Voltage"
                value={busVoltage}
                onChange={(e) => setBusVoltage(Number(e.target.value))}
                className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded text-[10px] font-mono px-1 py-0.5 whitespace-nowrap min-w-[138px] focus:outline-none"
              >
                <option value={230}>230 Vdc (1-Ph 230V)</option>
                <option value={400}>400 Vdc</option>
                <option value={480}>480 Vdc</option>
                <option value={540}>540 Vdc (3-Ph 400V)</option>
                <option value={600}>600 Vdc</option>
                <option value={680}>680 Vdc (3-Ph 480V)</option>
              </select>
            </div>
            <span className="flex items-center">
              <span className="w-2.5 h-2.5 bg-emerald-500/30 border border-emerald-500 rounded-sm mr-1" /> S1
            </span>
            <span className="flex items-center">
              <span className="w-2.5 h-2.5 bg-amber-500/25 border border-amber-500 rounded-sm mr-1" /> S3
            </span>
            <span className="flex items-center text-purple-700 dark:text-purple-400 font-medium">
              <span className="w-3 border-t-2 border-dashed border-purple-500 mr-1 inline-block" /> {t('tn.voltLimit')}
            </span>
            {operatingPoints.length > 1 && (
              <span className="flex items-center text-sky-700 dark:text-sky-400 font-medium">
                <span className="w-3 border-t-2 border-sky-500 mr-1 inline-block" /> {t('tn.cyclePath')}
              </span>
            )}
          </div>
        </div>

        <div className="relative">
          <svg
            ref={svgRef}
            width="100%"
            height={h}
            viewBox={`0 0 ${w} ${h}`}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHover(null)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded cursor-crosshair select-none"
          >
            {/* Subtle horizontal grid */}
            {[0.25, 0.5, 0.75].map((f) => {
              const gy = padT + f * (h - padT - padB);
              return (
                <line
                  key={f}
                  x1={padL}
                  y1={gy}
                  x2={w - padR}
                  y2={gy}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
              );
            })}

            <path d={pathS3} fill="rgba(245, 158, 11, 0.18)" stroke="#f59e0b" strokeWidth="1.5" />
            <path d={pathS1} fill="rgba(16, 185, 129, 0.22)" stroke="#10b981" strokeWidth="2" />
            <path d={pathVoltLimit} fill="none" stroke="#a855f7" strokeWidth="1.8" strokeDasharray="4 2" />

            {/* Real Cycle Operating Trajectory */}
            {trajPath && (
              <>
                <path d={trajPath} fill="none" stroke="#0284c7" strokeWidth="1.4" strokeOpacity="0.85" />
                {operatingPoints.map((pt, i) => {
                  const s3Lim = getS3At(pt.speedRpm);
                  const vLim = getVoltAt(pt.speedRpm);
                  const over = pt.torqueNm > s3Lim + 0.05 || pt.torqueNm > vLim + 0.05 || pt.speedRpm > motor.peakSpeed;
                  if (!over && i % 4 !== 0) return null;
                  return (
                    <circle
                      key={i}
                      cx={scaleX(pt.speedRpm)}
                      cy={scaleY(pt.torqueNm)}
                      r={over ? 2.8 : 1.7}
                      fill={over ? '#f43f5e' : '#0284c7'}
                      opacity={over ? 0.95 : 0.65}
                    />
                  );
                })}
              </>
            )}

            <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} className="stroke-slate-500 dark:stroke-slate-400" strokeWidth="1.5" />
            <line x1={padL} y1={padT} x2={padL} y2={h - padB} className="stroke-slate-500 dark:stroke-slate-400" strokeWidth="1.5" />

            <text x={padL - 6} y={scaleY(effectiveRatedTorque) + 3} textAnchor="end" fontSize="9" className="fill-emerald-600 dark:fill-emerald-400" fontWeight="bold">
              {fmtT(effectiveRatedTorque)}
            </text>
            <text x={padL - 6} y={scaleY(motor.peakTorque) + 3} textAnchor="end" fontSize="9" className="fill-amber-600 dark:fill-amber-400" fontWeight="bold">
              {fmtT(motor.peakTorque)}
            </text>
            <text x={padL - 6} y={h - padB} textAnchor="end" fontSize="9" className="fill-slate-500 dark:fill-slate-400">0</text>

            <text x={scaleX(motor.ratedSpeed)} y={h - padB + 14} textAnchor="middle" fontSize="9" className="fill-emerald-600 dark:fill-emerald-400" fontWeight="bold">
              {motor.ratedSpeed}
            </text>
            <text x={scaleX(motor.peakSpeed)} y={h - padB + 14} textAnchor="middle" fontSize="9" className="fill-amber-600 dark:fill-amber-400" fontWeight="bold">
              {motor.peakSpeed}
            </text>

            <text x={padL} y={padT - 6} fontSize="9" className="fill-slate-600 dark:fill-slate-300" fontWeight="bold">
              {t('tn.torqueAxis')} ({torqueUnit})
            </text>
            <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" className="fill-slate-600 dark:fill-slate-300" fontWeight="bold">
              {t('tn.speedAxis')} (RPM)
            </text>

            <circle cx={rmsX} cy={rmsY} r="4" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
            <text
              x={rmsAnchorEnd ? rmsX - 7 : rmsX + 7}
              y={rmsY + rmsDy}
              textAnchor={rmsAnchorEnd ? 'end' : 'start'}
              fontSize="9"
              className="fill-blue-700 dark:fill-blue-300"
              fontWeight="bold"
            >
              RMS ({req.ratedSpeed.toFixed(0)} rpm, {fmtT(req.ratedTorque)} {torqueUnit})
            </text>

            <circle cx={peakX} cy={peakY} r="4" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
            <text
              x={peakAnchorEnd ? peakX - 7 : peakX + 7}
              y={peakY + peakDy}
              textAnchor={peakAnchorEnd ? 'end' : 'start'}
              fontSize="9"
              className="fill-rose-700 dark:fill-rose-300"
              fontWeight="bold"
            >
              Peak ({req.peakSpeed.toFixed(0)} rpm, {fmtT(req.peakTorque)} {torqueUnit})
            </text>

            {/* Interactive crosshair */}
            {hover && (
              <g pointerEvents="none">
                <line
                  x1={hover.svgX}
                  y1={padT}
                  x2={hover.svgX}
                  y2={h - padB}
                  className="stroke-sky-500/70"
                  strokeWidth="1"
                  strokeDasharray="3 2"
                />
                {hover.snapped && (
                  <circle cx={hover.svgX} cy={hover.svgY} r="4.5" fill="#0ea5e9" stroke="#fff" strokeWidth="1.5" />
                )}
              </g>
            )}
          </svg>

          {hover && (
            <div
              className="pointer-events-none absolute top-2 z-10 bg-slate-900/95 text-slate-100 border border-slate-700 rounded-md px-2.5 py-1.5 text-[10px] font-mono shadow-lg space-y-0.5 tabular-nums"
              style={{
                left: hover.svgX > w * 0.58 ? '12px' : undefined,
                right: hover.svgX > w * 0.58 ? undefined : '12px'
              }}
            >
              <div className="font-bold text-sky-300">
                {Math.round(hover.speedRpm)} RPM {hover.snapped ? `· t=${hover.snapped.t.toFixed(2)} s` : ''}
              </div>
              {hover.snapped && (
                <div>
                  Cycle T: <strong className="text-white">{fmtT(hover.snapped.torqueNm, 2)} {torqueUnit}</strong>
                </div>
              )}
              <div className="text-emerald-300">S1: {fmtT(hover.s1LimitNm, 2)} {torqueUnit}</div>
              <div className="text-amber-300">S3: {fmtT(hover.s3LimitNm, 2)} {torqueUnit}</div>
              <div className="text-purple-300">Volt: {fmtT(hover.voltLimitNm, 2)} {torqueUnit}</div>
            </div>
          )}
        </div>
      </div>

      <div className="w-full lg:w-56 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded p-2.5 flex flex-col justify-between lg:h-[225px] text-xs shrink-0">
        <div>
          <div className="font-bold text-slate-700 dark:text-slate-200 uppercase text-[10px] mb-2 border-b border-slate-200 dark:border-slate-700 pb-1 flex justify-between">
            <span>{t('tn.summary')}</span>
            <span className="font-mono text-purple-700 dark:text-purple-400">{busVoltage}V DC</span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">{t('tn.contS1')}:</span>
              <span className={`font-bold flex items-center ${isRmsPass ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isRmsPass ? <CheckCircle2 size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                {isRmsPass ? 'PASS' : 'OVERLOAD'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">{t('tn.peakS3')}:</span>
              <span className={`font-bold flex items-center ${isPeakPass ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isPeakPass ? <CheckCircle2 size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                {isPeakPass ? 'PASS' : 'OVERLOAD'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">{t('tn.voltBoundary')}:</span>
              <span className={`font-bold flex items-center ${isVoltagePass ? 'text-purple-700 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isVoltagePass ? <CheckCircle2 size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                {isVoltagePass ? `OK (+${voltageMarginPct}%)` : 'SATURATED'}
              </span>
            </div>

            {derating < 1.0 && (
              <div className="text-[9px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 p-1 rounded border border-amber-200 dark:border-amber-800">
                IEC 60034: <strong>{(derating * 100).toFixed(0)}%</strong> ({fmtTemp(ambientTemp)}, {altitude}m).
              </div>
            )}
          </div>
        </div>

        <div className="text-[9px] text-slate-500 dark:text-slate-400 italic mt-2">
          {t('tn.cornerSpeed')}: {Math.round(cornerSpeed)} RPM. {t('tn.hoverHint')}
        </div>
      </div>
    </div>
  );
};
