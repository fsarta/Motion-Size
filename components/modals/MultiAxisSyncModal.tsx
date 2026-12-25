import React, { useState, useMemo } from 'react';
import { Scissors, RotateCw, GitMerge, Save } from 'lucide-react';
import { TreeNode, CamSector } from '../../types';
import { simulateFlyingShearProfile, simulateRotaryKnifeProfile } from '../../utils/motionSynchronism';
import { useProjectStore } from '../../store/useProjectStore';
import { useToast } from '../ui/Toast';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

interface MultiAxisSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: TreeNode[];
}

export const MultiAxisSyncModal: React.FC<MultiAxisSyncModalProps> = ({
  isOpen,
  onClose,
  data
}) => {
  const { t } = useI18n();
  const { addCamTable, updateCamTable, camTables, updateNode, selectedNodeId } = useProjectStore();
  const toast = useToast();

  const axes = useMemo(() => {
    const list: TreeNode[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const n of nodes) {
        if (n.type === 'axis') list.push(n);
        if (n.children) walk(n.children);
      }
    };
    walk(data);
    return list;
  }, [data]);

  const [targetAxisId, setTargetAxisId] = useState<string>(() => {
    const match = axes.find((a) => a.id === selectedNodeId);
    return match?.id || axes[0]?.id || '';
  });
  const [appType, setAppType] = useState<'flyingShear' | 'rotaryKnife'>('flyingShear');

  // Flying Shear inputs
  const [productLength, setProductLength] = useState<number>(600);
  const [lineSpeed, setLineSpeed] = useState<number>(750);
  const [cutDuration, setCutDuration] = useState<number>(0.15);

  // Rotary Knife inputs
  const [formatLength, setFormatLength] = useState<number>(350);
  const [knifeCircumference, setKnifeCircumference] = useState<number>(400);
  const [webSpeed, setWebSpeed] = useState<number>(850);

  const shearResult = useMemo(() => {
    return simulateFlyingShearProfile(productLength, lineSpeed, 150, cutDuration);
  }, [productLength, lineSpeed, cutDuration]);

  const knifeResult = useMemo(() => {
    return simulateRotaryKnifeProfile(formatLength, knifeCircumference, webSpeed);
  }, [formatLength, knifeCircumference, webSpeed]);

  const handleExportToProjectCam = () => {
    const tableName =
      appType === 'flyingShear'
        ? `FlyingShear_${productLength}mm`
        : `RotaryKnife_${formatLength}mm`;

    let sectors: CamSector[];
    if (appType === 'flyingShear') {
      const profile = shearResult.slaveProfile;
      const syncStartIdx = profile.findIndex((p) => p.phase === 'sync');
      const syncEndIdx = profile.reduce((last, p, i) => (p.phase === 'sync' ? i : last), -1);
      const syncStart = syncStartIdx >= 0 ? profile[syncStartIdx] : profile[Math.floor(profile.length * 0.25)];
      const syncEnd = syncEndIdx >= 0 ? profile[syncEndIdx] : profile[Math.floor(profile.length * 0.5)];
      const syncMasterDeg = Math.max(10, Math.round(syncStart?.masterPosDeg ?? 90));
      const cutMasterEndDeg = Math.min(350, Math.max(syncMasterDeg + 10, Math.round(syncEnd?.masterPosDeg ?? 180)));
      const syncSlaveMm = Number((syncStart?.slavePosMm ?? 0).toFixed(2));
      const cutSlaveEndMm = Number((syncEnd?.slavePosMm ?? shearResult.cuttingStrokeMm).toFixed(2));
      sectors = [
        {
          id: 'sync-s1',
          masterStart: 0,
          masterEnd: syncMasterDeg,
          slaveStart: 0,
          slaveEnd: syncSlaveMm,
          law: 'Poly5'
        },
        {
          id: 'sync-s2',
          masterStart: syncMasterDeg,
          masterEnd: cutMasterEndDeg,
          slaveStart: syncSlaveMm,
          slaveEnd: cutSlaveEndMm,
          law: 'Straight Line'
        },
        {
          id: 'sync-s3',
          masterStart: cutMasterEndDeg,
          masterEnd: 360,
          slaveStart: cutSlaveEndMm,
          slaveEnd: 0,
          law: 'Poly5'
        }
      ];
    } else {
      const profile = knifeResult.profile;
      const syncStartIdx = profile.findIndex((p) => p.isSyncZone);
      const syncEndIdx = profile.reduce((last, p, i) => (p.isSyncZone ? i : last), -1);
      const sPt = syncStartIdx >= 0 ? profile[syncStartIdx] : profile[Math.floor(profile.length * 0.35)];
      const ePt = syncEndIdx >= 0 ? profile[syncEndIdx] : profile[Math.floor(profile.length * 0.65)];
      const mStart = Math.max(10, Math.round(sPt?.masterDeg ?? 120));
      const mEnd = Math.min(350, Math.max(mStart + 10, Math.round(ePt?.masterDeg ?? 240)));
      const slaveStart = Number((sPt?.knifeAngleDeg ?? 120).toFixed(2));
      const slaveEnd = Number((ePt?.knifeAngleDeg ?? 240).toFixed(2));
      sectors = [
        {
          id: 'rk-s1',
          masterStart: 0,
          masterEnd: mStart,
          slaveStart: 0,
          slaveEnd: slaveStart,
          law: 'Poly5'
        },
        {
          id: 'rk-s2',
          masterStart: mStart,
          masterEnd: mEnd,
          slaveStart: slaveStart,
          slaveEnd: slaveEnd,
          law: 'Straight Line'
        },
        {
          id: 'rk-s3',
          masterStart: mEnd,
          masterEnd: 360,
          slaveStart: slaveEnd,
          slaveEnd: 360,
          law: 'Poly5'
        }
      ];
    }

    const existing = camTables.find((c) => c.name === tableName);
    if (existing) {
      updateCamTable(existing.id, {
        ...existing,
        masterRange: 360,
        sectors
      });
    } else {
      addCamTable(tableName);
      const latest = useProjectStore.getState().camTables.find((c) => c.name === tableName);
      if (latest) {
        updateCamTable(latest.id, {
          ...latest,
          masterRange: 360,
          sectors
        });
      }
    }

    const resolvedAxisId = targetAxisId || axes[0]?.id;
    if (resolvedAxisId) {
      updateNode(resolvedAxisId, {
        profileType: 'Camming',
        camTableName: tableName,
        camTableId: tableName
      });
    }

    toast.success(`Cam profile "${tableName}" saved to Project CamTables`);
  };

  const shearX = useMemo(
    () => shearResult.slaveProfile.map((pt) => pt.masterPosDeg),
    [shearResult.slaveProfile]
  );
  const shearSeries = useMemo(
    () => [
      {
        id: 'pos',
        label: 'Slave Position',
        color: '#2563eb',
        unit: 'mm',
        values: shearResult.slaveProfile.map((pt) => pt.slavePosMm),
        strokeWidth: 2.3
      },
      {
        id: 'vel',
        label: 'Slave Velocity',
        color: '#059669',
        unit: 'mm/s',
        values: shearResult.slaveProfile.map((pt) => pt.slaveVelMmS),
        independentScale: true
      }
    ],
    [shearResult.slaveProfile]
  );

  const knifeX = useMemo(
    () => knifeResult.profile.map((pt) => pt.masterDeg),
    [knifeResult.profile]
  );
  const knifeSeries = useMemo(
    () => [
      {
        id: 'rpm',
        label: 'Knife Angular Speed',
        color: '#7c3aed',
        unit: 'RPM',
        values: knifeResult.profile.map((pt) => pt.knifeSpeedRpm),
        strokeWidth: 2.4
      }
    ],
    [knifeResult.profile]
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('multiSync.title')}
      subtitle="Flying Shear (Linear Carriage) & Rotary Knife (Continuous Cam) Dynamic Synchronization"
      icon={<GitMerge size={18} />}
      iconBgClass="bg-violet-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex items-center space-x-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300 font-semibold">Target Axis:</span>
            <select
              value={targetAxisId || axes[0]?.id || ''}
              onChange={(e) => setTargetAxisId(e.target.value)}
              className="border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded px-2 py-1 text-xs"
            >
              {axes.length === 0 ? (
                <option value="">Cam Table Only</option>
              ) : (
                axes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={handleExportToProjectCam}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs shadow-xs"
            >
              <Save size={13} />
              <span>Export Cam to Project</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold text-xs"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Tab Selector */}
      <div className="bg-slate-100 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 px-5 py-2 flex flex-wrap gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setAppType('flyingShear')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            appType === 'flyingShear'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <Scissors size={13} />
          <span>Flying Shear (Reciprocating Carriage)</span>
        </button>

        <button
          type="button"
          onClick={() => setAppType('rotaryKnife')}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-all flex items-center space-x-1.5 ${
            appType === 'rotaryKnife'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 hover:bg-slate-50'
          }`}
        >
          <RotateCw size={13} />
          <span>Rotary Knife (Variable-Speed Web Cut)</span>
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {appType === 'flyingShear' ? (
          <>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Product Cut Length (mm)
                </label>
                <input
                  type="number"
                  value={productLength}
                  onChange={(e) => setProductLength(Math.max(10, Number(e.target.value) || 10))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Continuous Line Speed (mm/s)
                </label>
                <input
                  type="number"
                  value={lineSpeed}
                  onChange={(e) => setLineSpeed(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Tool In-Cut Duration (s)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={cutDuration}
                  onChange={(e) => setCutDuration(Math.max(0.01, Number(e.target.value) || 0.01))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">Cycle Period</span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {shearResult.totalCycleTimeSec} <span className="text-xs font-normal">s</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {Math.round(60 / Math.max(0.01, shearResult.totalCycleTimeSec))} cuts / min
                </div>
              </div>

              <div className="p-3 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded">
                <span className="text-[10px] font-bold text-sky-800 dark:text-sky-300 uppercase block">
                  Synchronous Cut Stroke
                </span>
                <div className="text-2xl font-mono font-bold text-sky-950 dark:text-sky-100 mt-1">
                  {shearResult.cuttingStrokeMm} <span className="text-xs font-normal">mm</span>
                </div>
                <div className="text-[10px] text-sky-700 dark:text-sky-400 mt-0.5">
                  Tool matched 1:1 with web
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Total Carriage Stroke
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {shearResult.returnStrokeMm} <span className="text-xs font-normal">mm</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Peak forward travel</div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Peak Return Acceleration
                </span>
                <div className="text-2xl font-mono font-bold text-rose-700 dark:text-rose-400 mt-1">
                  {(shearResult.maxSlaveAccelerationMmS2 / 1000).toFixed(1)}{' '}
                  <span className="text-xs font-normal">m/s²</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Fast return carriage peak</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4">
              <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-2">
                Slave Carriage Position & Velocity vs Master Angle
              </div>
              <InteractiveChart
                xValues={shearX}
                series={shearSeries}
                xLabel="Master Web Cycle"
                xUnit="°"
                yLabel="Position"
                yUnit="mm"
                height={210}
              />
            </div>
          </>
        ) : (
          <>
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Sheet Format Length (mm)
                </label>
                <input
                  type="number"
                  value={formatLength}
                  onChange={(e) => setFormatLength(Math.max(10, Number(e.target.value) || 10))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Knife Cylinder Circumference (mm)
                </label>
                <input
                  type="number"
                  value={knifeCircumference}
                  onChange={(e) => setKnifeCircumference(Math.max(10, Number(e.target.value) || 10))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Continuous Web Speed (mm/s)
                </label>
                <input
                  type="number"
                  value={webSpeed}
                  onChange={(e) => setWebSpeed(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Format Ratio (L / C)
                </span>
                <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1">
                  {knifeResult.speedRatio} : 1
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {knifeResult.speedRatio < 1
                    ? 'Cut shorter than cylinder (Accel outside cut)'
                    : 'Cut longer than cylinder (Decel outside cut)'}
                </div>
              </div>

              <div className="p-3 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 rounded">
                <span className="text-[10px] font-bold text-violet-800 dark:text-violet-300 uppercase block">
                  Max Angular Speed
                </span>
                <div className="text-2xl font-mono font-bold text-violet-950 dark:text-violet-100 mt-1">
                  {knifeResult.maxAngularVelocityRpm} <span className="text-xs font-normal">RPM</span>
                </div>
                <div className="text-[10px] text-violet-700 dark:text-violet-400 mt-0.5">
                  Peak speed outside cut zone
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                  Production Rate
                </span>
                <div className="text-2xl font-mono font-bold text-emerald-800 dark:text-emerald-400 mt-1">
                  {Math.round((webSpeed / Math.max(1, formatLength)) * 60)}{' '}
                  <span className="text-xs font-normal">cuts/min</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Continuous rotary web cutting</div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4">
              <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-2">
                Rotary Knife Modulated Angular Speed Curve (RPM)
              </div>
              <InteractiveChart
                xValues={knifeX}
                series={knifeSeries}
                xLabel="Master Web Cycle"
                xUnit="°"
                yLabel="Speed"
                yUnit="RPM"
                height={210}
              />
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
};
