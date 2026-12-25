import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cog,
  Activity,
  Zap,
  Download,
  Copy,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Compass,
  FileCode,
  Check,
  Save
} from 'lucide-react';
import { TreeNode, CamSector } from '../../types';
import {
  synthesizeCamProfile,
  type CamSynthesisResult,
  type CamType
} from '../../utils/camSynthesisEngine';
import {
  computeFftSpectrum,
  generateInputShapedProfile,
  type FftSpectrumPoint,
  type InputShaperResult,
  type ShaperType
} from '../../utils/spectralAndElastodynamics';
import {
  solveFourBarKinematics,
  synthesizeLinkageForTarget,
  type LinkageAnalysisResult
} from '../../utils/linkageSolver';
import {
  optimizeDcBusKinematicPhases,
  type AxisPowerProfile,
  type DcBusOptimizationSummary
} from '../../utils/dcBusPhaseOptimizer';
import {
  generateStepAp242Cam,
  generateIgesCam,
  generateCncGCode,
  generateTwinCatCamXml,
  generateSiemensToCamXml
} from '../../utils/cadCamPostProcessor';
import { evaluatePowerGroupBus } from '../../utils/motionSimulation';
import { useProjectStore } from '../../store/useProjectStore';
import { useToast } from '../ui/Toast';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

type CamLawOption = 'Poly5' | 'Poly7' | 'Cycloidal' | 'ModifiedSine' | 'ModifiedTrapezoid';
type ExportDialect = 'step' | 'iges' | 'gcode_iso' | 'gcode_siemens' | 'gcode_heidenhain' | 'twincat_xml' | 'siemens_xml';

interface OptimusCamModalProps {
  isOpen: boolean;
  onClose: () => void;
  data?: TreeNode[];
}

