import React, { useState, useMemo } from 'react';
import { Search, Filter, AlertTriangle, Activity, Plus, CheckCircle2, XCircle, FileText, SlidersHorizontal, Eye, ShieldCheck, Ruler, Zap, Lock, Unlock, Leaf, Cable, Gauge, Coins, TrendingUp } from 'lucide-react';
import { UnitInput, InputGroup, Select, SectionHeader } from '../Common';
import { getFullMotorCatalog, getFullDriveCatalog, saveCustomMotor, saveCustomDrive } from '../../catalogData';
import { MotorSpec, DriveSpec, SizingMetrics } from '../../types';
import { 
  calculateAxisDynamics, 
  calculateThermalDerating, 
  calculateEquivalentBearingLife,
  calculateHoldingBrakeVerification,
  calculatePwmAndCableEffects,
  calculateMotorLifeCycleCost
} from '../../utils/physics';
import { ComponentDatasheetModal } from '../modals/ComponentDatasheetModal';
import { CatalogExplorerModal } from '../modals/CatalogExplorerModal';

const PerformanceBar = ({ 
  percent, 
  value, 
  type = 'usage',
  isStock = true
}: { 
  percent: number, 
  value: string | number, 
  type?: 'usage' | 'safety' | 'cost',
  isStock?: boolean
}) => {
  const isOver = type === 'usage' ? percent > 100 : percent < 100;
  let colorClass = 'bg-[#4ade80]';
  if (isOver) colorClass = 'bg-[#facc15]';
  if (!isStock) colorClass = 'bg-[#fde047]';

  const visualPercent = Math.min(Math.max(percent, 0), 100);

  return (
    <div className="w-full h-5 bg-white border border-gray-300 relative overflow-hidden flex items-center">
      <div 
        className={`h-full transition-all duration-300 ${colorClass}`} 
        style={{ width: `${visualPercent}%` }}
      ></div>
      <div className="absolute inset-0 flex items-center px-1.5 text-[10px] font-bold text-gray-900 pointer-events-none">
        {value}
      </div>
    </div>
  );
};

