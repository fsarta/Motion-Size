import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Settings,
  Zap,
  List,
  Activity,
  Check,
  Sparkles
} from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { MechanismForm } from './forms/MechanismForm';
import { ProfileEditor } from './ProfileEditor';
import { calculateAxisDynamics, calculateThermalDerating } from '../utils/physics';
import { evaluateAxisMotionProfile } from '../utils/motionSimulation';
import { useCatalogs } from '../utils/catalogLoader';
import { useToast } from './ui/Toast';
import { useI18n } from '../i18n/I18nContext';
import { useUnitSystem } from '../utils/unitSystem';
import { formatWithSystemUnit } from '../utils/unitConversion';
import { MotorSpec, NodeParameters, SizingMetrics, TreeNode } from '../types';

const WizardButton = ({
  label,
  icon,
  onClick,
  disabled,
  primary
}: {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`flex items-center justify-center py-1.5 px-4 border rounded shadow-xs text-xs font-bold transition-colors ${
      disabled
        ? 'opacity-40 cursor-not-allowed bg-slate-100 border-slate-300 text-slate-400'
        : primary
          ? 'bg-sky-600 hover:bg-sky-700 border-sky-700 text-white'
          : 'bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
    }`}
  >
    {icon && <span className="mr-1.5">{icon}</span>}
    {label}
  </button>
);

