import React, { useState, useMemo } from 'react';
import { X, Code, Copy, Check, Download, Terminal, Layers, FileCode } from 'lucide-react';
import { TreeNode } from '../../types';
import { generatePlcMotionCode, PlcTargetSystem } from '../../utils/plcExport';

interface PlcCodeExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const PlcCodeExportModal: React.FC<PlcCodeExportModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const [target, setTarget] = useState<PlcTargetSystem>('siemens');
  const [copied, setCopied] = useState(false);

  const exportResult = useMemo(() => {
    if (!selectedAxis) {
      return {
        filename: 'Axis_Motion.scl',
        language: 'scl' as const,
        mimeType: 'text/plain',
        code: '// Please select an axis first',
        instructions: ''
      };
    }
    return generatePlcMotionCode(selectedAxis, target);
  }, [selectedAxis, target]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(exportResult.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([exportResult.code], { type: exportResult.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportResult.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-md shadow-2xl border border-gray-400 w-full max-w-4xl max-h-[92vh] flex flex-col font-sans text-xs overflow-hidden">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-indigo-600 rounded text-white shadow">
              <Code size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Direct PLC Motion Code & Configuration Exporter</h2>
              <div className="text-[10px] text-slate-300">
                Axis: {selectedAxis?.label || 'Axis_1'} • Native Siemens, Beckhoff, Rockwell & PLCopen Code
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-slate-800 rounded text-gray-300 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Target System Selector Tabs */}
        <div className="bg-slate-100 border-b border-slate-200 px-5 py-2 flex items-center justify-between">
          <div className="flex space-x-2">
            {[
              { id: 'siemens', label: 'Siemens TIA Portal (SCL)', badge: 'S7-1500 / S7-1500T' },
              { id: 'beckhoff', label: 'Beckhoff TwinCAT 3 (XML + ST)', badge: 'TC3 NC Motion' },
              { id: 'rockwell', label: 'Rockwell Studio 5000 (L5X)', badge: 'ControlLogix / Kinetix' },
              { id: 'plcopen', label: 'Standard PLCopen XML', badge: 'IEC 61131-3 / CoDeSys' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setTarget(tab.id as PlcTargetSystem)}
                className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
                  target === tab.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="flex space-x-2">
            <button
              onClick={handleCopy}
              className="flex items-center space-x-1 px-3 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 text-slate-700 font-bold shadow-sm"
            >
              {copied ? <Check size={13} className="text-green-600" /> : <Copy size={13} />}
              <span>{copied ? 'Copied!' : 'Copy Code'}</span>
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center space-x-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-white font-bold shadow-sm"
            >
              <Download size={13} />
              <span>Download {exportResult.filename}</span>
            </button>
          </div>
        </div>

        {/* Instructions banner */}
        <div className="bg-blue-50 px-5 py-2 border-b border-blue-100 text-[11px] text-blue-900 flex items-center space-x-2">
          <Terminal size={14} className="text-blue-600 shrink-0" />
          <span><strong>Integration Guide:</strong> {exportResult.instructions}</span>
        </div>

        {/* Code Preview Editor */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-950 font-mono text-xs text-slate-200">
          <pre className="whitespace-pre leading-relaxed select-text font-mono text-[11px]">
            {exportResult.code}
          </pre>
        </div>

        {/* Footer */}
        <div className="bg-slate-100 border-t border-slate-300 px-5 py-2.5 flex justify-between items-center text-xs text-slate-500">
          <div>
            Target File: <strong className="font-mono text-slate-800">{exportResult.filename}</strong>
          </div>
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
