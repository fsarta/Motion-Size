import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Waves, Sliders } from 'lucide-react';
import { TreeNode } from '../../types';
import { calculateTwoMassResonance, calculateAxisDynamics } from '../../utils/physics';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';
import { InteractiveChart } from '../ui/InteractiveChart';

interface MechanicalResonanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedAxis: TreeNode | null;
}

export const MechanicalResonanceModal: React.FC<MechanicalResonanceModalProps> = ({
  isOpen,
  onClose,
  selectedAxis
}) => {
  const { t } = useI18n();
  const p = useMemo(() => selectedAxis?.parameters ?? {}, [selectedAxis?.parameters]);
  const dyn = useMemo(() => calculateAxisDynamics(p), [p]);

  const [motorInertia, setMotorInertia] = useState<number>(dyn.motorInertiaKgCm2 || p.motorInertia || 2.5);
  const [loadInertia, setLoadInertia] = useState<number>(dyn.reflectedLoadInertiaKgCm2 || 7.5);
  const [stiffness, setStiffness] = useState<number>(p.gearboxTorsionalRigidity || 10.0);
  const [damping, setDamping] = useState<number>(0.05);

  useEffect(() => {
    if (isOpen) {
      setMotorInertia(dyn.motorInertiaKgCm2 || p.motorInertia || 2.5);
      setLoadInertia(dyn.reflectedLoadInertiaKgCm2 || 7.5);
      setStiffness(p.gearboxTorsionalRigidity || 10.0);
    }
  }, [isOpen, dyn.motorInertiaKgCm2, p.motorInertia, dyn.reflectedLoadInertiaKgCm2, p.gearboxTorsionalRigidity]);

  const resonance = useMemo(() => {
    return calculateTwoMassResonance(
      motorInertia,
      loadInertia,
      stiffness,
      damping,
      dyn.gearboxRatio || 1
    );
  }, [motorInertia, loadInertia, stiffness, damping, dyn.gearboxRatio]);

  const xValues = useMemo(
    () => resonance.frequencyResponse.map((pt) => pt.frequencyHz),
    [resonance.frequencyResponse]
  );

  const bodeSeries = useMemo(
    () => [
      {
        id: 'mag',
        label: 'Magnitude |G(jω)|',
        color: '#2563eb',
        unit: 'dB',
        values: resonance.frequencyResponse.map((pt) => pt.magnitudeDb),
        strokeWidth: 2.3
      },
      {
        id: 'phase',
        label: 'Phase ∠G(jω)',
        color: '#9333ea',
        unit: 'deg',
        values: resonance.frequencyResponse.map((pt) => pt.phaseDeg),
        type: 'dashed' as const,
        independentScale: true
      }
    ],
    [resonance.frequencyResponse]
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('resonance.title')}
      subtitle={`Axis: ${selectedAxis?.label || 'Current Axis'} (i = ${dyn.gearboxRatio}:1) • Anti-Resonance & Drive Notch Filter Synthesis`}
      icon={<Activity size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex items-center justify-between w-full text-xs text-slate-500 dark:text-slate-400">
          <span>
            Gearbox ratio i = {dyn.gearboxRatio}:1 reflected load torsional stiffness properly applied.
          </span>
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
      {/* Top Result Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
            Inertia Ratio (Jₗ / Jₘ)
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {resonance.inertiaRatio} : 1
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Coupling inertia ratio</div>
        </div>

        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded">
          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase block">
            Anti-Resonance (f_anti)
          </span>
          <div className="text-2xl font-mono font-bold text-amber-950 dark:text-amber-100 mt-1 tabular-nums">
            {resonance.antiResonanceFreqHz} <span className="text-xs font-normal">Hz</span>
          </div>
          <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">Load locked frequency</div>
        </div>

        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded">
          <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 uppercase block">
            Resonance Peak (f_res)
          </span>
          <div className="text-2xl font-mono font-bold text-rose-950 dark:text-rose-100 mt-1 tabular-nums">
            {resonance.resonanceFreqHz} <span className="text-xs font-normal">Hz</span>
          </div>
          <div className="text-[10px] text-rose-700 dark:text-rose-400 mt-0.5">
            Mechanical pole oscillation
          </div>
        </div>

        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded">
          <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block">
            Achievable Bandwidth
          </span>
          <div className="text-2xl font-mono font-bold text-emerald-950 dark:text-emerald-100 mt-1 tabular-nums">
            {resonance.recommendedBandwidthHz} <span className="text-xs font-normal">Hz</span>
          </div>
          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5">
            Velocity loop cut-off limit
          </div>
        </div>
      </div>

      {/* Parameters Controls */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 rounded grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Motor Rotor Jₘ (kg·cm²)
          </label>
          <input
            type="number"
            step="0.1"
            value={motorInertia}
            onChange={(e) => setMotorInertia(Math.max(0.01, Number(e.target.value) || 0.01))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Reflected Load Jₗ (kg·cm²)
          </label>
          <input
            type="number"
            step="0.1"
            value={loadInertia}
            onChange={(e) => setLoadInertia(Math.max(0.01, Number(e.target.value) || 0.01))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Rigidity Cₜ (Nm/arcmin)
          </label>
          <input
            type="number"
            step="0.5"
            value={stiffness}
            onChange={(e) => setStiffness(Math.max(0.1, Number(e.target.value) || 0.1))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block mb-1">
            Damping Ratio (ζ)
          </label>
          <input
            type="number"
            step="0.01"
            value={damping}
            onChange={(e) => setDamping(Math.max(0.005, Number(e.target.value) || 0.005))}
            className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded p-1.5 text-xs font-mono tabular-nums"
          />
        </div>
      </div>

      {/* Interactive Log-Frequency Bode Diagram */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4">
        <div className="flex justify-between items-center mb-2">
          <div className="font-bold text-slate-800 dark:text-slate-100 text-xs flex items-center">
            <Waves size={14} className="text-sky-600 mr-1.5" />
            Mechanical Frequency Response (Bode Magnitude & Phase)
          </div>
          <div className="text-[10px] text-slate-500 font-mono">Logarithmic Scale</div>
        </div>

        <InteractiveChart
          xValues={xValues}
          series={bodeSeries}
          xLabel="Frequency (Log Scale)"
          xUnit="Hz"
          yLabel="Magnitude"
          yUnit="dB"
          xLog={true}
          height={220}
          thresholds={[{ value: 0, label: '0 dB Ref', color: '#94a3b8' }]}
        />
      </div>

      {/* Drive Notch Filter Recommendation Card */}
      <div className="bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex-1">
          <div className="font-bold text-xs text-sky-900 dark:text-sky-200 flex items-center mb-1">
            <Sliders size={14} className="mr-1.5 text-sky-600" />
            Recommended Drive Notch Filter Parameterization
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs mt-2 tabular-nums">
            <div>
              <span className="text-[10px] text-slate-500 block">Center Frequency (f₀)</span>
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {resonance.notchFilter.centerFrequencyHz} Hz
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Filter Bandwidth (Bw)</span>
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                ± {resonance.notchFilter.widthHz} Hz
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Suppression Depth</span>
              <strong className="font-mono text-rose-700 dark:text-rose-400">
                {resonance.notchFilter.attenuationDb} dB
              </strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Quality Factor (Q)</span>
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {resonance.notchFilter.qualityFactorQ}
              </strong>
            </div>
          </div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded text-[10px] font-bold self-start shrink-0 ${
            resonance.status === 'stiff'
              ? 'bg-emerald-100 text-emerald-800'
              : resonance.status === 'moderate'
                ? 'bg-sky-100 text-sky-800'
                : 'bg-amber-100 text-amber-800'
          }`}
        >
          {resonance.status.toUpperCase()} RIGIDITY
        </span>
      </div>

      {/* Expert Recommendations List */}
      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded p-3">
        <div className="font-bold text-slate-800 dark:text-slate-100 text-xs mb-1.5">
          Engineering Tuning Guidelines
        </div>
        <ul className="space-y-1 text-slate-600 dark:text-slate-300 text-[11px]">
          {resonance.recommendations.map((rec, i) => (
            <li key={i} className="flex items-start space-x-1.5">
              <span className="text-sky-500 font-bold">•</span>
              <span>{rec}</span>
            </li>
          ))}
        </ul>
      </div>
    </ModalShell>
  );
};
