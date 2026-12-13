import React, { useMemo, useState } from 'react';
import { StopCircle, AlertTriangle } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateMaxStop } from '../../utils/physics';
import { evaluateAxisMotionProfile } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { ModalShell } from '../ui/ModalShell';

interface MaxStopModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

export const MaxStopModal: React.FC<MaxStopModalProps> = ({ isOpen, onClose, data }) => {
  const { camTables } = useProjectStore();
  const [safetyBufferFactor, setSafetyBufferFactor] = useState(1.2);

  const axes = useMemo(() => {
    const list: TreeNode[] = [];
    const traverse = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.type === 'axis') list.push(node);
        if (node.children) traverse(node.children);
      }
    };
    traverse(data);
    return list;
  }, [data]);

  const rows = useMemo(() => {
    return axes.map((axis) => {
      const p = axis.parameters || {};
      const isLinear = p.axisUsage === 'Linear';
      const ev = evaluateAxisMotionProfile(axis, data, camTables);
      const dyn = ev.dynamics;
      const operatingSpeedRpm = Math.max(
        10,
        Math.round(ev.metrics.peakSpeed || parseFloat(String(p.peakSpeed || p.ratedSpeed || 3000)))
      );
      const peakTorqueNm = parseFloat(
        String(p.peakTorque || Math.max(10, ev.metrics.peakTorque))
      );
      const feedConstantMm = parseFloat(
        String(p.feedConstant || p.screwLead || (isLinear ? 10 : 360))
      );
      const stop = calculateMaxStop(
        dyn.totalInertiaKgM2,
        operatingSpeedRpm,
        peakTorqueNm,
        dyn.frictionTorqueNm,
        feedConstantMm,
        dyn.gearboxRatio,
        isLinear
      );
      return { axis, p, isLinear, dyn, operatingSpeedRpm, peakTorqueNm, stop };
    });
  }, [axes, data, camTables]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Max-Stop: Emergency Braking & Stopping Distance Analysis"
      subtitle="Worst-case Cat. 0 / Cat. 1 arrest distance derived from each axis's peak profile speed"
      icon={<StopCircle size={18} />}
      iconBgClass="bg-rose-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded text-xs"
          >
            Done
          </button>
        </div>
      }
    >
      {/* Info */}
      <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex flex-wrap justify-between items-center gap-3">
        <p className="text-xs text-slate-700 dark:text-slate-300 max-w-xl">
          Calculates stopping time and machine travel during an emergency arrest from actual profile operating peak speed using motor braking torque and Coulomb friction.
        </p>
        <div className="flex items-center space-x-2 bg-white dark:bg-slate-800 px-3 py-1.5 border border-slate-300 dark:border-slate-600 rounded shadow-xs">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Safety Factor:</span>
          <select
            value={safetyBufferFactor}
            onChange={(e) => setSafetyBufferFactor(Number(e.target.value))}
            className="text-xs font-bold bg-transparent outline-none cursor-pointer"
          >
            <option value={1.0}>1.0 (Nominal)</option>
            <option value={1.2}>1.2 (+20% Buffer)</option>
            <option value={1.5}>1.5 (+50% Safety)</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-y-auto p-4">
        <table className="w-full text-left border-collapse text-xs tabular-nums">
          <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[9px] border-b border-slate-300 dark:border-slate-700">
            <tr>
              <th className="p-2 border border-slate-200 dark:border-slate-700">Axis</th>
              <th className="p-2 border border-slate-200 dark:border-slate-700">Type</th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">Operating Peak</th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">Peak Torque</th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">Total J (kg·cm²)</th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300">
                Stop Time
              </th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300">
                Motor Revs
              </th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300">
                Stop Travel
              </th>
              <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">
                Recommended Buffer
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ axis, p, isLinear, dyn, operatingSpeedRpm, peakTorqueNm, stop }) => {
              const stopTimeWithSafety = (stop.stopTimeSec * safetyBufferFactor).toFixed(3);
              const stopDistWithSafety = (stop.stopDistanceMm * safetyBufferFactor).toFixed(1);
              const unit = isLinear ? 'mm' : '°';

              return (
                <tr key={axis.id} className="border-b border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="p-2 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100">
                    {axis.label}
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    {p.axisUsage || 'Rotary'}
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono">
                    {operatingSpeedRpm} RPM
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono">
                    {peakTorqueNm.toFixed(1)} Nm
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono">
                    {dyn.totalInertiaKgCm2.toFixed(2)}
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-rose-700 dark:text-rose-400 bg-rose-50/40 dark:bg-rose-950/20">
                    {stopTimeWithSafety} s
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono text-rose-700 dark:text-rose-400 bg-rose-50/40 dark:bg-rose-950/20">
                    {(stop.stopRev * safetyBufferFactor).toFixed(2)} rev
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono font-bold text-amber-800 dark:text-amber-300 bg-amber-50/40 dark:bg-amber-950/20">
                    {stopDistWithSafety} {unit}
                  </td>
                  <td className="p-2 border border-slate-200 dark:border-slate-700 text-center text-slate-500 font-mono">
                    ≥ {(stop.stopDistanceMm * (safetyBufferFactor + 0.3)).toFixed(0)} {unit}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-4 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded text-[11px] text-amber-900 dark:text-amber-200 flex items-start space-x-2">
          <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Safety Note:</strong> Mechanical end-stops and limit switches must be located at a distance greater than the recommended buffer past software limits to ensure fail-safe stopping without mechanical collision.
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
