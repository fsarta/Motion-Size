import React, { lazy } from 'react';

/* Central registry of the lazily-loaded tool windows.
 * `ModalId` is shared by App (renderer) and Ribbon (opener); the lazy
 * imports keep each modal — and the catalogs they pull in — out of the
 * initial bundle. */

export type ModalId =
  | 'globalBom' | 'systemCheck' | 'maxStop' | 'projectNotes' | 'technicalReport'
  | 'doc' | 'about' | 'catalog' | 'sharedDcBus' | 'resonance' | 'plcExport'
  | 'scopeTrace' | 'thermalSim' | 'gearboxOptimizer' | 'singleLine'
  | 'fatigue' | 'directDrive' | 'multiSync' | 'safety' | 'optimusCam' | 'scenarioCompare'
  | 'autoSizer' | 'projectTemplates';

export type AnyModalProps = Record<string, unknown>;

const lazyNamed = (loader: () => Promise<Record<string, unknown>>, exportName: string) =>
  lazy(async () => ({ default: (await loader())[exportName] as React.ComponentType<AnyModalProps> }));

export const MODAL_COMPONENTS: Record<ModalId, React.ComponentType<AnyModalProps>> = {
  globalBom: lazyNamed(() => import('./components/modals/GlobalBomModal'), 'GlobalBomModal'),
  systemCheck: lazyNamed(() => import('./components/modals/SystemCheckModal'), 'SystemCheckModal'),
  maxStop: lazyNamed(() => import('./components/modals/MaxStopModal'), 'MaxStopModal'),
  projectNotes: lazyNamed(() => import('./components/modals/ProjectNotesModal'), 'ProjectNotesModal'),
  technicalReport: lazyNamed(() => import('./components/modals/TechnicalReportModal'), 'TechnicalReportModal'),
  doc: lazyNamed(() => import('./components/modals/DocModal'), 'DocModal'),
  about: lazyNamed(() => import('./components/modals/AboutModal'), 'AboutModal'),
  catalog: lazyNamed(() => import('./components/modals/CatalogExplorerModal'), 'CatalogExplorerModal'),
  sharedDcBus: lazyNamed(() => import('./components/modals/SharedDcBusModal'), 'SharedDcBusModal'),
  resonance: lazyNamed(() => import('./components/modals/MechanicalResonanceModal'), 'MechanicalResonanceModal'),
  plcExport: lazyNamed(() => import('./components/modals/PlcCodeExportModal'), 'PlcCodeExportModal'),
  scopeTrace: lazyNamed(() => import('./components/modals/ScopeTraceModal'), 'ScopeTraceModal'),
  thermalSim: lazyNamed(() => import('./components/modals/ThermalSimulationModal'), 'ThermalSimulationModal'),
  gearboxOptimizer: lazyNamed(() => import('./components/modals/GearboxOptimizerModal'), 'GearboxOptimizerModal'),
  singleLine: lazyNamed(() => import('./components/modals/SingleLineDiagramModal'), 'SingleLineDiagramModal'),
  fatigue: lazyNamed(() => import('./components/modals/MechanicalFatigueModal'), 'MechanicalFatigueModal'),
  directDrive: lazyNamed(() => import('./components/modals/DirectDriveModal'), 'DirectDriveModal'),
  multiSync: lazyNamed(() => import('./components/modals/MultiAxisSyncModal'), 'MultiAxisSyncModal'),
  safety: lazyNamed(() => import('./components/modals/FunctionalSafetyModal'), 'FunctionalSafetyModal'),
  optimusCam: lazyNamed(() => import('./components/modals/OptimusCamModal'), 'OptimusCamModal'),
  scenarioCompare: lazyNamed(() => import('./components/modals/ScenarioCompareModal'), 'ScenarioCompareModal'),
  autoSizer: lazyNamed(() => import('./components/modals/AutoSizerModal'), 'AutoSizerModal'),
  projectTemplates: lazyNamed(() => import('./components/modals/TemplatesModal'), 'TemplatesModal')
};

export const ComponentDatasheetModal = lazyNamed(
  () => import('./components/modals/ComponentDatasheetModal'),
  'ComponentDatasheetModal'
);
