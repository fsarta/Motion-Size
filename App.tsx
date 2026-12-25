import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Ribbon } from './components/Ribbon';
import { TreeView } from './components/TreeView';
import { WorkArea } from './components/MainView';
import { HelpCircle, History, Wand2 } from 'lucide-react';
import { ConfirmationModal } from './components/modals/ConfirmationModal';
import { CamTableManagerModal } from './components/modals/CamTableManagerModal';
import { WizardPanel } from './components/WizardPanel';
import { ModalShell } from './components/ui/ModalShell';
import { ToastProvider, useToast } from './components/ui/Toast';
import { CommandPalette } from './components/ui/CommandPalette';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { MotorSpec, DriveSpec, GearboxSpec, TreeNode, CamTable } from './types';
import type { GearboxOptimizationOption } from './utils/physics';
import type { AutoSizerCandidate } from './utils/drivetrainAutoSizer';
import { ModalId, MODAL_COMPONENTS, ComponentDatasheetModal, type AnyModalProps } from './modalRegistry';

import { useProjectStore } from './store/useProjectStore';
import { downloadProjectFile, openProjectFile, loadAutoSave, hasAutoSave, clearAutoSave, ProjectData } from './utils/projectIO';
import { findNode } from './utils/tree';
import { loadCatalogApi } from './utils/catalogLoader';
import { initialData } from './initialData';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { UnitSystemProvider, useUnitSystem } from './utils/unitSystem';

type ThemeMode = 'light' | 'dark';
type DocTab = 'theory' | 'guidelines' | 'shortcuts';

const ModalFallback = () => {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm print:hidden">
      <div className="flex items-center space-x-3 bg-white dark:bg-slate-900 px-6 py-4 rounded-lg shadow-2xl border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200">
        <div className="w-5 h-5 border-2 border-sky-600 border-t-transparent rounded-full animate-spin" />
        <span>{t('common.loading')}</span>
      </div>
    </div>
  );
};

/* Startup prompt: a previous autosaved session can be restored or discarded. */
const RestorePrompt: React.FC<{
  onRestore: () => void;
  onDiscard: () => void;
}> = ({ onRestore, onDiscard }) => {
  const { t } = useI18n();
  return (
    <ModalShell
      isOpen={true}
      onClose={onDiscard}
      title={t('restore.title')}
      icon={<History size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-md"
      footer={
        <div className="flex justify-end space-x-2 w-full">
          <button
            type="button"
            onClick={onDiscard}
            className="px-4 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
          >
            {t('restore.discard')}
          </button>
          <button
            type="button"
            onClick={onRestore}
            className="px-4 py-1.5 text-xs font-bold rounded bg-sky-600 hover:bg-sky-700 text-white shadow-xs"
          >
            {t('restore.restore')}
          </button>
        </div>
      }
    >
      <div className="text-sm text-slate-700 dark:text-slate-200 space-y-1.5">
        <p>{t('restore.found')}</p>
        <p className="font-medium text-slate-900 dark:text-white">{t('restore.question')}</p>
      </div>
    </ModalShell>
  );
};

const Footer: React.FC<{ isDirty?: boolean }> = ({ isDirty = false }) => {
  const { lang, t } = useI18n();
  const { system, toggleSystem } = useUnitSystem();
  return (
    <footer className="h-6 bg-slate-100 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 flex items-center px-2.5 text-xs text-slate-600 dark:text-slate-400 justify-between shrink-0 print:hidden">
      <div className="flex items-center space-x-4 min-w-0">
        <div className="flex items-center truncate">
          <HelpCircle size={12} className="mr-1.5 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className="truncate">{t('footer.helpHint')}</span>
        </div>
        <div className="hidden md:flex border-l border-slate-300 dark:border-slate-700 pl-4 h-3 items-center truncate">
          <span className="truncate">{t('footer.compliance')}</span>
        </div>
      </div>
      <div className="flex items-center space-x-3 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        {isDirty && (
          <span
            data-testid="unsaved-indicator"
            className="inline-flex items-center px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px]"
          >
            • {t('common.unsaved')}
          </span>
        )}
        <button
          type="button"
          onClick={toggleSystem}
          aria-label="Toggle Unit System"
          className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
        >
          Units: <strong className="text-slate-700 dark:text-slate-200">{system === 'imperial' ? 'US (Imperial)' : 'SI (Metric)'}</strong>
        </button>
        <span>
          {t('footer.language')}: <strong className="text-slate-700 dark:text-slate-200">{lang.toUpperCase()}</strong>
        </span>
        <span>Motion-Size v2.5.0 Professional</span>
      </div>
    </footer>
  );
};

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
};

