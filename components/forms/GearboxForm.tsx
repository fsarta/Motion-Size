import React, { useMemo, useState } from 'react';
import { UnitInput, InputGroup, Select, SectionHeader } from '../Common';
import { getFullGearboxCatalog } from '../../catalogData';
import { GearboxSpec } from '../../types';
import { Sparkles, Edit3, Settings, FileText, SlidersHorizontal, CheckCircle2, AlertTriangle, Cog, ShieldCheck, Ruler, Activity, Check, X, Info } from 'lucide-react';
import { ComponentDatasheetModal } from '../modals/ComponentDatasheetModal';
import { CatalogExplorerModal } from '../modals/CatalogExplorerModal';
import { calculateEquivalentBearingLife, calculateAxisDynamics, calculateOptimalGearboxRatio, calculateTwoMassResonance } from '../../utils/physics';

export const GearboxForm = ({ params, onUpdate }: { params: any, onUpdate: (p: any) => void }) => {
  const [isCustomMode, setIsCustomMode] = useState<boolean>(params.gearboxVendor === 'Custom');
  const [datasheetOpen, setDatasheetOpen] = useState(false);
  const [explorerOpen, setIsExplorerOpen] = useState(false);
  const [showAutoSizeModal, setShowAutoSizeModal] = useState(false);

  const catalog = useMemo(() => getFullGearboxCatalog(), []);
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
    return calculateTwoMassResonance(jMotor, jReflectedLoad, torsionalRigidity);
  }, [jMotor, dynamics.reflectedLoadInertiaKgCm2, torsionalRigidity]);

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

  // Output Shaft Radial Force Estimation (from driver pulley or pinion)
  const driverDiaM = (parseFloat(String(params.driverDiameter || params.pinionDiameter || 50))) / 1000;
  const loadTorqueNm = parseFloat(String(params.peakTorque || 10)) * ratioVal;
  const estimatedRadialForceN = driverDiaM > 0 ? (2 * loadTorqueNm) / driverDiaM : 0;
  const permissibleRadialForceN = selectedGearbox?.maxRadialForce || params.gearboxMaxRadialForce || 1650;
  const isRadialSafe = estimatedRadialForceN <= permissibleRadialForceN;

  // Dynamic Gearbox Output Bearing Service Life (ISO 281 L10h)
  const actualGearboxRadialForceN = estimatedRadialForceN > 0 ? estimatedRadialForceN : permissibleRadialForceN * 0.45;
  const avgOutputSpeedRpm = Math.max(1, (parseFloat(String(params.ratedSpeed || 3000))) / ratioVal);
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
                onClick={() => setDatasheetOpen(true)}
                className="flex items-center px-2.5 py-1 rounded text-xs font-bold bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 shadow-sm"
                title="View Certified Gearbox Technical Datasheet"
              >
                <FileText size={13} className="mr-1.5 text-blue-600" />
                Datasheet
              </button>
            )}

            <button
              onClick={() => setShowAutoSizeModal(true)}
              className="flex items-center px-2.5 py-1 rounded text-xs font-bold bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 shadow-sm"
              title="Auto-Size Gearbox Ratio for Optimal Dynamic Matching"
            >
              <Sparkles size={13} className="mr-1.5 text-amber-600" />
              Auto-Size Ratio
            </button>

            <button
              onClick={() => setIsExplorerOpen(true)}
              className="flex items-center px-2.5 py-1 rounded text-xs font-bold bg-blue-50 border border-blue-300 text-blue-800 hover:bg-blue-100 shadow-sm"
              title="Explore all precision gearboxes with filters"
            >
              <SlidersHorizontal size={13} className="mr-1.5 text-blue-600" />
              Gearbox Catalog
            </button>

            <button
              onClick={() => {
                const newMode = !isCustomMode;
                setIsCustomMode(newMode);
                if (newMode) onUpdate({ gearboxVendor: 'Custom', gearboxModel: 'Custom Gearbox' });
              }}
              className={`flex items-center px-2 py-1 rounded text-xs font-bold border ${isCustomMode ? 'bg-purple-50 border-purple-300 text-purple-700' : 'bg-gray-100 border-gray-300 text-gray-600 hover:bg-gray-200'}`}
            >
              <Edit3 size={12} className="mr-1" />
              {isCustomMode ? 'Custom Mode' : 'Custom'}
            </button>
          </div>
        }
      />

      {/* Auto-Size Optimal Ratio Panel */}
      {showAutoSizeModal && (
        <div className="p-3 bg-amber-50/90 border border-amber-300 rounded-sm shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-amber-200 pb-1.5">
            <div className="flex items-center space-x-2 text-xs font-bold text-amber-900">
              <Sparkles size={15} className="text-amber-600" />
              <span>Optimal Transmission Ratio Sizing (Dynamic Matching)</span>
            </div>
            <button 
              onClick={() => setShowAutoSizeModal(false)}
              className="text-gray-400 hover:text-gray-700 p-0.5"
            >
              <X size={14} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs bg-white p-2.5 rounded border border-amber-200">
            <div>
              <span className="text-[10px] text-gray-500 font-bold block">Load Side Inertia (JL)</span>
              <span className="font-mono font-bold text-slate-800">{jLoad.toFixed(2)} kg·cm²</span>
            </div>
            <div>
              <span className="text-[10px] text-gray-500 font-bold block">Motor Rotor Inertia (JM)</span>
              <span className="font-mono font-bold text-slate-800">{jMotor.toFixed(2)} kg·cm²</span>
            </div>
            <div>
              <span className="text-[10px] text-gray-500 font-bold block">Theoretical Dynamic Match (1:1)</span>
              <span className="font-mono font-bold text-amber-700 text-sm">i_opt = {optimalSizing.exactDynamicRatio} : 1</span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold text-amber-900 mb-1.5">Recommended Standard Catalog Transmission Ratios:</div>
            <div className="grid grid-cols-4 gap-2">
              {optimalSizing.recommendedCatalogRatios.slice(0, 4).map((rec) => (
                <div key={rec.ratio} className="bg-white border border-amber-200 rounded p-2 flex flex-col justify-between hover:border-amber-400 transition-colors">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm text-slate-800 font-mono">i = {rec.ratio}:1</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800">
                      Score {rec.score}%
                    </span>
                  </div>
                  <div className="text-[10px] text-gray-600 mt-1">
                    Reflected ratio: <strong>{rec.inertiaRatio}:1</strong>
                  </div>
                  <div className="text-[9px] text-slate-500 italic mt-0.5 mb-2 truncate" title={rec.label}>
                    {rec.label}
                  </div>
                  <button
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
      <div className="p-3 bg-blue-50 border border-blue-200 rounded text-xs text-blue-900 flex items-center justify-between">
        <div>
          <strong>Inertia Reflection Principle:</strong> Load inertia reflected to the motor is reduced by the square of the ratio: <strong>J_L,motor = J_load / i² = J_load / {inertiaDivisor}</strong>.
        </div>
        <div className="text-[11px] font-mono bg-white px-2 py-1 rounded border border-blue-200 font-bold">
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
                className="w-full text-xs border border-gray-300 px-2 h-6 bg-white text-gray-900 focus:border-blue-500 outline-none"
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
            <UnitInput 
              value={params.gearboxBacklash || 0} 
              onChange={(val) => onUpdate({ gearboxBacklash: parseFloat(val) || 0 })} 
              type="angle" 
              readOnly={!isCustomMode} 
            />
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
        <div className="border border-gray-300 rounded overflow-hidden mt-2">
          <div className="bg-slate-100 px-3 py-2 border-b border-gray-300 font-bold text-slate-800 flex items-center justify-between text-xs">
            <span className="flex items-center">
              <Cog size={14} className="mr-1.5 text-blue-600" /> Certified Mechanical & Output Loading Ratings
            </span>
            <span className="text-[10px] text-gray-500 font-normal">DIN 3990 / ISO 9409-1</span>
          </div>

          <div className="p-3 bg-white grid grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-gray-500 text-[10px] font-bold block">Nominal Torque (T2N)</span>
              <span className="font-mono font-bold text-emerald-700">{selectedGearbox.nominalTorque || 45} Nm</span>
              <span className="text-[9px] text-gray-400 block">Accel T2B: {selectedGearbox.maxAccelerationTorque || 72} Nm</span>
            </div>

            <div>
              <span className="text-gray-500 text-[10px] font-bold block">Output Shaft Dimensions</span>
              <span className="font-mono font-bold text-slate-800">
                Dia {selectedGearbox.outputShaftDiameter || 16} × {selectedGearbox.outputShaftLength || 28} mm
              </span>
              <span className="text-[9px] text-gray-400 block">{selectedGearbox.outputShaftType || 'DIN 6885-1 Key'}</span>
            </div>

            <div>
              <span className="text-gray-500 text-[10px] font-bold block">Torsional Rigidity (Ct)</span>
              <span className="font-mono font-bold text-slate-800">{selectedGearbox.torsionalRigidity || 6.5} Nm / arcmin</span>
              <span className="text-[9px] text-gray-400 block">Weight: {selectedGearbox.mass || 1.8} kg</span>
            </div>

            <div>
              <span className="text-gray-500 text-[10px] font-bold block">Permissible Output Radial Force</span>
              <span className="font-mono font-bold text-blue-900">{selectedGearbox.maxRadialForce || 1650} N</span>
              <span className="text-[9px] text-gray-400 block">Axial Fa2: {selectedGearbox.maxAxialForce || 2100} N</span>
            </div>
          </div>

          {/* Radial Loading & ISO 281 Bearing Life Verification */}
          <div className="bg-slate-50 border-t border-gray-200 px-3 py-2 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                {isRadialSafe ? <CheckCircle2 size={15} className="text-green-600"/> : <AlertTriangle size={15} className="text-amber-600"/>}
                <span className="text-slate-700">
                  Estimated Radial Force: <strong>{estimatedRadialForceN > 0 ? estimatedRadialForceN.toFixed(0) : '-'} N</strong> (Permissible Limit: {permissibleRadialForceN} N)
                </span>
              </div>
              {estimatedRadialForceN > 0 && (
                <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${isRadialSafe ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                  {((estimatedRadialForceN / permissibleRadialForceN) * 100).toFixed(0)}% Radial Capacity
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-gray-200 text-slate-600">
              <div className="flex items-center space-x-1.5">
                <ShieldCheck size={14} className="text-blue-600" />
                <span>Output Bearing Life (ISO 281 L10h):</span>
                <strong className="text-blue-900 font-mono">{gearboxBearingLife.lifeHours.toLocaleString()} hours</strong>
                <span className="text-gray-400">({gearboxBearingLife.lifeYears} operating years @ 4,000 h/yr)</span>
              </div>
              <span className={`px-2 py-0.2 rounded font-bold text-[9px] ${
                gearboxBearingLife.status === 'optimal' ? 'bg-green-100 text-green-800 border border-green-200' :
                gearboxBearingLife.status === 'acceptable' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                'bg-red-100 text-red-800 border border-red-200'
              }`}>
                {gearboxBearingLife.status.toUpperCase()}
              </span>
            </div>

            {/* First-Mode Torsional Resonance Check */}
            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-gray-200 text-slate-600">
              <div className="flex items-center space-x-1.5">
                <Activity size={14} className="text-purple-600" />
                <span>2-Mass Torsional Resonance (f_res):</span>
                <strong className="text-purple-900 font-mono">{twoMassResonance.fRes} Hz</strong>
                <span className="text-gray-400">| Anti-Res (f_anti): {twoMassResonance.fAnti} Hz | Rec. Bandwidth: ≤{twoMassResonance.recommendedBandwidthHz} Hz</span>
              </div>
              <span className={`px-2 py-0.2 rounded font-bold text-[9px] ${
                twoMassResonance.status === 'stiff' ? 'bg-green-100 text-green-800 border border-green-200' :
                twoMassResonance.status === 'moderate' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                'bg-red-100 text-red-800 border border-red-200'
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
