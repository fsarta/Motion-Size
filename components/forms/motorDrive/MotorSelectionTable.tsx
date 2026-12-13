import React from 'react';
import { Eye } from 'lucide-react';
import { MotorSpec } from '../../../types';
import { TorqueSpeedRequirement } from './TorqueSpeedChart';

export const PerformanceBar: React.FC<{
  percent: number;
  value: string | number;
  type?: 'usage' | 'safety' | 'cost';
  status?: 'ok' | 'warn' | 'fail';
  isStock?: boolean;
}> = ({ percent, value, type = 'usage', status, isStock = true }) => {
  let colorClass: string;
  if (status) {
    colorClass =
      status === 'fail' ? 'bg-rose-400/90' : status === 'warn' ? 'bg-amber-300/95' : 'bg-emerald-400/85';
  } else if (type === 'cost') {
    colorClass = percent > 80 ? 'bg-rose-400/85' : percent > 55 ? 'bg-amber-300/95' : 'bg-emerald-400/85';
  } else if (type === 'usage') {
    colorClass = percent > 100 ? 'bg-rose-400/90' : percent >= 85 ? 'bg-amber-300/95' : 'bg-emerald-400/85';
  } else {
    colorClass = percent < 50 ? 'bg-rose-400/90' : percent < 65 ? 'bg-amber-300/95' : 'bg-emerald-400/85';
  }
  if (!isStock) colorClass = 'bg-amber-200';

  const visualPercent = Math.min(Math.max(percent, 0), 100);

  return (
    <div className="w-full h-5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xs relative overflow-hidden flex items-center">
      <div className={`h-full transition-all duration-300 ${colorClass}`} style={{ width: `${visualPercent}%` }} />
      <div className="absolute inset-0 flex items-center px-1.5 text-[10px] font-bold text-slate-900 dark:text-slate-100 tabular-nums pointer-events-none">
        {value}
      </div>
    </div>
  );
};

interface MotorSelectionTableProps {
  motors: MotorSpec[];
  selectedModel: string;
  onSelect: (m: MotorSpec) => void;
  onOpenDatasheet: (m: MotorSpec) => void;
  appInertia: number;
  req: TorqueSpeedRequirement;
  derating?: number;
  tableView?: 'safety' | 'specs';
}

