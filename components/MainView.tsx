import React, { useState, useMemo, useEffect } from 'react';
import { Activity } from 'lucide-react';
import { TreeNode, SizingMetrics, NodeParameters, ProfileType } from '../types';
import { ProfileEditor } from './ProfileEditor';
import { FormTabs } from './Common';
import { Visualizer } from './Visualizer';
import { UnitType, toDisplay, getDefaultUnitForSystem } from '../utils/unitConversion';
import { useUnitSystem } from '../utils/unitSystem';
import { evaluateAxisMotionProfile } from '../utils/motionSimulation';
import { findNode } from '../utils/tree';
import { useProjectStore } from '../store/useProjectStore';
import { useI18n } from '../i18n/I18nContext';
import type { ModalId } from '../modalRegistry';

// Forms
import { PowerGroupForm } from './forms/PowerGroupForm';
import { MechanismForm } from './forms/MechanismForm';
import { GearboxForm } from './forms/GearboxForm';
import { MotorDriveForm } from './forms/MotorDriveForm';
import { AxisForm } from './forms/AxisForm';
import { RoboticKinematicsForm } from './forms/RoboticKinematicsForm';
import { PathPlannerForm } from './forms/PathPlannerForm';

const MotorForm = (props: React.ComponentProps<typeof MotorDriveForm>) => <MotorDriveForm {...props} onlyMotor={true} />;
const DriveForm = (props: React.ComponentProps<typeof MotorDriveForm>) => <MotorDriveForm {...props} onlyDrive={true} />;

const BOMView = ({ params }: { params: NodeParameters }) => {
  const { t } = useI18n();
  return (
  <div className="p-4 select-text">
    <div className="text-sm font-bold mb-4 text-slate-700 dark:text-slate-200">
      {t('bom.title')} — {params.axisName}
    </div>
    <table className="w-full text-xs text-left border-collapse border border-slate-200 dark:border-slate-700">
      <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
        <tr>
          <th className="p-2.5 border border-slate-200 dark:border-slate-700">{t('bom.category')}</th>
          <th className="p-2.5 border border-slate-200 dark:border-slate-700">{t('bom.component')}</th>
          <th className="p-2.5 border border-slate-200 dark:border-slate-700">{t('bom.vendor')}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700 font-semibold">{t('tab.mechanism')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.mechanismType}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">—</td>
        </tr>
        <tr>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700 font-semibold">{t('tab.gearbox')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.gearboxModel || t('bom.notSelected')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.gearboxVendor || '—'}</td>
        </tr>
        <tr>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700 font-semibold">{t('tab.motor')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.motorModel || t('bom.notSelected')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.motorVendor || '—'}</td>
        </tr>
        <tr>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700 font-semibold">{t('tab.drive')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.driveModel || t('bom.notSelected')}</td>
          <td className="p-2.5 border border-slate-200 dark:border-slate-700">{params.driveVendor || '—'}</td>
        </tr>
      </tbody>
    </table>
  </div>
  );
};

type AxisTabId = 'systemData' | 'mechanism' | 'motionProfile' | 'motor' | 'drive' | 'gearbox' | 'bom';
type GroupTabId = 'configuration' | 'roboticKinematics' | 'pathPlanner';

