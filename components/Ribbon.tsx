import React, { useEffect, useRef, useState } from 'react';
import {
  File, FolderOpen, Save, Printer, Activity, StopCircle, HelpCircle,
  Box, PlusSquare, Table, Undo2, Redo2, Wand2, Boxes, Check, Globe,
  SlidersHorizontal, BatteryCharging, Waves, Code, FileSpreadsheet,
  Thermometer, Sparkles, GitBranch, ShieldAlert, Scissors, Lock, Cpu, Cog,
  Search, Sun, Moon, Columns, LayoutTemplate, Zap
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { useI18n } from '../i18n/I18nContext';
import { Language } from '../i18n/translations';
import { useUnitSystem } from '../utils/unitSystem';
import type { ModalId } from '../modalRegistry';
import { findNode } from '../utils/tree';

const RibbonButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  highlight?: boolean;
}> = ({ icon, label, onClick, disabled, highlight }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={disabled ? undefined : onClick}
    className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-md border min-w-[68px] h-14 select-none transition-all shrink-0 ${
      disabled
        ? 'opacity-40 cursor-not-allowed border-transparent text-slate-400'
        : highlight
          ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-sky-900 dark:text-sky-100 shadow-xs'
          : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-200 dark:hover:border-slate-700 text-slate-700 dark:text-slate-200'
    }`}
  >
    <div className="mb-1">{icon}</div>
    <span className="text-[11px] text-center leading-tight font-medium whitespace-nowrap">
      {label}
    </span>
  </button>
);

const Separator = () => <div className="w-px h-10 bg-slate-200 dark:bg-slate-700 mx-1 shrink-0" />;

type RibbonTabId = 'project' | 'sizing' | 'dynamics' | 'cam' | 'export';

interface RibbonProps {
  onAddAxis?: () => void;
  onSave?: () => void;
  onSaveAs?: () => void;
  onOpen?: () => void;
  onNew?: () => void;
  onOpenModal?: (modal: ModalId, options?: { docTab?: 'theory' | 'guidelines' | 'shortcuts' }) => void;
  onLangChange?: (lang: Language) => void;
  onOpenCommandPalette?: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
}

export const Ribbon: React.FC<RibbonProps> = ({
  onAddAxis,
  onSave,
  onSaveAs,
  onOpen,
  onNew,
  onOpenModal,
  onLangChange,
  onOpenCommandPalette,
  theme = 'light',
  onToggleTheme
}) => {
  const { t, lang } = useI18n();
  const { system, toggleSystem } = useUnitSystem();
  const {
    undo,
    redo,
    history,
    setIsWizardOpen,
    setIsCamManagerOpen,
    selectedNodeId,
    setNodeToDelete,
    data
  } = useProjectStore();
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [activeRibbonTab, setActiveRibbonTab] = useState<RibbonTabId>('project');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setActiveMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMenuClick = (menu: string) => {
    setActiveMenu((prev) => (prev === menu ? null : menu));
  };

  const handleAction = (action?: () => void) => {
    setActiveMenu(null);
    action?.();
  };

  const openModal = (
    modal: ModalId,
    options?: { docTab?: 'theory' | 'guidelines' | 'shortcuts' }
  ) => () => onOpenModal?.(modal, options);

  const Dropdown = ({ show, children }: { show: boolean; children: React.ReactNode }) => {
    if (!show) return null;
    return (
      <div
        role="menu"
        className="absolute top-full left-0 mt-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1 min-w-[210px] z-50 text-xs rounded-md"
      >
        {children}
      </div>
    );
  };

  const MenuItem = ({
    label,
    onClick,
    disabled,
    checked
  }: {
    label: string;
    onClick?: () => void;
    disabled?: boolean;
    checked?: boolean;
  }) => (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      className={`w-full text-left px-3.5 py-1.5 flex justify-between items-center ${
        disabled
          ? 'text-slate-400 cursor-not-allowed'
          : 'text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 hover:text-sky-900 dark:hover:text-white'
      }`}
      onClick={(e) => {
        if (!disabled && onClick) {
          e.stopPropagation();
          onClick();
        }
      }}
    >
      <span className="flex items-center">
        {checked && <Check size={12} className="mr-1.5 text-sky-600" />}
        {label}
      </span>
    </button>
  );

  const MenuDivider = () => <div className="h-px bg-slate-200 dark:bg-slate-700 my-1" />;

  const handleDeleteSelected = () => {
    if (!selectedNodeId) return;
    const node = findNode(data, selectedNodeId);
    if (node) setNodeToDelete(node);
  };

  const ribbonTabs: Array<{ id: RibbonTabId; label: string }> = [
    { id: 'project', label: t('ribbon.tab.project') },
    { id: 'sizing', label: t('ribbon.tab.sizing') },
    { id: 'dynamics', label: t('ribbon.tab.dynamics') },
    { id: 'cam', label: t('ribbon.tab.cam') },
    { id: 'export', label: t('ribbon.tab.export') }
  ];

  return (
    <header className="flex flex-col w-full bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 shadow-xs shrink-0 print:hidden">
      {/* Top Menu Bar + Pinned Utility Controls */}
      <div
        className="relative flex items-center justify-between px-2.5 py-1 bg-slate-900 text-slate-200 text-xs select-none"
        ref={menuRef}
      >
        <div className="flex items-center space-x-1">
          <div className="flex items-center space-x-1.5 pr-3 mr-1 border-r border-slate-700">
            <div className="w-5 h-5 rounded bg-sky-600 flex items-center justify-center text-white font-black text-[10px]">
              M
            </div>
            <span className="font-bold tracking-tight text-white hidden sm:inline">Motion-Size</span>
          </div>

          {/* FILE */}
          <div className="relative">
            <button
              type="button"
              className={`px-2 py-1 rounded transition-colors ${activeMenu === 'File' ? 'bg-slate-700 text-white font-semibold' : 'hover:bg-slate-800'}`}
              onClick={() => handleMenuClick('File')}
            >
              {t('menu.file')}
            </button>
            <Dropdown show={activeMenu === 'File'}>
              <MenuItem label={t('menu.file.new')} onClick={() => handleAction(onNew)} />
              <MenuItem label={t('menu.file.templates')} onClick={() => handleAction(openModal('projectTemplates'))} />
              <MenuItem label={t('menu.file.open')} onClick={() => handleAction(onOpen)} />
              <MenuDivider />
              <MenuItem label={`${t('menu.file.save')} (Ctrl+S)`} onClick={() => handleAction(onSave)} />
              <MenuItem label={t('menu.file.saveAs')} onClick={() => handleAction(onSaveAs || onSave)} />
              <MenuDivider />
              <MenuItem label={t('menu.file.printReport')} onClick={() => handleAction(openModal('technicalReport'))} />
              <MenuItem label={t('menu.file.exportBom')} onClick={() => handleAction(openModal('globalBom'))} />
              <MenuDivider />
              <MenuItem label={t('menu.file.notes')} onClick={() => handleAction(openModal('projectNotes'))} />
            </Dropdown>
          </div>

          {/* EDIT */}
          <div className="relative">
            <button
              type="button"
              className={`px-2 py-1 rounded transition-colors ${activeMenu === 'Edit' ? 'bg-slate-700 text-white font-semibold' : 'hover:bg-slate-800'}`}
              onClick={() => handleMenuClick('Edit')}
            >
              {t('menu.edit')}
            </button>
            <Dropdown show={activeMenu === 'Edit'}>
              <MenuItem label={`${t('menu.edit.undo')} (Ctrl+Z)`} disabled={!canUndo} onClick={() => handleAction(undo)} />
              <MenuItem label={`${t('menu.edit.redo')} (Ctrl+Y)`} disabled={!canRedo} onClick={() => handleAction(redo)} />
              <MenuDivider />
              <MenuItem label={t('menu.edit.delete')} disabled={!selectedNodeId} onClick={() => handleAction(handleDeleteSelected)} />
            </Dropdown>
          </div>

          {/* AXIS */}
          <div className="relative">
            <button
              type="button"
              className={`px-2 py-1 rounded transition-colors ${activeMenu === 'Axis' ? 'bg-slate-700 text-white font-semibold' : 'hover:bg-slate-800'}`}
              onClick={() => handleMenuClick('Axis')}
            >
              {t('menu.axis')}
            </button>
            <Dropdown show={activeMenu === 'Axis'}>
              <MenuItem label={t('menu.axis.add')} onClick={() => handleAction(onAddAxis)} />
              <MenuItem label={t('menu.axis.wizard')} onClick={() => handleAction(() => setIsWizardOpen(true))} />
              <MenuDivider />
              <MenuItem label={t('menu.axis.maxStop')} onClick={() => handleAction(openModal('maxStop'))} />
            </Dropdown>
          </div>

          {/* TOOLS */}
          <div className="relative">
            <button
              type="button"
              className={`px-2 py-1 rounded transition-colors ${activeMenu === 'Tools' ? 'bg-slate-700 text-white font-semibold' : 'hover:bg-slate-800'}`}
              onClick={() => handleMenuClick('Tools')}
            >
              {t('menu.tools')}
            </button>
            <Dropdown show={activeMenu === 'Tools'}>
              <MenuItem label={t('menu.tools.systemCheck')} onClick={() => handleAction(openModal('systemCheck'))} />
              <MenuItem label={t('menu.tools.camTables')} onClick={() => handleAction(() => setIsCamManagerOpen(true))} />
              <MenuItem label={t('menu.axis.wizard')} onClick={() => handleAction(() => setIsWizardOpen(true))} />
              <MenuItem label={t('menu.axis.maxStop')} onClick={() => handleAction(openModal('maxStop'))} />
              <MenuDivider />
              <MenuItem label={t('menu.tools.sharedDc')} onClick={() => handleAction(openModal('sharedDcBus'))} />
              <MenuItem label={t('menu.tools.resonance')} onClick={() => handleAction(openModal('resonance'))} />
              <MenuItem label={t('menu.tools.plcExport')} onClick={() => handleAction(openModal('plcExport'))} />
              <MenuItem label={t('menu.tools.scopeTrace')} onClick={() => handleAction(openModal('scopeTrace'))} />
              <MenuItem label={t('menu.tools.thermal')} onClick={() => handleAction(openModal('thermalSim'))} />
              <MenuItem label={t('menu.tools.gearboxOptimizer')} onClick={() => handleAction(openModal('gearboxOptimizer'))} />
              <MenuItem label={t('menu.tools.autoSizer')} onClick={() => handleAction(openModal('autoSizer'))} />
              <MenuItem label={t('menu.tools.singleLine')} onClick={() => handleAction(openModal('singleLine'))} />
              <MenuDivider />
              <MenuItem label={t('menu.tools.optimusCam')} onClick={() => handleAction(openModal('optimusCam'))} />
              <MenuItem label={t('menu.tools.fatigue')} onClick={() => handleAction(openModal('fatigue'))} />
              <MenuItem label={t('menu.tools.directDrive')} onClick={() => handleAction(openModal('directDrive'))} />
              <MenuItem label={t('menu.tools.scenarioCompare')} onClick={() => handleAction(openModal('scenarioCompare'))} />
              <MenuItem label={t('menu.tools.multiSync')} onClick={() => handleAction(openModal('multiSync'))} />
              <MenuItem label={t('menu.tools.safety')} onClick={() => handleAction(openModal('safety'))} />
              <MenuDivider />
              <MenuItem label={t('menu.file.notes')} onClick={() => handleAction(openModal('projectNotes'))} />
              <MenuItem label={t('menu.tools.bom')} onClick={() => handleAction(openModal('globalBom'))} />
            </Dropdown>
          </div>

          {/* VIEW */}
          <div className="relative">
            <button
              type="button"
              className={`px-2 py-1 rounded transition-colors ${activeMenu === 'View' ? 'bg-slate-700 text-white font-semibold' : 'hover:bg-slate-800'}`}
              onClick={() => handleMenuClick('View')}
            >
              {t('menu.view')}
            </button>
            <Dropdown show={activeMenu === 'View'}>
              <div className="px-3.5 py-1 text-[10px] font-bold text-slate-400 uppercase">{t('menu.view.languages')}</div>
              <MenuItem label={t('menu.view.english')} checked={lang === 'en'} onClick={() => handleAction(() => onLangChange?.('en'))} />
              <MenuItem label={t('menu.view.italian')} checked={lang === 'it'} onClick={() => handleAction(() => onLangChange?.('it'))} />
              <MenuDivider />
              <MenuItem label={t('menu.view.theme')} onClick={() => handleAction(onToggleTheme)} />
              <MenuItem label={t('menu.view.report')} onClick={() => handleAction(openModal('technicalReport'))} />
            </Dropdown>
          </div>

          {/* HELP */}
          <div className="relative">
            <button
              type="button"
              className={`px-2 py-1 rounded transition-colors ${activeMenu === 'Help' ? 'bg-slate-700 text-white font-semibold' : 'hover:bg-slate-800'}`}
              onClick={() => handleMenuClick('Help')}
            >
              {t('menu.help')}
            </button>
            <Dropdown show={activeMenu === 'Help'}>
              <MenuItem label={t('menu.help.docs')} onClick={() => handleAction(openModal('doc', { docTab: 'theory' }))} />
              <MenuItem label={t('menu.help.shortcuts')} onClick={() => handleAction(openModal('doc', { docTab: 'shortcuts' }))} />
              <MenuDivider />
              <MenuItem label={t('menu.help.about')} onClick={() => handleAction(openModal('about'))} />
            </Dropdown>
          </div>
        </div>

        {/* Pinned Right Quick Actions */}
        <div className="flex items-center space-x-1.5">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="flex items-center space-x-1.5 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded text-[11px] text-slate-300"
              title={t('ribbon.search')}
            >
              <Search size={12} className="text-sky-400" />
              <span className="hidden md:inline">{t('ribbon.search')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title={`${t('ribbon.undo')} (${history.past.length})`}
            aria-label={t('ribbon.undo')}
            className="flex items-center space-x-0.5 p-1.5 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-300"
          >
            <Undo2 size={14} />
            {history.past.length > 0 && (
              <span className="text-[9px] font-mono text-slate-400">{history.past.length}</span>
            )}
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title={`${t('ribbon.redo')} (${history.future.length})`}
            aria-label={t('ribbon.redo')}
            className="flex items-center space-x-0.5 p-1.5 rounded hover:bg-slate-800 disabled:opacity-30 text-slate-300"
          >
            <Redo2 size={14} />
            {history.future.length > 0 && (
              <span className="text-[9px] font-mono text-slate-400">{history.future.length}</span>
            )}
          </button>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={t('menu.view.theme')}
              aria-label={t('menu.view.theme')}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-300"
            >
              {theme === 'dark' ? <Sun size={14} className="text-amber-400" /> : <Moon size={14} className="text-sky-300" />}
            </button>
          )}

          <button
            type="button"
            onClick={toggleSystem}
            aria-label="Switch Unit System (SI / US)"
            title={system === 'imperial' ? 'Unit System: Imperial (US) — Click for Metric (SI)' : 'Unit System: Metric (SI) — Click for Imperial (US)'}
            className={`text-[11px] px-2 py-1 border rounded font-bold transition-colors ${
              system === 'imperial'
                ? 'bg-amber-900/50 border-amber-600/60 text-amber-200 hover:bg-amber-800/60'
                : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {system === 'imperial' ? 'US' : 'SI'}
          </button>

          <button
            type="button"
            onClick={() => onLangChange?.(lang === 'en' ? 'it' : 'en')}
            aria-label={t('ribbon.switchLang')}
            className="flex items-center space-x-1 text-[11px] px-2 py-1 bg-slate-800 border border-slate-700 rounded hover:bg-slate-700 text-slate-100 font-bold"
            title={t('ribbon.switchLang')}
          >
            <Globe size={12} className="text-sky-400" />
            <span>{lang.toUpperCase()}</span>
          </button>

          <button
            type="button"
            onClick={openModal('doc', { docTab: 'theory' })}
            className="flex items-center space-x-1 text-[11px] px-2 py-1 bg-sky-600/20 border border-sky-500/40 rounded hover:bg-sky-600/30 text-sky-200 font-medium"
          >
            <HelpCircle size={13} className="text-sky-400" />
            <span className="hidden sm:inline">{t('ribbon.help')}</span>
          </button>
        </div>
      </div>

      {/* Ribbon Tab Strip */}
      <div className="flex items-center justify-between px-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs select-none">
        <div role="tablist" className="flex items-center space-x-1 pt-1">
          {ribbonTabs.map((tab) => {
            const active = activeRibbonTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveRibbonTab(tab.id)}
                className={`px-3 py-1.5 rounded-t-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 border-t-2 border-t-sky-600 border-x border-slate-200 dark:border-slate-700 -mb-px'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Always-accessible high-frequency pills */}
        <div className="flex items-center space-x-2 py-1">
          <button
            type="button"
            onClick={openModal('systemCheck')}
            className="flex items-center space-x-1 px-2.5 py-1 rounded-md bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 hover:bg-sky-100 text-[11px] font-bold"
          >
            <Activity size={13} className="text-sky-600 dark:text-sky-400" />
            <span>{t('ribbon.systemCheck')}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsWizardOpen(true)}
            className="flex items-center space-x-1 px-2.5 py-1 rounded-md bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200 hover:bg-purple-100 text-[11px] font-bold"
          >
            <Wand2 size={13} className="text-purple-600 dark:text-purple-400" />
            <span>{t('ribbon.wizard')}</span>
          </button>
        </div>
      </div>

      {/* Tab Content Toolbar (Clean, zero horizontal clipping) */}
      <div className="flex items-center px-2.5 py-1.5 bg-white dark:bg-slate-900 overflow-x-auto gap-1">
        {activeRibbonTab === 'project' && (
          <>
            <RibbonButton icon={<File size={18} className="text-blue-600" />} label={t('ribbon.new')} onClick={onNew} />
            <RibbonButton icon={<LayoutTemplate size={18} className="text-sky-600" />} label={t('ribbon.templates')} onClick={openModal('projectTemplates')} />
            <RibbonButton icon={<FolderOpen size={18} className="text-amber-600" />} label={t('ribbon.open')} onClick={onOpen} />
            <RibbonButton icon={<Save size={18} className="text-emerald-600" />} label={t('ribbon.save')} onClick={onSave} />
            <Separator />
            <RibbonButton icon={<PlusSquare size={18} className="text-emerald-600" />} label={t('ribbon.addAxis')} onClick={onAddAxis} />
            <RibbonButton icon={<Wand2 size={18} className="text-purple-600" />} label={t('ribbon.wizard')} onClick={() => setIsWizardOpen(true)} highlight />
            <Separator />
            <RibbonButton icon={<Box size={18} className="text-indigo-600" />} label={t('ribbon.notes')} onClick={openModal('projectNotes')} />
            <RibbonButton icon={<Boxes size={18} className="text-teal-600" />} label={t('ribbon.bom')} onClick={openModal('globalBom')} />
            <RibbonButton icon={<Printer size={18} className="text-slate-700 dark:text-slate-300" />} label={t('ribbon.report')} onClick={openModal('technicalReport')} />
          </>
        )}

        {activeRibbonTab === 'sizing' && (
          <>
            <RibbonButton icon={<SlidersHorizontal size={18} className="text-sky-600" />} label={t('ribbon.catalog')} onClick={openModal('catalog')} />
            <RibbonButton icon={<Zap size={18} className="text-indigo-600" />} label={t('ribbon.autoSizer')} onClick={openModal('autoSizer')} highlight />
            <RibbonButton icon={<Sparkles size={18} className="text-purple-600" />} label={t('ribbon.iOpt')} onClick={openModal('gearboxOptimizer')} />
            <RibbonButton icon={<Cpu size={18} className="text-blue-600" />} label={t('ribbon.directDrive')} onClick={openModal('directDrive')} />
            <RibbonButton icon={<Columns size={18} className="text-indigo-600" />} label={t('ribbon.scenarioCompare')} onClick={openModal('scenarioCompare')} />
            <Separator />
            <RibbonButton icon={<BatteryCharging size={18} className="text-emerald-600" />} label={t('ribbon.sharedDc')} onClick={openModal('sharedDcBus')} />
            <RibbonButton icon={<GitBranch size={18} className="text-cyan-600" />} label={t('ribbon.singleLine')} onClick={openModal('singleLine')} />
          </>
        )}

        {activeRibbonTab === 'dynamics' && (
          <>
            <RibbonButton icon={<Thermometer size={18} className="text-orange-600" />} label={t('ribbon.thermal')} onClick={openModal('thermalSim')} />
            <RibbonButton icon={<Waves size={18} className="text-blue-600" />} label={t('ribbon.resonance')} onClick={openModal('resonance')} />
            <RibbonButton icon={<ShieldAlert size={18} className="text-amber-600" />} label={t('ribbon.fatigue')} onClick={openModal('fatigue')} />
            <Separator />
            <RibbonButton icon={<StopCircle size={18} className="text-red-600" />} label={t('ribbon.maxStop')} onClick={openModal('maxStop')} />
            <RibbonButton icon={<Lock size={18} className="text-red-600" />} label={t('ribbon.safeMotion')} onClick={openModal('safety')} />
          </>
        )}

        {activeRibbonTab === 'cam' && (
          <>
            <RibbonButton icon={<Table size={18} className="text-purple-600" />} label={t('ribbon.camTables')} onClick={() => setIsCamManagerOpen(true)} />
            <RibbonButton icon={<Cog size={18} className="text-indigo-600" />} label={t('ribbon.optimusCam')} onClick={openModal('optimusCam')} highlight />
            <RibbonButton icon={<Scissors size={18} className="text-purple-600" />} label={t('ribbon.multiSync')} onClick={openModal('multiSync')} />
          </>
        )}

        {activeRibbonTab === 'export' && (
          <>
            <RibbonButton icon={<Activity size={18} className="text-blue-600" />} label={t('ribbon.systemCheck')} onClick={openModal('systemCheck')} highlight />
            <RibbonButton icon={<FileSpreadsheet size={18} className="text-sky-600" />} label={t('ribbon.scopeTrace')} onClick={openModal('scopeTrace')} />
            <Separator />
            <RibbonButton icon={<Code size={18} className="text-indigo-600" />} label={t('ribbon.plcExport')} onClick={openModal('plcExport')} />
            <RibbonButton icon={<Boxes size={18} className="text-teal-600" />} label={t('ribbon.bom')} onClick={openModal('globalBom')} />
            <RibbonButton icon={<Printer size={18} className="text-slate-700 dark:text-slate-300" />} label={t('ribbon.report')} onClick={openModal('technicalReport')} />
          </>
        )}
      </div>
    </header>
  );
};
