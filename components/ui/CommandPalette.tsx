import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, ArrowRight, Box, Wrench } from 'lucide-react';
import { ModalId } from '../../modalRegistry';
import { TreeNode } from '../../types';
import { useI18n } from '../../i18n/I18nContext';

export interface CommandAction {
  id: string;
  label: string;
  category: string;
  keywords?: string;
  onSelect: () => void;
  type: 'modal' | 'axis' | 'action';
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
  onOpenModal: (modal: ModalId) => void;
  onSelectNode: (id: string) => void;
  onOpenWizard: () => void;
  onOpenCamManager: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  data,
  onOpenModal,
  onSelectNode,
  onOpenWizard,
  onOpenCamManager
}) => {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const commands = useMemo<CommandAction[]>(() => {
    const tools: CommandAction[] = [
      { id: 'autoSizer', label: t('cmd.autoSizer'), category: t('cmd.catSizing'), keywords: 'auto size drivetrain motor gearbox drive', type: 'modal', onSelect: () => onOpenModal('autoSizer') },
      { id: 'projectTemplates', label: t('cmd.templates'), category: t('cmd.catProject'), keywords: 'template gantry hoist cnc packaging', type: 'modal', onSelect: () => onOpenModal('projectTemplates') },
      { id: 'systemCheck', label: t('cmd.systemCheck'), category: t('cmd.catAnalysis'), keywords: 'health check error warning', type: 'modal', onSelect: () => onOpenModal('systemCheck') },
      { id: 'catalog', label: t('cmd.catalog'), category: t('cmd.catSizing'), keywords: 'motor drive gearbox compare', type: 'modal', onSelect: () => onOpenModal('catalog') },
      { id: 'scenarioCompare', label: t('cmd.scenarioCompare'), category: t('cmd.catSizing'), keywords: 'what if compare scenario ratio lcc', type: 'modal', onSelect: () => onOpenModal('scenarioCompare') },
      { id: 'wizard', label: t('cmd.wizard'), category: t('cmd.catSizing'), keywords: 'new axis wizard', type: 'action', onSelect: onOpenWizard },
      { id: 'gearboxOptimizer', label: t('cmd.gearboxOptimizer'), category: t('cmd.catSizing'), keywords: 'ratio inertia match', type: 'modal', onSelect: () => onOpenModal('gearboxOptimizer') },
      { id: 'directDrive', label: t('cmd.directDrive'), category: t('cmd.catSizing'), keywords: 'linear torque direct', type: 'modal', onSelect: () => onOpenModal('directDrive') },
      { id: 'sharedDcBus', label: t('cmd.sharedDcBus'), category: t('cmd.catPower'), keywords: 'regen capacitor energy gantt phase', type: 'modal', onSelect: () => onOpenModal('sharedDcBus') },
      { id: 'thermalSim', label: t('cmd.thermalSim'), category: t('cmd.catDynamics'), keywords: 'temperature winding i2t', type: 'modal', onSelect: () => onOpenModal('thermalSim') },
      { id: 'resonance', label: t('cmd.resonance'), category: t('cmd.catDynamics'), keywords: 'bode frequency vibration', type: 'modal', onSelect: () => onOpenModal('resonance') },
      { id: 'fatigue', label: t('cmd.fatigue'), category: t('cmd.catDynamics'), keywords: 'ball screw belt rack', type: 'modal', onSelect: () => onOpenModal('fatigue') },
      { id: 'maxStop', label: t('cmd.maxStop'), category: t('cmd.catSafety'), keywords: 'braking distance stop', type: 'modal', onSelect: () => onOpenModal('maxStop') },
      { id: 'safety', label: t('cmd.safety'), category: t('cmd.catSafety'), keywords: 'safe motion ple', type: 'modal', onSelect: () => onOpenModal('safety') },
      { id: 'singleLine', label: t('cmd.singleLine'), category: t('cmd.catPower'), keywords: 'cable voltage drop pwm', type: 'modal', onSelect: () => onOpenModal('singleLine') },
      { id: 'camTables', label: t('cmd.camTables'), category: t('cmd.catCam'), keywords: 'cam table sectors', type: 'action', onSelect: onOpenCamManager },
      { id: 'optimusCam', label: t('cmd.optimusCam'), category: t('cmd.catCam'), keywords: 'cam linkage fft shaping step iges', type: 'modal', onSelect: () => onOpenModal('optimusCam') },
      { id: 'multiSync', label: t('cmd.multiSync'), category: t('cmd.catCam'), keywords: 'shear knife sync', type: 'modal', onSelect: () => onOpenModal('multiSync') },
      { id: 'scopeTrace', label: t('cmd.scopeTrace'), category: t('cmd.catAnalysis'), keywords: 'csv import scope', type: 'modal', onSelect: () => onOpenModal('scopeTrace') },
      { id: 'plcExport', label: t('cmd.plcExport'), category: t('cmd.catExport'), keywords: 'scl twincat l5x plcopen', type: 'modal', onSelect: () => onOpenModal('plcExport') },
      { id: 'technicalReport', label: t('cmd.technicalReport'), category: t('cmd.catExport'), keywords: 'print pdf html report', type: 'modal', onSelect: () => onOpenModal('technicalReport') },
      { id: 'globalBom', label: t('cmd.globalBom'), category: t('cmd.catExport'), keywords: 'bom csv parts', type: 'modal', onSelect: () => onOpenModal('globalBom') },
      { id: 'projectNotes', label: t('cmd.projectNotes'), category: t('cmd.catProject'), keywords: 'title author notes', type: 'modal', onSelect: () => onOpenModal('projectNotes') },
      { id: 'doc', label: t('cmd.doc'), category: t('cmd.catHelp'), keywords: 'formulas help shortcuts', type: 'modal', onSelect: () => onOpenModal('doc') }
    ];

    const nodes: CommandAction[] = [];
    const walk = (list: TreeNode[]) => {
      for (const n of list) {
        nodes.push({
          id: `node_${n.id}`,
          label: n.label,
          category: n.type === 'group' ? 'Power Group' : 'Axis',
          keywords: `${n.parameters?.motorModel || ''} ${n.parameters?.mechanismType || ''}`,
          type: 'axis',
          onSelect: () => onSelectNode(n.id)
        });
        if (n.children) walk(n.children);
      }
    };
    walk(data);
    return [...nodes, ...tools];
  }, [data, onOpenModal, onSelectNode, onOpenWizard, onOpenCamManager, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 12);
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.keywords && c.keywords.toLowerCase().includes(q))
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!isOpen) return null;

  const runItem = (cmd: CommandAction) => {
    onClose();
    cmd.onSelect();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-16 bg-slate-950/60 backdrop-blur-sm p-4 print:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden text-xs"
      >
        <div className="flex items-center px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-700">
          <Search size={16} className="text-slate-400 mr-2.5 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                runItem(filtered[activeIdx]);
              }
            }}
            placeholder={t('cmd.placeholder')}
            className="flex-1 bg-transparent outline-none text-sm text-slate-800 dark:text-slate-100 placeholder-slate-400"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-slate-400">{t('cmd.empty')} "{query}"</div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onClick={() => runItem(cmd)}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`w-full px-3.5 py-2 flex items-center justify-between text-left transition-colors ${
                  idx === activeIdx
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-100'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  {cmd.type === 'axis' ? (
                    <Box size={14} className="text-blue-600 shrink-0" />
                  ) : (
                    <Wrench size={14} className="text-slate-500 shrink-0" />
                  )}
                  <span className="font-medium truncate">{cmd.label}</span>
                </div>
                <div className="flex items-center space-x-2 shrink-0 ml-2">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                    {cmd.category}
                  </span>
                  {idx === activeIdx && <ArrowRight size={13} className="text-blue-600" />}
                </div>
              </button>
            ))
          )}
        </div>
        <div className="px-3.5 py-1.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span><kbd className="font-mono font-bold">↑↓</kbd> {t('cmd.navigate')}</span>
            <span><kbd className="font-mono font-bold">↵</kbd> {t('cmd.execute')}</span>
          </div>
          <span><kbd className="font-mono font-bold">ESC</kbd> {t('cmd.close')}</span>
        </div>
      </div>
    </div>
  );
};
