import React from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { useI18n } from '../../i18n/I18nContext';

type ModalVariant = 'danger' | 'info';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ModalVariant;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmLabel,
  cancelLabel,
  variant = 'info'
}) => {
  const { t } = useI18n();
  const isDanger = variant === 'danger';

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      icon={isDanger ? <AlertTriangle size={16} /> : <Info size={16} />}
      iconBgClass={isDanger ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'}
      maxWidthClass="max-w-sm"
      bodyClassName="p-5 text-center space-y-3"
      footer={
        <div className="flex justify-end space-x-2 w-full">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-1.5 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 rounded-md font-medium text-slate-700 dark:text-slate-200"
          >
            {cancelLabel || t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded-md font-bold text-white shadow-sm ${
              isDanger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel || t('common.confirm')}
          </button>
        </div>
      }
    >
      <div className="text-slate-700 dark:text-slate-200 text-xs leading-relaxed">
        {message}
      </div>
    </ModalShell>
  );
};