const AppContent = () => {
  const [openModal, setOpenModal] = useState<ModalId | null>(null);
  const [docTab, setDocTab] = useState<DocTab>('theory');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [newProjectConfirmOpen, setNewProjectConfirmOpen] = useState(false);
  const [saveAsOpen, setSaveAsOpen] = useState(false);
  const [saveAsName, setSaveAsName] = useState('MotionSize Project');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('motionsize-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      /* ignore storage errors */
    }
    return 'light';
  });
  const [datasheetModal, setDatasheetModal] = useState<{
    isOpen: boolean;
    type: 'motor' | 'drive' | 'gearbox';
    item: MotorSpec | DriveSpec | GearboxSpec | null;
  }>({
    isOpen: false,
    type: 'motor',
    item: null
  });
  const [pendingAutoSave, setPendingAutoSave] = useState<ProjectData | null>(() => (hasAutoSave() ? loadAutoSave() : null));

  const toast = useToast();
  const { setLang, t } = useI18n();

  const {
    data,
    selectedNodeId,
    clipboard,
    nodeToDelete,
    isCamManagerOpen,
    isWizardOpen,
    camTables,
    addCamTable,
    deleteCamTable,
    updateCamTable,
    setNodeToDelete,
    setIsCamManagerOpen,
    setIsWizardOpen,
    toggleNode,
    addAxis,
    addGroup,
    updateNode,
    deleteNode,
    pasteNode,
    moveNode,
    setClipboard,
    setSelectedNodeId,
    loadProject,
    markSaved,
    isDirty,
    undo,
    redo
  } = useProjectStore();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('motionsize-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleOpenModal = useCallback((modal: ModalId, options?: { docTab?: DocTab }) => {
    if (modal === 'doc') {
      setDocTab(options?.docTab ?? 'theory');
    }
    setOpenModal(modal);
  }, []);

  const handleSave = useCallback(() => {
    downloadProjectFile(data, camTables, 'MotionSize Project');
    markSaved();
    toast.success(t('toast.projectSaved'));
  }, [data, camTables, markSaved, toast, t]);

  const handleSaveAsSubmit = () => {
    const clean = saveAsName.trim() || 'MotionSize Project';
    downloadProjectFile(data, camTables, clean);
    markSaved();
    setSaveAsOpen(false);
    toast.success(t('toast.projectSaved'));
  };

  // Global Keyboard Shortcuts (F1 for Docs, Ctrl+K for Command Palette, Ctrl+Z/Y outside inputs, Ctrl+S for Save)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        handleOpenModal('doc', { docTab: 'theory' });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }
      if (isEditableElement(e.target)) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, handleSave, handleOpenModal]);

  const handleOpen = async () => {
    try {
      const project = await openProjectFile();
      loadProject(project.data, project.camTables);
      toast.success(t('toast.projectLoaded'));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to open project file';
      if (msg !== 'File selection cancelled') {
        toast.error(msg);
      }
    }
  };

  const handleNew = () => {
    setNewProjectConfirmOpen(true);
  };

  const handleConfirmNewProject = () => {
    loadProject(initialData, []);
    setNewProjectConfirmOpen(false);
    toast.info(t('toast.newProjectCreated'));
  };

  const handleCopy = (id: string) => {
    const node = findNode(data, id);
    if (node) setClipboard({ node: JSON.parse(JSON.stringify(node)), isCut: false });
  };

  const handleCut = (id: string) => {
    const node = findNode(data, id);
    if (node) setClipboard({ node: JSON.parse(JSON.stringify(node)), isCut: true });
  };

  const requireSelectedAxisId = (): string | null => {
    const node = findNode(data, selectedNodeId);
    if (node?.type === 'axis') return node.id;
    toast.warning(t('toast.selectAxisFirst'));
    return null;
  };

  const resolveFirstAvailableAxisId = (): string | null => {
    const node = findNode(data, selectedNodeId);
    if (node?.type === 'axis') return node.id;
    if (node?.children?.length) {
      const childAxis = node.children.find((c) => c.type === 'axis');
      if (childAxis) return childAxis.id;
    }
    const fallbackAxis = data[0]?.children?.find((c) => c.type === 'axis');
    return fallbackAxis?.id ?? null;
  };

  const handleExplorerSelectMotor = (motor: MotorSpec) => {
    const targetId = requireSelectedAxisId();
    if (!targetId) return;
    updateNode(targetId, {
      motorVendor: motor.vendor,
      motorModel: motor.model,
      ratedSpeed: motor.ratedSpeed,
      ratedTorque: motor.ratedTorque,
      ratedPower: motor.ratedPower,
      ratedCurrent: motor.ratedCurrent,
      motorEfficiency: motor.efficiency,
      powerFactor: motor.powerFactor,
      motorInertia: motor.inertia,
      peakTorque: motor.peakTorque,
      peakSpeed: motor.peakSpeed,
      stallTorque: motor.stallTorque,
      stallCurrent: motor.stallCurrent,
      peakCurrent: motor.peakCurrent,
      torqueConstant: motor.torqueConstant,
      voltageConstant: motor.voltageConstant,
      windingResistance: motor.windingResistance,
      windingInductance: motor.windingInductance,
      electricalTimeConstant: motor.electricalTimeConstant,
      mechanicalTimeConstant: motor.mechanicalTimeConstant,
      thermalTimeConstant: motor.thermalTimeConstant,
      polePairs: motor.polePairs,
      insulationClass: motor.insulationClass,
      coolingType: motor.coolingType,
      motorMass: motor.motorMass,
      flangeSize: motor.flangeSize,
      shaftDiameter: motor.shaftDiameter,
      shaftLength: motor.shaftLength,
      keyway: motor.keyway,
      maxRadialForce: motor.maxRadialForce,
      maxAxialForce: motor.maxAxialForce,
      protectionClass: motor.protectionClass,
      hasBrakeOption: motor.hasBrakeOption,
      brakeTorque: motor.brakeTorque,
      brakeInertia: motor.brakeInertia,
      allowableInertiaRatio: motor.allowableInertiaRatio
    });
    toast.success(`${motor.vendor} ${motor.model} assigned`);
  };

  const handleExplorerSelectDrive = (drive: DriveSpec) => {
    const targetId = requireSelectedAxisId();
    if (!targetId) return;
    updateNode(targetId, {
      driveVendor: drive.vendor,
      driveModel: drive.model,
      driveSupplyVoltage: drive.supplyVoltage,
      driveMaxCurrent: drive.maxCurrent,
      pwmFrequency: drive.pwmFrequency,
      driveNominalBusVoltage: drive.nominalBusVoltage,
      driveInternalBusCapacitance: drive.internalBusCapacitance,
      driveRatedCurrent: drive.ratedOutputCurrent,
      driveDimensions: drive.dimensions,
      driveWeight: drive.weight
    });
    toast.success(`${drive.vendor} ${drive.model} assigned`);
  };

  const handleExplorerSelectGearbox = (gearbox: GearboxSpec) => {
    const targetId = requireSelectedAxisId();
    if (!targetId) return;
    updateNode(targetId, {
      gearboxVendor: gearbox.vendor,
      gearboxModel: gearbox.model,
      gearboxRatio: gearbox.ratio,
      gearboxEfficiency: gearbox.efficiency,
      gearboxInertia: gearbox.inertia,
      gearboxBacklash: gearbox.backlash,
      gearboxMaxInputSpeed: gearbox.maxInputSpeed,
      gearboxMass: gearbox.mass,
      gearboxNominalTorque: gearbox.nominalTorque,
      gearboxMaxTorque: gearbox.maxAccelerationTorque,
      gearboxMaxRadialForce: gearbox.maxRadialForce,
      gearboxMaxAxialForce: gearbox.maxAxialForce,
      gearboxTorsionalRigidity: gearbox.torsionalRigidity,
      gearboxOutputShaftDiameter: gearbox.outputShaftDiameter
    });
    toast.success(`${gearbox.vendor} ${gearbox.model} assigned`);
  };

  const handleApplyOptimizedGearbox = (opt: GearboxOptimizationOption) => {
    const targetId = resolveFirstAvailableAxisId();
    if (!targetId) {
      toast.warning(t('toast.selectAxisFirst'));
      return;
    }
    updateNode(targetId, {
      gearboxVendor: opt.vendor,
      gearboxModel: opt.model,
      gearboxRatio: opt.ratio,
      gearboxEfficiency: opt.efficiencyPercent
    });
    loadCatalogApi()
      .then((api) => {
        const match = api.getFullGearboxCatalog().find(
          (g) => g.vendor === opt.vendor && g.model === opt.model
        );
        if (match) {
          updateNode(targetId, {
            gearboxVendor: match.vendor,
            gearboxModel: match.model,
            gearboxRatio: match.ratio,
            gearboxEfficiency: match.efficiency,
            gearboxInertia: match.inertia,
            gearboxBacklash: match.backlash,
            gearboxMaxInputSpeed: match.maxInputSpeed,
            gearboxMass: match.mass,
            gearboxNominalTorque: match.nominalTorque,
            gearboxMaxTorque: match.maxAccelerationTorque,
            gearboxMaxRadialForce: match.maxRadialForce,
            gearboxMaxAxialForce: match.maxAxialForce,
            gearboxTorsionalRigidity: match.torsionalRigidity,
            gearboxOutputShaftDiameter: match.outputShaftDiameter
          });
        }
      })
      .catch(() => {
        /* Fallback basic fields already applied */
      });
    toast.success(`Gearbox ${opt.vendor} ${opt.model} (i=${opt.ratio}:1) applied`);
  };

  /** Props injected into each registered modal when it is open. */
  const modalProps = useMemo(() => {
    const selectedNode = selectedNodeId ? findNode(data, selectedNodeId) : undefined;
    const selectedAxis =
      selectedNode?.type === 'axis'
        ? selectedNode
        : selectedNode?.children?.find((c) => c.type === 'axis') ||
          data[0]?.children?.find((c) => c.type === 'axis') ||
          data[0];
    const common = { isOpen: true, onClose: () => setOpenModal(null) };
    const axisProps = { ...common, selectedAxis };

    const byId: Partial<Record<ModalId, AnyModalProps>> = {
      globalBom: { ...common, data },
      systemCheck: { ...common, data, onSelectAxis: (id: string) => setSelectedNodeId(id) },
      maxStop: { ...common, data },
      projectNotes: common,
      technicalReport: { ...common, data, camTables },
      doc: { ...common, initialTab: docTab },
      about: common,
      catalog: {
        ...common,
        activeAxisName: selectedNode?.type === 'axis' ? selectedNode.label : 'No Axis Selected',
        onSelectMotor: handleExplorerSelectMotor,
        onSelectDrive: handleExplorerSelectDrive,
        onSelectGearbox: handleExplorerSelectGearbox,
        onOpenDatasheet: (type: 'motor' | 'drive' | 'gearbox', item: MotorSpec | DriveSpec | GearboxSpec) =>
          setDatasheetModal({ isOpen: true, type, item })
      },
      sharedDcBus: { ...common, data },
      resonance: axisProps,
      plcExport: axisProps,
      scopeTrace: axisProps,
      thermalSim: axisProps,
      gearboxOptimizer: { ...axisProps, onApplyGearbox: handleApplyOptimizedGearbox },
      singleLine: axisProps,
      fatigue: axisProps,
      directDrive: axisProps,
      multiSync: { ...common, data },
      safety: axisProps,
      optimusCam: { ...common, data },
      scenarioCompare: {
        ...axisProps,
        data,
        camTables,
        onApplyScenario: (axisId: string, patch: Record<string, unknown>) => updateNode(axisId, patch)
      },
      autoSizer: {
        ...axisProps,
        data,
        camTables,
        onApplyDrivetrain: (axisId: string, candidate: AutoSizerCandidate) => {
          updateNode(axisId, candidate.patch);
          toast.success(
            `${candidate.motor.model} + ${candidate.drive.model}${candidate.gearbox ? ` + ${candidate.gearbox.model}` : ' (Direct)'}`
          );
        }
      },
      projectTemplates: {
        ...common,
        isDirty,
        onLoadTemplate: (tplData: TreeNode[], tplCamTables: CamTable[], name: string) => {
          loadProject(tplData, tplCamTables);
          toast.success(`${t('templates.loadedToast')}: ${name}`);
        }
      }
    };
    return byId;
    // Handlers only depend on data + selectedNodeId; recreation on those changes is intended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, selectedNodeId, camTables, docTab, isDirty]);

  const ActiveModal = openModal ? MODAL_COMPONENTS[openModal] : null;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {/* Main Desktop Shell (hidden on print when TechnicalReportModal uses printable mode) */}
      <div id="app-chrome" className="flex flex-col h-full w-full overflow-hidden select-none print:hidden">
        <Ribbon
          onAddAxis={addAxis}
          onOpenModal={handleOpenModal}
          onSave={handleSave}
          onSaveAs={() => setSaveAsOpen(true)}
          onOpen={handleOpen}
          onNew={handleNew}
          onLangChange={setLang}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        />

        <div className="flex-1 flex flex-row overflow-hidden relative">
          <TreeView
            data={data}
            onToggle={toggleNode}
            onSelect={setSelectedNodeId}
            selectedId={selectedNodeId}
            onAddGroup={addGroup}
            onAddAxis={addAxis}
            onDeleteNode={(id) => setNodeToDelete(findNode(data, id))}
            onCopyNode={handleCopy}
            onCutNode={handleCut}
            onPasteNode={pasteNode}
            onMoveNode={moveNode}
            clipboard={clipboard?.node || null}
          />
          <div className="flex-1 flex flex-col relative min-w-0">
            <ErrorBoundary scope="Workspace">
              <WorkArea onOpenModal={handleOpenModal} />
            </ErrorBoundary>
          </div>
        </div>
        <Footer isDirty={isDirty} />
      </div>

      {/* Always-managed modals */}
      <ConfirmationModal
        isOpen={!!nodeToDelete}
        title={t('confirm.deleteTitle')}
        message={
          <>
            {t('confirm.deleteMsg')} <br />
            <span className="font-bold">"{nodeToDelete?.label}"</span>?
          </>
        }
        onConfirm={deleteNode}
        onCancel={() => setNodeToDelete(null)}
        variant="danger"
      />

      <ConfirmationModal
        isOpen={newProjectConfirmOpen}
        title={t('confirm.newTitle')}
        message={t('confirm.newMsg')}
        onConfirm={handleConfirmNewProject}
        onCancel={() => setNewProjectConfirmOpen(false)}
        variant="danger"
      />

      <ModalShell
        isOpen={saveAsOpen}
        onClose={() => setSaveAsOpen(false)}
        title={t('menu.file.saveAs')}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex justify-end space-x-2 w-full">
            <button
              type="button"
              onClick={() => setSaveAsOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSaveAsSubmit}
              className="px-4 py-1.5 text-xs font-bold rounded bg-sky-600 hover:bg-sky-700 text-white"
            >
              {t('ribbon.save')}
            </button>
          </div>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            {t('saveAs.label')}
          </label>
          <input
            type="text"
            value={saveAsName}
            onChange={(e) => setSaveAsName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveAsSubmit();
            }}
            className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            autoFocus
          />
        </div>
      </ModalShell>

      <CamTableManagerModal
        isOpen={isCamManagerOpen}
        onClose={() => setIsCamManagerOpen(false)}
        camTables={camTables}
        onAdd={(name) => addCamTable(name)}
        onDelete={(id) => deleteCamTable(id)}
        onUpdateTable={(table) => updateCamTable(table.id, table)}
      />

      <ModalShell
        isOpen={isWizardOpen}
        onClose={() => setIsWizardOpen(false)}
        title={t('wizard.modalTitle')}
        subtitle={t('wizard.modalSubtitle')}
        icon={<Wand2 size={18} />}
        iconBgClass="bg-amber-600 text-white"
        maxWidthClass="max-w-5xl"
        bodyClassName="flex-1 overflow-y-auto p-0"
      >
        {isWizardOpen && <WizardPanel />}
      </ModalShell>

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        data={data}
        onOpenModal={(m) => handleOpenModal(m)}
        onSelectNode={setSelectedNodeId}
        onOpenWizard={() => setIsWizardOpen(true)}
        onOpenCamManager={() => setIsCamManagerOpen(true)}
      />

      {/* Lazy-loaded tool windows: only the active one is mounted and downloaded */}
      <ErrorBoundary scope="Tool Modal" onReset={() => setOpenModal(null)}>
        <Suspense fallback={<ModalFallback />}>
          {ActiveModal && <ActiveModal {...(modalProps[openModal as ModalId] || {})} />}
        </Suspense>
      </ErrorBoundary>

      <Suspense fallback={null}>
        <ComponentDatasheetModal
          isOpen={datasheetModal.isOpen}
          onClose={() => setDatasheetModal({ isOpen: false, type: 'motor', item: null })}
          type={datasheetModal.type}
          motor={datasheetModal.type === 'motor' ? datasheetModal.item : undefined}
          drive={datasheetModal.type === 'drive' ? datasheetModal.item : undefined}
          gearbox={datasheetModal.type === 'gearbox' ? datasheetModal.item : undefined}
        />
      </Suspense>

      {pendingAutoSave && (
        <RestorePrompt
          onRestore={() => {
            loadProject(pendingAutoSave.data, pendingAutoSave.camTables);
            setPendingAutoSave(null);
          }}
          onDiscard={() => {
            clearAutoSave();
            setPendingAutoSave(null);
          }}
        />
      )}
    </div>
  );
};

const App = () => (
  <I18nProvider>
    <UnitSystemProvider>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </UnitSystemProvider>
  </I18nProvider>
);

export default App;