export const WorkArea = ({
  onOpenModal
}: {
  onOpenModal?: (modal: ModalId) => void;
}) => {
  const { t } = useI18n();
  const [activeAxisTab, setActiveAxisTab] = useState<AxisTabId>('systemData');
  const [activeGroupTab, setActiveGroupTab] = useState<GroupTabId>('configuration');
  const [workerSizingMetrics, setWorkerSizingMetrics] = useState<SizingMetrics | null>(null);

  const { data, selectedNodeId, updateNode, camTables, setSelectedNodeId } = useProjectStore();
  const { system: unitSystem } = useUnitSystem();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);

  const selectedNode = useMemo(() => findNode(data, selectedNodeId), [data, selectedNodeId]);
  const params = useMemo(() => selectedNode?.parameters || {}, [selectedNode]);

  // Reset tab and stale worker metrics when switching nodes
  useEffect(() => {
    setActiveAxisTab('systemData');
    setActiveGroupTab('configuration');
    setWorkerSizingMetrics(null);
  }, [selectedNode?.id]);

  const { totalAxes, incompleteAxes, completeAxes } = useMemo(() => {
    let total = 0;
    let incomplete = 0;
    const traverse = (nodes: TreeNode[]) => {
      nodes.forEach((node) => {
        if (node.type === 'axis') {
          total++;
          const p = node.parameters || {};
          if (!p.motorModel || !p.driveModel) {
            incomplete++;
          }
        }
        if (node.children) traverse(node.children);
      });
    };
    traverse(data);
    return { totalAxes: total, incompleteAxes: incomplete, completeAxes: total - incomplete };
  }, [data]);

  const availableMasters = useMemo(() => {
    const masters: string[] = [];
    const traverse = (nodes: TreeNode[], groupName: string) => {
      nodes.forEach((node) => {
        if (node.type === 'group') {
          traverse(node.children || [], node.label);
        } else if (node.type === 'axis' && node.id !== selectedNodeId) {
          masters.push(`${groupName} > ${node.label}`);
        }
      });
    };
    traverse(data, '');
    return masters;
  }, [data, selectedNodeId]);

  const masterProfileData = useMemo(() => {
    if (!params.masterAxis || params.masterAxis === 'Virtual Master') return null;
    const axisLabel = String(params.masterAxis).includes('>')
      ? String(params.masterAxis).split('>')[1].trim()
      : String(params.masterAxis);

    const findAxisProfile = (nodes: TreeNode[]): string | null => {
      for (const node of nodes) {
        if (node.type === 'axis' && node.label === axisLabel) {
          const mp = node.parameters?.motionProfileData as string;
          return mp && mp !== 'undefined' ? mp : null;
        }
        if (node.children) {
          const found = findAxisProfile(node.children);
          if (found) return found;
        }
      }
      return null;
    };
    return findAxisProfile(data);
  }, [data, params.masterAxis]);

  // Centralized real-time evaluation for the selected axis (never stale, never dummy fallback!)
  const axisEvaluation = useMemo(() => {
    if (!selectedNode || selectedNode.type !== 'axis') return null;
    return evaluateAxisMotionProfile(selectedNode, data, camTables);
  }, [selectedNode, data, camTables]);

  const effectiveSizingMetrics = workerSizingMetrics ?? axisEvaluation?.metrics ?? null;

  const statusBar = (
    <div className="h-8 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center px-4 text-xs shrink-0 z-20 justify-between">
      <div className="flex items-center text-slate-700 dark:text-slate-200 font-semibold">
        <Activity size={14} className="mr-2 text-sky-600 dark:text-sky-400" />
        {t('health.title')}
      </div>
      <div className="flex items-center space-x-4 tabular-nums">
        <div className="flex items-center">
          <span className="text-slate-500 dark:text-slate-400 mr-1">{t('health.totalAxes')}:</span>
          <span className="font-semibold">{totalAxes}</span>
        </div>
        <div className="flex items-center">
          <span className="text-slate-500 dark:text-slate-400 mr-1">{t('health.fullySized')}:</span>
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{completeAxes}</span>
        </div>
        <div className="flex items-center">
          <span className="text-slate-500 dark:text-slate-400 mr-1">{t('health.incomplete')}:</span>
          <span className={`font-semibold ${incompleteAxes > 0 ? 'text-amber-500' : 'text-slate-600 dark:text-slate-400'}`}>
            {incompleteAxes}
          </span>
        </div>
      </div>
    </div>
  );

  if (!selectedNode) {
    return (
      <div className="flex-1 flex flex-col h-full bg-win-bg dark:bg-slate-950 overflow-hidden">
        {statusBar}
        <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
          {t('health.selectNode')}
        </div>
      </div>
    );
  }

  const handleUpdate = (newParams: Record<string, unknown>) => updateNode(selectedNode.id, newParams);

  if (selectedNode.type === 'axis' && axisEvaluation) {
    const axisDynamics = axisEvaluation.dynamics;
    const totalInertia = axisDynamics.totalInertiaKgM2;
    const friction = axisDynamics.frictionTorqueNm;
    const efficiency = axisDynamics.combinedEfficiency;
    const gravityForce = axisDynamics.gravityTorqueNm;

    const profileType = params.profileType || 'Time Based';
    const masterAxisFullName = String(params.masterAxis || 'Virtual Master');
    const masterAxisName = masterAxisFullName.includes('>') ? masterAxisFullName.split('>')[1].trim() : masterAxisFullName;
    const gearRatioNum = parseFloat(String(params.gearRatioNum ?? 1)) || 1;
    const gearRatioDen = parseFloat(String(params.gearRatioDen ?? 1)) || 1;
    const electronicGearRatio = gearRatioDen !== 0 ? gearRatioNum / gearRatioDen : 1;

    const posUnitType: UnitType = params.axisUsage === 'Linear' ? 'length' : 'angle';
    const isReadOnly = profileType !== 'Time Based';

    const axisTabList: Array<{ id: AxisTabId; label: string }> = [
      { id: 'systemData', label: t('tab.systemData') },
      { id: 'mechanism', label: t('tab.mechanism') },
      { id: 'motionProfile', label: t('tab.motionProfile') },
      { id: 'motor', label: t('tab.motor') },
      { id: 'drive', label: t('tab.drive') },
      { id: 'gearbox', label: t('tab.gearbox') },
      { id: 'bom', label: t('tab.bom') }
    ];
    const activeAxisLabel = axisTabList.find((x) => x.id === activeAxisTab)?.label || axisTabList[0].label;

    return (
      <div className="flex-1 flex flex-col h-full bg-win-bg dark:bg-slate-950 overflow-hidden">
        {statusBar}
        <div className="h-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between px-4 shrink-0 z-10">
          <div className="flex items-center min-w-0">
            <Activity size={15} className="text-sky-600 dark:text-sky-400 mr-2 shrink-0" />
            <span className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
              {selectedNode.label}
            </span>
          </div>
          {effectiveSizingMetrics && (
            <div className="hidden md:flex items-center space-x-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>
                T_rms: <strong>{toDisplay(effectiveSizingMetrics.rmsTorque, 'torque', torqueUnit)} {torqueUnit}</strong>
              </span>
              <span>
                T_peak: <strong>{toDisplay(effectiveSizingMetrics.peakTorque, 'torque', torqueUnit)} {torqueUnit}</strong>
              </span>
              <span>n_peak: <strong>{effectiveSizingMetrics.peakSpeed.toFixed(0)} rpm</strong></span>
            </div>
          )}
        </div>

        <div className="flex-1 flex flex-col min-h-0">
          <FormTabs
            tabs={axisTabList.map((x) => x.label)}
            activeTab={activeAxisLabel}
            onTabClick={(lbl) => {
              const found = axisTabList.find((x) => x.label === lbl);
              if (found) setActiveAxisTab(found.id);
            }}
          />

          <div className="flex-1 min-h-0 p-2">
            <div
              className={`h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xs ${
                activeAxisTab === 'motionProfile' ? 'overflow-hidden' : 'p-4 overflow-y-auto'
              }`}
            >
              {activeAxisTab === 'systemData' && (
                <AxisForm
                  params={params}
                  onUpdate={handleUpdate}
                  availableMasters={availableMasters}
                  camTables={camTables}
                />
              )}
              {activeAxisTab === 'mechanism' && <MechanismForm params={params} onUpdate={handleUpdate} />}
              {activeAxisTab === 'motionProfile' && (
                <ProfileEditor
                  profileType={profileType as ProfileType}
                  masterAxisName={masterAxisName}
                  gearRatio={profileType === 'Time Based' ? axisDynamics.gearboxRatio : electronicGearRatio}
                  mechanicalGearboxRatio={axisDynamics.gearboxRatio}
                  loadReflectedInertiaKgM2={axisDynamics.reflectedLoadInertiaKgM2}
                  motorAndGearboxInertiaKgM2={axisDynamics.motorAndGearboxInertiaKgM2}
                  posUnitType={posUnitType}
                  isReadOnly={isReadOnly}
                  savedProfileData={
                    params.motionProfileData && String(params.motionProfileData) !== 'undefined'
                      ? String(params.motionProfileData)
                      : null
                  }
                  masterProfileData={masterProfileData}
                  totalInertia={totalInertia}
                  onSizingMetricsChange={setWorkerSizingMetrics}
                  onProfileChange={(json) => handleUpdate({ motionProfileData: json })}
                  friction={friction}
                  efficiency={efficiency}
                  gravityForce={gravityForce}
                  params={params}
                />
              )}
              {activeAxisTab === 'motor' && (
                <MotorForm
                  params={params}
                  onUpdate={handleUpdate}
                  sizingMetrics={effectiveSizingMetrics ?? undefined}
                  axisEvaluation={axisEvaluation}
                />
              )}
              {activeAxisTab === 'drive' && (
                <DriveForm
                  params={params}
                  onUpdate={handleUpdate}
                  sizingMetrics={effectiveSizingMetrics ?? undefined}
                  axisEvaluation={axisEvaluation}
                />
              )}
              {activeAxisTab === 'gearbox' && (
                <GearboxForm params={params} onUpdate={handleUpdate} axisEvaluation={axisEvaluation} />
              )}
              {activeAxisTab === 'bom' && <BOMView params={params} />}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const groupTabList: Array<{ id: GroupTabId; label: string }> =
    params.configuration === 'Robotic'
      ? [
          { id: 'configuration', label: t('tab.configuration') },
          { id: 'roboticKinematics', label: t('tab.roboticKinematics') },
          { id: 'pathPlanner', label: t('tab.pathPlanner') }
        ]
      : [{ id: 'configuration', label: t('tab.configuration') }];

  const activeGroupLabel = groupTabList.find((x) => x.id === activeGroupTab)?.label || groupTabList[0].label;

  return (
    <div className="flex-1 flex flex-col h-full bg-win-bg dark:bg-slate-950 overflow-hidden">
      {statusBar}
      <Visualizer
        axes={selectedNode.children || []}
        selectedAxisId={selectedNodeId}
        onSelectAxis={setSelectedNodeId}
        groupParams={params}
      />

      <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700">
        <FormTabs
          tabs={groupTabList.map((x) => x.label)}
          activeTab={activeGroupLabel}
          onTabClick={(lbl) => {
            const found = groupTabList.find((x) => x.label === lbl);
            if (found) setActiveGroupTab(found.id);
          }}
        />

        <div className="flex-1 overflow-y-auto p-5">
          {activeGroupTab === 'configuration' && (
            <PowerGroupForm
              params={params}
              onUpdate={handleUpdate}
              groupNode={selectedNode}
              onOpenBusModal={() => onOpenModal?.('sharedDcBus')}
            />
          )}

          {activeGroupTab === 'roboticKinematics' && params.configuration === 'Robotic' && (
            <RoboticKinematicsForm params={params} onUpdate={handleUpdate} groupNode={selectedNode} />
          )}

          {activeGroupTab === 'pathPlanner' && params.configuration === 'Robotic' && (
            <PathPlannerForm params={params} onUpdate={handleUpdate} groupNode={selectedNode} />
          )}
        </div>
      </div>
    </div>
  );
};