export const OptimusCamModal: React.FC<OptimusCamModalProps> = ({ isOpen, onClose, data }) => {
  const { camTables, addCamTable, updateCamTable } = useProjectStore();
  const toast = useToast();
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);
  // Navigation Tabs
  const [activeTab, setActiveTab] = useState<
    'cam_synthesis' | 'linkage_dae' | 'spectral_shaping' | 'dc_bus_optimizer' | 'cad_cam_export'
  >('cam_synthesis');

  // --- TAB 1: Cam Profile Synthesis State ---
  const [camType, setCamType] = useState<CamType>('planar_radial');
  const [baseRadiusMm, setBaseRadiusMm] = useState<number>(65);
  const [rollerRadiusMm, setRollerRadiusMm] = useState<number>(14);
  const [strokeMm, setStrokeMm] = useState<number>(30);
  const [offsetMm, setOffsetMm] = useState<number>(0);
  const [camRpm, setCamRpm] = useState<number>(150);
  const [movingMassKg, setMovingMassKg] = useState<number>(3.0);
  const [springPreloadN, setSpringPreloadN] = useState<number>(180);
  const [springStiffnessNPerMm, setSpringStiffnessNPerMm] = useState<number>(12);
  const [lawType, setLawType] = useState<CamLawOption>('Poly5');
  const [camAngleScrub, setCamAngleScrub] = useState<number>(45);

  const camResult: CamSynthesisResult = useMemo(() => {
    return synthesizeCamProfile({
      camType,
      baseRadiusMm,
      rollerRadiusMm,
      strokeMm,
      offsetMm,
      camRpm,
      movingMassKg,
      springPreloadN,
      springStiffnessNPerMm,
      materialModulusGpa: 210,
      materialPoisson: 0.3,
      permissibleStressMpa: 1200,
      lawType
    });
  }, [
    camType,
    baseRadiusMm,
    rollerRadiusMm,
    strokeMm,
    offsetMm,
    camRpm,
    movingMassKg,
    springPreloadN,
    springStiffnessNPerMm,
    lawType
  ]);

  const activeCamPoint = useMemo(() => {
    const idx = Math.min(Math.max(0, Math.round(camAngleScrub)), camResult.points.length - 1);
    return camResult.points[idx] || camResult.points[0];
  }, [camResult, camAngleScrub]);

  // --- TAB 2: 4-Bar Mechanism Linkage State ---
  const [crankLengthMm, setCrankLengthMm] = useState<number>(55);
  const [couplerLengthMm, setCouplerLengthMm] = useState<number>(160);
  const [rockerLengthMm, setRockerLengthMm] = useState<number>(110);
  const [groundLengthMm, setGroundLengthMm] = useState<number>(190);
  const [linkageAngleScrub, setLinkageAngleScrub] = useState<number>(60);
  const [targetReachMm, setTargetReachMm] = useState<number>(150);
  const [targetLiftMm, setTargetLiftMm] = useState<number>(120);

  const linkageResult: LinkageAnalysisResult | null = useMemo(() => {
    if (!isOpen || activeTab !== 'linkage_dae') return null;
    return solveFourBarKinematics({
      crankLengthMm,
      couplerLengthMm,
      rockerLengthMm,
      groundLengthMm,
      crankRpm: camRpm
    });
  }, [isOpen, activeTab, crankLengthMm, couplerLengthMm, rockerLengthMm, groundLengthMm, camRpm]);

  const activeLinkagePoint = useMemo(() => {
    if (!linkageResult) return null;
    const idx = Math.min(Math.max(0, Math.round(linkageAngleScrub)), linkageResult.points.length - 1);
    return linkageResult.points[idx] || linkageResult.points[0];
  }, [linkageResult, linkageAngleScrub]);

  // --- TAB 3: Spectral & Input Shaping State ---
  const [naturalFreqHz, setNaturalFreqHz] = useState<number>(24);
  const [dampingRatio, setDampingRatio] = useState<number>(0.06);
  const [shaperType, setShaperType] = useState<ShaperType>('ZVD');

  const fftSpectrum: FftSpectrumPoint[] = useMemo(() => {
    if (!isOpen || activeTab !== 'spectral_shaping') return [];
    const accelSignal = camResult.points.map((p) => p.accelMPerS2);
    const samplingRate = (360 * camRpm) / 60;
    return computeFftSpectrum(accelSignal, samplingRate);
  }, [isOpen, activeTab, camResult, camRpm]);

  const inputShaperResult: InputShaperResult | null = useMemo(() => {
    if (!isOpen || activeTab !== 'spectral_shaping') return null;
    const rawPoints = camResult.points.map((p) => ({
      t: (p.masterThetaDeg / 360) * (60 / camRpm),
      pos: p.sMm,
      vel: p.velocityMmS,
      acc: p.accelMPerS2
    }));
    return generateInputShapedProfile(rawPoints, naturalFreqHz, dampingRatio, shaperType);
  }, [isOpen, activeTab, camResult, camRpm, naturalFreqHz, dampingRatio, shaperType]);

  // --- TAB 4: Common DC Bus Optimizer State ---
  const dcBusResult: DcBusOptimizationSummary | null = useMemo(() => {
    if (!isOpen || activeTab !== 'dc_bus_optimizer') return null;

    // Use real project power group axes when available
    const firstGroup = data?.find((n) => n.type === 'group' && (n.children?.length ?? 0) >= 2);
    if (firstGroup && data) {
      const busEval = evaluatePowerGroupBus(firstGroup, data, camTables);
      if (busEval.evaluations.length >= 2) {
        const realProfiles: AxisPowerProfile[] = busEval.evaluations.map((ev) => ({
          axisId: ev.axisId,
          axisName: ev.axisLabel,
          timeSec: ev.electricalPower.timePoints,
          powerKw: ev.electricalPower.powerWatts.map((w) => w / 1000)
        }));
        return optimizeDcBusKinematicPhases(realProfiles, busEval.cycleTimeSec, 4000);
      }
    }

    const cycleTime = 60 / camRpm;
    const numPts = 60;
    const tGrid: number[] = [];
    const p1: number[] = [];
    const p2: number[] = [];
    const p3: number[] = [];

    for (let i = 0; i < numPts; i++) {
      const t = (i / numPts) * cycleTime;
      tGrid.push(t);
      const angleRad = (2 * Math.PI * t) / cycleTime;
      p1.push(Math.sin(angleRad) * 12.5 - Math.cos(2 * angleRad) * 4);
      p2.push(Math.cos(angleRad) * 8.0 + Math.sin(3 * angleRad) * 2);
      p3.push(Math.sin(2 * angleRad) * 6.5);
    }

    const profiles: AxisPowerProfile[] = [
      { axisId: 'ax1', axisName: 'Axis 1 (Main Cam Indexer)', timeSec: tGrid, powerKw: p1 },
      { axisId: 'ax2', axisName: 'Axis 2 (Feed Transfer Bar)', timeSec: tGrid, powerKw: p2 },
      { axisId: 'ax3', axisName: 'Axis 3 (High-Speed Ejector)', timeSec: tGrid, powerKw: p3 }
    ];

    return optimizeDcBusKinematicPhases(profiles, cycleTime, 4000);
  }, [isOpen, activeTab, camRpm, data, camTables]);

  // --- TAB 5: CAD/CAM/PLC Export State ---
  const [exportDialect, setExportDialect] = useState<ExportDialect>('step');
  const [copiedNotification, setCopiedNotification] = useState<boolean>(false);

  const exportContent = useMemo(() => {
    if (!isOpen || activeTab !== 'cad_cam_export') return '';
    const pts = camResult.points.map((p) => ({ x: p.profileSurfaceX, y: p.profileSurfaceY }));
    const camTablePts = camResult.points.map((p) => ({ x: p.masterThetaDeg, y: p.sMm }));
    switch (exportDialect) {
      case 'step':
        return generateStepAp242Cam(pts, 'Optimus_Cam_3D');
      case 'iges':
        return generateIgesCam(pts, 'Optimus_Cam_2D');
      case 'gcode_siemens':
        return generateCncGCode(pts, 'Cam_840D', { dialect: 'sinumerik_840d' });
      case 'gcode_heidenhain':
        return generateCncGCode(pts, 'Cam_Heid', { dialect: 'heidenhain_klartext' });
      case 'twincat_xml':
        return generateTwinCatCamXml(camTablePts, 'TC3_MasterCam');
      case 'siemens_xml':
        return generateSiemensToCamXml(camTablePts, 'TO_Cam_S71500T');
      case 'gcode_iso':
      default:
        return generateCncGCode(pts, 'Cam_ISO', { dialect: 'iso_standard' });
    }
  }, [isOpen, activeTab, camResult, exportDialect]);

  const handleSaveCamToProject = () => {
    const tableName = `OptimusCam_${lawType}_${strokeMm}mm`;
    const mappedLaw =
      lawType === 'ModifiedSine'
        ? 'Modified Sine'
        : lawType === 'ModifiedTrapezoid'
          ? 'Modified Trapezoid'
          : lawType;

    const sectors: CamSector[] = [
      { id: 'opt-rise', masterStart: 0, masterEnd: 120, slaveStart: 0, slaveEnd: strokeMm, law: mappedLaw },
      { id: 'opt-dwell1', masterStart: 120, masterEnd: 180, slaveStart: strokeMm, slaveEnd: strokeMm, law: 'Straight Line' },
      { id: 'opt-ret', masterStart: 180, masterEnd: 300, slaveStart: strokeMm, slaveEnd: 0, law: mappedLaw },
      { id: 'opt-dwell2', masterStart: 300, masterEnd: 360, slaveStart: 0, slaveEnd: 0, law: 'Straight Line' }
    ];

    const existing = camTables.find((t) => t.name === tableName);
    if (existing) {
      updateCamTable(existing.id, { ...existing, masterRange: 360, sectors });
    } else {
      addCamTable(tableName);
      const created = useProjectStore.getState().camTables.find((t) => t.name === tableName);
      if (created) {
        updateCamTable(created.id, { ...created, masterRange: 360, sectors });
      }
    }
    toast.success(`Saved cam "${tableName}" to Project CamTables`);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(exportContent);
    setCopiedNotification(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedNotification(false), 2000);
  };

  const handleDownloadFile = () => {
    let filename = 'cam_export.txt';
    let mime = 'text/plain';
    if (exportDialect === 'step') {
      filename = 'optimus_cam_ap242.stp';
      mime = 'application/step';
    } else if (exportDialect === 'iges') {
      filename = 'optimus_cam.igs';
      mime = 'application/iges';
    } else if (exportDialect.includes('gcode')) {
      filename = 'cam_machining.nc';
    } else if (exportDialect.includes('xml')) {
      filename = 'cam_table.xml';
      mime = 'application/xml';
    }

    const blob = new Blob([exportContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="OPTIMUS-CAM® Professional Workbench"
      subtitle="Analytical Cam Synthesis, 4-Bar DAE Kinematics, Elastodynamics, DC Bus Optimizer & CAD/CNC Post-Processor"
      icon={<Cog size={18} className="animate-[spin_12s_linear_infinite]" />}
      iconBgClass="bg-indigo-600 text-white"
      maxWidthClass="max-w-6xl"
      heightClass="h-[92vh]"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-700 dark:text-slate-200">OPTIMUS-CAM® Engine:</span>
            <span>Planar, Barrel & Conjugate • VDI 2143 • ZVD Shaping • Common DC Bus</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-medium rounded shadow-xs"
          >
            Close Workbench
          </button>
        </div>
      }
    >
      {/* Tab Strip */}
      <div className="bg-slate-800 border-b border-slate-700 flex flex-wrap px-4 gap-1 select-none shrink-0">
          <button
            onClick={() => setActiveTab('cam_synthesis')}
            className={`py-2 px-3 text-xs font-medium border-b-2 flex items-center space-x-2 transition-colors ${
              activeTab === 'cam_synthesis'
                ? 'border-indigo-400 text-white bg-slate-700/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5 text-indigo-400" />
            <span>Cam Geometry & Surface Synthesis</span>
          </button>

          <button
            onClick={() => setActiveTab('linkage_dae')}
            className={`py-2 px-3 text-xs font-medium border-b-2 flex items-center space-x-2 transition-colors ${
              activeTab === 'linkage_dae'
                ? 'border-indigo-400 text-white bg-slate-700/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>4-Bar Linkage Kinematics & DAE</span>
          </button>

          <button
            onClick={() => setActiveTab('spectral_shaping')}
            className={`py-2 px-3 text-xs font-medium border-b-2 flex items-center space-x-2 transition-colors ${
              activeTab === 'spectral_shaping'
                ? 'border-indigo-400 text-white bg-slate-700/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-teal-400" />
            <span>FFT Spectrum & Input Shaping (ZV/ZVD)</span>
          </button>

          <button
            onClick={() => setActiveTab('dc_bus_optimizer')}
            className={`py-2 px-3 text-xs font-medium border-b-2 flex items-center space-x-2 transition-colors ${
              activeTab === 'dc_bus_optimizer'
                ? 'border-indigo-400 text-white bg-slate-700/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-yellow-400" />
            <span>Multi-Axis Common DC Bus Optimizer</span>
          </button>

          <button
            onClick={() => setActiveTab('cad_cam_export')}
            className={`py-2 px-3 text-xs font-medium border-b-2 flex items-center space-x-2 transition-colors ${
              activeTab === 'cad_cam_export'
                ? 'border-indigo-400 text-white bg-slate-700/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileCode className="w-3.5 h-3.5 text-emerald-400" />
            <span>CAD / CAM / CNC & PLC Post-Processor</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 text-slate-800 dark:text-slate-100">
          
          {/* TAB 1: Cam Synthesis */}
          {activeTab === 'cam_synthesis' && (
            <div className="grid grid-cols-12 gap-4">
              
              {/* Left Control Panel */}
              <div className="col-span-4 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span>Cam Geometric Parameters</span>
                  <span className="text-[10px] text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded font-mono">VDI 2143-1</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Cam Mechanism Architecture</label>
                    <select
                      value={camType}
                      onChange={e => setCamType(e.target.value as CamType)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="planar_radial">Planar Radial Roller Follower</option>
                      <option value="planar_offset">Planar Offset Roller Follower</option>
                      <option value="planar_flat_faced">Planar Flat-Faced Follower</option>
                      <option value="planar_oscillating">Planar Oscillating Arm Follower</option>
                      <option value="cylindrical_barrel">Cylindrical / Barrel Groove Cam</option>
                      <option value="conjugate_double_track">Conjugate Double-Track Desmodromic Cam</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">VDI 2143 Motion Law</label>
                    <select
                      value={lawType}
                      onChange={e => setLawType(e.target.value as CamLawOption)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="Poly5">Polynomial 5th Degree (Poly5) - C2 continuous</option>
                      <option value="Poly7">Polynomial 7th Degree (Poly7) - C3 continuous (Zero Snap)</option>
                      <option value="Cycloidal">Cycloidal (Bestehorn) - Smooth C2 Acceleration</option>
                      <option value="ModifiedSine">Modified Sine (Gutman-Nolte) - High Speed</option>
                      <option value="ModifiedTrapezoid">Modified Trapezoid - Min Peak Acceleration</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Base Radius R_b (mm)</label>
                      <input
                        type="number"
                        value={baseRadiusMm}
                        onChange={e => setBaseRadiusMm(Math.max(10, parseFloat(e.target.value) || 10))}
                        className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Roller Radius R_r (mm)</label>
                      <input
                        type="number"
                        value={rollerRadiusMm}
                        onChange={e => setRollerRadiusMm(Math.max(2, parseFloat(e.target.value) || 2))}
                        className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Total Lift / Stroke h (mm)</label>
                      <input
                        type="number"
                        value={strokeMm}
                        onChange={e => setStrokeMm(Math.max(1, parseFloat(e.target.value) || 1))}
                        className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Cam Speed (RPM)</label>
                      <input
                        type="number"
                        value={camRpm}
                        onChange={e => setCamRpm(Math.max(1, parseFloat(e.target.value) || 1))}
                        className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                      />
                    </div>
                  </div>

                  {camType === 'planar_offset' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Follower Offset / Eccentricity e (mm)</label>
                      <input
                        type="number"
                        value={offsetMm}
                        onChange={e => setOffsetMm(parseFloat(e.target.value) || 0)}
                        className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                      />
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span className="font-medium text-slate-700 dark:text-slate-300 block mb-1">Kinetostatics & Hertz Preload</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-slate-400">Mass (kg)</label>
                        <input
                          type="number"
                          value={movingMassKg}
                          onChange={e => setMovingMassKg(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                          className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs text-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-slate-400">Spring F_0 (N)</label>
                        <input
                          type="number"
                          value={springPreloadN}
                          onChange={e => setSpringPreloadN(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs text-slate-800 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-slate-400">k_s (N/mm)</label>
                        <input
                          type="number"
                          value={springStiffnessNPerMm}
                          onChange={e => setSpringStiffnessNPerMm(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs text-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Diagnostics Status Pill Box */}
                <div className="p-2.5 rounded border text-xs space-y-1.5 bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Max Pressure Angle α:</span>
                    <span className={`font-mono font-bold ${camResult.isPressureAngleSafe ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {camResult.maxPressureAngleDeg.toFixed(1)}° {camResult.isPressureAngleSafe ? '(Safe < 30°)' : '(Exceeds Limit!)'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Min Curvature Radius ρ:</span>
                    <span className={`font-mono font-bold ${!camResult.hasUndercutting ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {camResult.minRadiusOfCurvatureMm.toFixed(1)} mm {!camResult.hasUndercutting ? '(No Undercut)' : '(Undercut!)'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Max Hertz Contact σ_H:</span>
                    <span className={`font-mono font-bold ${camResult.pittingSafetyFactor >= 1.0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {camResult.maxHertzianStressMpa.toFixed(0)} MPa (S_H = {camResult.pittingSafetyFactor.toFixed(2)})
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300">ISO 281 Follower Life L_10h:</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {camResult.rollerBearingL10h.toLocaleString()} hrs
                    </span>
                  </div>
                </div>

                {camResult.hasUndercutting && (
                  <div className="p-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded text-rose-800 dark:text-rose-200 text-[11px] flex items-start space-x-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <span><strong>Undercutting Detected:</strong> Curvature radius is smaller than follower roller radius. Increase base radius to {camResult.recommendedBaseRadiusMm} mm or decrease roller radius.</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveCamToProject}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs flex items-center justify-center space-x-1.5 shadow-xs transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Cam to Project CamTables</span>
                </button>
              </div>

              {/* Center/Right Visualization Canvas & Metrics */}
              <div className="col-span-8 space-y-4">
                
                {/* 2D Interactive Cam Canvas */}
                <div className="bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">2D Profile & Roller Contact Kinematics</span>
                    <div className="flex items-center space-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Crank Angle: <strong>{camAngleScrub}°</strong></span>
                      <input
                        type="range"
                        min="0"
                        max="360"
                        value={camAngleScrub}
                        onChange={e => setCamAngleScrub(parseInt(e.target.value))}
                        className="w-32 accent-indigo-600"
                      />
                    </div>
                  </div>

                  <div className="relative w-full h-80 bg-slate-900 rounded-lg flex items-center justify-center overflow-hidden border border-slate-700">
                    <svg viewBox="-160 -160 320 320" className="w-full h-full">
                      {/* Grid / Axes */}
                      <line x1="-150" y1="0" x2="150" y2="0" stroke="#334155" strokeWidth="0.8" strokeDasharray="3 3" />
                      <line x1="0" y1="-150" x2="0" y2="150" stroke="#334155" strokeWidth="0.8" strokeDasharray="3 3" />
                      
                      {/* Base Circle */}
                      <circle cx="0" cy="0" r={baseRadiusMm} fill="none" stroke="#475569" strokeWidth="1" strokeDasharray="4 2" />

                      {/* Cam Profile Surface */}
                      <path
                        d={camResult.points.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.profileSurfaceX} ${-pt.profileSurfaceY}`, '') + ' Z'}
                        fill="rgba(99, 102, 241, 0.15)"
                        stroke="#818cf8"
                        strokeWidth="2.5"
                      />

                      {/* Conjugate track if active */}
                      {camType === 'conjugate_double_track' && (
                        <path
                          d={camResult.points.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.conjugateSurfaceX || 0} ${-(pt.conjugateSurfaceY || 0)}`, '') + ' Z'}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="1.5"
                          strokeDasharray="3 2"
                        />
                      )}

                      {/* Pitch Curve */}
                      <path
                        d={camResult.points.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.rollerCenterX} ${-pt.rollerCenterY}`, '') + ' Z'}
                        fill="none"
                        stroke="#64748b"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />

                      {/* Active Follower Roller */}
                      <circle
                        cx={activeCamPoint.rollerCenterX}
                        cy={-activeCamPoint.rollerCenterY}
                        r={rollerRadiusMm}
                        fill="rgba(244, 63, 94, 0.3)"
                        stroke="#f43f5e"
                        strokeWidth="2"
                      />
                      <circle
                        cx={activeCamPoint.rollerCenterX}
                        cy={-activeCamPoint.rollerCenterY}
                        r="2.5"
                        fill="#f43f5e"
                      />

                      {/* Contact Point indicator */}
                      <circle
                        cx={activeCamPoint.profileSurfaceX}
                        cy={-activeCamPoint.profileSurfaceY}
                        r="3"
                        fill="#10b981"
                      />

                      {/* Shaft center */}
                      <circle cx="0" cy="0" r="4" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" />
                    </svg>

                    <div className="absolute top-3 left-3 bg-slate-900/80 backdrop-blur-sm p-2 rounded border border-slate-700 text-[10px] space-y-1 text-slate-300">
                      <div>Lift s(θ): <strong className="text-white">{activeCamPoint.sMm.toFixed(2)} mm</strong></div>
                      <div>Velocity v(t): <strong className="text-white">{activeCamPoint.velocityMmS.toFixed(1)} mm/s</strong></div>
                      <div>Accel a(t): <strong className="text-white">{activeCamPoint.accelMPerS2.toFixed(2)} m/s²</strong></div>
                      <div>Pressure Angle α: <strong className={activeCamPoint.pressureAngleDeg > 30 ? 'text-rose-400' : 'text-emerald-400'}>{activeCamPoint.pressureAngleDeg.toFixed(1)}°</strong></div>
                      <div>Hertz Stress: <strong className="text-indigo-300">{activeCamPoint.hertzianStressMpa.toFixed(0)} MPa</strong></div>
                    </div>
                  </div>
                </div>

                {/* Instantaneous Curves Overview */}
                <div className="grid grid-cols-4 gap-3 text-center">
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200 dark:border-slate-700 shadow-sm">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Max Follower Speed</span>
                    <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.velocityMmS))).toFixed(1)} mm/s
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200 dark:border-slate-700 shadow-sm">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Peak Follower Accel</span>
                    <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.accelMPerS2))).toFixed(2)} m/s²
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200 dark:border-slate-700 shadow-sm">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Max Jerk Derivative</span>
                    <div className="text-sm font-bold text-amber-600 dark:text-amber-400 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.jerkMPerS3))).toFixed(0)} m/s³
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded border border-slate-200 dark:border-slate-700 shadow-sm">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Max Snap s''''(t)</span>
                    <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.snapMPerS4))).toFixed(0)} m/s⁴
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* TAB 2: 4-Bar Linkage Kinematics */}
          {activeTab === 'linkage_dae' && linkageResult && activeLinkagePoint && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span>Planar 4-Bar Mechanism Parameters</span>
                  <span className="text-[10px] text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded font-mono">DAE Index 1/3</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Crank Length a (Link 2) (mm)</label>
                    <input
                      type="number"
                      value={crankLengthMm}
                      onChange={e => setCrankLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Coupler Length b (Link 3) (mm)</label>
                    <input
                      type="number"
                      value={couplerLengthMm}
                      onChange={e => setCouplerLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Rocker Length c (Link 4) (mm)</label>
                    <input
                      type="number"
                      value={rockerLengthMm}
                      onChange={e => setRockerLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Ground Distance d (Link 1) (mm)</label>
                    <input
                      type="number"
                      value={groundLengthMm}
                      onChange={e => setGroundLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                    />
                  </div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Grashof Classification:</span>
                    <span className="font-bold text-indigo-700 dark:text-indigo-300">{linkageResult.grashofClass}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Min Transmission Angle μ:</span>
                    <span className={`font-mono font-bold ${linkageResult.isTransmissionAcceptable ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {linkageResult.minTransmissionAngleDeg}° {linkageResult.isTransmissionAcceptable ? '(Safe ≥ 45°)' : '(Poor < 45°)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Singularities / Dead Centers:</span>
                    <span className={`font-bold ${linkageResult.hasSingularities ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {linkageResult.hasSingularities ? 'Detected (Locking Risk)' : 'None (Smooth Rotation)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Max Tracer Velocity:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{linkageResult.maxTracerVelocityMmS} mm/s</span>
                  </div>
                </div>

                <div className="p-2.5 bg-indigo-50/70 dark:bg-indigo-950/40 rounded border border-indigo-200 dark:border-indigo-800 space-y-2">
                  <div className="text-[10px] font-bold uppercase text-indigo-800 dark:text-indigo-300">Generative Target Path Envelope</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-600 dark:text-slate-300">Target Span X (mm)</label>
                      <input type="number" value={targetReachMm} onChange={(e) => setTargetReachMm(Math.max(40, Number(e.target.value) || 40))} className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs font-mono" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 dark:text-slate-300">Target Lift Y (mm)</label>
                      <input type="number" value={targetLiftMm} onChange={(e) => setTargetLiftMm(Math.max(20, Number(e.target.value) || 20))} className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs font-mono" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = [
                        { x: 20, y: 30 },
                        { x: 20 + targetReachMm * 0.45, y: 30 + targetLiftMm * 0.7 },
                        { x: 20 + targetReachMm, y: 30 + targetLiftMm }
                      ];
                      const synth = synthesizeLinkageForTarget(target, groundLengthMm);
                      setCrankLengthMm(synth.crankLengthMm);
                      setCouplerLengthMm(synth.couplerLengthMm);
                      setRockerLengthMm(synth.rockerLengthMm);
                      setGroundLengthMm(synth.groundLengthMm);
                    }}
                    className="w-full py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold text-xs flex items-center justify-center space-x-1.5"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>Synthesize Grashof 4-Bar</span>
                  </button>
                </div>
              </div>

              {/* Visualization Canvas */}
              <div className="col-span-8 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Kinematic Mechanism Skeleton & Coupler Curve</span>
                    <div className="flex items-center space-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Crank Angle: <strong>{linkageAngleScrub}°</strong></span>
                      <input
                        type="range"
                        min="0"
                        max="360"
                        value={linkageAngleScrub}
                        onChange={e => setLinkageAngleScrub(parseInt(e.target.value))}
                        className="w-32 accent-indigo-600"
                      />
                    </div>
                  </div>

                  <div className="w-full h-80 bg-slate-900 rounded-lg flex items-center justify-center overflow-hidden border border-slate-700">
                    <svg viewBox="-80 -180 360 280" className="w-full h-full">
                      {/* Ground line */}
                      <line x1="0" y1="0" x2={groundLengthMm} y2="0" stroke="#475569" strokeWidth="3" strokeDasharray="6 3" />
                      
                      {/* Fixed Pivots */}
                      <circle cx="0" cy="0" r="6" fill="#fbbf24" stroke="#d97706" strokeWidth="2" />
                      <circle cx={groundLengthMm} cy="0" r="6" fill="#fbbf24" stroke="#d97706" strokeWidth="2" />
                      
                      {/* Tracer Curve */}
                      <path
                        d={linkageResult.points.reduce((acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.tracerPointX} ${-pt.tracerPointY}`, '') + ' Z'}
                        fill="none"
                        stroke="#a855f7"
                        strokeWidth="2"
                        strokeDasharray="4 2"
                      />

                      {/* Crank Link (Link 2) */}
                      <line
                        x1="0"
                        y1="0"
                        x2={activeLinkagePoint.crankPinX}
                        y2={-activeLinkagePoint.crankPinY}
                        stroke="#38bdf8"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />

                      {/* Coupler Link (Link 3) */}
                      <line
                        x1={activeLinkagePoint.crankPinX}
                        y1={-activeLinkagePoint.crankPinY}
                        x2={activeLinkagePoint.rockerPinX}
                        y2={-activeLinkagePoint.rockerPinY}
                        stroke="#10b981"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />

                      {/* Rocker Link (Link 4) */}
                      <line
                        x1={groundLengthMm}
                        y1="0"
                        x2={activeLinkagePoint.rockerPinX}
                        y2={-activeLinkagePoint.rockerPinY}
                        stroke="#f59e0b"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />

                      {/* Coupler tracer arm */}
                      <line
                        x1={activeLinkagePoint.crankPinX}
                        y1={-activeLinkagePoint.crankPinY}
                        x2={activeLinkagePoint.tracerPointX}
                        y2={-activeLinkagePoint.tracerPointY}
                        stroke="#a855f7"
                        strokeWidth="2"
                      />

                      {/* Moving Joints */}
                      <circle cx={activeLinkagePoint.crankPinX} cy={-activeLinkagePoint.crankPinY} r="5" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.5" />
                      <circle cx={activeLinkagePoint.rockerPinX} cy={-activeLinkagePoint.rockerPinY} r="5" fill="#f59e0b" stroke="#d97706" strokeWidth="1.5" />
                      <circle cx={activeLinkagePoint.tracerPointX} cy={-activeLinkagePoint.tracerPointY} r="4" fill="#ec4899" />
                    </svg>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded border border-slate-200 dark:border-slate-700">
                  <div>Transmission Angle μ: <strong className={activeLinkagePoint.isTransmissionSafe ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>{activeLinkagePoint.transmissionAngleDeg}°</strong></div>
                  <div>Rocker Angle θ4: <strong className="text-slate-800 dark:text-slate-100">{activeLinkagePoint.rockerAngleDeg}°</strong></div>
                  <div>Tracer Velocity: <strong className="text-indigo-600 dark:text-indigo-400">{activeLinkagePoint.tracerVelocityMmS} mm/s</strong></div>
                  <div>Tracer Accel: <strong className="text-purple-600 dark:text-purple-400">{activeLinkagePoint.tracerAccelMPerS2} m/s²</strong></div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Spectral & Input Shaping */}
          {activeTab === 'spectral_shaping' && inputShaperResult && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span>Flexible Structural Resonance Tuning</span>
                  <span className="text-[10px] text-teal-600 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 rounded font-mono">Elastodynamics</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Machine Resonance Frequency f_n (Hz)</label>
                    <input
                      type="number"
                      value={naturalFreqHz}
                      onChange={e => setNaturalFreqHz(Math.max(1, parseFloat(e.target.value) || 1))}
                      className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Damping Ratio ζ (Zeta)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={dampingRatio}
                      onChange={e => setDampingRatio(Math.max(0.001, parseFloat(e.target.value) || 0.001))}
                      className="w-full mt-0.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-slate-800 dark:text-slate-100 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Input Shaper Algorithm</label>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { id: 'ZV', label: 'ZV (2-Impulse)' },
                        { id: 'ZVD', label: 'ZVD (3-Impulse)' },
                        { id: 'ZVDD', label: 'ZVDD (4-Impulse)' },
                        { id: 'EI', label: 'EI (Extra-Insensitive)' }
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setShaperType(opt.id)}
                          className={`py-1.5 rounded text-xs font-semibold border ${
                            shaperType === opt.id
                              ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-500 text-teal-700 dark:text-teal-300'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Impulse Sequence Amplitudes:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                      [{inputShaperResult.impulseAmplitudes.join(', ')}]
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Impulse Delays:</span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                      [{inputShaperResult.impulseTimesSec.map(t => `${(t * 1000).toFixed(1)}ms`).join(', ')}]
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Vibration Suppression:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {inputShaperResult.residualVibrationSuppressionPercent}% Residual Damping
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-span-8 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
                <span className="font-semibold text-slate-800 dark:text-slate-100 block">Raw FFT Harmonics & ZV/ZVD Shaped Acceleration Comparison</span>

                <InteractiveChart
                  xValues={fftSpectrum.slice(0, 48).map((pt) => pt.frequencyHz)}
                  series={[
                    {
                      id: 'fft-mag',
                      label: 'FFT Harmonic Amplitude',
                      color: '#4f46e5',
                      unit: 'm/s²',
                      values: fftSpectrum.slice(0, 48).map((pt) => pt.magnitude),
                      type: 'bar'
                    }
                  ]}
                  xLabel="Harmonic Frequency"
                  xUnit="Hz"
                  yLabel="Amplitude"
                  yUnit="m/s²"
                  height={165}
                  thresholds={[{ value: 0, label: '0', color: '#cbd5e1' }]}
                />

                <InteractiveChart
                  xValues={inputShaperResult.shapedPoints.map((pt) => pt.t)}
                  series={[
                    {
                      id: 'raw-acc',
                      label: 'Unshaped Accel',
                      color: '#94a3b8',
                      unit: 'm/s²',
                      values: inputShaperResult.shapedPoints.map((_, idx) => camResult.points[idx]?.accelMPerS2 ?? 0),
                      type: 'dashed'
                    },
                    {
                      id: 'shaped-acc',
                      label: `${shaperType} Shaped Accel`,
                      color: '#059669',
                      unit: 'm/s²',
                      values: inputShaperResult.shapedPoints.map((pt) => pt.acc),
                      strokeWidth: 2.3
                    }
                  ]}
                  xLabel="Time"
                  xUnit="s"
                  yLabel="Accel"
                  yUnit="m/s²"
                  height={165}
                />

                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-slate-700 dark:text-slate-200">
                      Convolved Feedforward Filter cancels residual structural oscillation near {naturalFreqHz} Hz.
                    </span>
                  </div>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
                    Suppression: {inputShaperResult.residualVibrationSuppressionPercent}%
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Multi-Axis Common DC Bus Optimizer */}
          {activeTab === 'dc_bus_optimizer' && dcBusResult && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span>Common DC Bus Kinematic Balancing</span>
                  <span className="text-[10px] text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded font-mono">Regen Shared</span>
                </div>

                <div className="p-3 bg-yellow-50/60 dark:bg-amber-950/40 rounded border border-yellow-200 dark:border-amber-800 text-xs space-y-2 text-slate-700 dark:text-slate-200">
                  <p>
                    By phase-shifting slave axes relative to master peaks, braking energy is directly consumed by motoring axes without chopper resistor losses.
                  </p>
                </div>

                <div className="space-y-2">
                  <span className="font-medium text-slate-800 dark:text-slate-100 block text-xs">Calculated Optimal Phase Offsets:</span>
                  {dcBusResult.optimizedPhases.map(axis => (
                    <div key={axis.axisId} className="p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded flex justify-between items-center text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-200">{axis.axisName}</span>
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        +{axis.optimalPhaseShiftDeg}° ({axis.optimalPhaseShiftSec}s)
                      </span>
                    </div>
                  ))}
                </div>

                <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Grid Peak Infeed (Unaligned):</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{dcBusResult.unalignedPeakInfeedKw} kW</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">Grid Peak Infeed (Balanced):</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{dcBusResult.alignedPeakInfeedKw} kW</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1.5">
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">Peak Infeed Power Cut:</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">-{dcBusResult.peakPowerReductionPercent}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">Annual Energy Saved:</span>
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{dcBusResult.energySavedKwhPerYear.toLocaleString()} kWh/yr</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-700 dark:text-slate-200 font-semibold">CO₂ Emissions Avoided:</span>
                    <span className="font-mono font-bold text-teal-600 dark:text-teal-400">{dcBusResult.co2SavedKgPerYear} kg CO₂/yr</span>
                  </div>
                </div>
              </div>

              {/* Full-Width Power Waveform Graph via InteractiveChart */}
              <div className="col-span-8 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-100 mb-2">
                    Total DC Bus Shared Power Waveform (Unaligned vs Phase-Optimized)
                  </div>

                  <InteractiveChart
                    xValues={dcBusResult.unalignedTotalPowerKw.map((_, i) =>
                      parseFloat(((i / Math.max(1, dcBusResult.unalignedTotalPowerKw.length - 1)) * (60 / camRpm)).toFixed(3))
                    )}
                    series={[
                      {
                        id: 'unaligned',
                        label: 'Unaligned Baseline',
                        color: '#f43f5e',
                        unit: 'kW',
                        values: dcBusResult.unalignedTotalPowerKw,
                        type: 'dashed'
                      },
                      {
                        id: 'aligned',
                        label: 'Optimized Common DC',
                        color: '#10b981',
                        unit: 'kW',
                        values: dcBusResult.alignedTotalPowerKw,
                        strokeWidth: 2.5
                      }
                    ]}
                    xLabel="Cycle Time"
                    xUnit="s"
                    yLabel="Total Power"
                    yUnit="kW"
                    height={260}
                    thresholds={[{ value: 0, label: '0 kW', color: '#94a3b8' }]}
                  />
                </div>

                <div className="mt-3 p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded text-emerald-800 dark:text-emerald-200 text-xs flex items-center justify-between">
                  <span>
                    Energy Peak Reduction: Connected servodrives exchange kinetic regenerative energy across the shared DC bus link.
                  </span>
                  <span className="font-bold text-sm">-{dcBusResult.peakPowerReductionPercent}% Peak kW</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: CAD / CAM / CNC & PLC Post-Processor */}
          {activeTab === 'cad_cam_export' && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span>CAD / CAM & PLC Export Formats</span>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 rounded font-mono">Multi-Standard</span>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">Select Target System</span>
                  
                  {(
                    [
                      { id: 'step', name: 'STEP AP242 (3D Solid B-Rep CAD)', cat: 'CAD 3D' },
                      { id: 'iges', name: 'IGES 5.3 (2D/3D Surface & Contour)', cat: 'CAD' },
                      { id: 'gcode_iso', name: 'ISO 6983 G-Code (Universal CNC)', cat: 'CNC Milling' },
                      { id: 'gcode_siemens', name: 'Siemens Sinumerik 840D (COMPCAD)', cat: 'CNC Milling' },
                      { id: 'gcode_heidenhain', name: 'Heidenhain Klartext (iTNC 530/640)', cat: 'CNC Milling' },
                      { id: 'siemens_xml', name: 'Siemens S7-1500T TO_Cam XML', cat: 'PLC Cam Table' },
                      { id: 'twincat_xml', name: 'Beckhoff TwinCAT 3 NC-Cam XML', cat: 'PLC Cam Table' }
                    ] as Array<{ id: ExportDialect; name: string; cat: string }>
                  ).map(fmt => (
                    <button
                      type="button"
                      key={fmt.id}
                      onClick={() => setExportDialect(fmt.id)}
                      className={`w-full text-left px-3 py-2 rounded text-xs flex items-center justify-between border transition-all ${
                        exportDialect === fmt.id
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-600 text-indigo-900 dark:text-indigo-200 font-semibold'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span>{fmt.name}</span>
                      <span className="text-[10px] text-slate-400 font-normal">{fmt.cat}</span>
                    </button>
                  ))}
                </div>

                <div className="pt-2 space-y-2">
                  <button
                    type="button"
                    onClick={handleDownloadFile}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-medium text-xs flex items-center justify-center space-x-1.5 shadow"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Formatted Export File</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded font-medium text-xs flex items-center justify-center space-x-1.5 border border-slate-300 dark:border-slate-600"
                  >
                    {copiedNotification ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copied to Clipboard!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Code to Clipboard</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Code / Text Preview */}
              <div className="col-span-8 bg-white dark:bg-slate-900 p-4 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">Post-Processed Code Output Preview</span>
                    <span className="text-slate-400 text-[11px] font-mono">{exportContent.length} characters</span>
                  </div>

                  <div className="w-full h-[400px] bg-slate-950 rounded p-3 text-slate-200 font-mono text-[11px] overflow-auto border border-slate-700">
                    <pre>{exportContent}</pre>
                  </div>
                </div>

                <div className="mt-3 p-2.5 bg-slate-100 dark:bg-slate-800 rounded text-slate-600 dark:text-slate-300 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Ready for direct import into Siemens TIA Portal Openness, TwinCAT NC, Mastercam, or CNC controllers.</span>
                </div>
              </div>
            </div>
          )}

        </div>
    </ModalShell>
  );
};