export const WizardPanel = () => {
  const { t } = useI18n();
  const { system: unitSystem } = useUnitSystem();
  const { addWizardAxis, setIsWizardOpen, camTables } = useProjectStore();
  const { catalogs } = useCatalogs();
  const toast = useToast();
  const [currentStep, setCurrentStep] = useState(0);
  const [sizingMetrics, setSizingMetrics] = useState<SizingMetrics | undefined>(undefined);

  const [data, setData] = useState<NodeParameters>({
    axisName: 'Wizard Axis',
    axisUsage: 'Linear',
    mechanismType: 'Ball Screw',
    profileType: 'Time Based',
    feedConstant: 10,
    massLoad: 25,
    frictionCoeff: 0.05,
    screwDiameter: 25,
    screwLead: 10,
    screwLength: 800,
    ambientTemp: 40,
    altitude: 1000,
    motionProfileData: JSON.stringify([
      {
        id: 'wiz-1',
        type: 'S-Curve',
        duration: 0.8,
        distance: 250,
        velocity: 0,
        accel: 0,
        decel: 0,
        jerk: 0,
        payload: 0,
        calcTarget: 'velocity'
      },
      {
        id: 'wiz-2',
        type: 'Dwell/Traverse',
        duration: 0.4,
        distance: 0,
        velocity: 0,
        accel: 0,
        decel: 0,
        jerk: 0,
        payload: 0,
        calcTarget: 'velocity'
      }
    ])
  });

  const updateData = (updates: Partial<NodeParameters>) => setData((prev) => ({ ...prev, ...updates }));
  const setSingleData = (k: string, v: string | number | boolean) => updateData({ [k]: v });

  const handleUsageChange = (usage: 'Linear' | 'Rotary') => {
    if (usage === 'Linear') {
      updateData({
        axisUsage: 'Linear',
        feedConstant: 10,
        mechanismType: ['Ball Screw', 'Belt', 'Rack and Pinion'].includes(data.mechanismType || '')
          ? data.mechanismType
          : 'Ball Screw'
      });
    } else {
      updateData({
        axisUsage: 'Rotary',
        feedConstant: 360,
        mechanismType: 'Rotation Table'
      });
    }
  };

  const dynamics = useMemo(() => calculateAxisDynamics(data), [data]);

  const evalPreview = useMemo(() => {
    const mockNode: TreeNode = {
      id: 'wizard-preview',
      label: data.axisName || 'Wizard Axis',
      icon: 'axis',
      type: 'axis',
      parameters: data
    };
    return evaluateAxisMotionProfile(mockNode, [mockNode], camTables);
  }, [data, camTables]);

  const effectiveMetrics = sizingMetrics ?? evalPreview.metrics;

  // Step 4 Auto-Size Motor & Drive Candidates
  const recommendedCandidates = useMemo(() => {
    if (catalogs.motors.length === 0) return [];
    const derating = calculateThermalDerating(
      data.ambientTemp !== undefined ? Number(data.ambientTemp) : 40,
      Number(data.altitude || 1000)
    );
    const reqRmsT = effectiveMetrics.rmsTorque;
    const reqPeakT = effectiveMetrics.peakTorque;
    const reqPeakSpd = effectiveMetrics.peakSpeed;
    const loadJ = dynamics.reflectedLoadInertiaKgCm2;

    const scored = catalogs.motors
      .map((m) => {
        const effCont = m.ratedTorque * derating;
        const contOk = effCont >= reqRmsT;
        const peakOk = m.peakTorque >= reqPeakT;
        const spdOk = m.peakSpeed >= reqPeakSpd;
        const ratio = m.inertia > 0 ? loadJ / m.inertia : 99;
        const ratioOk = ratio <= (m.allowableInertiaRatio || 10);
        const pass = contOk && peakOk && spdOk && ratioOk;
        const headroom = effCont / Math.max(0.05, reqRmsT);
        // Ideal utilization ~60-85% continuous torque (1.15 - 1.7 safety factor)
        const penalty = Math.abs(headroom - 1.4) + (pass ? 0 : 100) + m.costIndex * 0.15;
        return { motor: m, pass, headroom, ratio, penalty };
      })
      .sort((a, b) => a.penalty - b.penalty);

    return scored.slice(0, 4);
  }, [catalogs.motors, effectiveMetrics, dynamics.reflectedLoadInertiaKgCm2, data.ambientTemp, data.altitude]);

  const handleSelectCandidate = (motor: MotorSpec) => {
    const compatDrive =
      catalogs.drives.find(
        (d) =>
          d.vendor === motor.vendor &&
          d.maxCurrent >= (motor.peakCurrent || motor.ratedCurrent * 2)
      ) || catalogs.drives.find((d) => d.maxCurrent >= motor.ratedCurrent);

    updateData({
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
      insulationClass: motor.insulationClass,
      motorMass: motor.motorMass,
      flangeSize: motor.flangeSize,
      shaftDiameter: motor.shaftDiameter,
      shaftLength: motor.shaftLength,
      maxRadialForce: motor.maxRadialForce,
      maxAxialForce: motor.maxAxialForce,
      allowableInertiaRatio: motor.allowableInertiaRatio,
      ...(compatDrive
        ? {
            driveVendor: compatDrive.vendor,
            driveModel: compatDrive.model,
            driveSupplyVoltage: compatDrive.supplyVoltage,
            driveMaxCurrent: compatDrive.maxCurrent,
            pwmFrequency: compatDrive.pwmFrequency,
            driveNominalBusVoltage: compatDrive.nominalBusVoltage,
            driveInternalBusCapacitance: compatDrive.internalBusCapacitance,
            driveRatedCurrent: compatDrive.ratedOutputCurrent
          }
        : {})
    });
    toast.success(`Selected ${motor.vendor} ${motor.model}`);
  };

  const steps = [
    { title: 'Welcome', icon: <Zap size={18} className="text-violet-600" /> },
    { title: 'Axis Definition', icon: <Settings size={18} className="text-sky-600" /> },
    { title: 'Mechanism', icon: <List size={18} className="text-amber-600" /> },
    { title: 'Motion Profile', icon: <Activity size={18} className="text-rose-600" /> },
    { title: 'Auto-Size & Finish', icon: <Sparkles size={18} className="text-emerald-600" /> }
  ];

  const handleNext = () => {
    if (currentStep < steps.length - 1) setCurrentStep(currentStep + 1);
  };
  const handlePrev = () => {
    if (currentStep > 0) setCurrentStep(currentStep - 1);
  };

  const handleFinish = () => {
    addWizardAxis(data);
    setIsWizardOpen(false);
    toast.success(`Axis "${data.axisName || 'Wizard Axis'}" added to project`);
  };

  return (
    <div className="flex flex-col h-[76vh] min-h-[500px] w-full bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-sans">
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Step Sidebar */}
        <div className="w-56 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 p-3 hidden md:block overflow-y-auto shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-2 mb-2">
            Step {currentStep + 1} of {steps.length}
          </div>
          <ul className="space-y-1.5">
            {steps.map((s, i) => (
              <li
                key={s.title}
                onClick={() => setCurrentStep(i)}
                className={`flex items-center p-2.5 rounded-lg border cursor-pointer transition-colors ${
                  currentStep === i
                    ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 shadow-xs'
                    : currentStep > i
                      ? 'bg-white dark:bg-slate-900 border-transparent text-slate-500 hover:bg-slate-50'
                      : 'bg-white dark:bg-slate-900 border-transparent text-slate-400 hover:bg-slate-50'
                }`}
              >
                <div className="mr-2.5 shrink-0">
                  {currentStep > i ? <CheckCircle2 size={18} className="text-emerald-500" /> : s.icon}
                </div>
                <span
                  className={`text-xs font-semibold ${
                    currentStep === i ? 'text-sky-800 dark:text-sky-200' : ''
                  }`}
                >
                  {s.title}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Main Step Body */}
        <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-900 flex flex-col">
          <div
            className={`w-full p-5 ${
              currentStep === 2 || currentStep === 3 ? 'h-full flex flex-col' : 'max-w-4xl mx-auto'
            }`}
          >
            {currentStep === 0 && (
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">
                  Welcome to EasySize Guided Sizing
                </h3>
                <p className="text-slate-600 dark:text-slate-300 mb-4 text-sm leading-relaxed">
                  Create and size a complete servo axis from mechanical load and motion profile through automated motor and inverter selection.
                </p>
                <ul className="space-y-2.5 text-slate-600 dark:text-slate-300 text-xs list-disc pl-5">
                  <li>Define your axis name, motion type (Linear or Rotary), and feed scaling</li>
                  <li>Configure full drive mechanics (Ball Screw, Timing Belt, Rack & Pinion, or Rotary Table)</li>
                  <li>Build a dynamic motion profile with real inertia, gravity, and friction physics</li>
                  <li>Auto-select a matching Servo Motor & Inverter directly before inserting into your project</li>
                </ul>
              </div>
            )}

            {currentStep === 1 && (
              <div className="space-y-5">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-700 pb-2">
                  Axis Definition
                </h3>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Axis Name
                  </label>
                  <input
                    type="text"
                    value={data.axisName}
                    onChange={(e) => setSingleData('axisName', e.target.value)}
                    className="w-full p-2 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded text-xs focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Axis Usage (Motion Type)
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() => handleUsageChange('Linear')}
                      className={`p-4 border rounded-lg cursor-pointer text-center transition-all ${
                        data.axisUsage === 'Linear'
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-2 ring-sky-200 dark:ring-sky-800'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-bold text-sm mb-1">Linear</div>
                      <div className="text-xs text-slate-500">Straight line motion (mm)</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUsageChange('Rotary')}
                      className={`p-4 border rounded-lg cursor-pointer text-center transition-all ${
                        data.axisUsage === 'Rotary'
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-2 ring-sky-200 dark:ring-sky-800'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-bold text-sm mb-1">Rotary</div>
                      <div className="text-xs text-slate-500">Rotational indexing / table (deg)</div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {currentStep === 2 && (
              <div className="flex flex-col h-full min-h-[380px]">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-3">
                  Mechanism Configuration
                </h3>
                <div className="flex-1 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg p-3">
                  <MechanismForm params={data} onUpdate={updateData} />
                </div>
              </div>
            )}

            {currentStep === 3 && (
              <div className="flex flex-col h-full min-h-[400px]">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-3">
                  Motion Profile
                </h3>
                <div className="flex-1 overflow-hidden border border-slate-200 dark:border-slate-700 rounded-lg relative">
                  <ProfileEditor
                    profileType={data.profileType}
                    savedProfileData={data.motionProfileData}
                    posUnitType={data.axisUsage === 'Linear' ? 'length' : 'angle'}
                    gearRatio={dynamics.gearboxRatio}
                    mechanicalGearboxRatio={dynamics.gearboxRatio}
                    loadReflectedInertiaKgM2={dynamics.reflectedLoadInertiaKgM2}
                    motorAndGearboxInertiaKgM2={dynamics.motorAndGearboxInertiaKgM2}
                    totalInertia={dynamics.totalInertiaKgM2}
                    friction={dynamics.frictionTorqueNm}
                    efficiency={dynamics.combinedEfficiency}
                    gravityForce={dynamics.staticLoadTorqueNm}
                    onSizingMetricsChange={setSizingMetrics}
                    onProfileChange={(d) => setSingleData('motionProfileData', d)}
                    params={data}
                  />
                </div>
              </div>
            )}

            {currentStep === 4 && (
              <div className="space-y-5">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-700 pb-2">
                  Auto-Size Summary & Finish
                </h3>

                {/* Sizing Requirements KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      RMS Torque Req
                    </span>
                    <strong className="text-base font-mono text-sky-700 dark:text-sky-300">
                      {formatWithSystemUnit(effectiveMetrics.rmsTorque, 'torque', unitSystem, 2)}
                    </strong>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Peak Torque Req
                    </span>
                    <strong className="text-base font-mono text-amber-700 dark:text-amber-400">
                      {formatWithSystemUnit(effectiveMetrics.peakTorque, 'torque', unitSystem, 2)}
                    </strong>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Peak Speed Req
                    </span>
                    <strong className="text-base font-mono">
                      {effectiveMetrics.peakSpeed.toFixed(0)} RPM
                    </strong>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Reflected Load Jₗ
                    </span>
                    <strong className="text-base font-mono">
                      {formatWithSystemUnit(dynamics.reflectedLoadInertiaKgCm2, 'inertia', unitSystem, 2)}
                    </strong>
                  </div>
                </div>

                {/* Auto-Sized Motor Candidates */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider flex items-center">
                    <Sparkles size={14} className="mr-1.5 text-amber-500" />
                    {t('wizard.recommended')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {recommendedCandidates.map(({ motor, pass, ratio }) => {
                      const isPicked = data.motorModel === motor.model;
                      return (
                        <button
                          key={`${motor.vendor}-${motor.model}`}
                          type="button"
                          onClick={() => handleSelectCandidate(motor)}
                          className={`text-left p-3 rounded border transition-all text-xs ${
                            isPicked
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-2 ring-sky-200 dark:ring-sky-800'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-sky-300'
                          }`}
                        >
                          <div className="flex justify-between items-center mb-1">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {motor.vendor} {motor.model}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                pass
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {pass ? 'OPTIMAL' : 'CLOSE FIT'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                            Mn: {motor.ratedTorque} Nm | Mmax: {motor.peakTorque} Nm | nmax:{' '}
                            {motor.peakSpeed} RPM | Ratio {ratio.toFixed(1)}:1
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 rounded-lg border border-emerald-200 dark:border-emerald-800 flex items-center text-xs">
                  <Check className="mr-2 shrink-0 text-emerald-600" size={18} />
                  <span>
                    Click <strong>Finish</strong> to create <strong>{data.axisName}</strong> (
                    {data.axisUsage}, {data.mechanismType}
                    {data.motorModel ? `, ${data.motorVendor} ${data.motorModel}` : ''}) and focus it in the project workspace.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Navigation */}
      <div className="bg-slate-100 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 px-4 py-2.5 flex justify-between shrink-0">
        <WizardButton label={t('common.cancel')} onClick={() => setIsWizardOpen(false)} />
        <div className="flex space-x-2.5">
          <WizardButton
            label={t('wizard.previous')}
            icon={<ArrowLeft size={14} />}
            onClick={handlePrev}
            disabled={currentStep === 0}
          />
          {currentStep < steps.length - 1 ? (
            <WizardButton label={t('wizard.next')} icon={<ArrowRight size={14} />} onClick={handleNext} primary />
          ) : (
            <WizardButton
              label={t('wizard.finish')}
              icon={<CheckCircle2 size={14} />}
              onClick={handleFinish}
              primary
            />
          )}
        </div>
      </div>
    </div>
  );
};
