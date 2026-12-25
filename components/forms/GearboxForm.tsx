import React, { useEffect, useMemo, useState } from 'react';
import { UnitInput, InputGroup, Select, SectionHeader } from '../Common';
import { useCatalogs } from '../../utils/catalogLoader';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { getDefaultUnitForSystem, toDisplay } from '../../utils/unitConversion';
import { GearboxSpec, NodeParameters } from '../../types';
import { Sparkles, Edit3, FileText, SlidersHorizontal, CheckCircle2, AlertTriangle, Cog, ShieldCheck, Activity, Check, X } from 'lucide-react';
import { ComponentDatasheetModal, CatalogExplorerModal } from '../../lazyModals';
import { calculateEquivalentBearingLife, calculateAxisDynamics, calculateOptimalGearboxRatio, calculateTwoMassResonance } from '../../utils/physics';
import type { AxisSimulationEvaluation } from '../../utils/motionSimulation';

export const GearboxForm = ({
  params,
  onUpdate,
  axisEvaluation
}: {
  params: NodeParameters;
  onUpdate: (p: Record<string, unknown>) => void;
  axisEvaluation?: AxisSimulationEvaluation | null;
}) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const forceUnit = getDefaultUnitForSystem('force', unitSystem);
  const massUnit = getDefaultUnitForSystem('mass', unitSystem);
  const fmtT = (nm: number, d = 1) => `${Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(d)} ${torqueUnit}`;
  const fmtF = (n: number) => `${Number(toDisplay(n, 'force', forceUnit)).toFixed(0)} ${forceUnit}`;
  const fmtM = (kg: number) => `${Number(toDisplay(kg, 'mass', massUnit)).toFixed(1)} ${massUnit}`;
  const [isCustomMode, setIsCustomMode] = useState<boolean>(params.gearboxVendor === 'Custom');
  const [datasheetOpen, setDatasheetOpen] = useState(false);
  const [explorerOpen, setIsExplorerOpen] = useState(false);
  const [showAutoSizeModal, setShowAutoSizeModal] = useState(false);

  useEffect(() => {
    setIsCustomMode(params.gearboxVendor === 'Custom');
  }, [params.gearboxVendor]);

  const catalog = useCatalogs().catalogs.gearboxes;
  const uniqueVendors = useMemo(() => ['Custom', ...Array.from(new Set(catalog.map(g => g.vendor)))], [catalog]);
  const availableModels = useMemo(() => catalog.filter(g => g.vendor === params.gearboxVendor), [catalog, params.gearboxVendor]);

  const selectedGearbox = useMemo(() => {
    return catalog.find(g => g.model === params.gearboxModel && g.vendor === params.gearboxVendor);
  }, [catalog, params.gearboxModel, params.gearboxVendor]);

  // Dynamic calculations for ratio auto-sizing & torsional resonance
  const dynamics = useMemo(() => calculateAxisDynamics(params), [params]);
  const jLoad = dynamics.loadSideInertiaKgCm2;
  const jMotor = dynamics.motorInertiaKgCm2 > 0 ? dynamics.motorInertiaKgCm2 : (parseFloat(String(params.motorInertia || 1.5)));

  const optimalSizing = useMemo(() => {
    const ratedMotorSpeed = parseFloat(String(params.motorRatedSpeed || params.ratedSpeed || 3000));
    return calculateOptimalGearboxRatio(jLoad, jMotor, 600, ratedMotorSpeed);
  }, [jLoad, jMotor, params.motorRatedSpeed, params.ratedSpeed]);

  const torsionalRigidity = selectedGearbox?.torsionalRigidity || params.gearboxTorsionalRigidity || 6.5;
  const twoMassResonance = useMemo(() => {
    const jReflectedLoad = dynamics.reflectedLoadInertiaKgCm2;
    return calculateTwoMassResonance(jMotor, jReflectedLoad, torsionalRigidity, 0.05, dynamics.gearboxRatio);
  }, [jMotor, dynamics.reflectedLoadInertiaKgCm2, torsionalRigidity, dynamics.gearboxRatio]);

  const handleApplyOptimalRatio = (ratio: number) => {
    const match = catalog.find(g => (g.vendor === params.gearboxVendor || g.vendor === 'Wittenstein') && g.ratio === ratio);
    if (match && !isCustomMode) {
      handleApplyGearbox(match);
    } else {
      onUpdate({
        gearboxRatio: ratio
      });
    }
    setShowAutoSizeModal(false);
  };

  const handleApplyGearbox = (specs: GearboxSpec) => {
    setIsCustomMode(false);
    onUpdate({
      gearboxVendor: specs.vendor,
      gearboxModel: specs.model,
      gearboxRatio: specs.ratio,
      gearboxEfficiency: specs.efficiency,
      gearboxInertia: specs.inertia,
      gearboxBacklash: specs.backlash,
      gearboxMaxInputSpeed: specs.maxInputSpeed,
      gearboxMass: specs.mass,
      gearboxNominalTorque: specs.nominalTorque,
      gearboxMaxTorque: specs.maxAccelerationTorque,
      gearboxMaxRadialForce: specs.maxRadialForce,
      gearboxMaxAxialForce: specs.maxAxialForce,
      gearboxTorsionalRigidity: specs.torsionalRigidity,
      gearboxOutputShaftDiameter: specs.outputShaftDiameter
    });
  };

  const handleVendorChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newVendor = e.target.value;
    if (newVendor === 'Custom') {
      setIsCustomMode(true);
      onUpdate({
        gearboxVendor: 'Custom',
        gearboxModel: 'Custom Gearbox',
        gearboxRatio: params.gearboxRatio || 5,
        gearboxEfficiency: params.gearboxEfficiency || 95,
        gearboxInertia: params.gearboxInertia || 0.2,
        gearboxBacklash: params.gearboxBacklash || 5,
        gearboxMaxInputSpeed: params.gearboxMaxInputSpeed || 5000
      });
      return;
    }

    setIsCustomMode(false);
    const models = catalog.filter(g => g.vendor === newVendor);
    const firstModel = models[0];
    if (firstModel) {
      handleApplyGearbox(firstModel);
    } else {
      onUpdate({ gearboxVendor: newVendor, gearboxModel: '' });
    }
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newModel = e.target.value;
    const specs = catalog.find(g => g.model === newModel && g.vendor === params.gearboxVendor);
    if (specs) {
      handleApplyGearbox(specs);
    }
  };

  const ratioVal = parseFloat(String(params.gearboxRatio || 1));
  const inertiaDivisor = (ratioVal * ratioVal).toFixed(1);

  // Output Shaft Radial Force Estimation (from real simulated peak torque & pulley/pinion diameter)
  const driverDiaM = (parseFloat(String(params.driverDiameter || params.pinionPCD || params.pinionDiameter || 50))) / 1000;
  const effPeakMotorTorque = axisEvaluation
    ? axisEvaluation.metrics.peakTorque
    : parseFloat(String(params.peakTorque || 10));
  const loadTorqueNm = effPeakMotorTorque * ratioVal;
  const estimatedRadialForceN = driverDiaM > 0 ? (2 * loadTorqueNm) / driverDiaM : 0;
  const permissibleRadialForceN = selectedGearbox?.maxRadialForce || params.gearboxMaxRadialForce || 1650;
  const isRadialSafe = estimatedRadialForceN <= permissibleRadialForceN;

  // Dynamic Gearbox Output Bearing Service Life (ISO 281 L10h)
  const actualGearboxRadialForceN = estimatedRadialForceN > 0 ? estimatedRadialForceN : permissibleRadialForceN * 0.45;
  const avgOutputSpeedRpm = axisEvaluation && axisEvaluation.avgOutputSpeedRpm > 0
    ? axisEvaluation.avgOutputSpeedRpm
    : Math.max(1, (parseFloat(String(params.ratedSpeed || 3000))) / ratioVal);
  const gearboxBearingLife = useMemo(() => {
    return calculateEquivalentBearingLife(
      selectedGearbox?.serviceLife || 20000,
      permissibleRadialForceN,
      Math.max(100, (selectedGearbox?.nominalInputSpeed || 3700) / ratioVal),
      actualGearboxRadialForceN,
      avgOutputSpeedRpm,
      'ball'
    );
  }, [selectedGearbox, permissibleRadialForceN, actualGearboxRadialForceN, ratioVal, avgOutputSpeedRpm]);

  return (
    <div className="space-y-4">
      <SectionHeader 
        title="Gearbox & Speed Reducer" 
        rightContent={
          <div className="flex items-center space-x-2">
            {selectedGearbox && (
              <button
                type="button"
                onClick={() => setDatasheetOpen(true)}
                className="flex items-center px-2.5 py-1 rounded text-xs font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-sm"
                title="View Certified Gearbox Technical Datasheet"
              >
                <FileText size={13} className="mr-1.5 text-sky-600 dark:text-sky-400" />
                {t('gearbox.datasheet')}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAutoSizeModal(true)}
              className="flex items-center px-2.5 py-1 rounded text-xs font-bold bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 shadow-sm"
              title="Auto-Size Gearbox Ratio for Optimal Dynamic Matching"
            >
              <Sparkles size={13} className="mr-1.5 text-amber-600 dark:text-amber-400" />
              {t('gearbox.autoSize')}
            </button>

            <button
              type="button"
              onClick={() => setIsExplorerOpen(true)}
              className="flex items-center px-2.5 py-1 rounded text-xs font-bold bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 shadow-sm"
              title="Explore all precision gearboxes with filters"
            >
              <SlidersHorizontal size={13} className="mr-1.5 text-sky-600 dark:text-sky-400" />
              {t('gearbox.catalog')}
            </button>

            <button
              type="button"
              onClick={() => {
                const newMode = !isCustomMode;
                setIsCustomMode(newMode);
                if (newMode) onUpdate({ gearboxVendor: 'Custom', gearboxModel: 'Custom Gearbox' });
              }}
              className={`flex items-center px-2 py-1 rounded text-xs font-bold border ${isCustomMode ? 'bg-purple-50 dark:bg-purple-950/60 border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-200' : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
            >
              <Edit3 size={12} className="mr-1" />
              {isCustomMode ? 'Custom Mode' : 'Custom'}
            </button>
          </div>
        }
      />

      {/* Auto-Size Optimal Ratio Panel */}
      {showAutoSizeModal && (
        <div className="p-3 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 rounded-sm shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-amber-200 dark:border-amber-800 pb-1.5">
            <div className="flex items-center space-x-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <Sparkles size={15} className="text-amber-600 dark:text-amber-400" />
              <span>Optimal Transmission Ratio Sizing (Dynamic Matching)</span>
            </div>
            <button 
              type="button"
              aria-label="Close Auto-Size panel"
              onClick={() => setShowAutoSizeModal(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-0.5"
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs bg-white dark:bg-slate-900 p-2.5 rounded border border-amber-200 dark:border-amber-800">
            <div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Load Side Inertia (JL)</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{jLoad.toFixed(2)} kg·cm²</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Motor Rotor Inertia (JM)</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{jMotor.toFixed(2)} kg·cm²</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Theoretical Dynamic Match (1:1)</span>
              <span className="font-mono font-bold text-amber-700 dark:text-amber-300 text-sm">i_opt = {optimalSizing.exactDynamicRatio} : 1</span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200 mb-1.5">Recommended Standard Catalog Transmission Ratios:</div>
            <div className="grid grid-cols-4 gap-2">
              {optimalSizing.recommendedCatalogRatios.slice(0, 4).map((rec) => (
                <div key={rec.ratio} className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded p-2 flex flex-col justify-between hover:border-amber-400 transition-colors">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm text-slate-800 dark:text-slate-100 font-mono">i = {rec.ratio}:1</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                      Score {rec.score}%
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-600 dark:text-slate-300 mt-1">
                    Reflected ratio: <strong>{rec.inertiaRatio}:1</strong>
                  </div>
                  <div className="text-[9px] text-slate-500 dark:text-slate-400 italic mt-0.5 mb-2 truncate" title={rec.label}>
                    {rec.label}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyOptimalRatio(rec.ratio)}
                    className="w-full py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold flex items-center justify-center space-x-1"
                  >
                    <Check size={11} /> <span>Apply i = {rec.ratio}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Inertia Reflection Notice */}
      <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between">
        <div>
          <strong>Inertia Reflection Principle:</strong> Load inertia reflected to the motor is reduced by the square of the ratio: <strong>J_L,motor = J_load / i² = J_load / {inertiaDivisor}</strong>.
        </div>
        <div className="text-[11px] font-mono bg-white dark:bg-slate-800 px-2 py-1 rounded border border-sky-200 dark:border-sky-700 font-bold text-sky-900 dark:text-sky-100">
          Ratio: {ratioVal}:1
        </div>
      </div>

      {/* Selection Grid */}
      <div className="grid grid-cols-2 gap-8">
        <div className="space-y-2">
          <InputGroup label="Vendor">
            <Select value={params.gearboxVendor || uniqueVendors[0]} options={uniqueVendors} onChange={handleVendorChange} />
          </InputGroup>

          {!isCustomMode ? (
            <InputGroup label="Model">
              <Select value={params.gearboxModel} options={availableModels.map(m => m.model)} onChange={handleModelChange} />
            </InputGroup>
          ) : (
            <InputGroup label="Model Name">
              <input
                type="text"
                className="w-full text-xs border border-slate-300 dark:border-slate-600 px-2 h-6 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none rounded-sm"
                value={params.gearboxModel || 'Custom Gearbox'}
                onChange={(e) => onUpdate({ gearboxModel: e.target.value })}
              />
            </InputGroup>
          )}

          <InputGroup label="Gear Ratio (i)">
            <div className="flex items-center space-x-1.5 w-full">
              <div className="flex-1">
                <UnitInput 
                  value={params.gearboxRatio || 1} 
                  onChange={(val) => onUpdate({ gearboxRatio: parseFloat(val) || 1 })} 
                  type="ratio" 
                  readOnly={!isCustomMode} 
                />
              </div>
              <button
                type="button"
                onClick={() => setShowAutoSizeModal(true)}
                className="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[10px] font-bold shadow-sm flex items-center shrink-0 transition-colors"
                title="Auto-Size Gearbox Ratio for Dynamic Matching"
              >
                <Sparkles size={11} className="mr-1" />
                Auto-Size
              </button>
            </div>
          </InputGroup>

          <InputGroup label="Efficiency (%)">
            <UnitInput 
              value={params.gearboxEfficiency || 95} 
              onChange={(val) => onUpdate({ gearboxEfficiency: parseFloat(val) || 95 })} 
              type="efficiency" 
              readOnly={!isCustomMode} 
            />
          </InputGroup>
        </div>

        <div className="space-y-2">
          <InputGroup label="Gearbox Inertia">
            <UnitInput 
              value={params.gearboxInertia || 0} 
              onChange={(val) => onUpdate({ gearboxInertia: parseFloat(val) || 0 })} 
              type="inertia" 
              readOnly={!isCustomMode} 
            />
          </InputGroup>

          <InputGroup label="Backlash">
            <div className="flex w-full items-center space-x-1">
              <input
                type="number"
                step="0.5"
                min="0"
                readOnly={!isCustomMode}
                value={params.gearboxBacklash ?? 0}
                onChange={(e) => onUpdate({ gearboxBacklash: parseFloat(e.target.value) || 0 })}
                className={`flex-1 text-xs border border-slate-300 dark:border-slate-600 rounded-sm px-2 h-7 text-right font-mono tabular-nums outline-none ${
                  !isCustomMode
                    ? 'bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 cursor-not-allowed'
                    : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-sky-500'
                }`}
              />
              <span className="h-7 px-2 flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-sm text-[11px] text-slate-600 dark:text-slate-300 font-medium shrink-0">
                arcmin
              </span>
            </div>
          </InputGroup>

          <InputGroup label="Max Input Speed">
            <UnitInput 
              value={params.gearboxMaxInputSpeed || 5000} 
              onChange={(val) => onUpdate({ gearboxMaxInputSpeed: parseFloat(val) || 5000 })} 
              type="speed" 
              readOnly={!isCustomMode} 
            />
          </InputGroup>
        </div>
      </div>

      {/* Complete Mechanical & Durability Specifications Card */}
      {selectedGearbox && (
        <div className="border border-slate-200 dark:border-slate-700 rounded overflow-hidden mt-2">
          <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 border-b border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between text-xs">
            <span className="flex items-center">
              <Cog size={14} className="mr-1.5 text-sky-600 dark:text-sky-400" /> Certified Mechanical & Output Loading Ratings
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">DIN 3990 / ISO 9409-1</span>
          </div>

          <div className="p-3 bg-white dark:bg-slate-900 grid grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Nominal Torque (T2N)</span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{fmtT(selectedGearbox.nominalTorque || 45)}</span>
              <span className="text-[9px] text-slate-400 block">Accel T2B: {fmtT(selectedGearbox.maxAccelerationTorque || 72)}</span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Output Shaft Dimensions</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                Dia {selectedGearbox.outputShaftDiameter || 16} × {selectedGearbox.outputShaftLength || 28} mm
              </span>
              <span className="text-[9px] text-slate-400 block">{selectedGearbox.outputShaftType || 'DIN 6885-1 Key'}</span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Torsional Rigidity (Ct)</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{selectedGearbox.torsionalRigidity || 6.5} Nm / arcmin</span>
              <span className="text-[9px] text-slate-400 block">Weight: {fmtM(selectedGearbox.mass || 1.8)}</span>
            </div>

            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Permissible Output Radial Force</span>
              <span className="font-mono font-bold text-sky-900 dark:text-sky-300">{fmtF(selectedGearbox.maxRadialForce || 1650)}</span>
              <span className="text-[9px] text-slate-400 block">Axial Fa2: {fmtF(selectedGearbox.maxAxialForce || 2100)}</span>
            </div>
          </div>

          {/* Radial Loading & ISO 281 Bearing Life Verification */}
          <div className="bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700 px-3 py-2 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                {isRadialSafe ? <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400"/> : <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400"/>}
                <span className="text-slate-700 dark:text-slate-200">
                  Estimated Radial Force: <strong>{estimatedRadialForceN > 0 ? fmtF(estimatedRadialForceN) : '-'}</strong> (Permissible Limit: {fmtF(permissibleRadialForceN)})
                </span>
              </div>
              {estimatedRadialForceN > 0 && (
                <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${isRadialSafe ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'}`}>
                  {((estimatedRadialForceN / permissibleRadialForceN) * 100).toFixed(0)}% Radial Capacity
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              <div className="flex items-center space-x-1.5">
                <ShieldCheck size={14} className="text-sky-600 dark:text-sky-400" />
                <span>Output Bearing Life (ISO 281 L10h):</span>
                <strong className="text-sky-900 dark:text-sky-200 font-mono">{gearboxBearingLife.lifeHours.toLocaleString()} hours</strong>
                <span className="text-slate-400">({gearboxBearingLife.lifeYears} operating years @ 4,000 h/yr)</span>
              </div>
              <span className={`px-2 py-0.2 rounded font-bold text-[9px] ${
                gearboxBearingLife.status === 'optimal' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' :
                gearboxBearingLife.status === 'acceptable' ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800' :
                'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
              }`}>
                {gearboxBearingLife.status.toUpperCase()}
              </span>
            </div>

            {/* First-Mode Torsional Resonance Check */}
            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              <div className="flex items-center space-x-1.5">
                <Activity size={14} className="text-purple-600 dark:text-purple-400" />
                <span>2-Mass Torsional Resonance (f_res):</span>
                <strong className="text-purple-900 dark:text-purple-300 font-mono">{twoMassResonance.resonanceFreqHz} Hz</strong>
                <span className="text-slate-400">| Anti-Res (f_anti): {twoMassResonance.antiResonanceFreqHz} Hz | Rec. Bandwidth: ≤{twoMassResonance.recommendedBandwidthHz} Hz</span>
              </div>
              <span className={`px-2 py-0.2 rounded font-bold text-[9px] ${
                twoMassResonance.status === 'stiff' ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' :
                twoMassResonance.status === 'moderate' ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800' :
                'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
              }`}>
                {twoMassResonance.status.toUpperCase()} COUPLING
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Datasheet Modal */}
      <ComponentDatasheetModal
        isOpen={datasheetOpen}
        onClose={() => setDatasheetOpen(false)}
        type="gearbox"
        gearbox={selectedGearbox}
        appliedRadialForce={estimatedRadialForceN}
      />

      {/* Catalog Explorer Modal */}
      <CatalogExplorerModal
        isOpen={explorerOpen}
        onClose={() => setIsExplorerOpen(false)}
        initialTab="gearboxes"
        activeAxisName={params.axisName}
        onSelectGearbox={handleApplyGearbox}
      />
    </div>
  );
};
