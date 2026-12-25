import React, { useMemo, useState } from 'react';
import {
  Filter,
  Activity,
  Plus,
  FileText,
  SlidersHorizontal,
  ShieldCheck,
  Lock,
  Leaf
} from 'lucide-react';
import { Select } from '../Common';
import { useCatalogs } from '../../utils/catalogLoader';
import { useI18n } from '../../i18n/I18nContext';
import { useUnitSystem } from '../../utils/unitSystem';
import { formatWithSystemUnit } from '../../utils/unitConversion';
import { MotorSpec, DriveSpec, GearboxSpec, SizingMetrics, NodeParameters } from '../../types';
import type { AxisSimulationEvaluation } from '../../utils/motionSimulation';
import {
  calculateAxisDynamics,
  calculateThermalDerating,
  calculateEquivalentBearingLife,
  calculateHoldingBrakeVerification,
  calculatePwmAndCableEffects,
  calculateMotorLifeCycleCost,
  calculateDriveCurrentVerification,
  resolveAxisBusVoltage
} from '../../utils/physics';
import { ComponentDatasheetModal, CatalogExplorerModal } from '../../lazyModals';
import { ModalShell } from '../ui/ModalShell';
import { TorqueSpeedChart } from './motorDrive/TorqueSpeedChart';
import { MotorSelectionTable } from './motorDrive/MotorSelectionTable';
import { DriveVerificationPanel } from './motorDrive/DriveVerificationPanel';

type CatalogComponent = MotorSpec | DriveSpec | GearboxSpec;

interface DatasheetModalState {
  isOpen: boolean;
  type: 'motor' | 'drive' | 'gearbox';
  item: CatalogComponent | null;
}