export const MotorSelectionTable: React.FC<MotorSelectionTableProps> = ({
  motors,
  selectedModel,
  onSelect,
  onOpenDatasheet,
  appInertia,
  req,
  derating = 1.0,
  tableView = 'safety'
}) => {
  return (
    <div className="h-[290px] min-h-[240px] border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden flex flex-col shadow-inner shrink-0">
      <div className="overflow-x-auto overflow-y-auto custom-scrollbar flex-1">
        <table className="w-full text-left border-collapse min-w-[1750px] bg-white dark:bg-slate-900">
          <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0 z-20 border-b border-slate-300 dark:border-slate-700">
            {tableView === 'safety' ? (
              <tr className="text-[9px] text-slate-700 dark:text-slate-200 uppercase font-bold tracking-tight">
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-10 text-center">Info</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700">Part No.</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Rated Torque (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-32">Factor of Safety</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Required Rated Torque (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Peak Torque (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-32">Factor of Safety</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Required Peak Torque (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Rated Speed (RPM)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-32">% Rated Speed</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Required Rated Speed (RPM)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Peak Speed (RPM)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-32">% Peak Speed</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Required Peak Speed (RPM)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Allowable Inertia Ratio</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-32">% of Allowable Inertia Ratio</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Application Inertia Ratio</th>
                <th className="p-1 w-32">Cost Factor</th>
              </tr>
            ) : (
              <tr className="text-[9px] text-slate-700 dark:text-slate-200 uppercase font-bold tracking-tight">
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 w-10 text-center">Info</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700">Part No.</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700">Vendor & Series</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Power PN (kW)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Rated MN (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Stall M0 (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Peak Mmax (Nm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Rated Speed (RPM)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Rated IN (Arms)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Torque Const. Kt (Nm/A)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Voltage Const. Ke</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Flange Size (mm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Shaft Dia x L (mm)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Rotor JM (kg·cm²)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Mass (kg)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Max Fr (N)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">Max Fa (N)</th>
                <th className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">IP Rating</th>
                <th className="p-1 text-center">Brake Option</th>
              </tr>
            )}
          </thead>
          <tbody className="text-[11px] divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-100">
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
                  key={`${motor.vendor}-${motor.series || ''}-${motor.model}`}
                  onClick={() => onSelect(motor)}
                  className={`cursor-pointer border-b border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-sky-950/40 ${isSelected ? 'bg-sky-100 dark:bg-sky-900/60' : ''}`}
                >
                  <td
                    className="p-1 border-r border-slate-300 dark:border-slate-700 text-center"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDatasheet(motor);
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`View datasheet for ${motor.model}`}
                      className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 rounded hover:bg-white dark:hover:bg-slate-800"
                      title="View Full Technical Datasheet"
                    >
                      <Eye size={12} />
                    </button>
                  </td>
                  <td className="p-1 border-r border-slate-300 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {motor.model}
                  </td>

                  {tableView === 'safety' ? (
                    <>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono tabular-nums">
                        {effectiveRatedTorque.toFixed(2)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 px-1">
                        <PerformanceBar
                          type="safety"
                          percent={ratedSafety * 50}
                          status={ratedSafety < 1.0 ? 'fail' : ratedSafety < 1.25 ? 'warn' : 'ok'}
                          value={ratedSafety.toFixed(2)}
                        />
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono text-slate-500 tabular-nums">
                        {req.ratedTorque.toFixed(2)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono tabular-nums">
                        {motor.peakTorque.toFixed(1)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 px-1">
                        <PerformanceBar
                          type="safety"
                          percent={peakSafety * 25}
                          status={peakSafety < 1.0 ? 'fail' : peakSafety < 1.25 ? 'warn' : 'ok'}
                          value={peakSafety.toFixed(2)}
                        />
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono text-slate-500 tabular-nums">
                        {req.peakTorque.toFixed(1)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono tabular-nums">
                        {motor.ratedSpeed}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 px-1">
                        <PerformanceBar type="usage" percent={ratedSpeedUsage} value={`${ratedSpeedUsage.toFixed(0)}%`} />
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono text-slate-500 tabular-nums">
                        {req.ratedSpeed.toFixed(0)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono tabular-nums">
                        {motor.peakSpeed}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 px-1">
                        <PerformanceBar type="usage" percent={peakSpeedUsage} value={`${peakSpeedUsage.toFixed(0)}%`} />
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono text-slate-500 tabular-nums">
                        {req.peakSpeed.toFixed(0)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono tabular-nums">
                        {motor.allowableInertiaRatio}:1
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 px-1">
                        <PerformanceBar type="usage" percent={inertiaUsage} value={`${inertiaUsage.toFixed(0)}%`} />
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono tabular-nums">
                        {inertiaRatio.toFixed(2)}:1
                      </td>
                      <td className="p-1 px-1">
                        <PerformanceBar type="cost" percent={motor.costIndex * 50} value={motor.costIndex.toFixed(2)} />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                        {motor.vendor} ({motor.series || '-'})
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.ratedPower} kW</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {motor.ratedTorque} Nm
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">
                        {motor.stallTorque || motor.ratedTorque} Nm
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-amber-700 dark:text-amber-400">
                        {motor.peakTorque} Nm
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.ratedSpeed}</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.ratedCurrent} A</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">
                        {motor.torqueConstant || (motor.ratedTorque / motor.ratedCurrent).toFixed(2)}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.voltageConstant || 85}</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.flangeSize || 100} mm</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">
                        Ø{motor.shaftDiameter || 19}×{motor.shaftLength || 40}
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.inertia}</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono">{motor.motorMass || 6.5}</td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-sky-900 dark:text-sky-300">
                        {motor.maxRadialForce || 750} N
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-sky-900 dark:text-sky-300">
                        {motor.maxAxialForce || 250} N
                      </td>
                      <td className="p-1 border-r border-slate-300 dark:border-slate-700 text-center">{motor.protectionClass || 'IP65'}</td>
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