/* --- Torque-Speed (T-n) Curve Component --- */
const TorqueSpeedCurve = ({ 
  motor, 
  req, 
  derating = 1.0,
  ambientTemp = 40,
  altitude = 1000,
  initialBusVoltage = 540
}: { 
  motor?: MotorSpec, 
  req: { ratedTorque: number; peakTorque: number; ratedSpeed: number; peakSpeed: number },
  derating?: number,
  ambientTemp?: number,
  altitude?: number,
  initialBusVoltage?: number
}) => {
  const [busVoltage, setBusVoltage] = useState<number>(initialBusVoltage);
  if (!motor) return null;

  const effectiveRatedTorque = motor.ratedTorque * derating;
  const maxPlotSpeed = Math.max(motor.peakSpeed * 1.15, req.peakSpeed * 1.15, 4000);
  const maxPlotTorque = Math.max(motor.peakTorque * 1.2, req.peakTorque * 1.2, 10);

  const baseBusVoltage = 540;
  const voltageRatio = Math.max(0.3, busVoltage / baseBusVoltage);
  const cornerSpeed = motor.ratedSpeed * voltageRatio;

  const w = 480;
  const h = 210;
  const padL = 45;
  const padB = 30;
  const padT = 20;
  const padR = 25;

  const scaleX = (spd: number) => padL + (spd / maxPlotSpeed) * (w - padL - padR);
  const scaleY = (trq: number) => (h - padB) - (trq / maxPlotTorque) * (h - padT - padB);

  const pS1_0 = [scaleX(0), scaleY(effectiveRatedTorque)];
  const pS1_rated = [scaleX(motor.ratedSpeed), scaleY(effectiveRatedTorque)];
  const s1EndTorque = effectiveRatedTorque * (motor.ratedSpeed / motor.peakSpeed);
  const pS1_peak = [scaleX(motor.peakSpeed), scaleY(s1EndTorque)];
  const pS1_base = [scaleX(motor.peakSpeed), scaleY(0)];
  const pS1_origin = [scaleX(0), scaleY(0)];

  const pathS1 = `M ${pS1_0[0]} ${pS1_0[1]} L ${pS1_rated[0]} ${pS1_rated[1]} L ${pS1_peak[0]} ${pS1_peak[1]} L ${pS1_base[0]} ${pS1_base[1]} L ${pS1_origin[0]} ${pS1_origin[1]} Z`;

  const pS3_0 = [scaleX(0), scaleY(motor.peakTorque)];
  const pS3_rated = [scaleX(motor.ratedSpeed * 0.9), scaleY(motor.peakTorque)];
  const s3EndTorque = motor.peakTorque * (motor.ratedSpeed / motor.peakSpeed);
  const pS3_peak = [scaleX(motor.peakSpeed), scaleY(s3EndTorque)];

  const pathS3 = `M ${pS3_0[0]} ${pS3_0[1]} L ${pS3_rated[0]} ${pS3_rated[1]} L ${pS3_peak[0]} ${pS3_peak[1]} L ${pS1_peak[0]} ${pS1_peak[1]} L ${pS1_rated[0]} ${pS1_rated[1]} L ${pS1_0[0]} ${pS1_0[1]} Z`;

  // Voltage Saturation / Field Weakening Curve
  const voltLimitPoints: Array<[number, number]> = [];
  const numSteps = 24;
  for (let i = 0; i <= numSteps; i++) {
    const spd = (maxPlotSpeed / numSteps) * i;
    let trq = motor.peakTorque;
    if (spd > cornerSpeed) {
      trq = motor.peakTorque * (cornerSpeed / Math.max(spd, 1));
    }
    voltLimitPoints.push([scaleX(spd), scaleY(trq)]);
  }
  const pathVoltLimit = `M ${voltLimitPoints.map(p => `${p[0]},${p[1]}`).join(' L ')}`;

  const rmsX = scaleX(req.ratedSpeed);
  const rmsY = scaleY(req.ratedTorque);
  const peakX = scaleX(req.peakSpeed);
  const peakY = scaleY(req.peakTorque);

  const maxAvailTorqueAtPeakSpeed = req.peakSpeed <= cornerSpeed 
    ? motor.peakTorque 
    : motor.peakTorque * (cornerSpeed / Math.max(req.peakSpeed, 1));

  const isRmsPass = req.ratedTorque <= effectiveRatedTorque && req.ratedSpeed <= motor.ratedSpeed;
  const isPeakPass = req.peakTorque <= motor.peakTorque && req.peakSpeed <= motor.peakSpeed;
  const isVoltagePass = req.peakTorque <= maxAvailTorqueAtPeakSpeed;
  const voltageMarginPct = Math.round(((maxAvailTorqueAtPeakSpeed - req.peakTorque) / maxAvailTorqueAtPeakSpeed) * 100);

  return (
    <div className="bg-white border border-gray-300 rounded p-2 mb-2 flex items-center space-x-4 shadow-sm shrink-0">
      <div className="flex-1">
        <div className="flex justify-between items-center mb-1 text-[11px] font-bold text-gray-700">
          <span className="flex items-center">
            <Activity size={14} className="mr-1 text-blue-600"/>
            Torque-Speed Characteristic Curve (T-n Curve) - {motor.model}
          </span>
          <div className="flex items-center space-x-3 text-[10px]">
            <div className="flex items-center space-x-1 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-300">
              <span className="text-slate-600 font-bold">DC Bus:</span>
              <select 
                value={busVoltage} 
                onChange={(e) => setBusVoltage(Number(e.target.value))}
                className="bg-white border border-slate-300 rounded text-[10px] font-mono px-1 py-0.2 focus:outline-none"
              >
                <option value={230}>230 Vdc (1-Ph 230V)</option>
                <option value={400}>400 Vdc</option>
                <option value={480}>480 Vdc</option>
                <option value={540}>540 Vdc (3-Ph 400V)</option>
                <option value={600}>600 Vdc</option>
                <option value={680}>680 Vdc (3-Ph 480V)</option>
              </select>
            </div>
            <span className="flex items-center"><span className="w-2.5 h-2.5 bg-green-200 border border-green-600 rounded-sm mr-1"></span> S1 Cont.</span>
            <span className="flex items-center"><span className="w-2.5 h-2.5 bg-yellow-200 border border-yellow-500 rounded-sm mr-1"></span> S3 Peak</span>
            <span className="flex items-center text-purple-700 font-medium">
              <span className="w-3 border-t-2 border-dashed border-purple-600 mr-1 inline-block"></span> Volt Limit
            </span>
          </div>
        </div>

        <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} className="bg-gray-50 border border-gray-200 rounded">
          <path d={pathS3} fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.5" opacity="0.75" />
          <path d={pathS1} fill="#dcfce7" stroke="#16a34a" strokeWidth="2" opacity="0.8" />
          <path d={pathVoltLimit} fill="none" stroke="#9333ea" strokeWidth="1.8" strokeDasharray="4 2" />

          <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="#64748b" strokeWidth="1.5" />
          <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="#64748b" strokeWidth="1.5" />

          <text x={padL - 6} y={scaleY(effectiveRatedTorque) + 3} textAnchor="end" fontSize="9" fill="#16a34a" fontWeight="bold">{effectiveRatedTorque.toFixed(1)}</text>
          <text x={padL - 6} y={scaleY(motor.peakTorque) + 3} textAnchor="end" fontSize="9" fill="#d97706" fontWeight="bold">{motor.peakTorque.toFixed(1)}</text>
          <text x={padL - 6} y={h - padB} textAnchor="end" fontSize="9" fill="#64748b">0</text>

          <text x={scaleX(motor.ratedSpeed)} y={h - padB + 14} textAnchor="middle" fontSize="9" fill="#16a34a" fontWeight="bold">{motor.ratedSpeed}</text>
          <text x={scaleX(motor.peakSpeed)} y={h - padB + 14} textAnchor="middle" fontSize="9" fill="#d97706" fontWeight="bold">{motor.peakSpeed}</text>

          <text x={padL} y={padT - 6} fontSize="9" fill="#475569" fontWeight="bold">Torque (Nm)</text>
          <text x={w - padR} y={h - 6} textAnchor="end" fontSize="9" fill="#475569" fontWeight="bold">Speed (RPM)</text>

          <circle cx={rmsX} cy={rmsY} r="4" fill="#2563eb" stroke="#ffffff" strokeWidth="1.5" />
          <text x={rmsX + 6} y={rmsY - 4} fontSize="9" fill="#1d4ed8" fontWeight="bold">RMS ({req.ratedSpeed.toFixed(0)} rpm, {req.ratedTorque.toFixed(1)} Nm)</text>

          <circle cx={peakX} cy={peakY} r="4" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
          <text x={peakX + 6} y={peakY - 4} fontSize="9" fill="#b91c1c" fontWeight="bold">Peak ({req.peakSpeed.toFixed(0)} rpm, {req.peakTorque.toFixed(1)} Nm)</text>
        </svg>
      </div>

      <div className="w-56 bg-slate-50 border border-gray-200 rounded p-2.5 flex flex-col justify-between h-[210px] text-xs shrink-0">
        <div>
          <div className="font-bold text-gray-700 uppercase text-[10px] mb-2 border-b pb-1 flex justify-between">
            <span>Validation Summary</span>
            <span className="font-mono text-purple-700">{busVoltage}V DC</span>
          </div>
          
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-gray-600">Continuous S1:</span>
              <span className={`font-bold flex items-center ${isRmsPass ? 'text-green-600' : 'text-red-600'}`}>
                {isRmsPass ? <CheckCircle2 size={12} className="mr-1"/> : <XCircle size={12} className="mr-1"/>}
                {isRmsPass ? 'PASS' : 'OVERLOAD'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-gray-600">Peak Torque S3:</span>
              <span className={`font-bold flex items-center ${isPeakPass ? 'text-green-600' : 'text-red-600'}`}>
                {isPeakPass ? <CheckCircle2 size={12} className="mr-1"/> : <XCircle size={12} className="mr-1"/>}
                {isPeakPass ? 'PASS' : 'OVERLOAD'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-gray-600">Volt Boundary:</span>
              <span className={`font-bold flex items-center ${isVoltagePass ? 'text-purple-700' : 'text-red-600'}`}>
                {isVoltagePass ? <CheckCircle2 size={12} className="mr-1"/> : <XCircle size={12} className="mr-1"/>}
                {isVoltagePass ? `OK (+${voltageMarginPct}%)` : 'SATURATED'}
              </span>
            </div>

            {derating < 1.0 && (
              <div className="text-[9px] text-amber-700 bg-amber-50 p-1 rounded border border-amber-200">
                IEC 60034 De-rating: <strong>{(derating * 100).toFixed(0)}%</strong> ({ambientTemp}°C, {altitude}m).
              </div>
            )}
          </div>
        </div>

        <div className="text-[9px] text-gray-400 italic">
          Corner speed: {Math.round(cornerSpeed)} RPM. Purple dashed line indicates voltage saturation envelope.
        </div>
      </div>
    </div>
  );
};

const MotorSelectionTable = ({ 
  motors, 
  selectedModel, 
  onSelect,
  onOpenDatasheet,
  appInertia,
  req,
  derating = 1.0,
  tableView = 'safety'
}: { 
  motors: MotorSpec[], 
  selectedModel: string, 
  onSelect: (m: MotorSpec) => void,
  onOpenDatasheet: (m: MotorSpec) => void,
  appInertia: number,
  req: {
    ratedTorque: number,
    peakTorque: number,
    ratedSpeed: number,
    peakSpeed: number
  },
  derating?: number,
  tableView?: 'safety' | 'specs'
}) => {
  return (
    <div className="flex-1 border border-gray-400 bg-[#f0f0f0] overflow-hidden flex flex-col shadow-inner">
      <div className="overflow-x-auto overflow-y-auto custom-scrollbar flex-1">
        <table className="w-full text-left border-collapse min-w-[1900px] bg-white">
          <thead className="bg-[#f8f9fa] sticky top-0 z-20 border-b border-gray-400">
            {tableView === 'safety' ? (
              <tr className="text-[9px] text-gray-700 uppercase font-bold tracking-tight">
                <th className="p-1 border-r border-gray-300 w-10 text-center">Info</th>
                <th className="p-1 border-r border-gray-300">Part No.</th>
                <th className="p-1 border-r border-gray-300 text-center">Rated Torque (Nm)</th>
                <th className="p-1 border-r border-gray-300 w-32">Factor of Safety</th>
                <th className="p-1 border-r border-gray-300 text-center">Required Rated Torque (Nm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Peak Torque (Nm)</th>
                <th className="p-1 border-r border-gray-300 w-32">Factor of Safety</th>
                <th className="p-1 border-r border-gray-300 text-center">Required Peak Torque (Nm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Rated Speed (RPM)</th>
                <th className="p-1 border-r border-gray-300 w-32">% Rated Speed</th>
                <th className="p-1 border-r border-gray-300 text-center">Required Rated Speed (RPM)</th>
                <th className="p-1 border-r border-gray-300 text-center">Peak Speed (RPM)</th>
                <th className="p-1 border-r border-gray-300 w-32">% Peak Speed</th>
                <th className="p-1 border-r border-gray-300 text-center">Required Peak Speed (RPM)</th>
                <th className="p-1 border-r border-gray-300 text-center">Allowable Inertia Ratio</th>
                <th className="p-1 border-r border-gray-300 w-32">% of Allowable Inertia Ratio</th>
                <th className="p-1 border-r border-gray-300 text-center">Application Inertia Ratio</th>
                <th className="p-1 w-32">Cost Factor</th>
              </tr>
            ) : (
              <tr className="text-[9px] text-gray-700 uppercase font-bold tracking-tight">
                <th className="p-1 border-r border-gray-300 w-10 text-center">Info</th>
                <th className="p-1 border-r border-gray-300">Part No.</th>
                <th className="p-1 border-r border-gray-300">Vendor & Series</th>
                <th className="p-1 border-r border-gray-300 text-center">Power PN (kW)</th>
                <th className="p-1 border-r border-gray-300 text-center">Rated MN (Nm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Stall M0 (Nm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Peak Mmax (Nm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Rated Speed (RPM)</th>
                <th className="p-1 border-r border-gray-300 text-center">Rated IN (Arms)</th>
                <th className="p-1 border-r border-gray-300 text-center">Torque Const. Kt (Nm/A)</th>
                <th className="p-1 border-r border-gray-300 text-center">Voltage Const. Ke</th>
                <th className="p-1 border-r border-gray-300 text-center">Flange Size (mm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Shaft Dia x L (mm)</th>
                <th className="p-1 border-r border-gray-300 text-center">Rotor JM (kg·cm²)</th>
                <th className="p-1 border-r border-gray-300 text-center">Mass (kg)</th>
                <th className="p-1 border-r border-gray-300 text-center">Max Fr (N)</th>
                <th className="p-1 border-r border-gray-300 text-center">Max Fa (N)</th>
                <th className="p-1 border-r border-gray-300 text-center">IP Rating</th>
                <th className="p-1 text-center">Brake Option</th>
              </tr>
            )}
          </thead>
          <tbody className="text-[11px] divide-y divide-gray-200">
            {motors.map((motor) => {
              const isSelected = motor.model === selectedModel;
              const effectiveRatedTorque = motor.ratedTorque * derating;
              
              const ratedSafety = req.ratedTorque > 0 ? effectiveRatedTorque / req.ratedTorque : 99;
              const peakSafety = req.peakTorque > 0 ? motor.peakTorque / req.peakTorque : 99;
              const ratedSpeedUsage = motor.ratedSpeed > 0 ? (req.ratedSpeed / motor.ratedSpeed) * 100 : 0;
              const peakSpeedUsage = motor.peakSpeed > 0 ? (req.peakSpeed / motor.peakSpeed) * 100 : 0;
              const inertiaRatio = motor.inertia > 0 ? appInertia / motor.inertia : 0;
              const inertiaUsage = motor.allowableInertiaRatio > 0 ? (inertiaRatio / motor.allowableInertiaRatio) * 100 : 0;

              return (
                <tr 
                  key={motor.model} 
                  onClick={() => onSelect(motor)}
                  className={`cursor-pointer border-b border-gray-200 hover:bg-[#e5f3ff] ${isSelected ? 'bg-[#cce8ff]' : ''}`}
                >
                  <td className="p-1 border-r border-gray-300 text-center" onClick={(e) => { e.stopPropagation(); onOpenDatasheet(motor); }}>
                    <button className="p-0.5 text-gray-500 hover:text-blue-600 rounded hover:bg-white" title="View Full Technical Datasheet">
                      <Eye size={12} />
                    </button>
                  </td>
                  <td className="p-1 border-r border-gray-300 font-bold text-[#003366] whitespace-nowrap">{motor.model}</td>

                  {tableView === 'safety' ? (
                    <>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{effectiveRatedTorque.toFixed(2)}</td>
                      <td className="p-1 border-r border-gray-300 px-1">
                        <PerformanceBar type="safety" percent={ratedSafety * 50} value={ratedSafety.toFixed(2)} />
                      </td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono text-gray-500">{req.ratedTorque.toFixed(2)}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.peakTorque.toFixed(1)}</td>
                      <td className="p-1 border-r border-gray-300 px-1">
                        <PerformanceBar type="safety" percent={peakSafety * 25} value={peakSafety.toFixed(2)} />
                      </td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono text-gray-500">{req.peakTorque.toFixed(1)}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.ratedSpeed}</td>
                      <td className="p-1 border-r border-gray-300 px-1">
                        <PerformanceBar type="usage" percent={ratedSpeedUsage} value={`${ratedSpeedUsage.toFixed(0)}%`} />
                      </td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono text-gray-500">{req.ratedSpeed.toFixed(0)}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.peakSpeed}</td>
                      <td className="p-1 border-r border-gray-300 px-1">
                        <PerformanceBar type="usage" percent={peakSpeedUsage} value={`${peakSpeedUsage.toFixed(0)}%`} />
                      </td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono text-gray-500">{req.peakSpeed.toFixed(0)}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.allowableInertiaRatio}:1</td>
                      <td className="p-1 border-r border-gray-300 px-1">
                        <PerformanceBar type="usage" percent={inertiaUsage} value={`${inertiaUsage.toFixed(0)}%`} />
                      </td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{inertiaRatio.toFixed(2)}:1</td>
                      <td className="p-1 px-1">
                        <PerformanceBar type="cost" percent={motor.costIndex * 50} value={motor.costIndex.toFixed(2)} />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="p-1 border-r border-gray-300 text-gray-600">{motor.vendor} ({motor.series || '-'})</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.ratedPower} kW</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono font-bold text-emerald-700">{motor.ratedTorque} Nm</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.stallTorque || motor.ratedTorque} Nm</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono font-bold text-amber-700">{motor.peakTorque} Nm</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.ratedSpeed}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.ratedCurrent} A</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.torqueConstant || (motor.ratedTorque/motor.ratedCurrent).toFixed(2)}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.voltageConstant || 85}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.flangeSize || 100} mm</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">$\varnothing${motor.shaftDiameter || 19}x{motor.shaftLength || 40}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.inertia}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono">{motor.motorMass || 6.5}</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono font-bold text-blue-900">{motor.maxRadialForce || 750} N</td>
                      <td className="p-1 border-r border-gray-300 text-center font-mono font-bold text-blue-900">{motor.maxAxialForce || 250} N</td>
                      <td className="p-1 border-r border-gray-300 text-center">{motor.protectionClass || 'IP65'}</td>
                      <td className="p-1 text-center">{motor.hasBrakeOption ? `${motor.brakeTorque || 13} Nm` : 'None'}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const MotorDriveForm = ({ 
  params, 
  onUpdate, 
  onlyMotor, 
  onlyDrive,
  sizingMetrics
}: { 
  params: any, 
  onUpdate: (p: any) => void, 
  onlyMotor?: boolean, 
  onlyDrive?: boolean,
  sizingMetrics?: SizingMetrics
}) => {
  const [vendorFilter, setVendorFilter] = useState<string>('All Vendors');
  const [searchTerm, setSearchTerm] = useState('');
  const [showTnCurve, setShowTnCurve] = useState(true);
  const [tableView, setTableView] = useState<'safety' | 'specs'>('safety');
  const [isAddMotorOpen, setIsAddMotorOpen] = useState(false);
  const [isAddDriveOpen, setIsAddDriveOpen] = useState(false);
  
  // Datasheet & Explorer Modal State
  const [datasheetModal, setDatasheetModal] = useState<{ isOpen: boolean; type: 'motor' | 'drive'; item: any }>({
    isOpen: false,
    type: 'motor',
    item: null
  });
  const [isExplorerOpen, setIsExplorerOpen] = useState(false);

  const [newMotor, setNewMotor] = useState<MotorSpec>({
    vendor: 'Custom',
    model: 'MTR-Custom-1',
    ratedSpeed: 3000,
    peakSpeed: 6000,
    ratedTorque: 5.0,
    peakTorque: 15.0,
    ratedPower: 1.5,
    ratedCurrent: 3.5,
    efficiency: 92.0,
    powerFactor: 0.93,
    inertia: 2.5,
    allowableInertiaRatio: 10,
    costIndex: 1.0,
    motorMass: 6.0,
    flangeSize: 100,
    shaftDiameter: 19,
    shaftLength: 40,
    maxRadialForce: 750,
    maxAxialForce: 250,
    protectionClass: 'IP65'
  });

  const [newDrive, setNewDrive] = useState<DriveSpec>({
    vendor: 'Custom',
    model: 'DRV-Custom-1',
    supplyVoltage: 400,
    maxCurrent: 10.0,
    pwmFrequency: 8
  });

  const motorCatalog = useMemo(() => getFullMotorCatalog(), [isAddMotorOpen]);
  const driveCatalog = useMemo(() => getFullDriveCatalog(), [isAddDriveOpen]);

  const motorVendors = ['All Vendors', ...Array.from(new Set(motorCatalog.map(m => m.vendor)))];
  const driveVendors = Array.from(new Set(driveCatalog.map(d => d.vendor)));
  
  const dynamics = useMemo(() => calculateAxisDynamics(params), [params]);
  const appInertia = dynamics.reflectedLoadInertiaKgCm2;
  const thermalDerating = calculateThermalDerating(
    parseFloat(String(params.ambientTemp || 40)),
    parseFloat(String(params.altitude || 1000))
  );

  const req = useMemo(() => ({
    ratedTorque: sizingMetrics?.rmsTorque ?? 7.42,
    peakTorque: sizingMetrics?.peakTorque ?? 9.7,
    ratedSpeed: sizingMetrics?.rmsSpeed ?? 2159,
    peakSpeed: sizingMetrics?.peakSpeed ?? 2865
  }), [sizingMetrics]);

  // Dynamic Bearing Life (ISO 281 L10h) based on equivalent radial load spectrum
  const driverDiaM = (parseFloat(String(params.driverDiameter || params.pinionDiameter || 40))) / 1000;
  const actualMotorRadialForceN = driverDiaM > 0 
    ? (2 * req.peakTorque) / driverDiaM 
    : 320;
  const avgOperatingSpeedRpm = req.ratedSpeed || 2000;
  const motorBearingLife = useMemo(() => {
    return calculateEquivalentBearingLife(
      20000,
      params.maxRadialForce || 750,
      params.ratedSpeed || 3000,
      actualMotorRadialForceN,
      avgOperatingSpeedRpm,
      'ball'
    );
  }, [params.maxRadialForce, params.ratedSpeed, actualMotorRadialForceN, avgOperatingSpeedRpm]);

  // 1. Holding Brake Safety (EN ISO 13849 / EN 81)
  const holdingBrakeVerification = useMemo(() => {
    const brakeTorque = selectedMotor?.brakeTorque || (selectedMotor?.ratedTorque ? selectedMotor.ratedTorque * 1.5 : 8.0);
    const holdReq = Math.max(0.1, dynamics.gravityTorqueNm);
    return calculateHoldingBrakeVerification(
      holdReq,
      brakeTorque,
      params.peakSpeed || 3000,
      dynamics.totalInertiaKgM2,
      params.feedConstant || 10,
      dynamics.gearboxRatio || 1,
      1500,
      40
    );
  }, [selectedMotor, dynamics, params.peakSpeed, params.feedConstant]);

  // 2. Motor Life Cycle Cost & IE Efficiency (IEC 60034-30-2)
  const lccAnalysis = useMemo(() => {
    const pKw = parseFloat(String(selectedMotor?.ratedPower || params.ratedPower || 2.5));
    const eff = parseFloat(String(selectedMotor?.efficiency || params.motorEfficiency || 92.5));
    return calculateMotorLifeCycleCost(pKw, eff);
  }, [selectedMotor, params.ratedPower, params.motorEfficiency]);

  // 3. PWM Inverter Derating & Cable dV/dt Analysis (IEC 60034-18-41)
  const [cableLengthM, setCableLengthM] = useState<number>(Number(params.cableLength) || 25);
  const [cableCrossSectionMm2, setCableCrossSectionMm2] = useState<number>(Number(params.cableCrossSection) || 2.5);
  const [selectedPwmKhz, setSelectedPwmKhz] = useState<number>(Number(params.pwmFrequency) || 8);

  const pwmAndCableEffects = useMemo(() => {
    const ratedDriveCurrent = parseFloat(String(params.driveRatedCurrent || params.driveMaxCurrent || 10));
    return calculatePwmAndCableEffects(
      ratedDriveCurrent,
      selectedPwmKhz,
      cableLengthM,
      cableCrossSectionMm2,
      Number(params.nominalBusVoltage || 540)
    );
  }, [params.driveRatedCurrent, params.driveMaxCurrent, selectedPwmKhz, cableLengthM, cableCrossSectionMm2, params.nominalBusVoltage]);

  const filteredMotors = useMemo(() => {
    return motorCatalog.filter(m => {
      const matchVendor = vendorFilter === 'All Vendors' || m.vendor === vendorFilter;
      const matchSearch = m.model.toLowerCase().includes(searchTerm.toLowerCase());
      return matchVendor && matchSearch;
    });
  }, [vendorFilter, searchTerm, motorCatalog]);

  const selectedMotor = useMemo(() => {
    return motorCatalog.find(m => m.model === params.motorModel);
  }, [params.motorModel, motorCatalog]);

  const selectedDrive = useMemo(() => {
    return driveCatalog.find(d => d.model === params.driveModel);
  }, [params.driveModel, driveCatalog]);

  const availableDrives = useMemo(() => {
    return driveCatalog.filter(d => {
      const matchVendor = !params.driveVendor || d.vendor === params.driveVendor;
      const matchCurrent = !selectedMotor || d.maxCurrent >= selectedMotor.ratedCurrent;
      return matchVendor && matchCurrent;
    });
  }, [driveCatalog, params.driveVendor, selectedMotor]);

  const handleSelectMotor = (motor: MotorSpec) => {
    onUpdate({
      motorVendor: motor.vendor,
      motorModel: motor.model,
      ratedSpeed: motor.ratedSpeed,
      ratedTorque: motor.ratedTorque,
      ratedPower: motor.ratedPower,
      ratedCurrent: motor.ratedCurrent,
      motorEfficiency: motor.efficiency,
      powerFactor: motor.powerFactor,
      motorInertia: motor.inertia,
      peakTorque: motor.peakTorque,
      peakSpeed: motor.peakSpeed,
      stallTorque: motor.stallTorque,
      stallCurrent: motor.stallCurrent,
      peakCurrent: motor.peakCurrent,
      torqueConstant: motor.torqueConstant,
      voltageConstant: motor.voltageConstant,
      windingResistance: motor.windingResistance,
      windingInductance: motor.windingInductance,
      electricalTimeConstant: motor.electricalTimeConstant,
      mechanicalTimeConstant: motor.mechanicalTimeConstant,
      thermalTimeConstant: motor.thermalTimeConstant,
      polePairs: motor.polePairs,
      insulationClass: motor.insulationClass,
      coolingType: motor.coolingType,
      motorMass: motor.motorMass,
      flangeSize: motor.flangeSize,
      shaftDiameter: motor.shaftDiameter,
      shaftLength: motor.shaftLength,
      keyway: motor.keyway,
      maxRadialForce: motor.maxRadialForce,
      maxAxialForce: motor.maxAxialForce,
      protectionClass: motor.protectionClass,
      hasBrakeOption: motor.hasBrakeOption,
      brakeTorque: motor.brakeTorque,
      brakeInertia: motor.brakeInertia,
      allowableInertiaRatio: motor.allowableInertiaRatio
    });
  };

  const handleDriveVendorChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const firstModel = driveCatalog.find(d => d.vendor === e.target.value);
    if (firstModel) {
      onUpdate({
        driveVendor: e.target.value,
        driveModel: firstModel.model,
        driveSupplyVoltage: firstModel.supplyVoltage,
        driveMaxCurrent: firstModel.maxCurrent,
        pwmFrequency: firstModel.pwmFrequency,
        driveNominalBusVoltage: firstModel.nominalBusVoltage,
        driveInternalBusCapacitance: firstModel.internalBusCapacitance,
        driveRatedCurrent: firstModel.ratedOutputCurrent,
        driveDimensions: firstModel.dimensions,
        driveWeight: firstModel.weight
      });
    }
  };

  const handleDriveModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const specs = driveCatalog.find(d => d.model === e.target.value);
    if (specs) {
      onUpdate({
        driveModel: e.target.value,
        driveSupplyVoltage: specs.supplyVoltage,
        driveMaxCurrent: specs.maxCurrent,
        pwmFrequency: specs.pwmFrequency,
        driveNominalBusVoltage: specs.nominalBusVoltage,
        driveInternalBusCapacitance: specs.internalBusCapacitance,
        driveRatedCurrent: specs.ratedOutputCurrent,
        driveDimensions: specs.dimensions,
        driveWeight: specs.weight
      });
    }
  };

  const handleSaveCustomMotor = () => {
    saveCustomMotor(newMotor);
    handleSelectMotor(newMotor);
    setIsAddMotorOpen(false);
  };

  const handleSaveCustomDrive = () => {
    saveCustomDrive(newDrive);
    onUpdate({
      driveVendor: newDrive.vendor,
      driveModel: newDrive.model,
      driveSupplyVoltage: newDrive.supplyVoltage,
      driveMaxCurrent: newDrive.maxCurrent,
      pwmFrequency: newDrive.pwmFrequency
    });
    setIsAddDriveOpen(false);
  };

  if (onlyDrive) {
    const isDriveCompatible = selectedMotor && params.driveModel && driveCatalog.find(d => d.model === params.driveModel)?.maxCurrent >= selectedMotor.ratedCurrent;
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <SectionHeader title="Drive Specifications & Inverter Sizing" />
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsExplorerOpen(true)}
              className="flex items-center px-2.5 py-1 bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-blue-700 rounded shadow-sm"
            >
              <SlidersHorizontal size={13} className="mr-1.5 text-blue-600"/> Browse Drive Catalog
            </button>
            {selectedDrive && (
              <button
                onClick={() => setDatasheetModal({ isOpen: true, type: 'drive', item: selectedDrive })}
                className="flex items-center px-2.5 py-1 bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-gray-700 rounded shadow-sm"
              >
                <FileText size={13} className="mr-1.5 text-blue-600"/> View Inverter Datasheet
              </button>
            )}
            <button 
              onClick={() => setIsAddDriveOpen(true)}
              className="flex items-center px-2 py-1 bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-gray-700 rounded shadow-sm"
            >
              <Plus size={12} className="mr-1 text-green-600"/> Add Custom Drive
            </button>
          </div>
        </div>

        {selectedMotor && availableDrives.length === 0 && (
          <div className="text-red-500 text-sm flex items-center mb-2">
            <AlertTriangle className="w-4 h-4 mr-2" />
            No compatible drives found for the selected motor current ({selectedMotor.ratedCurrent} Arms).
          </div>
        )}

        <div className="grid grid-cols-2 gap-x-12">
            <div className="space-y-2">
                <InputGroup label="Vendor"><Select value={params.driveVendor || params.motorVendor} options={driveVendors} onChange={handleDriveVendorChange} /></InputGroup>
                <InputGroup label="Model">
                    <div className="flex items-center space-x-2 w-full">
                        <Select value={params.driveModel} options={availableDrives.map(d => d.model)} onChange={handleDriveModelChange} className="flex-1" />
                        {isDriveCompatible && <span className="text-green-600 text-xs font-semibold shrink-0">✓ Compatible</span>}
                    </div>
                </InputGroup>
            </div>
            <div className="space-y-2">
                <InputGroup label="Supply Voltage"><UnitInput value={params.driveSupplyVoltage} onChange={()=>{}} type="voltage" readOnly /></InputGroup>
                <InputGroup label="Max Current"><UnitInput value={params.driveMaxCurrent} onChange={()=>{}} type="current" readOnly /></InputGroup>
                <InputGroup label="PWM Freq."><UnitInput value={params.pwmFrequency} onChange={()=>{}} type="frequency" readOnly /></InputGroup>
            </div>
        </div>

        {/* Selected Drive Specifications Card */}
        {selectedDrive && (
          <div className="mt-4 p-4 bg-slate-50 border border-gray-300 rounded">
            <div className="font-bold text-xs text-slate-800 mb-2 flex items-center">
              <Zap size={14} className="mr-1 text-amber-600" /> Inverter Physical & Electrical Summary
            </div>
            <div className="grid grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-gray-500 text-[10px] font-bold block">DC Bus Voltage</span>
                <span className="font-mono font-bold text-slate-800">{selectedDrive.nominalBusVoltage || 540} VDC</span>
              </div>
              <div>
                <span className="text-gray-500 text-[10px] font-bold block">Internal Bus Capacitance</span>
                <span className="font-mono font-bold text-slate-800">{selectedDrive.internalBusCapacitance || 220} $\mu$F</span>
              </div>
              <div>
                <span className="text-gray-500 text-[10px] font-bold block">Dimensions ($W \times H \times D$)</span>
                <span className="font-mono font-bold text-slate-800">
                  {selectedDrive.dimensions ? `${selectedDrive.dimensions.width}×${selectedDrive.dimensions.height}×${selectedDrive.dimensions.depth} mm` : '50×380×270 mm'}
                </span>
              </div>
              <div>
                <span className="text-gray-500 text-[10px] font-bold block">Unit Weight</span>
                <span className="font-mono font-bold text-slate-800">{selectedDrive.weight || 4.5} kg</span>
              </div>
            </div>
          </div>
        )}

        {/* PWM Switching Frequency Derating & Long Cable dV/dt Analysis Card */}
        <div className="mt-3 p-3 bg-white border border-gray-300 rounded shadow-sm text-xs space-y-3">
          <div className="flex items-center justify-between border-b pb-1.5">
            <div className="font-bold text-slate-800 flex items-center space-x-1.5">
              <Cable size={14} className="text-blue-600" />
              <span>PWM Switching Frequency Derating & Cable Transmission (IEC 60034-18-41)</span>
            </div>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              pwmAndCableEffects.isVoltageDropAcceptable && pwmAndCableEffects.isPeakVoltageSafe
                ? 'bg-green-100 text-green-800 border border-green-200'
                : 'bg-amber-100 text-amber-800 border border-amber-200'
            }`}>
              {pwmAndCableEffects.isVoltageDropAcceptable && pwmAndCableEffects.isPeakVoltageSafe ? 'LINE & MOTOR SAFE' : 'FILTER RECOMMENDED'}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-3 bg-slate-50 p-2.5 rounded border border-slate-200">
            <div>
              <label className="text-[10px] text-gray-500 font-bold block">PWM Frequency</label>
              <select
                value={selectedPwmKhz}
                onChange={(e) => setSelectedPwmKhz(Number(e.target.value))}
                className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
              >
                <option value={4}>4 kHz (100% current)</option>
                <option value={8}>8 kHz (85% current)</option>
                <option value={12}>12 kHz (72% current)</option>
                <option value={16}>16 kHz (60% current)</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-gray-500 font-bold block">Cable Length (m)</label>
              <input
                type="number"
                value={cableLengthM}
                onChange={(e) => setCableLengthM(Math.max(1, Number(e.target.value)))}
                className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-[10px] text-gray-500 font-bold block">Wire Section (mm²)</label>
              <select
                value={cableCrossSectionMm2}
                onChange={(e) => setCableCrossSectionMm2(Number(e.target.value))}
                className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono"
              >
                <option value={1.5}>1.5 mm²</option>
                <option value={2.5}>2.5 mm²</option>
                <option value={4.0}>4.0 mm²</option>
                <option value={6.0}>6.0 mm²</option>
                <option value={10.0}>10.0 mm²</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-gray-500 font-bold block">Derated Continuous Current</label>
              <span className="font-mono font-bold text-slate-800 text-sm block">
                {pwmAndCableEffects.effectiveContinuousCurrentA} Arms
              </span>
              <span className="text-[9px] text-gray-400">PWM Factor: {(pwmAndCableEffects.pwmDeratingFactor * 100).toFixed(0)}%</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-[11px]">
            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Line Voltage Drop</span>
              <span className="font-mono font-bold text-slate-800">{pwmAndCableEffects.voltageDropV} V ({pwmAndCableEffects.voltageDropPercent}%)</span>
              <span className="text-[9px] text-slate-400 block">R_cable: {pwmAndCableEffects.cableResistanceOhm} Ω</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Motor Terminal Peak (Reflection)</span>
              <span className={`font-mono font-bold ${pwmAndCableEffects.isPeakVoltageSafe ? 'text-slate-800' : 'text-amber-700'}`}>
                {pwmAndCableEffects.reflectionPeakVoltageV} V_peak
              </span>
              <span className="text-[9px] text-slate-400 block">Class F/H Insulation Limit: 1100V</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Output Filter Recommendation</span>
              <span className="text-[10px] font-semibold text-slate-700 leading-tight block">
                {pwmAndCableEffects.filterRecommendation}
              </span>
            </div>
          </div>
        </div>

        {/* Modals */}
        <ComponentDatasheetModal
          isOpen={datasheetModal.isOpen}
          onClose={() => setDatasheetModal({ isOpen: false, type: 'drive', item: null })}
          type="drive"
          drive={datasheetModal.item}
        />

        <CatalogExplorerModal
          isOpen={isExplorerOpen}
          onClose={() => setIsExplorerOpen(false)}
          initialTab="drives"
          activeAxisName={params.axisName}
          onSelectDrive={(d) => {
            onUpdate({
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
            });
          }}
          onOpenDatasheet={(t, item) => setDatasheetModal({ isOpen: true, type: t as any, item })}
        />

        {/* Modal: Add Custom Drive */}
        {isAddDriveOpen && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center backdrop-blur-sm">
            <div className="bg-white rounded p-4 w-96 shadow-2xl border border-gray-300 text-xs space-y-3">
              <h3 className="font-bold text-sm text-gray-800 border-b pb-1">Add Custom Drive</h3>
              <div><label className="text-[10px] font-bold text-gray-500">Model Name</label><input type="text" className="w-full border p-1 rounded" value={newDrive.model} onChange={e => setNewDrive({...newDrive, model: e.target.value})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Supply Voltage (V)</label><input type="number" className="w-full border p-1 rounded" value={newDrive.supplyVoltage} onChange={e => setNewDrive({...newDrive, supplyVoltage: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Max Current (A)</label><input type="number" className="w-full border p-1 rounded" value={newDrive.maxCurrent} onChange={e => setNewDrive({...newDrive, maxCurrent: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">PWM Frequency (kHz)</label><input type="number" className="w-full border p-1 rounded" value={newDrive.pwmFrequency} onChange={e => setNewDrive({...newDrive, pwmFrequency: Number(e.target.value)})}/></div>
              <div className="flex justify-end space-x-2 pt-2 border-t">
                <button onClick={() => setIsAddDriveOpen(false)} className="px-3 py-1 bg-gray-100 rounded">Cancel</button>
                <button onClick={handleSaveCustomDrive} className="px-3 py-1 bg-blue-600 text-white rounded font-bold">Add to Catalog</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden p-1">
      {/* Filtering Toolbar */}
      <div className="flex items-center justify-between mb-2 bg-[#f0f0f0] p-1 border border-gray-400 rounded-sm shrink-0">
        <div className="flex items-center space-x-6">
          <div className="flex items-center space-x-2">
            <Filter size={14} className="text-gray-600" />
            <span className="text-[10px] font-bold text-gray-700 uppercase">Vendor:</span>
            <Select 
              value={vendorFilter} 
              options={motorVendors} 
              onChange={(e) => setVendorFilter(e.target.value)} 
              className="w-48 !h-6"
            />
          </div>
          <div className="relative">
             <input 
               type="text" 
               placeholder="Filter Part No..."
               className="pl-2 pr-2 py-1 text-xs border border-gray-300 rounded-sm focus:border-blue-500 outline-none w-72 h-6"
               value={searchTerm}
               onChange={(e) => setSearchTerm(e.target.value)}
             />
          </div>

          {/* Table View Toggle (Safety vs Specs) */}
          <div className="flex items-center space-x-1 bg-white border border-gray-300 p-0.5 rounded">
            <button
              onClick={() => setTableView('safety')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${tableView === 'safety' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-black'}`}
            >
              Safety Factors
            </button>
            <button
              onClick={() => setTableView('specs')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${tableView === 'specs' ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-black'}`}
            >
              All Mechanical & Electrical Specs
            </button>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {selectedMotor && (
            <button
              onClick={() => setDatasheetModal({ isOpen: true, type: 'motor', item: selectedMotor })}
              className="flex items-center space-x-1 px-2 py-1 bg-white border border-gray-300 hover:bg-gray-50 text-[10px] font-bold text-blue-700 rounded-sm shadow-sm"
              title="Open Complete Certified Datasheet"
            >
              <FileText size={12}/> <span>Datasheet</span>
            </button>
          )}

          <button 
            onClick={() => setIsExplorerOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 bg-blue-50 border border-blue-300 hover:bg-blue-100 text-[10px] font-bold text-blue-800 rounded-sm shadow-sm"
            title="Browse Entire Catalog with Advanced Filters & Comparison"
          >
            <SlidersHorizontal size={12}/> <span>Catalog Explorer</span>
          </button>

          <button 
            onClick={() => setShowTnCurve(!showTnCurve)} 
            className={`flex items-center space-x-1 px-2 py-1 border text-[10px] font-bold rounded-sm shadow-sm ${showTnCurve ? 'bg-blue-50 border-blue-300 text-blue-700' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'}`}
          >
            <Activity size={12}/> <span>{showTnCurve ? 'Hide T-n' : 'Show T-n'}</span>
          </button>
          <button 
            onClick={() => setIsAddMotorOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 bg-white border border-gray-300 hover:bg-gray-50 text-[10px] font-bold text-green-700 rounded-sm shadow-sm"
          >
            <Plus size={12}/> <span>Add Motor</span>
          </button>
        </div>
      </div>

      {/* Interactive T-n Characteristic Curve */}
      {showTnCurve && selectedMotor && (
        <TorqueSpeedCurve 
          motor={selectedMotor} 
          req={req} 
          derating={thermalDerating}
          ambientTemp={parseFloat(String(params.ambientTemp || 40))}
          altitude={parseFloat(String(params.altitude || 1000))}
          initialBusVoltage={Number(params.nominalBusVoltage || params.busVoltage) || 540}
        />
      )}

      {/* Motor Selection Table */}
      <MotorSelectionTable 
        motors={filteredMotors} 
        selectedModel={params.motorModel} 
        onSelect={handleSelectMotor}
        onOpenDatasheet={(m) => setDatasheetModal({ isOpen: true, type: 'motor', item: m })}
        appInertia={appInertia}
        req={req}
        derating={thermalDerating}
        tableView={tableView}
      />

      {/* Selected Component Status Bar & Specs Summary */}
      <div className="mt-2 p-2 bg-[#f8fafc] border border-gray-300 grid grid-cols-6 gap-3 rounded-sm shrink-0">
          <div className="flex flex-col">
             <span className="text-[9px] text-gray-500 font-bold uppercase">Selection</span>
             <span className="text-[11px] font-bold text-[#003366] truncate">{params.motorModel || 'None'}</span>
             {selectedMotor && <span className="text-[9px] text-gray-500">Flange {selectedMotor.flangeSize}mm | {selectedMotor.motorMass}kg</span>}
          </div>
          <div className="flex flex-col border-l border-gray-300 pl-3">
             <span className="text-[9px] text-gray-500 font-bold uppercase">Rated Torque (Derated)</span>
             <span className={`text-[11px] font-mono font-bold ${params.motorModel ? ((params.ratedTorque * thermalDerating) >= req.ratedTorque ? 'text-green-600' : 'text-red-600') : ''}`}>
               {((params.ratedTorque || 0) * thermalDerating).toFixed(2)} Nm
             </span>
             {selectedMotor && <span className="text-[9px] text-gray-500">Kt: {selectedMotor.torqueConstant || 1.4} Nm/A</span>}
          </div>
          <div className="flex flex-col border-l border-gray-300 pl-3">
             <span className="text-[9px] text-gray-500 font-bold uppercase">Peak Torque</span>
             <span className={`text-[11px] font-mono font-bold ${params.motorModel ? (params.peakTorque >= req.peakTorque ? 'text-green-600' : 'text-red-600') : ''}`}>
               {(params.peakTorque || 0).toFixed(1)} Nm
             </span>
             {selectedMotor && <span className="text-[9px] text-gray-500">I_peak: {selectedMotor.peakCurrent || 14} A</span>}
          </div>
          <div className="flex flex-col border-l border-gray-300 pl-3">
             <span className="text-[9px] text-gray-500 font-bold uppercase">Shaft Loading Limit</span>
             <span className="text-[11px] font-mono font-bold text-blue-900">
               Fr: {selectedMotor?.maxRadialForce || 750} N | Fa: {selectedMotor?.maxAxialForce || 250} N
             </span>
             {selectedMotor && <span className="text-[9px] text-gray-500">Shaft: $\varnothing${selectedMotor.shaftDiameter}x{selectedMotor.shaftLength}mm</span>}
          </div>
          <div className="flex flex-col border-l border-gray-300 pl-3">
             <span className="text-[9px] text-gray-500 font-bold uppercase">Inertia Ratio ($J_L / J_M$)</span>
             <span className={`text-[11px] font-mono font-bold ${params.motorModel ? (appInertia / (params.motorInertia || 1) <= (params.allowableInertiaRatio || 10) ? 'text-green-600' : 'text-amber-600') : ''}`}>
               {(appInertia / (params.motorInertia || 1)).toFixed(1)} : 1
             </span>
             <span className="text-[9px] text-gray-500">Max allowable: {params.allowableInertiaRatio || 10}:1</span>
          </div>
          <div className="flex flex-col border-l border-gray-300 pl-3">
             <span className="text-[9px] text-gray-500 font-bold uppercase">Reflected Load J_L</span>
             <span className="text-[11px] font-mono font-bold text-gray-700">
               {appInertia.toFixed(2)} kg·cm²
             </span>
             {selectedMotor && <span className="text-[9px] text-gray-500">Motor J: {selectedMotor.inertia} kg·cm²</span>}
          </div>
      </div>

      {/* Dynamic Bearing Life (ISO 281 L10h) Card */}
      {selectedMotor && (
        <div className="mt-2 p-2.5 bg-white border border-gray-300 rounded-sm shrink-0 flex items-center justify-between shadow-sm">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-blue-50 border border-blue-200 rounded text-blue-700">
              <ShieldCheck size={16} />
            </div>
            <div>
              <div className="font-bold text-[11px] text-gray-800 flex items-center space-x-2">
                <span>Motor Bearing Theoretical Service Life (ISO 281 L10h)</span>
                <span className={`px-2 py-0.2 text-[9px] font-bold rounded ${
                  motorBearingLife.status === 'optimal' ? 'bg-green-100 text-green-800 border border-green-200' :
                  motorBearingLife.status === 'acceptable' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                  'bg-red-100 text-red-800 border border-red-200'
                }`}>
                  {motorBearingLife.status.toUpperCase()}
                </span>
              </div>
              <div className="text-[10px] text-gray-500 space-x-2">
                <span>Equiv. Radial Load: <strong className="text-gray-700">{motorBearingLife.equivalentRadialForceN} N</strong> (Permissible: {selectedMotor.maxRadialForce || 750} N)</span>
                <span>•</span>
                <span>Avg. Speed: <strong className="text-gray-700">{motorBearingLife.averageSpeedRpm} RPM</strong></span>
                <span>•</span>
                <span>Service Life: <strong className="text-blue-900 font-mono">{motorBearingLife.lifeHours.toLocaleString()} hours</strong> ({motorBearingLife.lifeYears} operating years @ 4,000 h/yr)</span>
              </div>
            </div>
          </div>
          <button
            onClick={() => setDatasheetModal({ isOpen: true, type: 'motor', item: selectedMotor })}
            className="text-[10px] font-bold text-blue-600 hover:text-blue-800 flex items-center px-2 py-1 bg-blue-50 border border-blue-200 rounded"
          >
            <FileText size={11} className="mr-1"/> Full Technical Datasheet
          </button>
        </div>
      )}

      {/* Holding Brake & Cat. 0 Emergency Stop Verification (EN ISO 13849 / EN 81) */}
      {selectedMotor && (
        <div className="mt-2 p-2.5 bg-white border border-gray-300 rounded-sm shrink-0 shadow-sm text-xs">
          <div className="flex items-center justify-between border-b pb-1.5 mb-2">
            <div className="flex items-center space-x-2">
              <div className="p-1 bg-amber-50 border border-amber-200 rounded text-amber-700">
                <Lock size={14} />
              </div>
              <div>
                <span className="font-bold text-[11px] text-gray-800">Electromagnetic Holding Brake & Emergency Stop (EN ISO 13849-1 / EN 81)</span>
                <span className="text-[10px] text-gray-500 ml-2">Vertical / Inclined Gravity Axis Protection</span>
              </div>
            </div>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              holdingBrakeVerification.isBrakeSafe && holdingBrakeVerification.isThermalSafe
                ? 'bg-green-100 text-green-800 border border-green-200'
                : 'bg-red-100 text-red-800 border border-red-200'
            }`}>
              {holdingBrakeVerification.isBrakeSafe ? `CERTIFIED S = ${holdingBrakeVerification.safetyFactor} (≥ 2.0)` : `INSUFFICIENT S = ${holdingBrakeVerification.safetyFactor}`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-3 text-[11px]">
            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Holding Torque Required</span>
              <span className="font-mono font-bold text-slate-800">{holdingBrakeVerification.holdingTorqueRequiredNm} Nm</span>
              <span className="text-[9px] text-gray-400 block">Brake Rating: {holdingBrakeVerification.brakeTorqueNominalNm} Nm</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Emergency Stopping Distance</span>
              <span className="font-mono font-bold text-slate-800">{holdingBrakeVerification.totalEmergencyStoppingDistanceMm} mm</span>
              <span className="text-[9px] text-gray-400 block">Coasting: {holdingBrakeVerification.freeCoastingDistanceMm}mm | Braking: {holdingBrakeVerification.brakingDistanceMm}mm</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Arrest Time (delay + decel)</span>
              <span className="font-mono font-bold text-slate-800">{holdingBrakeVerification.stoppingTimeSec} s</span>
              <span className="text-[9px] text-gray-400 block">Brake engage delay: 40 ms</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Energy Absorbed / Single Stop</span>
              <span className={`font-mono font-bold ${holdingBrakeVerification.isThermalSafe ? 'text-slate-800' : 'text-red-600'}`}>
                {holdingBrakeVerification.energyDissipatedJoules} J
              </span>
              <span className="text-[9px] text-gray-400 block">Thermal Limit: {holdingBrakeVerification.maxPermissibleBrakeEnergyJoules} J</span>
            </div>
          </div>

          <div className="mt-1.5 text-[10px] text-gray-500 italic">
            {holdingBrakeVerification.statusRecommendation}
          </div>
        </div>
      )}

      {/* Motor Energy Efficiency Class & 10-Year Life Cycle Cost (IEC 60034-30-2) */}
      {selectedMotor && (
        <div className="mt-2 p-2.5 bg-white border border-gray-300 rounded-sm shrink-0 shadow-sm text-xs">
          <div className="flex items-center justify-between border-b pb-1.5 mb-2">
            <div className="flex items-center space-x-2">
              <div className="p-1 bg-emerald-50 border border-emerald-200 rounded text-emerald-700">
                <Leaf size={14} />
              </div>
              <div>
                <span className="font-bold text-[11px] text-gray-800">Energy Efficiency & 10-Year Total Cost of Ownership (LCC / IEC 60034-30-2)</span>
                <span className="text-[10px] text-gray-500 ml-2">4,000 h/year industrial duty cycle</span>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
              CLASSIFICATION: {lccAnalysis.efficiencyClass} SUPER PREMIUM
            </span>
          </div>

          <div className="grid grid-cols-4 gap-3 text-[11px]">
            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Annual Consumption</span>
              <span className="font-mono font-bold text-slate-800">{lccAnalysis.annualEnergyKwh.toLocaleString()} kWh/yr</span>
              <span className="text-[9px] text-emerald-700 block">Efficiency: {(selectedMotor?.efficiency || params.motorEfficiency || 92.5)}%</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">Annual Electricity Cost</span>
              <span className="font-mono font-bold text-slate-800">€ {lccAnalysis.annualElectricityCostEuro.toLocaleString()} /yr</span>
              <span className="text-[9px] text-gray-400 block">@ € 0.22 / kWh</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">10-Year Total LCC Cost</span>
              <span className="font-mono font-bold text-blue-900">€ {lccAnalysis.totalLccEuro.toLocaleString()}</span>
              <span className="text-[9px] text-amber-700 font-semibold block">{lccAnalysis.energyCostSharePercent}% is energy expense!</span>
            </div>

            <div className="bg-slate-50 p-2 rounded border border-slate-200">
              <span className="text-gray-500 text-[10px] block">CO₂ Carbon Footprint</span>
              <span className="font-mono font-bold text-emerald-800">{lccAnalysis.annualCo2Kg.toLocaleString()} kg CO₂/yr</span>
              <span className="text-[9px] text-slate-400 block">{lccAnalysis.estimated10YearCo2Tons} tons CO₂ over 10 years</span>
            </div>
          </div>
        </div>
      )}

      {/* Datasheet Modal */}
      <ComponentDatasheetModal
        isOpen={datasheetModal.isOpen}
        onClose={() => setDatasheetModal({ isOpen: false, type: 'motor', item: null })}
        type="motor"
        motor={datasheetModal.item}
      />

      {/* Catalog Explorer Modal */}
      <CatalogExplorerModal
        isOpen={isExplorerOpen}
        onClose={() => setIsExplorerOpen(false)}
        initialTab="motors"
        activeAxisName={params.axisName}
        onSelectMotor={handleSelectMotor}
        onOpenDatasheet={(t, item) => setDatasheetModal({ isOpen: true, type: t as any, item })}
      />

      {/* Modal: Add Custom Motor */}
      {isAddMotorOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center backdrop-blur-sm">
          <div className="bg-white rounded p-5 w-[460px] shadow-2xl border border-gray-300 text-xs space-y-3">
            <h3 className="font-bold text-sm text-gray-800 border-b pb-1 flex items-center">
              <Plus size={14} className="mr-1 text-green-600"/> Add Custom Motor to Catalog
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="text-[10px] font-bold text-gray-500">Vendor</label><input type="text" className="w-full border p-1 rounded" value={newMotor.vendor} onChange={e => setNewMotor({...newMotor, vendor: e.target.value})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Model Name</label><input type="text" className="w-full border p-1 rounded" value={newMotor.model} onChange={e => setNewMotor({...newMotor, model: e.target.value})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Rated Torque (Nm)</label><input type="number" step="0.1" className="w-full border p-1 rounded" value={newMotor.ratedTorque} onChange={e => setNewMotor({...newMotor, ratedTorque: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Peak Torque (Nm)</label><input type="number" step="0.1" className="w-full border p-1 rounded" value={newMotor.peakTorque} onChange={e => setNewMotor({...newMotor, peakTorque: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Rated Speed (RPM)</label><input type="number" className="w-full border p-1 rounded" value={newMotor.ratedSpeed} onChange={e => setNewMotor({...newMotor, ratedSpeed: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Peak Speed (RPM)</label><input type="number" className="w-full border p-1 rounded" value={newMotor.peakSpeed} onChange={e => setNewMotor({...newMotor, peakSpeed: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Rotor Inertia (kg·cm²)</label><input type="number" step="0.01" className="w-full border p-1 rounded" value={newMotor.inertia} onChange={e => setNewMotor({...newMotor, inertia: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Allowable Ratio</label><input type="number" className="w-full border p-1 rounded" value={newMotor.allowableInertiaRatio} onChange={e => setNewMotor({...newMotor, allowableInertiaRatio: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Motor Mass (kg)</label><input type="number" step="0.1" className="w-full border p-1 rounded" value={newMotor.motorMass} onChange={e => setNewMotor({...newMotor, motorMass: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Flange Size (mm)</label><input type="number" className="w-full border p-1 rounded" value={newMotor.flangeSize} onChange={e => setNewMotor({...newMotor, flangeSize: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Max Radial Force (N)</label><input type="number" className="w-full border p-1 rounded" value={newMotor.maxRadialForce} onChange={e => setNewMotor({...newMotor, maxRadialForce: Number(e.target.value)})}/></div>
              <div><label className="text-[10px] font-bold text-gray-500">Max Axial Force (N)</label><input type="number" className="w-full border p-1 rounded" value={newMotor.maxAxialForce} onChange={e => setNewMotor({...newMotor, maxAxialForce: Number(e.target.value)})}/></div>
            </div>
            <div className="flex justify-end space-x-2 pt-3 border-t">
              <button onClick={() => setIsAddMotorOpen(false)} className="px-3 py-1 bg-gray-100 rounded text-gray-700">Cancel</button>
              <button onClick={handleSaveCustomMotor} className="px-4 py-1 bg-blue-600 text-white rounded font-bold hover:bg-blue-700">Save & Select</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