export const MotorDriveForm = ({
  params,
  onUpdate,
  onlyDrive,
  sizingMetrics,
  axisEvaluation
}: {
  params: NodeParameters;
  onUpdate: (p: Record<string, unknown>) => void;
  onlyMotor?: boolean;
  onlyDrive?: boolean;
  sizingMetrics?: SizingMetrics;
  axisEvaluation?: AxisSimulationEvaluation | null;
}) => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const [vendorFilter, setVendorFilter] = useState<string>('All Vendors');
  const [searchTerm, setSearchTerm] = useState('');
  const [compatibleDrivesOnly, setCompatibleDrivesOnly] = useState(false);
  const [showTnCurve, setShowTnCurve] = useState(true);
  const [tableView, setTableView] = useState<'safety' | 'specs'>('safety');
  const [isAddMotorOpen, setIsAddMotorOpen] = useState(false);
  const [isAddDriveOpen, setIsAddDriveOpen] = useState(false);

  // Datasheet & Explorer Modal State
  const [datasheetModal, setDatasheetModal] = useState<DatasheetModalState>({
    isOpen: false,
    type: 'motor',
    item: null
  });
  const [isExplorerOpen, setIsExplorerOpen] = useState(false);

  const [newMotor, setNewMotor] = useState<MotorSpec>({
    vendor: 'Custom',
    model: 'MTR-Custom-1',
    ratedSpeed: 3000,
    peakSpeed: 6000,
    ratedTorque: 5.0,
    peakTorque: 15.0,
    ratedPower: 1.5,
    ratedCurrent: 3.5,
    torqueConstant: 1.43,
    voltageConstant: 92.0,
    efficiency: 92.0,
    powerFactor: 0.93,
    inertia: 2.5,
    allowableInertiaRatio: 10,
    costIndex: 1.0,
    motorMass: 6.0,
    flangeSize: 100,
    shaftDiameter: 19,
    shaftLength: 40,
    maxRadialForce: 750,
    maxAxialForce: 250,
    protectionClass: 'IP65'
  });

  const [newDrive, setNewDrive] = useState<DriveSpec>({
    vendor: 'Custom',
    model: 'DRV-Custom-1',
    supplyVoltage: 400,
    ratedOutputCurrent: 5.0,
    nominalBusVoltage: 540,
    maxCurrent: 10.0,
    pwmFrequency: 8
  });

  const { catalogs, api, refresh: refreshCatalogs } = useCatalogs();
  const motorCatalog = catalogs.motors;
  const driveCatalog = catalogs.drives;

  const motorVendors = ['All Vendors', ...Array.from(new Set(motorCatalog.map((m) => m.vendor)))];
  const driveVendors = Array.from(new Set(driveCatalog.map((d) => d.vendor)));

  const dynamics = useMemo(() => calculateAxisDynamics(params), [params]);
  const appInertia = dynamics.reflectedLoadInertiaKgCm2;
  const thermalDerating = calculateThermalDerating(
    parseFloat(String(params.ambientTemp ?? 40)),
    parseFloat(String(params.altitude || 1000)),
    params.insulationClass
  );

  const operatingPoints = useMemo(() => {
    if (!axisEvaluation || !axisEvaluation.timeSeries.length) return [];
    const dyn = axisEvaluation.dynamics;
    const isLinear = params.axisUsage === 'Linear';
    const feed = dyn.linearFeedPerRevMm > 0 ? dyn.linearFeedPerRevMm : isLinear ? 10 : 360;
    const ratio = Math.max(0.1, dyn.gearboxRatio || 1);
    const ts = axisEvaluation.timeSeries;
    const step = Math.max(1, Math.ceil(ts.length / 180));
    const pts: Array<{ t: number; speedRpm: number; torqueNm: number }> = [];
    for (let i = 0; i < ts.length; i += step) {
      const pt = ts[i];
      const loadRpm = isLinear ? (Math.abs(pt.vel) / feed) * 60 : Math.abs(pt.vel) / 6;
      pts.push({ t: pt.t, speedRpm: loadRpm * ratio, torqueNm: Math.abs(pt.torque) });
    }
    return pts;
  }, [axisEvaluation, params.axisUsage]);

  const req = useMemo(
    () => ({
      ratedTorque: sizingMetrics?.rmsTorque ?? 7.42,
      peakTorque: sizingMetrics?.peakTorque ?? 9.7,
      ratedSpeed: sizingMetrics?.rmsSpeed ?? 2159,
      peakSpeed: sizingMetrics?.peakSpeed ?? 2865
    }),
    [sizingMetrics]
  );

  const selectedMotor = useMemo(
    () => motorCatalog.find((m) => m.model === params.motorModel),
    [params.motorModel, motorCatalog]
  );

  const selectedDrive = useMemo(
    () => driveCatalog.find((d) => d.model === params.driveModel),
    [params.driveModel, driveCatalog]
  );

  // Dynamic Bearing Life (ISO 281 L10h) based on equivalent radial load spectrum
  const driverDiaM = parseFloat(String(params.driverDiameter || params.pinionDiameter || 40)) / 1000;
  const actualMotorRadialForceN = driverDiaM > 0 ? (2 * req.peakTorque) / driverDiaM : 320;
  const avgOperatingSpeedRpm = req.ratedSpeed || 2000;
  const motorBearingLife = useMemo(() => {
    return calculateEquivalentBearingLife(
      20000,
      Number(params.maxRadialForce) || 750,
      Number(params.ratedSpeed) || 3000,
      actualMotorRadialForceN,
      avgOperatingSpeedRpm,
      'ball'
    );
  }, [params.maxRadialForce, params.ratedSpeed, actualMotorRadialForceN, avgOperatingSpeedRpm]);

  // 1. Holding Brake Safety (EN ISO 13849 / EN 81)
  const brakeDelayMs = selectedMotor?.brakeEngagementTime ?? 40;
  const holdingBrakeVerification = useMemo(() => {
    const brakeTorque = selectedMotor?.brakeTorque || (selectedMotor?.ratedTorque ? selectedMotor.ratedTorque * 1.5 : 8.0);
    const holdReq = Math.max(0.1, Math.abs(dynamics.gravityTorqueNm));
    return calculateHoldingBrakeVerification(
      holdReq,
      brakeTorque,
      Math.max(10, req.peakSpeed || Number(params.peakSpeed) || 3000),
      dynamics.totalInertiaKgM2,
      dynamics.linearFeedPerRevMm || Number(params.feedConstant) || 10,
      dynamics.gearboxRatio || 1,
      1500,
      brakeDelayMs,
      params.axisUsage === 'Linear'
    );
  }, [selectedMotor, dynamics, req.peakSpeed, params.peakSpeed, params.feedConstant, params.axisUsage, brakeDelayMs]);

  // 2. Motor Life Cycle Cost & IE Efficiency (IEC 60034-30-2)
  const lccAnalysis = useMemo(() => {
    const pKw = parseFloat(String(selectedMotor?.ratedPower || params.ratedPower || 2.5));
    const eff = parseFloat(String(selectedMotor?.efficiency || params.motorEfficiency || 92.5));
    return calculateMotorLifeCycleCost(pKw, eff);
  }, [selectedMotor, params.ratedPower, params.motorEfficiency]);

  // 3. PWM Inverter Derating & Cable dV/dt Analysis (IEC 60034-18-41)
  const cableLengthM = Number(params.cableLength) || 25;
  const cableCrossSectionMm2 = Number(params.cableCrossSection) || 2.5;
  const selectedPwmKhz = Number(params.pwmFrequency) || 8;

  const resolvedBusV = resolveAxisBusVoltage(params);
  const pwmAndCableEffects = useMemo(() => {
    const ratedDriveCurrent = parseFloat(String(params.driveRatedCurrent || params.driveMaxCurrent || 10));
    return calculatePwmAndCableEffects(
      ratedDriveCurrent,
      selectedPwmKhz,
      cableLengthM,
      cableCrossSectionMm2,
      resolvedBusV
    );
  }, [params.driveRatedCurrent, params.driveMaxCurrent, selectedPwmKhz, cableLengthM, cableCrossSectionMm2, resolvedBusV]);

  const driveCurrentCheck = useMemo(() => {
    if (!selectedMotor || !selectedDrive) return null;
    return calculateDriveCurrentVerification(
      selectedMotor,
      selectedDrive,
      req.ratedTorque,
      req.peakTorque,
      selectedPwmKhz,
      parseFloat(String(params.ambientTemp || 40))
    );
  }, [selectedMotor, selectedDrive, req.ratedTorque, req.peakTorque, selectedPwmKhz, params.ambientTemp]);

  const axisSupplyVoltage = Number(params.supplyVoltage || 400);
  const ambientTempVal = parseFloat(String(params.ambientTemp || 40));

  const isDriveFullyCompatible = (d: DriveSpec): boolean => {
    const voltageOk = !d.supplyVoltage || Math.abs(d.supplyVoltage - axisSupplyVoltage) <= 80;
    if (!selectedMotor) return voltageOk;
    const chk = calculateDriveCurrentVerification(
      selectedMotor,
      d,
      req.ratedTorque,
      req.peakTorque,
      selectedPwmKhz,
      ambientTempVal
    );
    return voltageOk && chk.isContinuousPass && chk.isPeakPass;
  };

  const filteredMotors = useMemo(() => {
    return motorCatalog.filter((m) => {
      const matchVendor = vendorFilter === 'All Vendors' || m.vendor === vendorFilter;
      const matchSearch = m.model.toLowerCase().includes(searchTerm.toLowerCase());
      return matchVendor && matchSearch;
    });
  }, [vendorFilter, searchTerm, motorCatalog]);

  const availableDrives = useMemo(() => {
    return driveCatalog.filter((d) => {
      const matchVendor = !params.driveVendor || d.vendor === params.driveVendor;
      const matchCurrent = !selectedMotor || d.maxCurrent >= selectedMotor.ratedCurrent;
      if (!matchVendor || !matchCurrent) return false;
      if (!compatibleDrivesOnly) return true;
      const voltageOk = !d.supplyVoltage || Math.abs(d.supplyVoltage - axisSupplyVoltage) <= 80;
      if (!selectedMotor) return voltageOk;
      const chk = calculateDriveCurrentVerification(
        selectedMotor,
        d,
        req.ratedTorque,
        req.peakTorque,
        selectedPwmKhz,
        ambientTempVal
      );
      return voltageOk && chk.isContinuousPass && chk.isPeakPass;
    });
  }, [driveCatalog, params.driveVendor, selectedMotor, compatibleDrivesOnly, axisSupplyVoltage, req.ratedTorque, req.peakTorque, selectedPwmKhz, ambientTempVal]);

  const handleSelectMotor = (motor: MotorSpec) => {
    onUpdate({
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
  };

  const applyDriveSpec = (drive: DriveSpec, includeVendor = false) => {
    onUpdate({
      ...(includeVendor ? { driveVendor: drive.vendor } : {}),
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
  };

  const handleDriveVendorChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const firstModel = driveCatalog.find((d) => d.vendor === e.target.value);
    if (firstModel) {
      applyDriveSpec(firstModel, true);
    }
  };

  const handleDriveModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const specs = driveCatalog.find((d) => d.model === e.target.value);
    if (specs) {
      applyDriveSpec(specs, false);
    }
  };

  const handleSaveCustomMotor = () => {
    api?.saveCustomMotor(newMotor);
    handleSelectMotor(newMotor);
    refreshCatalogs();
    setIsAddMotorOpen(false);
  };

  const handleSaveCustomDrive = () => {
    api?.saveCustomDrive(newDrive);
    onUpdate({
      driveVendor: newDrive.vendor,
      driveModel: newDrive.model,
      driveSupplyVoltage: newDrive.supplyVoltage,
      driveRatedCurrent: newDrive.ratedOutputCurrent ?? Math.max(1, newDrive.maxCurrent / 2),
      driveNominalBusVoltage: newDrive.nominalBusVoltage ?? Math.round(newDrive.supplyVoltage * 1.35),
      driveMaxCurrent: newDrive.maxCurrent,
      pwmFrequency: newDrive.pwmFrequency
    });
    refreshCatalogs();
    setIsAddDriveOpen(false);
  };

  const handleOpenDatasheet = (type: 'motor' | 'drive' | 'gearbox', item: CatalogComponent) => {
    setDatasheetModal({ isOpen: true, type, item });
  };

  if (onlyDrive) {
    return (
      <>
        <DriveVerificationPanel
          params={params}
          onUpdate={onUpdate}
          selectedMotor={selectedMotor}
          selectedDrive={selectedDrive}
          driveCatalog={driveCatalog}
          driveVendors={driveVendors}
          availableDrives={availableDrives}
          compatibleDrivesOnly={compatibleDrivesOnly}
          onToggleCompatibleOnly={setCompatibleDrivesOnly}
          isDriveFullyCompatible={isDriveFullyCompatible}
          axisSupplyVoltage={axisSupplyVoltage}
          selectedPwmKhz={selectedPwmKhz}
          cableLengthM={cableLengthM}
          cableCrossSectionMm2={cableCrossSectionMm2}
          pwmAndCableEffects={pwmAndCableEffects}
          driveCurrentCheck={driveCurrentCheck}
          onOpenExplorer={() => setIsExplorerOpen(true)}
          onOpenDatasheet={(d) => handleOpenDatasheet('drive', d)}
          onOpenAddDrive={() => setIsAddDriveOpen(true)}
          onDriveVendorChange={handleDriveVendorChange}
          onDriveModelChange={handleDriveModelChange}
        />

        <ComponentDatasheetModal
          isOpen={datasheetModal.isOpen}
          onClose={() => setDatasheetModal({ isOpen: false, type: 'drive', item: null })}
          type={datasheetModal.type}
          motor={datasheetModal.type === 'motor' ? (datasheetModal.item as MotorSpec) : undefined}
          drive={datasheetModal.type === 'drive' ? (datasheetModal.item as DriveSpec) : undefined}
          gearbox={datasheetModal.type === 'gearbox' ? (datasheetModal.item as GearboxSpec) : undefined}
        />

        <CatalogExplorerModal
          isOpen={isExplorerOpen}
          onClose={() => setIsExplorerOpen(false)}
          initialTab="drives"
          activeAxisName={params.axisName}
          onSelectDrive={(d: DriveSpec) => applyDriveSpec(d, true)}
          onOpenDatasheet={handleOpenDatasheet}
        />

        <ModalShell
          isOpen={isAddDriveOpen}
          onClose={() => setIsAddDriveOpen(false)}
          title="Add Custom Drive"
          maxWidthClass="max-w-md"
          footer={
            <div className="flex justify-end space-x-2 w-full">
              <button type="button" onClick={() => setIsAddDriveOpen(false)} className="px-3 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs">
                Cancel
              </button>
              <button type="button" onClick={handleSaveCustomDrive} className="px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded text-xs font-bold">
                Add to Catalog
              </button>
            </div>
          }
        >
          <div className="text-xs space-y-2.5">
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Model Name</label>
              <input type="text" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newDrive.model} onChange={(e) => setNewDrive({ ...newDrive, model: e.target.value })} />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Supply Voltage (V)</label>
              <input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newDrive.supplyVoltage} onChange={(e) => setNewDrive({ ...newDrive, supplyVoltage: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Rated Current (Arms)</label>
              <input type="number" step="0.1" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newDrive.ratedOutputCurrent ?? 5} onChange={(e) => setNewDrive({ ...newDrive, ratedOutputCurrent: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Max Current (A)</label>
              <input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newDrive.maxCurrent} onChange={(e) => setNewDrive({ ...newDrive, maxCurrent: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Nominal DC Bus (V)</label>
              <input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newDrive.nominalBusVoltage ?? 540} onChange={(e) => setNewDrive({ ...newDrive, nominalBusVoltage: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-0.5">PWM Frequency (kHz)</label>
              <input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newDrive.pwmFrequency} onChange={(e) => setNewDrive({ ...newDrive, pwmFrequency: Number(e.target.value) })} />
            </div>
          </div>
        </ModalShell>
      </>
    );
  }

  const ieLabel =
    lccAnalysis.efficiencyClass === 'IE5'
      ? 'IE5 ULTRA PREMIUM'
      : lccAnalysis.efficiencyClass === 'IE4'
        ? 'IE4 SUPER PREMIUM'
        : lccAnalysis.efficiencyClass === 'IE3'
          ? 'IE3 PREMIUM'
          : `${lccAnalysis.efficiencyClass} STANDARD`;

  return (
    <div className="flex flex-col space-y-2.5 p-1">
      {/* Filtering Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 dark:bg-slate-800 p-2 border border-slate-300 dark:border-slate-700 rounded-md shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center space-x-2">
            <Filter size={14} className="text-slate-600 dark:text-slate-400" />
            <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase">Vendor:</span>
            <Select
              value={vendorFilter}
              options={motorVendors}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="w-40 !h-7"
            />
          </div>
          <div className="relative">
            <input
              type="text"
              aria-label="Filter Part Number"
              placeholder="Filter Part No..."
              className="pl-2.5 pr-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded bg-white dark:bg-slate-900 focus:border-sky-500 outline-none w-52 h-7"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Table View Toggle (Safety vs Specs) */}
          <div className="flex items-center space-x-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 p-0.5 rounded">
            <button
              type="button"
              onClick={() => setTableView('safety')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${tableView === 'safety' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'}`}
            >
              {t('motor.tabSafety')}
            </button>
            <button
              type="button"
              onClick={() => setTableView('specs')}
              className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${tableView === 'specs' ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'}`}
            >
              {t('motor.tabSpecs')}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedMotor && (
            <button
              type="button"
              onClick={() => handleOpenDatasheet('motor', selectedMotor)}
              className="flex items-center space-x-1 px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10px] font-bold text-sky-700 dark:text-sky-300 rounded-sm shadow-sm"
              title="Open Complete Certified Datasheet"
            >
              <FileText size={12} /> <span>{t('motor.datasheet')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExplorerOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700 hover:bg-sky-100 dark:hover:bg-sky-900/60 text-[10px] font-bold text-sky-800 dark:text-sky-200 rounded-sm shadow-sm"
            title="Browse Entire Catalog with Advanced Filters & Comparison"
          >
            <SlidersHorizontal size={12} /> <span>{t('motor.catalogExplorer')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTnCurve(!showTnCurve)}
            className={`flex items-center space-x-1 px-2 py-1 border text-[10px] font-bold rounded-sm shadow-sm ${
              showTnCurve
                ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Activity size={12} /> <span>{showTnCurve ? t('motor.hideTn') : t('motor.showTn')}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsAddMotorOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 rounded-sm shadow-sm"
          >
            <Plus size={12} /> <span>{t('motor.addMotor')}</span>
          </button>
        </div>
      </div>

      {/* Interactive T-n Characteristic Curve */}
      {showTnCurve && selectedMotor && (
        <TorqueSpeedChart
          motor={selectedMotor}
          req={req}
          derating={thermalDerating}
          ambientTemp={parseFloat(String(params.ambientTemp || 40))}
          altitude={parseFloat(String(params.altitude || 1000))}
          initialBusVoltage={resolvedBusV}
          cableResistanceOhm={pwmAndCableEffects.cableResistanceOhm}
          operatingPoints={operatingPoints}
        />
      )}

      {/* Motor Selection Table */}
      <MotorSelectionTable
        motors={filteredMotors}
        selectedModel={params.motorModel || ''}
        onSelect={handleSelectMotor}
        onOpenDatasheet={(m) => handleOpenDatasheet('motor', m)}
        appInertia={appInertia}
        req={req}
        derating={thermalDerating}
        tableView={tableView}
      />

      {/* Selected Component Status Bar & Specs Summary */}
      <div className="mt-2 p-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 grid grid-cols-6 gap-3 rounded-sm shrink-0">
        <div className="flex flex-col">
          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase">Selection</span>
          <span className="text-[11px] font-bold text-sky-900 dark:text-sky-200 truncate">{params.motorModel || 'None'}</span>
          {selectedMotor && (
            <span className="text-[9px] text-slate-500 dark:text-slate-400">
              Flange {selectedMotor.flangeSize}mm | {selectedMotor.motorMass}kg
            </span>
          )}
        </div>
        <div className="flex flex-col border-l border-slate-300 dark:border-slate-700 pl-3">
          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase">Rated Torque (Derated)</span>
          <span
            className={`text-[11px] font-mono font-bold ${
              params.motorModel
                ? (params.ratedTorque || 0) * thermalDerating >= req.ratedTorque
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
                : ''
            }`}
          >
            {formatWithSystemUnit((params.ratedTorque || 0) * thermalDerating, 'torque', unitSystem, 2)}
          </span>
          {selectedMotor && <span className="text-[9px] text-slate-500 dark:text-slate-400">Kt: {selectedMotor.torqueConstant || 1.4} Nm/A</span>}
        </div>
        <div className="flex flex-col border-l border-slate-300 dark:border-slate-700 pl-3">
          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase">Peak Torque</span>
          <span
            className={`text-[11px] font-mono font-bold ${
              params.motorModel
                ? (params.peakTorque || 0) >= req.peakTorque
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
                : ''
            }`}
          >
            {formatWithSystemUnit(params.peakTorque || 0, 'torque', unitSystem, 2)}
          </span>
          {selectedMotor && <span className="text-[9px] text-slate-500 dark:text-slate-400">Imax: {selectedMotor.peakCurrent || 18} A</span>}
        </div>
        <div className="flex flex-col border-l border-slate-300 dark:border-slate-700 pl-3">
          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase">Rated Current</span>
          <span className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100">{params.ratedCurrent || 0} Arms</span>
          {selectedMotor && <span className="text-[9px] text-slate-500 dark:text-slate-400">Ke: {selectedMotor.voltageConstant || 85} V/krpm</span>}
        </div>
        <div className="flex flex-col border-l border-slate-300 dark:border-slate-700 pl-3">
          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase">Inertia Ratio</span>
          <span
            className={`text-[11px] font-mono font-bold ${
              dynamics.inertiaRatio > (params.allowableInertiaRatio || 10)
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-800 dark:text-slate-100'
            }`}
          >
            {params.motorInertia ? `${dynamics.inertiaRatio.toFixed(2)} : 1` : '-'}
          </span>
          {selectedMotor && <span className="text-[9px] text-slate-500 dark:text-slate-400">Jm: {selectedMotor.inertia}{selectedMotor.brakeInertia ? `+${selectedMotor.brakeInertia}` : ''} kg·cm²</span>}
        </div>
        <div className="flex flex-col border-l border-slate-300 dark:border-slate-700 pl-3">
          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase">Env. Derating</span>
          <span className={`text-[11px] font-mono font-bold ${thermalDerating < 1 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {(thermalDerating * 100).toFixed(1)}% ({params.ambientTemp || 40}°C)
          </span>
          {selectedMotor && <span className="text-[9px] text-slate-500 dark:text-slate-400">Insul: {selectedMotor.insulationClass || 'Class F'}</span>}
        </div>
      </div>

      {/* Dynamic Bearing Service Life Card (ISO 281 L10h) */}
      {selectedMotor && (
        <div className="mt-2 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-sm text-xs shrink-0">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5 mb-2">
            <div className="flex items-center space-x-2 font-bold text-slate-700 dark:text-slate-200">
              <ShieldCheck size={14} className="text-sky-600 dark:text-sky-400" />
              <span>Shaft Radial Bearing Fatigue Life (ISO 281 L10h)</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                motorBearingLife.status === 'optimal'
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                  : motorBearingLife.status === 'acceptable'
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                    : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
              }`}
            >
              L10h: {motorBearingLife.lifeHours.toLocaleString()} h ({motorBearingLife.lifeYears} yrs)
            </span>
          </div>

          <div className="grid grid-cols-4 gap-4 text-[11px]">
            <div>
              <span className="text-slate-400 text-[10px] block">Catalog Limit Fr,max</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{selectedMotor.maxRadialForce || 750} N</span>
            </div>
            <div>
              <span className="text-slate-400 text-[10px] block">Applied Radial Load</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{actualMotorRadialForceN.toFixed(0)} N</span>
            </div>
            <div>
              <span className="text-slate-400 text-[10px] block">Load Avg Speed</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{avgOperatingSpeedRpm.toFixed(0)} RPM</span>
            </div>
            <div>
              <span className="text-slate-400 text-[10px] block">Service Target</span>
              <span className="font-mono font-bold text-sky-700 dark:text-sky-300">&gt; 20,000 hrs</span>
            </div>
          </div>
          {motorBearingLife.warningMessage && (
            <div className="mt-1.5 text-[10px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 p-1 rounded border border-amber-200 dark:border-amber-800">
              {motorBearingLife.warningMessage}
            </div>
          )}
        </div>
      )}

      {/* Holding Brake Safety Card (EN ISO 13849 / EN 81) */}
      {selectedMotor && (
        <div className="mt-2 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-sm text-xs shrink-0 space-y-2">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
            <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
              <Lock size={14} className="text-purple-600 dark:text-purple-400" />
              <span>Fail-Safe Holding Brake &amp; E-Stop Drop Verification (EN ISO 13849)</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                holdingBrakeVerification.isBrakeSafe && holdingBrakeVerification.isThermalSafe
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
              }`}
            >
              S = {holdingBrakeVerification.safetyFactor} {holdingBrakeVerification.isBrakeSafe ? '(CERTIFIED ≥ 2.0)' : '(UNDER-RATED)'}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-3 text-[11px]">
            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Static Holding Requirement</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{holdingBrakeVerification.holdingTorqueRequiredNm} Nm</span>
              <span className="text-[9px] text-slate-400 block">Brake Nominal: {holdingBrakeVerification.brakeTorqueNominalNm} Nm</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Coasting Free-Fall Drop</span>
              <span className="font-mono font-bold text-amber-700 dark:text-amber-400">{holdingBrakeVerification.freeCoastingDistanceMm} mm</span>
              <span className="text-[9px] text-slate-400 block">During {brakeDelayMs}ms spring delay</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Total Emergency Arrest</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{holdingBrakeVerification.totalEmergencyStoppingDistanceMm} mm</span>
              <span className="text-[9px] text-slate-400 block">Stop Time: {holdingBrakeVerification.stoppingTimeSec} s</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Thermal Stop Dissipation</span>
              <span className={`font-mono font-bold ${holdingBrakeVerification.isThermalSafe ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                {holdingBrakeVerification.energyDissipatedJoules} J
              </span>
              <span className="text-[9px] text-slate-400 block">Max Single Stop: {holdingBrakeVerification.maxPermissibleBrakeEnergyJoules} J</span>
            </div>
          </div>

          <div
            className={`text-[10px] px-2 py-1 rounded flex items-center ${
              holdingBrakeVerification.isBrakeSafe
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold'
            }`}
          >
            {holdingBrakeVerification.statusRecommendation}
          </div>
        </div>
      )}

      {/* IEC 60034-30-2 IE Efficiency & 10-Year Life Cycle Cost Card */}
      {selectedMotor && (
        <div className="mt-2 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-sm text-xs shrink-0 space-y-2">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
            <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
              <Leaf size={14} className="text-emerald-600 dark:text-emerald-400" />
              <span>Energy Efficiency Class (IEC 60034-30-2) &amp; 10-Year TCO/LCC</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold">
              {ieLabel} ({selectedMotor.efficiency || 92.5}%)
            </span>
          </div>

          <div className="grid grid-cols-4 gap-3 text-[11px]">
            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Annual Electricity Draw</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{lccAnalysis.annualEnergyKwh.toLocaleString()} kWh/yr</span>
              <span className="text-[9px] text-slate-400 block">€ {lccAnalysis.annualElectricityCostEuro.toLocaleString()} / year (@0.22 €/kWh)</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">10-Year Energy Expense</span>
              <span className="font-mono font-bold text-rose-700 dark:text-rose-400">€ {lccAnalysis.total10YearEnergyCostEuro.toLocaleString()}</span>
              <span className="text-[9px] text-slate-400 block">40,000 operating hours (2 shifts)</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">10-Year Total Cost (LCC)</span>
              <span className="font-mono font-bold text-sky-900 dark:text-sky-300">€ {lccAnalysis.totalLccEuro.toLocaleString()}</span>
              <span className="text-[9px] text-amber-700 dark:text-amber-400 font-semibold block">{lccAnalysis.energyCostSharePercent}% is energy expense!</span>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">CO₂ Carbon Footprint</span>
              <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">{lccAnalysis.annualCo2Kg.toLocaleString()} kg CO₂/yr</span>
              <span className="text-[9px] text-slate-400 block">{lccAnalysis.estimated10YearCo2Tons} tons CO₂ over 10 years</span>
            </div>
          </div>
        </div>
      )}

      {/* Datasheet Modal */}
      <ComponentDatasheetModal
        isOpen={datasheetModal.isOpen}
        onClose={() => setDatasheetModal({ isOpen: false, type: 'motor', item: null })}
        type={datasheetModal.type}
        motor={datasheetModal.type === 'motor' ? (datasheetModal.item as MotorSpec) : undefined}
        drive={datasheetModal.type === 'drive' ? (datasheetModal.item as DriveSpec) : undefined}
        gearbox={datasheetModal.type === 'gearbox' ? (datasheetModal.item as GearboxSpec) : undefined}
      />

      {/* Catalog Explorer Modal */}
      <CatalogExplorerModal
        isOpen={isExplorerOpen}
        onClose={() => setIsExplorerOpen(false)}
        initialTab="motors"
        activeAxisName={params.axisName}
        onSelectMotor={handleSelectMotor}
        onOpenDatasheet={handleOpenDatasheet}
      />

      <ModalShell
        isOpen={isAddMotorOpen}
        onClose={() => setIsAddMotorOpen(false)}
        title="Add Custom Motor to Catalog"
        icon={<Plus size={16} />}
        iconBgClass="bg-emerald-600 text-white"
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex justify-end space-x-2 w-full">
            <button type="button" onClick={() => setIsAddMotorOpen(false)} className="px-3 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs text-slate-700">
              Cancel
            </button>
            <button type="button" onClick={handleSaveCustomMotor} className="px-4 py-1 bg-sky-600 text-white rounded text-xs font-bold hover:bg-sky-700">
              Save &amp; Select
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Vendor</label><input type="text" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.vendor} onChange={(e) => setNewMotor({ ...newMotor, vendor: e.target.value })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Model Name</label><input type="text" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.model} onChange={(e) => setNewMotor({ ...newMotor, model: e.target.value })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Rated Torque (Nm)</label><input type="number" step="0.1" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.ratedTorque} onChange={(e) => setNewMotor({ ...newMotor, ratedTorque: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Peak Torque (Nm)</label><input type="number" step="0.1" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.peakTorque} onChange={(e) => setNewMotor({ ...newMotor, peakTorque: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Rated Speed (RPM)</label><input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.ratedSpeed} onChange={(e) => setNewMotor({ ...newMotor, ratedSpeed: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Peak Speed (RPM)</label><input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.peakSpeed} onChange={(e) => setNewMotor({ ...newMotor, peakSpeed: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Rated Current (Arms)</label><input type="number" step="0.1" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.ratedCurrent} onChange={(e) => setNewMotor({ ...newMotor, ratedCurrent: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Kt (Nm/A)</label><input type="number" step="0.01" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.torqueConstant ?? 1.4} onChange={(e) => setNewMotor({ ...newMotor, torqueConstant: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Ke (V/krpm)</label><input type="number" step="0.5" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.voltageConstant ?? 90} onChange={(e) => setNewMotor({ ...newMotor, voltageConstant: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Rotor Inertia (kg·cm²)</label><input type="number" step="0.01" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.inertia} onChange={(e) => setNewMotor({ ...newMotor, inertia: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Allowable Ratio</label><input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.allowableInertiaRatio} onChange={(e) => setNewMotor({ ...newMotor, allowableInertiaRatio: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Motor Mass (kg)</label><input type="number" step="0.1" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.motorMass} onChange={(e) => setNewMotor({ ...newMotor, motorMass: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Flange Size (mm)</label><input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.flangeSize} onChange={(e) => setNewMotor({ ...newMotor, flangeSize: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Max Radial Force (N)</label><input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.maxRadialForce} onChange={(e) => setNewMotor({ ...newMotor, maxRadialForce: Number(e.target.value) })} /></div>
          <div><label className="text-[10px] font-bold text-slate-500 block mb-0.5">Max Axial Force (N)</label><input type="number" className="w-full border border-slate-300 dark:border-slate-600 p-1.5 rounded bg-white dark:bg-slate-800" value={newMotor.maxAxialForce} onChange={(e) => setNewMotor({ ...newMotor, maxAxialForce: Number(e.target.value) })} /></div>
        </div>
      </ModalShell>
    </div>
  );
};
