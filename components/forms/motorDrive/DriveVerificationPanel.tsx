import React from 'react';
import {
  AlertTriangle,
  Cable,
  FileText,
  Plus,
  SlidersHorizontal,
  Zap
} from 'lucide-react';
import { InputGroup, SectionHeader, Select, UnitInput } from '../../Common';
import { useI18n } from '../../../i18n/I18nContext';
import { DriveSpec, MotorSpec, NodeParameters } from '../../../types';
import { DriveCurrentVerificationResult, PwmAndCableEffectsResult } from '../../../utils/physics';

interface DriveVerificationPanelProps {
  params: NodeParameters;
  onUpdate: (newParams: Record<string, unknown>) => void;
  selectedMotor?: MotorSpec;
  selectedDrive?: DriveSpec;
  driveCatalog: DriveSpec[];
  driveVendors: string[];
  availableDrives: DriveSpec[];
  compatibleDrivesOnly: boolean;
  onToggleCompatibleOnly: (checked: boolean) => void;
  isDriveFullyCompatible: (d: DriveSpec) => boolean;
  axisSupplyVoltage: number;
  selectedPwmKhz: number;
  cableLengthM: number;
  cableCrossSectionMm2: number;
  pwmAndCableEffects: PwmAndCableEffectsResult;
  driveCurrentCheck: DriveCurrentVerificationResult | null;
  onOpenExplorer: () => void;
  onOpenDatasheet: (drive: DriveSpec) => void;
  onOpenAddDrive: () => void;
  onDriveVendorChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onDriveModelChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
}

