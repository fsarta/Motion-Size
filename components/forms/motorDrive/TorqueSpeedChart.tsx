import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, XCircle } from 'lucide-react';
import { MotorSpec } from '../../../types';
import { calculateVoltageSpeedEnvelope } from '../../../utils/physics';

export interface TorqueSpeedRequirement {
  ratedTorque: number;
  peakTorque: number;
  ratedSpeed: number;
  peakSpeed: number;
}

interface TorqueSpeedChartProps {
  motor?: MotorSpec;
  req: TorqueSpeedRequirement;
  derating?: number;
  ambientTemp?: number;
  altitude?: number;
  initialBusVoltage?: number;
  cableResistanceOhm?: number;
}

export const TorqueSpeedChart: React.FC<TorqueSpeedChartProps> = ({
  motor,
  req,
  derating = 1.0,
  ambientTemp = 40,
  altitude = 1000,
  initialBusVoltage = 540,
  cableResistanceOhm = 0
}) => {
  const [busVoltage, setBusVoltage] = useState<number>(initialBusVoltage);

  useEffect(() => {
    setBusVoltage(initialBusVoltage);
  }, [initialBusVoltage]);

  if (!motor) return null;

  const envelope = calculateVoltageSpeedEnvelope(
    motor,
    busVoltage,
    req.peakSpeed,
    req.peakTorque,
    cableResistanceOhm
  );

  const effectiveRatedTorque = motor.ratedTorque * derating;
  const maxPlotSpeed = Math.max(motor.peakSpeed * 1.15, req.peakSpeed * 1.15, 4000);
  const maxPlotTorque = Math.max(motor.peakTorque * 1.2, req.peakTorque * 1.2, 10);
  const cornerSpeed = envelope.cornerSpeedRpm;

  const w = 480;
  const h = 210;
  const padL = 45;
  const padB = 30;
  const padT = 20;
  const padR = 25;

  const scaleX = (spd: number) => padL + (spd / maxPlotSpeed) * (w - padL - padR);
  const scaleY = (trq: number) => h - padB - (trq / maxPlotTorque) * (h - padT - padB);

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

  const rmsX = scaleX(req.ratedSpeed);
  const rmsY = scaleY(req.ratedTorque);
  const peakX = scaleX(req.peakSpeed);
  const peakY = scaleY(req.peakTorque);

  // Offset labels to avoid collision when RMS & Peak operating points are close
  const labelsClose = Math.abs(rmsY - peakY) < 18 && Math.abs(rmsX - peakX) < 155;
  const rmsDy = labelsClose ? (rmsY >= peakY ? 13 : -6) : -6;
  const peakDy = labelsClose ? (peakY <= rmsY ? -7 : 13) : -6;
  const rmsAnchorEnd = rmsX > w - 165;
  const peakAnchorEnd = peakX > w - 165;

  const isRmsPass = req.ratedTorque <= effectiveRatedTorque && req.ratedSpeed <= motor.ratedSpeed;
  const isPeakPass = req.peakTorque <= motor.peakTorque && req.peakSpeed <= motor.peakSpeed;
  const isVoltagePass = envelope.isVoltageCompliant;
  const voltageMarginPct = envelope.voltageMarginPercent;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded p-2 mb-2 flex items-center space-x-4 shadow-sm shrink-0">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
          <span className="flex items-center">
            <Activity size={14} className="mr-1 text-sky-600 dark:text-sky-400 shrink-0" />
            Torque-Speed Characteristic Curve (T-n Curve) - {motor.model}
          </span>
          <div className="flex flex-wrap items-center gap-2.5 text-[10px]">
            <div className="flex items-center space-x-1 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 shrink-0">
              <span className="text-slate-600 dark:text-slate-300 font-bold whitespace-nowrap">DC Bus:</span>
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
              <span className="w-2.5 h-2.5 bg-green-200 border border-green-600 rounded-sm mr-1"></span> S1 Cont.
            </span>
            <span className="flex items-center">
              <span className="w-2.5 h-2.5 bg-yellow-200 border border-yellow-500 rounded-sm mr-1"></span> S3 Peak
            </span>
            <span className="flex items-center text-purple-700 dark:text-purple-400 font-medium">
              <span className="w-3 border-t-2 border-dashed border-purple-600 dark:border-purple-400 mr-1 inline-block"></span> Volt Limit
            </span>
          </div>
        </div>

        <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded">
          <path d={pathS3} fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.5" opacity="0.75" />
          <path d={pathS1} fill="#dcfce7" stroke="#16a34a" strokeWidth="2" opacity="0.8" />
          <path d={pathVoltLimit} fill="none" stroke="#9333ea" strokeWidth="1.8" strokeDasharray="4 2" />

          <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="#64748b" strokeWidth="1.5" />
          <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="#64748b" strokeWidth="1.5" />

          <text x={padL - 6} y={scaleY(effectiveRatedTorque) + 3} textAnchor="end" fontSize="9" fill="#16a34a" fontWeight="bold">
            {effectiveRatedTorque.toFixed(1)}
          </text>
          <text x={padL - 6} y={scaleY(motor.peakTorque) + 3} textAnchor="end" fontSize="9" fill="#d97706" fontWeight="bold">
            {motor.peakTorque.toFixed(1)}
          </text>
          <text x={padL - 6} y={h - padB} textAnchor="end" fontSize="9" fill="#64748b">0</text>

          <text x={scaleX(motor.ratedSpeed)} y={h - padB + 14} textAnchor="middle" fontSize="9" fill="#16a34a" fontWeight="bold">
            {motor.ratedSpeed}
          </text>
          <text x={scaleX(motor.peakSpeed)} y={h - padB + 14} textAnchor="middle" fontSize="9" fill="#d97706" fontWeight="bold">
            {motor.peakSpeed}
          </text>

          <text x={padL} y={padT - 6} fontSize="9" fill="#475569" fontWeight="bold">Torque (Nm)</text>
          <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" fill="#475569" fontWeight="bold">Speed (RPM)</text>

          <circle cx={rmsX} cy={rmsY} r="4" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
          <text
            x={rmsAnchorEnd ? rmsX - 7 : rmsX + 7}
            y={rmsY + rmsDy}
            textAnchor={rmsAnchorEnd ? 'end' : 'start'}
            fontSize="9"
            fill="#1d4ed8"
            fontWeight="bold"
          >
            RMS ({req.ratedSpeed.toFixed(0)} rpm, {req.ratedTorque.toFixed(1)} Nm)
          </text>

          <circle cx={peakX} cy={peakY} r="4" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
          <text
            x={peakAnchorEnd ? peakX - 7 : peakX + 7}
            y={peakY + peakDy}
            textAnchor={peakAnchorEnd ? 'end' : 'start'}
            fontSize="9"
            fill="#b91c1c"
            fontWeight="bold"
          >
            Peak ({req.peakSpeed.toFixed(0)} rpm, {req.peakTorque.toFixed(1)} Nm)
          </text>
        </svg>
      </div>

      <div className="w-56 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded p-2.5 flex flex-col justify-between h-[210px] text-xs shrink-0">
        <div>
          <div className="font-bold text-slate-700 dark:text-slate-200 uppercase text-[10px] mb-2 border-b border-slate-200 dark:border-slate-700 pb-1 flex justify-between">
            <span>Validation Summary</span>
            <span className="font-mono text-purple-700 dark:text-purple-400">{busVoltage}V DC</span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">Continuous S1:</span>
              <span className={`font-bold flex items-center ${isRmsPass ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isRmsPass ? <CheckCircle2 size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                {isRmsPass ? 'PASS' : 'OVERLOAD'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">Peak Torque S3:</span>
              <span className={`font-bold flex items-center ${isPeakPass ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isPeakPass ? <CheckCircle2 size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                {isPeakPass ? 'PASS' : 'OVERLOAD'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-300">Volt Boundary:</span>
              <span className={`font-bold flex items-center ${isVoltagePass ? 'text-purple-700 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {isVoltagePass ? <CheckCircle2 size={12} className="mr-1" /> : <XCircle size={12} className="mr-1" />}
                {isVoltagePass ? `OK (+${voltageMarginPct}%)` : 'SATURATED'}
              </span>
            </div>

            {derating < 1.0 && (
              <div className="text-[9px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 p-1 rounded border border-amber-200 dark:border-amber-800">
                IEC 60034 De-rating: <strong>{(derating * 100).toFixed(0)}%</strong> ({ambientTemp}°C, {altitude}m).
              </div>
            )}
          </div>
        </div>

        <div className="text-[9px] text-slate-400 italic">
          Corner speed: {Math.round(cornerSpeed)} RPM. Purple dashed line indicates voltage saturation envelope.
        </div>
      </div>
    </div>
  );
};
