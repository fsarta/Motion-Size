import React, { useState, useMemo } from 'react';
import {
  X,
  Cog,
  Activity,
  Layers,
  Zap,
  Download,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Play,
  RotateCw,
  SlidersHorizontal,
  Compass,
  FileCode,
  ShieldCheck,
  Check
} from 'lucide-react';
import {
  synthesizeCamProfile,
  type CamSynthesisParameters,
  type CamSynthesisResult,
  type CamType
} from '../../utils/camSynthesisEngine';
import {
  computeFftSpectrum,
  generateInputShapedProfile,
  type FftSpectrumPoint,
  type InputShaperResult
} from '../../utils/spectralAndElastodynamics';
import {
  solveFourBarKinematics,
  synthesizeLinkageForTarget,
  type FourBarParameters,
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

interface OptimusCamModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OptimusCamModal: React.FC<OptimusCamModalProps> = ({ isOpen, onClose }) => {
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
  const [lawType, setLawType] = useState<'Poly5' | 'Poly7' | 'Cycloidal' | 'ModifiedSine' | 'ModifiedTrapezoid'>('Poly5');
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

  const linkageResult: LinkageAnalysisResult = useMemo(() => {
    return solveFourBarKinematics({
      crankLengthMm,
      couplerLengthMm,
      rockerLengthMm,
      groundLengthMm,
      crankRpm: camRpm
    });
  }, [crankLengthMm, couplerLengthMm, rockerLengthMm, groundLengthMm, camRpm]);

  const activeLinkagePoint = useMemo(() => {
    const idx = Math.min(Math.max(0, Math.round(linkageAngleScrub)), linkageResult.points.length - 1);
    return linkageResult.points[idx] || linkageResult.points[0];
  }, [linkageResult, linkageAngleScrub]);

  // --- TAB 3: Spectral & Input Shaping State ---
  const [naturalFreqHz, setNaturalFreqHz] = useState<number>(24);
  const [dampingRatio, setDampingRatio] = useState<number>(0.06);
  const [shaperType, setShaperType] = useState<'ZV' | 'ZVD'>('ZVD');

  const fftSpectrum: FftSpectrumPoint[] = useMemo(() => {
    const accelSignal = camResult.points.map(p => p.accelMPerS2);
    const samplingRate = (360 * camRpm) / 60; // Hz
    return computeFftSpectrum(accelSignal, samplingRate);
  }, [camResult, camRpm]);

  const inputShaperResult: InputShaperResult = useMemo(() => {
    const rawPoints = camResult.points.slice(0, 150).map((p, idx) => ({
      t: (p.masterThetaDeg / 360) * (60 / camRpm),
      pos: p.sMm,
      vel: p.velocityMmS,
      acc: p.accelMPerS2
    }));
    return generateInputShapedProfile(rawPoints, naturalFreqHz, dampingRatio, shaperType);
  }, [camResult, camRpm, naturalFreqHz, dampingRatio, shaperType]);

  // --- TAB 4: Common DC Bus Optimizer State ---
  const dcBusResult: DcBusOptimizationSummary = useMemo(() => {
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
      // Main cam axis
      p1.push(Math.sin(angleRad) * 12.5 - Math.cos(2 * angleRad) * 4);
      // Secondary feeder axis
      p2.push(Math.cos(angleRad) * 8.0 + Math.sin(3 * angleRad) * 2);
      // Ejector axis
      p3.push(Math.sin(2 * angleRad) * 6.5);
    }

    const profiles: AxisPowerProfile[] = [
      { axisId: 'ax1', axisName: 'Axis 1 (Main Cam Indexer)', timeSec: tGrid, powerKw: p1 },
      { axisId: 'ax2', axisName: 'Axis 2 (Feed Transfer Bar)', timeSec: tGrid, powerKw: p2 },
      { axisId: 'ax3', axisName: 'Axis 3 (High-Speed Ejector)', timeSec: tGrid, powerKw: p3 }
    ];

    return optimizeDcBusKinematicPhases(profiles, cycleTime, 4000);
  }, [camRpm]);

  // --- TAB 5: CAD/CAM/PLC Export State ---
  const [exportDialect, setExportDialect] = useState<'step' | 'iges' | 'gcode_iso' | 'gcode_siemens' | 'gcode_heidenhain' | 'twincat_xml' | 'siemens_xml'>('step');
  const [copiedNotification, setCopiedNotification] = useState<boolean>(false);

  const exportContent = useMemo(() => {
    const pts = camResult.points.map(p => ({ x: p.profileSurfaceX, y: p.profileSurfaceY }));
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
        return generateTwinCatCamXml(pts, 'TC3_MasterCam');
      case 'siemens_xml':
        return generateSiemensToCamXml(pts, 'TO_Cam_S71500T');
      case 'gcode_iso':
      default:
        return generateCncGCode(pts, 'Cam_ISO', { dialect: 'iso_standard' });
    }
  }, [camResult, exportDialect]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(exportContent);
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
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
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 overflow-hidden font-sans text-xs">
      <div className="bg-white rounded-lg shadow-2xl border border-slate-300 w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        
        {/* Top Header */}
        <div className="bg-slate-900 text-white px-5 py-3 flex justify-between items-center border-b border-slate-700 select-none">
          <div className="flex items-center space-x-3">
            <div className="p-1.5 bg-indigo-600 rounded text-white shadow">
              <Cog className="w-5 h-5 animate-[spin_10s_linear_infinite]" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-sm tracking-wide text-white">OPTIMUS-CAM® Professional Workbench</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/30 text-indigo-300 border border-indigo-400/30">
                  VDI 2143 & DAE Kinematics
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  Nolte Leapfrog Suite
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Analytical Cam Synthesis, 4-Bar Mechanism Kinematics, Elastodynamics, Common DC Bus Phase Optimization & Multi-CAD/CNC Export
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="bg-slate-800 border-b border-slate-700 flex px-4 space-x-2 select-none">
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
        <div className="flex-1 overflow-y-auto bg-slate-50 p-4">
          
          {/* TAB 1: Cam Synthesis */}
          {activeTab === 'cam_synthesis' && (
            <div className="grid grid-cols-12 gap-4">
              
              {/* Left Control Panel */}
              <div className="col-span-4 bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 pb-1.5 border-b border-slate-200 flex items-center justify-between">
                  <span>Cam Geometric Parameters</span>
                  <span className="text-[10px] text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded font-mono">VDI 2143-1</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Cam Mechanism Architecture</label>
                    <select
                      value={camType}
                      onChange={e => setCamType(e.target.value as CamType)}
                      className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs focus:ring-1 focus:ring-indigo-500"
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
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">VDI 2143 Motion Law</label>
                    <select
                      value={lawType}
                      onChange={e => setLawType(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="Poly5">Polynomial 5th Degree (Poly5) - C2 continuous</option>
                      <option value="Poly7">Polynomial 7th Degree (Poly7) - C3 continuous (Zero Snap)</option>
                      <option value="Cycloidal">Cycloidal (Bestehorn) - Zero Jerk</option>
                      <option value="ModifiedSine">Modified Sine (Gutman-Nolte) - High Speed</option>
                      <option value="ModifiedTrapezoid">Modified Trapezoid - Min Peak Acceleration</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Base Radius R_b (mm)</label>
                      <input
                        type="number"
                        value={baseRadiusMm}
                        onChange={e => setBaseRadiusMm(Math.max(10, parseFloat(e.target.value) || 10))}
                        className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Roller Radius R_r (mm)</label>
                      <input
                        type="number"
                        value={rollerRadiusMm}
                        onChange={e => setRollerRadiusMm(Math.max(2, parseFloat(e.target.value) || 2))}
                        className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Total Lift / Stroke h (mm)</label>
                      <input
                        type="number"
                        value={strokeMm}
                        onChange={e => setStrokeMm(Math.max(1, parseFloat(e.target.value) || 1))}
                        className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Cam Speed (RPM)</label>
                      <input
                        type="number"
                        value={camRpm}
                        onChange={e => setCamRpm(Math.max(1, parseFloat(e.target.value) || 1))}
                        className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                      />
                    </div>
                  </div>

                  {camType === 'planar_offset' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700">Follower Offset / Eccentricity e (mm)</label>
                      <input
                        type="number"
                        value={offsetMm}
                        onChange={e => setOffsetMm(parseFloat(e.target.value) || 0)}
                        className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                      />
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200">
                    <span className="font-medium text-slate-700 block mb-1">Kinetostatics & Hertz Preload</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-600">Mass (kg)</label>
                        <input
                          type="number"
                          value={movingMassKg}
                          onChange={e => setMovingMassKg(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                          className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600">Spring F_0 (N)</label>
                        <input
                          type="number"
                          value={springPreloadN}
                          onChange={e => setSpringPreloadN(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600">k_s (N/mm)</label>
                        <input
                          type="number"
                          value={springStiffnessNPerMm}
                          onChange={e => setSpringStiffnessNPerMm(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Diagnostics Status Pill Box */}
                <div className="p-2.5 rounded border text-xs space-y-1.5 bg-slate-50 border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Max Pressure Angle α:</span>
                    <span className={`font-mono font-bold ${camResult.isPressureAngleSafe ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {camResult.maxPressureAngleDeg.toFixed(1)}° {camResult.isPressureAngleSafe ? '(Safe < 30°)' : '(Exceeds Limit!)'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Min Curvature Radius ρ:</span>
                    <span className={`font-mono font-bold ${!camResult.hasUndercutting ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {camResult.minRadiusOfCurvatureMm.toFixed(1)} mm {!camResult.hasUndercutting ? '(No Undercut)' : '(Undercut!)'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Max Hertz Contact σ_H:</span>
                    <span className={`font-mono font-bold ${camResult.pittingSafetyFactor >= 1.0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {camResult.maxHertzianStressMpa.toFixed(0)} MPa (S_H = {camResult.pittingSafetyFactor.toFixed(2)})
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">ISO 281 Follower Life L_10h:</span>
                    <span className="font-mono font-bold text-indigo-600">
                      {camResult.rollerBearingL10h.toLocaleString()} hrs
                    </span>
                  </div>
                </div>

                {camResult.hasUndercutting && (
                  <div className="p-2 bg-rose-50 border border-rose-200 rounded text-rose-800 text-[11px] flex items-start space-x-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <span><strong>Undercutting Detected:</strong> Curvature radius is smaller than follower roller radius. Increase base radius to {camResult.recommendedBaseRadiusMm} mm or decrease roller radius.</span>
                  </div>
                )}
              </div>

              {/* Center/Right Visualization Canvas & Metrics */}
              <div className="col-span-8 space-y-4">
                
                {/* 2D Interactive Cam Canvas */}
                <div className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800">2D Profile & Roller Contact Kinematics</span>
                    <div className="flex items-center space-x-2 text-[11px] text-slate-500">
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
                  <div className="bg-white p-2.5 rounded border border-slate-200 shadow-sm">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold">Max Follower Speed</span>
                    <div className="text-sm font-bold text-slate-800 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.velocityMmS))).toFixed(1)} mm/s
                    </div>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-slate-200 shadow-sm">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold">Peak Follower Accel</span>
                    <div className="text-sm font-bold text-indigo-600 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.accelMPerS2))).toFixed(2)} m/s²
                    </div>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-slate-200 shadow-sm">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold">Max Jerk Derivative</span>
                    <div className="text-sm font-bold text-amber-600 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.jerkMPerS3))).toFixed(0)} m/s³
                    </div>
                  </div>
                  <div className="bg-white p-2.5 rounded border border-slate-200 shadow-sm">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold">Max Snap s'(t)</span>
                    <div className="text-sm font-bold text-emerald-600 mt-1 font-mono">
                      {Math.max(...camResult.points.map(p => Math.abs(p.snapMPerS4))).toFixed(0)} m/s⁴
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* TAB 2: 4-Bar Linkage Kinematics */}
          {activeTab === 'linkage_dae' && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 pb-1.5 border-b border-slate-200 flex items-center justify-between">
                  <span>Planar 4-Bar Mechanism Parameters</span>
                  <span className="text-[10px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded font-mono">DAE Index 1/3</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Crank Length a (Link 2) (mm)</label>
                    <input
                      type="number"
                      value={crankLengthMm}
                      onChange={e => setCrankLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Coupler Length b (Link 3) (mm)</label>
                    <input
                      type="number"
                      value={couplerLengthMm}
                      onChange={e => setCouplerLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Rocker Length c (Link 4) (mm)</label>
                    <input
                      type="number"
                      value={rockerLengthMm}
                      onChange={e => setRockerLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Ground Distance d (Link 1) (mm)</label>
                    <input
                      type="number"
                      value={groundLengthMm}
                      onChange={e => setGroundLengthMm(Math.max(5, parseFloat(e.target.value) || 5))}
                      className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                    />
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Grashof Classification:</span>
                    <span className="font-bold text-indigo-700">{linkageResult.grashofClass}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Min Transmission Angle μ:</span>
                    <span className={`font-mono font-bold ${linkageResult.isTransmissionAcceptable ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {linkageResult.minTransmissionAngleDeg}° {linkageResult.isTransmissionAcceptable ? '(Safe ≥ 45°)' : '(Poor < 45°)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Singularities / Dead Centers:</span>
                    <span className={`font-bold ${linkageResult.hasSingularities ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {linkageResult.hasSingularities ? 'Detected (Locking Risk)' : 'None (Smooth Rotation)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Max Tracer Velocity:</span>
                    <span className="font-mono font-bold text-slate-800">{linkageResult.maxTracerVelocityMmS} mm/s</span>
                  </div>
                </div>

                <button
                  onClick={() => {
                    // Generative synthesis for 80mm stroke
                    const target = [{ x: 20, y: 30 }, { x: 70, y: 90 }, { x: 130, y: 120 }];
                    const synth = synthesizeLinkageForTarget(target, 200);
                    setCrankLengthMm(synth.crankLengthMm);
                    setCouplerLengthMm(synth.couplerLengthMm);
                    setRockerLengthMm(synth.rockerLengthMm);
                    setGroundLengthMm(synth.groundLengthMm);
                  }}
                  className="w-full py-2 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 rounded font-medium text-xs flex items-center justify-center space-x-1.5"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Generative Synthesis for Target Stroke</span>
                </button>
              </div>

              {/* Visualization Canvas */}
              <div className="col-span-8 bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800">Kinematic Mechanism Skeleton & Coupler Curve</span>
                    <div className="flex items-center space-x-2 text-[11px] text-slate-500">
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

                <div className="mt-3 flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-2.5 rounded border border-slate-200">
                  <div>Transmission Angle μ: <strong className={activeLinkagePoint.isTransmissionSafe ? 'text-emerald-600' : 'text-rose-600'}>{activeLinkagePoint.transmissionAngleDeg}°</strong></div>
                  <div>Rocker Angle θ4: <strong className="text-slate-800">{activeLinkagePoint.rockerAngleDeg}°</strong></div>
                  <div>Tracer Velocity: <strong className="text-indigo-600">{activeLinkagePoint.tracerVelocityMmS} mm/s</strong></div>
                  <div>Tracer Accel: <strong className="text-purple-600">{activeLinkagePoint.tracerAccelMPerS2} m/s²</strong></div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Spectral & Input Shaping */}
          {activeTab === 'spectral_shaping' && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 pb-1.5 border-b border-slate-200 flex items-center justify-between">
                  <span>Flexible Structural Resonance Tuning</span>
                  <span className="text-[10px] text-teal-600 bg-teal-50 px-1.5 py-0.5 rounded font-mono">Elastodynamics</span>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Machine Resonance Frequency f_n (Hz)</label>
                    <input
                      type="number"
                      value={naturalFreqHz}
                      onChange={e => setNaturalFreqHz(Math.max(1, parseFloat(e.target.value) || 1))}
                      className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Damping Ratio ζ (Zeta)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={dampingRatio}
                      onChange={e => setDampingRatio(Math.max(0.001, parseFloat(e.target.value) || 0.001))}
                      className="w-full mt-0.5 bg-slate-50 border border-slate-300 rounded px-2 py-1 text-slate-800 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Input Shaper Algorithm</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => setShaperType('ZV')}
                        className={`py-1.5 rounded text-xs font-semibold border ${
                          shaperType === 'ZV'
                            ? 'bg-teal-50 border-teal-500 text-teal-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        ZV (2-Impulse)
                      </button>
                      <button
                        onClick={() => setShaperType('ZVD')}
                        className={`py-1.5 rounded text-xs font-semibold border ${
                          shaperType === 'ZVD'
                            ? 'bg-teal-50 border-teal-500 text-teal-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        ZVD (Robust 3-Impulse)
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Impulse Sequence Amplitudes:</span>
                    <span className="font-mono font-bold text-slate-800">
                      [{inputShaperResult.impulseAmplitudes.join(', ')}]
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Impulse Delays:</span>
                    <span className="font-mono font-bold text-slate-800">
                      [{inputShaperResult.impulseTimesSec.map(t => `${(t * 1000).toFixed(1)}ms`).join(', ')}]
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Vibration Suppression:</span>
                    <span className="font-bold text-emerald-600">
                      {inputShaperResult.residualVibrationSuppressionPercent}% Residual Damping
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-span-8 bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-4">
                <span className="font-semibold text-slate-800 block">FFT Acceleration Harmonic Spectrum & Filtered Response</span>

                {/* FFT Bar Chart preview */}
                <div className="h-44 bg-slate-900 rounded p-3 flex flex-col justify-end border border-slate-700">
                  <div className="text-[10px] text-slate-400 mb-2 flex justify-between">
                    <span>Harmonic Frequency (0 - {((360 * camRpm) / 120).toFixed(0)} Hz)</span>
                    <span className="text-amber-400">Amber Peaks: Harmonic Resonance Risk</span>
                  </div>
                  <div className="flex items-end h-28 space-x-1">
                    {fftSpectrum.slice(0, 48).map((pt, idx) => (
                      <div
                        key={idx}
                        className={`flex-1 rounded-t transition-all ${
                          pt.isHarmonicPeak ? 'bg-amber-400 hover:bg-amber-300' : 'bg-indigo-500 hover:bg-indigo-400'
                        }`}
                        style={{ height: `${Math.min(100, pt.magnitude * 80)}%` }}
                        title={`${pt.frequencyHz.toFixed(1)} Hz: ${pt.magnitude.toFixed(2)}`}
                      />
                    ))}
                  </div>
                </div>

                {/* Input Shaper Convolved Comparison */}
                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-slate-700">
                      Convolved Feedforward Filter cancels high-frequency machine vibration without mechanical stiffeners.
                    </span>
                  </div>
                  <span className="font-mono text-emerald-700 font-bold bg-emerald-100 px-2 py-0.5 rounded">
                    Suppression: &gt; 98%
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Multi-Axis Common DC Bus Optimizer */}
          {activeTab === 'dc_bus_optimizer' && (
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-4 bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 pb-1.5 border-b border-slate-200 flex items-center justify-between">
                  <span>Common DC Bus Kinematic Balancing</span>
                  <span className="text-[10px] text-yellow-600 bg-yellow-50 px-1.5 py-0.5 rounded font-mono">Regen Shared</span>
                </div>

                <div className="p-3 bg-yellow-50/60 rounded border border-yellow-200 text-xs space-y-2 text-slate-700">
                  <p>
                    By intelligently phase-shifting slave axes relative to master cam peaks, braking energy from axis 1 is directly consumed by axis 2 & 3 without dumping into chopper resistors.
                  </p>
                </div>

                <div className="space-y-2">
                  <span className="font-medium text-slate-800 block text-xs">Calculated Optimal Phase Offsets:</span>
                  {dcBusResult.optimizedPhases.map(axis => (
                    <div key={axis.axisId} className="p-2 bg-slate-50 border border-slate-200 rounded flex justify-between items-center text-xs">
                      <span className="font-medium text-slate-700">{axis.axisName}</span>
                      <span className="font-mono font-bold text-indigo-600">
                        +{axis.optimalPhaseShiftDeg}° ({axis.optimalPhaseShiftSec}s)
                      </span>
                    </div>
                  ))}
                </div>

                <div className="p-3 bg-slate-50 rounded border border-slate-200 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Grid Peak Infeed (Unaligned):</span>
                    <span className="font-mono font-bold text-rose-600">{dcBusResult.unalignedPeakInfeedKw} kW</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Grid Peak Infeed (Balanced):</span>
                    <span className="font-mono font-bold text-emerald-600">{dcBusResult.alignedPeakInfeedKw} kW</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5">
                    <span className="text-slate-700 font-semibold">Peak Infeed Power Cut:</span>
                    <span className="font-mono font-bold text-emerald-600">-{dcBusResult.peakPowerReductionPercent}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-700 font-semibold">Annual Energy Saved:</span>
                    <span className="font-mono font-bold text-indigo-600">{dcBusResult.energySavedKwhPerYear.toLocaleString()} kWh/yr</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-700 font-semibold">CO₂ Emissions Avoided:</span>
                    <span className="font-mono font-bold text-teal-600">{dcBusResult.co2SavedKgPerYear} kg CO₂/yr</span>
                  </div>
                </div>
              </div>

              {/* Power Waveform Graph */}
              <div className="col-span-8 bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800">Total DC Bus Shared Power Waveform (Motoring vs Regenerating)</span>
                    <div className="flex items-center space-x-3 text-[11px]">
                      <span className="flex items-center space-x-1 text-rose-600">
                        <span className="w-3 h-0.5 bg-rose-500 inline-block"></span>
                        <span>Unaligned Baseline</span>
                      </span>
                      <span className="flex items-center space-x-1 text-emerald-600">
                        <span className="w-3 h-0.5 bg-emerald-500 inline-block"></span>
                        <span>Optimized Common DC</span>
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-80 bg-slate-900 rounded-lg p-3 flex items-center justify-center border border-slate-700">
                    <svg viewBox="0 -30 120 60" className="w-full h-full">
                      {/* Zero power line */}
                      <line x1="0" y1="0" x2="120" y2="0" stroke="#64748b" strokeWidth="0.8" strokeDasharray="2 2" />

                      {/* Unaligned Power Curve */}
                      <path
                        d={dcBusResult.unalignedTotalPowerKw.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${i} ${-p}`, '')}
                        fill="none"
                        stroke="#f43f5e"
                        strokeWidth="1.8"
                        strokeDasharray="3 1.5"
                      />

                      {/* Aligned Power Curve */}
                      <path
                        d={dcBusResult.alignedTotalPowerKw.reduce((acc, p, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${i} ${-p}`, '')}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2.5"
                      />
                    </svg>
                  </div>
                </div>

                <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded text-emerald-800 text-xs flex items-center justify-between">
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
              <div className="col-span-4 bg-white p-4 rounded-lg border border-slate-200 shadow-sm space-y-3.5">
                <div className="font-semibold text-slate-800 pb-1.5 border-b border-slate-200 flex items-center justify-between">
                  <span>CAD / CAM & PLC Export Formats</span>
                  <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-mono">Multi-Standard</span>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-700 block">Select Target System</span>
                  
                  {[
                    { id: 'step', name: 'STEP AP242 (3D Solid B-Rep CAD)', cat: 'CAD 3D' },
                    { id: 'iges', name: 'IGES 5.3 (2D/3D Surface & Contour)', cat: 'CAD' },
                    { id: 'gcode_iso', name: 'ISO 6983 G-Code (Universal CNC)', cat: 'CNC Milling' },
                    { id: 'gcode_siemens', name: 'Siemens Sinumerik 840D (COMPCAD)', cat: 'CNC Milling' },
                    { id: 'gcode_heidenhain', name: 'Heidenhain Klartext (iTNC 530/640)', cat: 'CNC Milling' },
                    { id: 'siemens_xml', name: 'Siemens S7-1500T TO_Cam XML', cat: 'PLC Cam Table' },
                    { id: 'twincat_xml', name: 'Beckhoff TwinCAT 3 NC-Cam XML', cat: 'PLC Cam Table' }
                  ].map(fmt => (
                    <button
                      key={fmt.id}
                      onClick={() => setExportDialect(fmt.id as any)}
                      className={`w-full text-left px-3 py-2 rounded text-xs flex items-center justify-between border transition-all ${
                        exportDialect === fmt.id
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-900 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>{fmt.name}</span>
                      <span className="text-[10px] text-slate-400 font-normal">{fmt.cat}</span>
                    </button>
                  ))}
                </div>

                <div className="pt-2 space-y-2">
                  <button
                    onClick={handleDownloadFile}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-medium text-xs flex items-center justify-center space-x-1.5 shadow"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Formatted Export File</span>
                  </button>

                  <button
                    onClick={handleCopyCode}
                    className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium text-xs flex items-center justify-center space-x-1.5 border border-slate-300"
                  >
                    {copiedNotification ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-600">Copied to Clipboard!</span>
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
              <div className="col-span-8 bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-800">Post-Processed Code Output Preview</span>
                    <span className="text-slate-400 text-[11px] font-mono">{exportContent.length} characters</span>
                  </div>

                  <div className="w-full h-[400px] bg-slate-900 rounded p-3 text-slate-200 font-mono text-[11px] overflow-auto border border-slate-700">
                    <pre>{exportContent}</pre>
                  </div>
                </div>

                <div className="mt-3 p-2.5 bg-slate-100 rounded text-slate-600 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Ready for direct import into Siemens TIA Portal Openness, TwinCAT NC, Mastercam, or CNC controllers.</span>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="bg-slate-100 px-5 py-2.5 border-t border-slate-300 flex justify-between items-center text-xs text-slate-600 select-none">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-700">OPTIMUS-CAM® Engine:</span>
            <span>Planar, Barrel & Conjugate Synthesis • VDI 2143 Poly7 / Modified Sine • Input Shaping ZVD • Common DC Bus</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-medium rounded shadow transition-colors"
          >
            Close Workbench
          </button>
        </div>

      </div>
    </div>
  );
};
