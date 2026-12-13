import React, { useState } from 'react';
import { X, Upload, FileSpreadsheet, Activity, CheckCircle2, AlertTriangle, Play, RefreshCw } from 'lucide-react';
import { TreeNode } from '../../types';
import { parseScopeTraceCsv, TraceIngestionResult } from '../../utils/traceIngestion';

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
  const [traceResult, setTraceResult] = useState<TraceIngestionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Default sample trace for quick demonstration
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
      const res = parseScopeTraceCsv(sampleCsv, 'Sample_Drive_Scope.csv');
      setTraceResult(res);
      setErrorMsg(null);
    } catch (e: any) {
      setErrorMsg(e.message);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      try {
        const res = parseScopeTraceCsv(text, file.name);
        setTraceResult(res);
        setErrorMsg(null);
      } catch (err: any) {
        setErrorMsg(err.message);
      }
    };
    reader.readAsText(file);
  };

  if (!isOpen) return null;

  const p = selectedAxis?.parameters || {};
  const ratedTorque = parseFloat(String(p.ratedTorque || 7.5));
  const peakTorque = parseFloat(String(p.peakTorque || 18.0));
  const ratedSpeed = parseFloat(String(p.ratedSpeed || 3000));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-sky-600 rounded text-white shadow">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Real Scope Trace Ingestion & Profile Analysis</h2>
              <div className="text-[10px] text-slate-300">
                Import Drive / Oscilloscope CSV data • Dynamic Kinematics & Torque Verification
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* Upload and sample bar */}
          <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded">
            <div className="flex items-center space-x-3">
              <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold cursor-pointer shadow-sm text-xs">
                <Upload size={14} />
                <span>Upload CSV / TSV Scope Trace</span>
                <input type="file" accept=".csv,.txt,.tsv" onChange={handleFileUpload} className="hidden" />
              </label>

              <button
                onClick={handleLoadSample}
                className="flex items-center space-x-1 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded font-semibold text-xs"
              >
                <RefreshCw size={13} />
                <span>Load Sample Trace</span>
              </button>
            </div>

            {traceResult && (
              <div className="text-slate-600 text-xs">
                Loaded: <strong className="text-slate-900">{traceResult.fileName}</strong> ({traceResult.totalPoints} points, {traceResult.durationSec} s)
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-red-800 text-xs flex items-center space-x-2">
              <AlertTriangle size={16} className="text-red-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {traceResult ? (
            <>
              {/* KPIs extracted from trace */}
              <div className="grid grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Speed</span>
                  <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
                    {traceResult.peakVelocityRpm} <span className="text-xs font-normal">RPM</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    RMS: {traceResult.rmsVelocityRpm} RPM (Motor limit: {ratedSpeed})
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">RMS Dynamic Torque</span>
                  <div className={`text-2xl font-mono font-bold mt-1 ${traceResult.rmsTorqueNm <= ratedTorque ? 'text-green-700' : 'text-red-700'}`}>
                    {traceResult.rmsTorqueNm} <span className="text-xs font-normal">Nm</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Motor Continuous Limit: {ratedTorque} Nm
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Accel / Decel Torque</span>
                  <div className={`text-2xl font-mono font-bold mt-1 ${traceResult.peakTorqueNm <= peakTorque ? 'text-green-700' : 'text-red-700'}`}>
                    {traceResult.peakTorqueNm} <span className="text-xs font-normal">Nm</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Motor Peak Limit: {peakTorque} Nm
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Peak Electrical Power</span>
                  <div className="text-2xl font-mono font-bold text-blue-900 mt-1">
                    {traceResult.peakPowerKw} <span className="text-xs font-normal">kW</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Measured at motor terminals
                  </div>
                </div>
              </div>

              {/* Trace Waveform Plot */}
              <div className="bg-white border border-slate-300 rounded p-4">
                <div className="flex justify-between items-center mb-2">
                  <div className="font-bold text-slate-800 text-xs">
                    Oscilloscope Waveforms: Speed (RPM) and Dynamic Torque (Nm)
                  </div>
                  <div className="flex items-center space-x-4 text-[10px]">
                    <span className="flex items-center"><span className="w-3 h-0.5 bg-blue-600 mr-1.5 inline-block"></span> Velocity (RPM)</span>
                    <span className="flex items-center"><span className="w-3 h-0.5 bg-amber-600 mr-1.5 inline-block"></span> Torque (Nm)</span>
                  </div>
                </div>

                {/* SVG Curve */}
                <div className="h-44 w-full bg-slate-50 rounded border border-slate-200 relative overflow-hidden flex items-center justify-center">
                  <svg className="w-full h-full p-2" viewBox="0 0 800 160" preserveAspectRatio="none">
                    <line x1="0" y1="80" x2="800" y2="80" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="3,3" />

                    {/* Speed curve */}
                    <path
                      d={traceResult.points.reduce((acc, pt, i) => {
                        const x = (i / (traceResult.points.length - 1)) * 800;
                        const y = 80 - (pt.velocityRpm / Math.max(traceResult.peakVelocityRpm, 1)) * 70;
                        return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                      }, '')}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="2"
                    />

                    {/* Torque curve */}
                    <path
                      d={traceResult.points.reduce((acc, pt, i) => {
                        const x = (i / (traceResult.points.length - 1)) * 800;
                        const y = 80 - (pt.torqueNm / Math.max(traceResult.peakTorqueNm, 1)) * 70;
                        return i === 0 ? `M ${x} ${y}` : `${acc} L ${x} ${y}`;
                      }, '')}
                      fill="none"
                      stroke="#d97706"
                      strokeWidth="2"
                    />
                  </svg>
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
                  <span>t = 0.0 s</span>
                  <span>t = {(traceResult.durationSec / 2).toFixed(2)} s</span>
                  <span>t = {traceResult.durationSec.toFixed(2)} s</span>
                </div>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-slate-400 border border-dashed border-slate-300 rounded space-y-2">
              <FileSpreadsheet size={32} className="mx-auto text-slate-300" />
              <div className="font-bold text-xs text-slate-600">No Trace Loaded Yet</div>
              <p className="text-[11px] max-w-md mx-auto">
                Upload a CSV export from your oscilloscope (e.g. Siemens S120 Trace, TwinCAT Scope, or Beckhoff Scope View) or click "Load Sample Trace".
              </p>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-3 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
