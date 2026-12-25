import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Code, Copy, Check, Download, Terminal } from 'lucide-react';
import { TreeNode } from '../../types';
import { generatePlcMotionCode, PlcTargetSystem } from '../../utils/plcExport';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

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
  const { t } = useI18n();
  const [target, setTarget] = useState<PlcTargetSystem>('siemens');
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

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

  const handleCopy = () => {
    navigator.clipboard.writeText(exportResult.code);
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([exportResult.code], { type: exportResult.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportResult.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('plc.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Axis_1'} • Siemens, Beckhoff, Rockwell & PLCopen Code`}
      icon={<Code size={18} />}
      iconBgClass="bg-indigo-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <div>
            Target File:{' '}
            <strong className="font-mono text-slate-800 dark:text-slate-100">
              {exportResult.filename}
            </strong>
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
      {/* Target System Selector Tabs */}
      <div className="bg-slate-100 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 px-5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'siemens', label: 'Siemens TIA Portal (SCL)', badge: 'S7-1500T' },
            { id: 'beckhoff', label: 'Beckhoff TwinCAT 3', badge: 'NC Motion' },
            { id: 'rockwell', label: 'Rockwell Studio 5000 (L5X)', badge: 'ControlLogix' },
            { id: 'plcopen', label: 'Standard PLCopen XML', badge: 'IEC 61131-3' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTarget(tab.id as PlcTargetSystem)}
              className={`px-2.5 py-1 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
                target === tab.id
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[9px] px-1 py-0.5 rounded font-mono ${
                  target === tab.id ? 'bg-sky-700 text-sky-100' : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                }`}
              >
                {tab.badge}
              </span>
            </button>
          ))}
        </div>

        <div className="flex space-x-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center space-x-1 px-3 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-bold shadow-xs"
          >
            {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
            <span>{copied ? 'Copied!' : 'Copy Code'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center space-x-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-white font-bold shadow-xs"
          >
            <Download size={13} />
            <span>Download {exportResult.filename}</span>
          </button>
        </div>
      </div>

      {/* Instructions banner */}
      <div className="bg-sky-50 dark:bg-sky-950/30 px-5 py-2 border-b border-sky-100 dark:border-sky-800 text-[11px] text-sky-900 dark:text-sky-200 flex items-center space-x-2 shrink-0">
        <Terminal size={14} className="text-sky-600 shrink-0" />
        <span>
          <strong>Integration Guide:</strong> {exportResult.instructions}
        </span>
      </div>

      {/* Code Preview Editor */}
      <div className="flex-1 overflow-y-auto p-4 bg-slate-950 font-mono text-xs text-slate-200">
        <pre className="whitespace-pre leading-relaxed select-text font-mono text-[11px]">
          {exportResult.code}
        </pre>
      </div>
    </ModalShell>
  );
};
