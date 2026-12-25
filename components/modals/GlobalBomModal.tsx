import React from 'react';
import { Download, Boxes, CheckCircle2, AlertTriangle } from 'lucide-react';
import { TreeNode } from '../../types';
import { exportProjectToCSV, downloadCSV } from '../../utils/exportUtils';
import { calculateAxisDynamics } from '../../utils/physics';
import { ModalShell } from '../ui/ModalShell';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../utils/unitConversion';

interface GlobalBomModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

export const GlobalBomModal: React.FC<GlobalBomModalProps> = ({ isOpen, onClose, data }) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const fmtT = (nm: number) => `${Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(2)} ${torqueUnit}`;
  const axes: TreeNode[] = [];
  const traverse = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === 'axis') axes.push(node);
      if (node.children) traverse(node.children);
    }
  };
  traverse(data);

  const handleExport = () => {
    const csvContent = exportProjectToCSV(data);
    downloadCSV(csvContent, 'Motion_Size_Global_BOM.csv');
  };

  const configuredCount = axes.filter((a) => a.parameters?.motorModel && a.parameters?.driveModel).length;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('bom.globalTitle')}
      subtitle={`${axes.length} ${t('health.totalAxes')} • ${configuredCount} ${t('health.fullySized')}`}
      icon={<Boxes size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-5xl"
      bodyClassName="flex-1 overflow-auto p-4"
      footer={
        <div className="flex justify-between items-center w-full gap-2">
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            {t('health.totalAxes')}: <strong>{axes.length}</strong> | {t('health.fullySized')}:{' '}
            <strong>{configuredCount}</strong>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center px-4 py-1.5 bg-sky-600 text-white rounded font-bold hover:bg-sky-700 shadow-xs text-xs"
            >
              <Download size={14} className="mr-1.5" />
              {t('bom.exportCsv')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      }
    >
      <table className="w-full text-left border-collapse text-xs tabular-nums">
        <thead>
          <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold uppercase text-[9px]">
            <th className="p-2 border border-slate-200 dark:border-slate-700">{t('bom.axisName')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700">{t('bom.mechanism')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700">{t('bom.gearbox')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700">{t('bom.ratio')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700">{t('bom.motorModel')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">{t('bom.ratedTorque')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">{t('bom.peakTorque')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">{t('bom.ratedSpeed')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700">{t('bom.driveModel')}</th>
            <th className="p-2 border border-slate-200 dark:border-slate-700 text-center">{t('bom.status')}</th>
          </tr>
        </thead>
        <tbody>
          {axes.map((axis) => {
            const p = axis.parameters || {};
            const dyn = calculateAxisDynamics(p);
            const gearbox = p.gearboxModel
              ? `${p.gearboxVendor || ''} ${p.gearboxModel}`
              : 'Direct Coupling (1:1)';
            const motor = p.motorModel ? `${p.motorVendor || ''} ${p.motorModel}` : '-';
            const drive = p.driveModel ? `${p.driveVendor || ''} ${p.driveModel}` : '-';
            const isConfigured = !!p.motorModel && !!p.driveModel;

            return (
              <tr
                key={axis.id}
                className="border-b border-slate-200 dark:border-slate-800 hover:bg-sky-50/40 dark:hover:bg-slate-800/40"
              >
                <td className="p-2 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100">
                  {axis.label}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                  {p.mechanismType || 'Ball Screw'} ({p.axisUsage || 'Linear'})
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                  {gearbox}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 font-mono text-center">
                  {dyn.gearboxRatio}:1
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 font-semibold text-sky-900 dark:text-sky-300">
                  {motor}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono">
                  {p.ratedTorque ? fmtT(Number(p.ratedTorque)) : '-'}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono">
                  {p.peakTorque ? fmtT(Number(p.peakTorque)) : '-'}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono">
                  {p.ratedSpeed ? `${p.ratedSpeed} RPM` : '-'}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-300">
                  {drive}
                </td>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-center">
                  {isConfigured ? (
                    <span className="inline-flex items-center text-emerald-700 font-bold text-[10px] bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                      <CheckCircle2 size={11} className="mr-1" /> {t('bom.configured')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-amber-700 font-bold text-[10px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                      <AlertTriangle size={11} className="mr-1" /> {t('bom.incomplete')}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
          {axes.length === 0 && (
            <tr>
              <td colSpan={10} className="p-6 text-center text-slate-400">
                {t('bom.noAxes')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </ModalShell>
  );
};
