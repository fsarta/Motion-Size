import React, { useMemo, useState } from 'react';
import { Upload, FileSpreadsheet, AlertTriangle, RefreshCw, ArrowDownToLine } from 'lucide-react';
import { TreeNode, MotionSegment } from '../../types';
import { parseScopeTraceCsv, TraceIngestionResult } from '../../utils/traceIngestion';
import { calculateAxisDynamics, calculateThermalDerating } from '../../utils/physics';
import { useProjectStore } from '../../store/useProjectStore';
import { useToast } from '../ui/Toast';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

interface ScopeTraceModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const ScopeTraceModal: React.FC<ScopeTraceModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const { updateNode } = useProjectStore();
  const toast = useToast();
  const [traceResult, setTraceResult] = useState<TraceIngestionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dyn = useMemo(() => calculateAxisDynamics(selectedAxis?.parameters || {}), [selectedAxis?.parameters]);

  const handleLoadSample = () => {
    const sampleCsv = `Time_s,Position_mm,Speed_rpm,Torque_Nm
0.00,0.0,0.0,0.5
0.10,2.5,450.0,14.2
0.20,12.0,1200.0,15.8
0.30,35.0,2400.0,16.5
0.40,75.0,3000.0,7.8
0.50,125.0,3000.0,6.5
0.60,175.0,3000.0,6.2
0.70,215.0,2100.0,-12.4
0.80,238.0,900.0,-14.8
0.90,248.0,150.0,-8.2
1.00,250.0,0.0,0.2
1.20,250.0,0.0,0.0
`;
    try {
      const res = parseScopeTraceCsv(sampleCsv, 'Sample_Drive_Scope.csv', dyn.linearFeedPerRevMm || 10, dyn.gearboxRatio);
      setTraceResult(res);
      setErrorMsg(null);
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to parse CSV');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      try {
        const res = parseScopeTraceCsv(text, file.name, dyn.linearFeedPerRevMm || 10, dyn.gearboxRatio);
        setTraceResult(res);
        setErrorMsg(null);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to parse CSV');
      }
    };
    reader.readAsText(file);
  };

  const handleImportToAxis = () => {
    if (!traceResult || traceResult.points.length < 2) return;
    if (!selectedAxis || selectedAxis.type !== 'axis') {
      toast.warning('Select a target axis first to import the trace profile.');
      return;
    }

    const pts = traceResult.points;
    const isLinear = selectedAxis.parameters?.axisUsage === 'Linear';
    const feed = dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : (isLinear ? 10 : 360);
    const ratio = Math.max(0.001, dyn.gearboxRatio);
    // Downsample trace to <= 20 piecewise Accel/Decel segments for Motion Profile Editor
    const step = Math.max(1, Math.floor(pts.length / 20));
    const segments: MotionSegment[] = [];
    for (let i = 0; i < pts.length - 1; i += step) {
      const nextIdx = Math.min(pts.length - 1, i + step);
      const p0 = pts[i];
      const p1 = pts[nextIdx];
      const dt = Math.max(0.01, Number((p1.timeSec - p0.timeSec).toFixed(4)));
      const dPos = Number((p1.positionMm - p0.positionMm).toFixed(3));
      const vEnd = isLinear ? (p1.velocityRpm / ratio / 60) * feed : (p1.velocityRpm / ratio) * 6;
      const vStart = isLinear ? (p0.velocityRpm / ratio / 60) * feed : (p0.velocityRpm / ratio) * 6;
      const accel = Math.abs((vEnd - vStart) / dt);
      segments.push({
        id: `trace-${i}-${Date.now()}`,
        type: 'Accel/Decel',
        duration: dt,
        distance: dPos,
        velocity: Number(vEnd.toFixed(2)),
        accel: Number(accel.toFixed(1)),
        decel: Number(accel.toFixed(1)),
        jerk: 0,
        payload: 0,
        calcTarget: 'distance'
      });
    }

    updateNode(selectedAxis.id, {
      profileType: 'Time Based',
      motionProfileData: JSON.stringify(segments)
    });
    toast.success(`Imported ${segments.length} trace segments into "${selectedAxis.label}"`);
    onClose();
  };

  const p = selectedAxis?.parameters || {};
  const derating = calculateThermalDerating(
    p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40,
    Number(p.altitude || 1000)
  );
  const ratedTorque = parseFloat((parseFloat(String(p.ratedTorque || 7.5)) * derating).toFixed(2));
  const peakTorque = parseFloat(String(p.peakTorque || 18.0));
  const peakSpeed = parseFloat(String(p.peakSpeed || p.ratedSpeed || 3000));

  const xValues = useMemo(
    () => (traceResult ? traceResult.points.map((pt) => pt.timeSec) : []),
    [traceResult]
  );
  const chartSeries = useMemo(
    () =>
      traceResult
        ? [
            {
              id: 'vel',
              label: 'Velocity',
              color: '#2563eb',
              unit: 'RPM',
              values: traceResult.points.map((pt) => pt.velocityRpm),
              strokeWidth: 2.2
            },
            {
              id: 'trq',
              label: 'Torque',
              color: '#d97706',
              unit: 'Nm',
              values: traceResult.points.map((pt) => pt.torqueNm),
              independentScale: true
            }
          ]
        : [],
    [traceResult]
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('scope.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Axis_1'} • Import Drive / Oscilloscope CSV & Verify Kinematics`}
      icon={<FileSpreadsheet size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex justify-between items-center w-full gap-2">
          <div>
            {traceResult && selectedAxis?.type === 'axis' && (
              <button
                type="button"
                onClick={handleImportToAxis}
                className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs shadow-xs"
              >
                <ArrowDownToLine size={14} />
                <span>Import Trace into "{selectedAxis.label}" Profile</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Upload and sample bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
        <div className="flex items-center space-x-3">
          <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded font-bold cursor-pointer shadow-xs text-xs">
            <Upload size={14} />
            <span>Upload CSV / TSV Scope Trace</span>
            <input type="file" accept=".csv,.txt,.tsv" onChange={handleFileUpload} className="hidden" />
          </label>

          <button
            type="button"
            onClick={handleLoadSample}
            className="flex items-center space-x-1 px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 text-slate-700 dark:text-slate-200 rounded font-semibold text-xs"
          >
            <RefreshCw size={13} />
            <span>Load Sample Trace</span>
          </button>
        </div>

        {traceResult && (
          <div className="text-slate-600 dark:text-slate-300 text-xs tabular-nums">
            Loaded: <strong className="text-slate-900 dark:text-slate-100">{traceResult.fileName}</strong> (
            {traceResult.totalPoints} pts, {traceResult.durationSec} s)
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded text-rose-800 dark:text-rose-200 text-xs flex items-center space-x-2">
          <AlertTriangle size={16} className="text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {traceResult ? (
        <>
          {traceResult.warnings.length > 0 && (
            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded text-amber-800 dark:text-amber-200 text-[11px] space-y-1">
              {traceResult.warnings.map((w, i) => (
                <div key={i} className="flex items-start space-x-1.5">
                  <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Speed</span>
              <div className={`text-2xl font-mono font-bold mt-1 ${traceResult.peakVelocityRpm <= peakSpeed ? 'text-slate-900 dark:text-slate-100' : 'text-rose-700'}`}>
                {traceResult.peakVelocityRpm} <span className="text-xs font-normal">RPM</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                RMS: {traceResult.rmsVelocityRpm} RPM (Peak limit: {peakSpeed})
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                RMS Dynamic Torque
              </span>
              <div
                className={`text-2xl font-mono font-bold mt-1 ${
                  traceResult.rmsTorqueNm <= ratedTorque ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {traceResult.rmsTorqueNm} <span className="text-xs font-normal">Nm</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Motor Continuous Limit: {ratedTorque} Nm
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                Peak Accel / Decel Torque
              </span>
              <div
                className={`text-2xl font-mono font-bold mt-1 ${
                  traceResult.peakTorqueNm <= peakTorque ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {traceResult.peakTorqueNm} <span className="text-xs font-normal">Nm</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Motor Peak Limit: {peakTorque} Nm
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">
                Peak Electrical Power
              </span>
              <div className="text-2xl font-mono font-bold text-sky-900 dark:text-sky-300 mt-1">
                {traceResult.peakPowerKw} <span className="text-xs font-normal">kW</span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Measured at motor shaft</div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4">
            <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-2">
              Oscilloscope Waveforms: Speed (RPM) & Dynamic Torque (Nm)
            </div>
            <InteractiveChart
              xValues={xValues}
              series={chartSeries}
              xLabel="Time"
              xUnit="s"
              yLabel="Speed"
              yUnit="RPM"
              height={220}
            />
          </div>
        </>
      ) : (
        <div className="p-8 text-center text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded space-y-2">
          <FileSpreadsheet size={32} className="mx-auto text-slate-300" />
          <div className="font-bold text-xs text-slate-600 dark:text-slate-300">No Trace Loaded Yet</div>
          <p className="text-[11px] max-w-md mx-auto">
            Upload a CSV export from your oscilloscope (e.g. Siemens S120 Trace, TwinCAT Scope) or click "Load Sample Trace".
          </p>
        </div>
      )}
    </ModalShell>
  );
};
