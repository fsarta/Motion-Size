import React, { useState } from 'react';
import { LayoutTemplate, ArrowUpDown, Cog, Layers, Scissors, FilePlus2, AlertTriangle } from 'lucide-react';
import { CamTable, TreeNode } from '../../types';
import {
  PROJECT_TEMPLATES,
  ProjectTemplateId,
  buildTemplateProject
} from '../../utils/projectTemplates';
import { useCatalogs } from '../../utils/catalogLoader';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

interface TemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDirty: boolean;
  onLoadTemplate: (data: TreeNode[], camTables: CamTable[], name: string) => void;
}

const TEMPLATE_ICONS: Record<ProjectTemplateId, React.ReactNode> = {
  pick_place_gantry: <Layers size={20} className="text-sky-600 dark:text-sky-400" />,
  packaging_line: <Scissors size={20} className="text-purple-600 dark:text-purple-400" />,
  vertical_hoist: <ArrowUpDown size={20} className="text-amber-600 dark:text-amber-400" />,
  cnc_gantry: <Cog size={20} className="text-emerald-600 dark:text-emerald-400" />,
  blank_starter: <FilePlus2 size={20} className="text-slate-600 dark:text-slate-400" />
};

export const TemplatesModal: React.FC<TemplatesModalProps> = ({
  isOpen,
  onClose,
  isDirty,
  onLoadTemplate
}) => {
  const { t } = useI18n();
  const { catalogs } = useCatalogs();
  const [pendingId, setPendingId] = useState<ProjectTemplateId | null>(null);

  const performLoad = (id: ProjectTemplateId) => {
    const built = buildTemplateProject(id, catalogs);
    onLoadTemplate(built.data, built.camTables, built.name);
    setPendingId(null);
    onClose();
  };

  const handleClickLoad = (id: ProjectTemplateId) => {
    if (isDirty) {
      setPendingId(id);
    } else {
      performLoad(id);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => {
        setPendingId(null);
        onClose();
      }}
      title={t('templates.title')}
      subtitle={t('templates.subtitle')}
      icon={<LayoutTemplate size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex justify-end w-full">
          <button
            type="button"
            onClick={() => {
              setPendingId(null);
              onClose();
            }}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      {pendingId && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{t('templates.confirmReplace')}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingId(null)}
              className="px-3 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-semibold"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => performLoad(pendingId)}
              className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold"
            >
              {t('templates.confirmLoad')}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {PROJECT_TEMPLATES.map((tpl) => (
          <div
            key={tpl.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-4 flex flex-col justify-between hover:border-sky-400 dark:hover:border-sky-600 transition-colors shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    {TEMPLATE_ICONS[tpl.id]}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t(tpl.titleKey)}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {tpl.vendors}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-bold shrink-0">
                  {tpl.axesCount} {tpl.axesCount === 1 ? 'Axis' : 'Axes'}
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 mb-3 leading-relaxed">
                {t(tpl.descKey)}
              </p>

              <div className="flex flex-wrap gap-1.5 mb-3 text-[10px]">
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                  {tpl.busType}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                  {t(tpl.highlightKey)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleClickLoad(tpl.id)}
              className="w-full py-1.5 px-3 rounded bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-xs transition-colors"
            >
              {t('templates.loadBtn')}
            </button>
          </div>
        ))}
      </div>
    </ModalShell>
  );
};
