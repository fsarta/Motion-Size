import React, { useEffect, useState } from 'react';
import { Save, FileText } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { ModalShell } from '../ui/ModalShell';
import { useI18n } from '../../i18n/I18nContext';

interface ProjectNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProjectNotesModal: React.FC<ProjectNotesModalProps> = ({ isOpen, onClose }) => {
  const { data, updateNode } = useProjectStore();
  const { t } = useI18n();
  const rootNode = data[0];
  const params = rootNode?.parameters || {};

  const [title, setTitle] = useState(params.projectTitle || 'Motion Sizing Project');
  const [author, setAuthor] = useState(params.projectAuthor || '');
  const [company, setCompany] = useState(params.projectCompany || '');
  const [date, setDate] = useState(params.projectDate || new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState(params.projectNotes || '');

  useEffect(() => {
    if (isOpen) {
      const p = data[0]?.parameters || {};
      setTitle(p.projectTitle || 'Motion Sizing Project');
      setAuthor(p.projectAuthor || '');
      setCompany(p.projectCompany || '');
      setDate(p.projectDate || new Date().toISOString().split('T')[0]);
      setNotes(p.projectNotes || '');
    }
  }, [isOpen, data]);

  const handleSave = () => {
    if (rootNode) {
      updateNode(rootNode.id, {
        projectTitle: title,
        projectAuthor: author,
        projectCompany: company,
        projectDate: date,
        projectNotes: notes
      });
    }
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Project Metadata & Engineering Notes"
      icon={<FileText size={18} />}
      iconBgClass="bg-indigo-600 text-white"
      maxWidthClass="max-w-2xl"
      footer={
        <div className="flex justify-end space-x-2 w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-medium rounded-md hover:bg-slate-100"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center px-5 py-1.5 bg-blue-600 text-white font-bold rounded-md shadow hover:bg-blue-700"
          >
            <Save size={14} className="mr-1.5" /> {t('common.save')}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
            Project / Machine Title
          </label>
          <input
            type="text"
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-md p-1.5 focus:border-blue-500 outline-none"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 3-Axis Cartesian Pick & Place"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
            Engineer / Author
          </label>
          <input
            type="text"
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-md p-1.5 focus:border-blue-500 outline-none"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="e.g. Senior Automation Engineer"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
            Client / Company
          </label>
          <input
            type="text"
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-md p-1.5 focus:border-blue-500 outline-none"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="e.g. Packaging Machinery SpA"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
            Date
          </label>
          <input
            type="date"
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-md p-1.5 focus:border-blue-500 outline-none"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
          Engineering Notes & Specifications
        </label>
        <textarea
          rows={8}
          className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-md p-2 focus:border-blue-500 outline-none font-mono text-xs leading-relaxed"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Record design assumptions, mechanical constraints, duty cycle requirements, or safety notes here..."
        />
      </div>
    </ModalShell>
  );
};