export const DriveVerificationPanel: React.FC<DriveVerificationPanelProps> = ({
  params,
  onUpdate,
  selectedMotor,
  selectedDrive,
  driveCatalog,
  driveVendors,
  availableDrives,
  compatibleDrivesOnly,
  onToggleCompatibleOnly,
  isDriveFullyCompatible,
  axisSupplyVoltage,
  selectedPwmKhz,
  cableLengthM,
  cableCrossSectionMm2,
  pwmAndCableEffects,
  driveCurrentCheck,
  onOpenExplorer,
  onOpenDatasheet,
  onOpenAddDrive,
  onDriveVendorChange,
  onDriveModelChange
}) => {
  const { t } = useI18n();
  const matchedDrive = driveCatalog.find((d) => d.model === params.driveModel);
  const isDriveCompatible = Boolean(matchedDrive && isDriveFullyCompatible(matchedDrive));
  const isVoltageMatched = Boolean(
    matchedDrive && (!matchedDrive.supplyVoltage || Math.abs(matchedDrive.supplyVoltage - axisSupplyVoltage) <= 80)
  );
  const isVendorMatched = Boolean(matchedDrive && (!selectedMotor || matchedDrive.vendor === selectedMotor.vendor));

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <SectionHeader title="Drive Specifications & Inverter Sizing" />
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={onOpenExplorer}
            className="flex items-center px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-sky-700 dark:text-sky-300 rounded shadow-sm"
          >
            <SlidersHorizontal size={13} className="mr-1.5 text-sky-600 dark:text-sky-400" /> {t('drive.browseCatalog')}
          </button>
          {selectedDrive && (
            <button
              type="button"
              onClick={() => onOpenDatasheet(selectedDrive)}
              className="flex items-center px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 rounded shadow-sm"
            >
              <FileText size={13} className="mr-1.5 text-sky-600 dark:text-sky-400" /> {t('drive.viewDatasheet')}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAddDrive}
            className="flex items-center px-2 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 rounded shadow-sm"
          >
            <Plus size={12} className="mr-1 text-emerald-600 dark:text-emerald-400" /> {t('drive.addCustom')}
          </button>
        </div>
      </div>

      {selectedMotor && availableDrives.length === 0 && (
        <div className="text-red-500 text-sm flex items-center mb-2">
          <AlertTriangle className="w-4 h-4 mr-2" />
          No compatible drives found for the selected motor current ({selectedMotor.ratedCurrent} Arms).
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2">
        <div className="space-y-2">
          <InputGroup label="Vendor">
            <Select value={params.driveVendor || params.motorVendor} options={driveVendors} onChange={onDriveVendorChange} />
          </InputGroup>
          <InputGroup label="Model">
            <Select value={params.driveModel} options={availableDrives.map((d) => d.model)} onChange={onDriveModelChange} className="min-w-0 truncate" />
          </InputGroup>
          <div className="flex flex-wrap items-center justify-between gap-2 pl-28 sm:pl-36 pt-0.5">
            <label className="inline-flex items-center space-x-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={compatibleDrivesOnly}
                onChange={(e) => onToggleCompatibleOnly(e.target.checked)}
                className="rounded accent-sky-600"
              />
              <span>{t('drive.compatibleOnly')}</span>
            </label>
            {matchedDrive && (
              <div className="flex flex-wrap gap-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold whitespace-nowrap ${
                    isDriveCompatible
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {isDriveCompatible ? '✓ I_rms & I_peak Pass' : '✗ Current Overload'}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold whitespace-nowrap ${
                    isVoltageMatched
                      ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {isVoltageMatched ? `✓ ${matchedDrive.supplyVoltage}V Match` : `⚠ ${matchedDrive.supplyVoltage}V ≠ ${axisSupplyVoltage}V`}
                </span>
                {isVendorMatched && (
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold whitespace-nowrap bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                    ✓ OEM Matched
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="space-y-2">
          <InputGroup label="Supply Voltage">
            <UnitInput value={params.driveSupplyVoltage} onChange={() => {}} type="voltage" readOnly />
          </InputGroup>
          <InputGroup label="Max Current">
            <UnitInput value={params.driveMaxCurrent} onChange={() => {}} type="current" readOnly />
          </InputGroup>
          <InputGroup label="PWM Freq.">
            <UnitInput value={params.pwmFrequency} onChange={() => {}} type="frequency" readOnly />
          </InputGroup>
        </div>
      </div>

      {/* Selected Drive Specifications Card */}
      {selectedDrive && (
        <div className="mt-4 p-4 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded">
          <div className="font-bold text-xs text-slate-800 dark:text-slate-100 mb-2 flex items-center">
            <Zap size={14} className="mr-1 text-amber-600 dark:text-amber-400" /> Inverter Physical & Electrical Summary
          </div>
          <div className="grid grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">DC Bus Voltage</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{selectedDrive.nominalBusVoltage || 540} VDC</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Internal Bus Capacitance</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{selectedDrive.internalBusCapacitance || 220} μF</span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Dimensions (W × H × D)</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                {selectedDrive.dimensions
                  ? `${selectedDrive.dimensions.width}×${selectedDrive.dimensions.height}×${selectedDrive.dimensions.depth} mm`
                  : '50×380×270 mm'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400 text-[10px] font-bold block">Unit Weight</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{selectedDrive.weight || 4.5} kg</span>
            </div>
          </div>
        </div>
      )}

      {/* PWM Switching Frequency Derating & Long Cable dV/dt Analysis Card */}
      <div className="mt-3 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded shadow-sm text-xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
          <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center space-x-1.5">
            <Cable size={14} className="text-sky-600 dark:text-sky-400" />
            <span>PWM Switching Frequency Derating & Cable Transmission (IEC 60034-18-41)</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
              pwmAndCableEffects.isVoltageDropAcceptable && pwmAndCableEffects.isPeakVoltageSafe
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
            }`}
          >
            {pwmAndCableEffects.isVoltageDropAcceptable && pwmAndCableEffects.isPeakVoltageSafe ? 'LINE & MOTOR SAFE' : 'FILTER RECOMMENDED'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded border border-slate-200 dark:border-slate-700">
          <div>
            <label className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">PWM Frequency</label>
            <select
              aria-label="PWM Frequency"
              value={selectedPwmKhz}
              onChange={(e) => onUpdate({ pwmFrequency: Number(e.target.value) })}
              className="w-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs font-mono"
            >
              <option value={4}>4 kHz (100% current)</option>
              <option value={8}>8 kHz (85% current)</option>
              <option value={12}>12 kHz (72% current)</option>
              <option value={16}>16 kHz (60% current)</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Cable Length (m)</label>
            <input
              aria-label="Cable Length (m)"
              type="number"
              value={cableLengthM}
              onChange={(e) => onUpdate({ cableLength: Math.max(1, Number(e.target.value) || 1) })}
              className="w-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs font-mono"
            />
          </div>

          <div>
            <label className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Wire Section (mm²)</label>
            <select
              aria-label="Wire Section (mm²)"
              value={cableCrossSectionMm2}
              onChange={(e) => onUpdate({ cableCrossSection: Number(e.target.value) })}
              className="w-full bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded px-1.5 py-0.5 text-xs font-mono"
            >
              <option value={1.5}>1.5 mm²</option>
              <option value={2.5}>2.5 mm²</option>
              <option value={4.0}>4.0 mm²</option>
              <option value={6.0}>6.0 mm²</option>
              <option value={10.0}>10.0 mm²</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">Derated Continuous Current</label>
            <span className="font-mono font-bold text-slate-800 dark:text-slate-100 text-sm block">
              {pwmAndCableEffects.effectiveContinuousCurrentA} Arms
            </span>
            <span className="text-[9px] text-slate-400">PWM Factor: {(pwmAndCableEffects.pwmDeratingFactor * 100).toFixed(0)}%</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-[11px]">
          <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
            <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Line Voltage Drop</span>
            <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
              {pwmAndCableEffects.voltageDropV} V ({pwmAndCableEffects.voltageDropPercent}%)
            </span>
            <span className="text-[9px] text-slate-400 block">R_cable: {pwmAndCableEffects.cableResistanceOhm} Ω</span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
            <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Motor Terminal Peak (Reflection)</span>
            <span className={`font-mono font-bold ${pwmAndCableEffects.isPeakVoltageSafe ? 'text-slate-800 dark:text-slate-100' : 'text-amber-700 dark:text-amber-400'}`}>
              {pwmAndCableEffects.reflectionPeakVoltageV} V_peak
            </span>
            <span className="text-[9px] text-slate-400 block">Class F/H Insulation Limit: 1100V</span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
            <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Output Filter Recommendation</span>
            <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200 leading-tight block">
              {pwmAndCableEffects.filterRecommendation}
            </span>
          </div>
        </div>

        {driveCurrentCheck && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[11px] pt-2 border-t border-slate-200 dark:border-slate-700">
            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Motor RMS Current</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{driveCurrentCheck.rmsCurrentA} Arms</span>
              <span className={`text-[9px] font-bold block ${driveCurrentCheck.isContinuousPass ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {driveCurrentCheck.continuousUtilizationPercent}% of derated ({driveCurrentCheck.deratedContinuousCurrentA} A)
              </span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Motor Peak Current</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{driveCurrentCheck.peakCurrentA} A</span>
              <span className={`text-[9px] font-bold block ${driveCurrentCheck.isPeakPass ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {driveCurrentCheck.peakUtilizationPercent}% of drive max ({driveCurrentCheck.driveMaxCurrentA} A)
              </span>
            </div>
            <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700 col-span-2 flex items-center justify-between">
              <div>
                <span className="text-slate-500 dark:text-slate-400 text-[10px] block">Drive Continuous & Peak Check</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  {driveCurrentCheck.isContinuousPass && driveCurrentCheck.isPeakPass
                    ? 'PASS — Inverter safely supports thermal & transient currents'
                    : 'OVERLOAD — Increase inverter frame size or reduce PWM frequency'}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                  driveCurrentCheck.isContinuousPass && driveCurrentCheck.isPeakPass
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                }`}
              >
                {driveCurrentCheck.isContinuousPass && driveCurrentCheck.isPeakPass ? 'PASS' : 'FAIL'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
