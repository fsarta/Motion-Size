import React, { useEffect, useState } from 'react';
import { Table, Plus, Trash2 } from 'lucide-react';
import { CamTable } from '../../types';
import { CamEditor } from '../CamEditor';
import { ConfirmationModal } from './ConfirmationModal';
import { ModalShell } from '../ui/ModalShell';
import { useI18n } from '../../i18n/I18nContext';

export const CamTableManagerModal = ({
  isOpen,
  onClose,
  camTables = [],
  onAdd,
  onDelete,
  onUpdateTable
}: {
  isOpen: boolean;
  onClose: () => void;
  camTables?: CamTable[];
  onAdd?: (name: string) => void;
  onDelete?: (id: string) => void;
  onUpdateTable?: (table: CamTable) => void;
}) => {
  const { t } = useI18n();
  const [selectedTableId, setSelectedTableId] = useState<string | null>(() => camTables[0]?.id ?? null);
  const [newName, setNewName] = useState('');
  const [tableToDelete, setTableToDelete] = useState<string | null>(null);

  useEffect(() => {
    if ((!selectedTableId || !camTables.some((c) => c.id === selectedTableId)) && camTables.length > 0) {
      setSelectedTableId(camTables[0].id);
    }
  }, [camTables, selectedTableId]);

  const handleAdd = () => {
    if (newName.trim()) {
      onAdd?.(newName.trim());
      setNewName('');
    }
  };

  const confirmDelete = () => {
    if (tableToDelete) {
      onDelete?.(tableToDelete);
      if (selectedTableId === tableToDelete) {
        setSelectedTableId(null);
      }
      setTableToDelete(null);
    }
  };

  const activeTable = camTables.find((c) => c.id === selectedTableId);
  const tableToDeleteName = camTables.find((c) => c.id === tableToDelete)?.name || 'Table';

  return (
    <>
      <ConfirmationModal
        isOpen={!!tableToDelete}
        title={t('confirm.deleteTitle')}
        message={
          <p>
            Are you sure you want to delete Cam Table <br />
            <span className="font-bold">"{tableToDeleteName}"</span>?
          </p>
        }
        variant="danger"
        confirmLabel={t('tree.delete')}
        onConfirm={confirmDelete}
        onCancel={() => setTableToDelete(null)}
      />

      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title="Electronic Cam Table Manager"
        subtitle={`${camTables.length} Cam Table(s) configured`}
        icon={<Table size={18} />}
        iconBgClass="bg-purple-600 text-white"
        maxWidthClass="max-w-[92vw]"
        heightClass="h-[90vh]"
        bodyClassName="flex-1 flex overflow-hidden p-0"
      >
        {/* Sidebar: Table List */}
        <div className="w-64 bg-slate-50 dark:bg-slate-800/70 border-r border-slate-200 dark:border-slate-700 flex flex-col shrink-0">
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-700 dark:text-slate-200 text-xs uppercase tracking-wider">
            Cam Tables
          </div>

          <div className="flex-1 overflow-y-auto">
            {camTables.map((cam) => (
              <div
                key={cam.id}
                onClick={() => setSelectedTableId(cam.id)}
                className={`flex items-center justify-between px-3 py-2 cursor-pointer border-b border-slate-200/70 dark:border-slate-700/70 transition-colors ${
                  selectedTableId === cam.id
                    ? 'bg-white dark:bg-slate-900 border-l-4 border-l-purple-600 font-bold text-slate-900 dark:text-white'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span className="truncate">{cam.name}</span>
                <button
                  type="button"
                  aria-label={`Delete ${cam.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setTableToDelete(cam.id);
                  }}
                  className="p-1 text-slate-400 hover:text-red-600 rounded"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>

          <div className="p-2 border-t border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
            <div className="flex space-x-1">
              <input
                className="flex-1 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded-md px-2 py-1 outline-none text-xs"
                placeholder="New Table Name..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              />
              <button
                type="button"
                aria-label="Add cam table"
                onClick={handleAdd}
                className="bg-purple-600 text-white px-2.5 rounded-md shadow hover:bg-purple-700"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Main Content: Editor */}
        <div className="flex-1 bg-white dark:bg-slate-900 relative overflow-hidden">
          {activeTable ? (
            <CamEditor camTable={activeTable} onChange={(tbl) => onUpdateTable?.(tbl)} />
          ) : (
            <div className="h-full flex items-center justify-center text-slate-400 flex-col">
              <Table size={48} className="mb-4 opacity-20" />
              <div>Select or Create a Cam Table to edit</div>
            </div>
          )}
        </div>
      </ModalShell>
    </>
  );
};
