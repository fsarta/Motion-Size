import React, { useMemo, useState } from 'react';
import { UnitInput, InputGroup, Select, SectionHeader } from '../Common';
import { TreeNode } from '../../types';
import { Zap, BatteryCharging, Gauge, ShieldCheck, Flame, ArrowDownRight, ArrowUpRight, Leaf, SlidersHorizontal, Sparkles } from 'lucide-react';
import { calculateAxisDynamics } from '../../utils/physics';
import { SharedDcBusModal } from '../modals/SharedDcBusModal';

export const PowerGroupForm = ({ 
  params, 
  onUpdate, 
  groupNode 
}: { 
  params: any, 
  onUpdate: (p: any) => void, 
  groupNode?: TreeNode 
}) => {
  const [isBusModalOpen, setIsBusModalOpen] = useState(false);

  const handleChange = (key: string, value: any) => {
    onUpdate({ [key]: value });
  };

  const axes = groupNode?.children?.filter(c => c.type === 'axis') || [];
  const cycleTimeSec = Math.max(0.1, parseFloat(String(params.cycleTime || 10)));
  const supplyVoltage = parseFloat(String(params.supplyVoltage || 400));
  const nominalBusVoltage = parseFloat(String(params.nominalBusVoltage || Math.round(supplyVoltage * 1.35)));

  // Detailed per-axis calculations
  const axisDetails = useMemo(() => {
    return axes.map(axis => {
      const p = axis.parameters || {};
      const ratedP = parseFloat(String(p.ratedPower || 1.5));
      const ratedT = parseFloat(String(p.ratedTorque || 4.77));
      const peakT = parseFloat(String(p.peakTorque || (ratedT * 2.8)));
      const ratedN = parseFloat(String(p.ratedSpeed || 3000));
      const peakN = parseFloat(String(p.peakSpeed || 5000));

      const omegaPeak = (peakN * 2 * Math.PI) / 60;
      const peakP = (peakT * omegaPeak) / 1000;

      const dyn = calculateAxisDynamics(p);
      const omegaMax = (Math.min(ratedN, 3000) * 2 * Math.PI) / 60;
      const kineticJ = 0.5 * dyn.totalInertiaKgM2 * Math.pow(omegaMax, 2);
      const decelTimeSec = 0.25;
      const regenPeakKw = (kineticJ / decelTimeSec) / 1000;

      return {
        id: axis.id,
        label: axis.label,
        mech: p.mechanismType || 'Ball Screw',
        ratedPowerKw: ratedP,
        peakMotoringKw: parseFloat(peakP.toFixed(2)),
        peakRegenKw: parseFloat(regenPeakKw.toFixed(2)),
        kineticEnergyJ: Math.round(kineticJ),
        inertiaKgCm2: parseFloat(dyn.totalInertiaKgCm2.toFixed(2))
      };
    });
  }, [axes]);

  // Aggregated electrical & mechanical power across all group axes
  const powerMetrics = useMemo(() => {
    let totalRatedPowerKw = 0;
    let totalPeakPowerKw = 0;
    let totalKineticEnergyJ = 0;
    let totalRegenPowerKw = 0;

    axisDetails.forEach(item => {
      totalRatedPowerKw += item.ratedPowerKw;
      totalPeakPowerKw += item.peakMotoringKw;
      totalKineticEnergyJ += item.kineticEnergyJ;
      totalRegenPowerKw += item.peakRegenKw;
    });

    const isShared = params.configuration !== 'Independent';

    // DC bus capacitor bank capacity (typical ~1100 uF per drive)
    const totalCapacitanceUf = Math.max(1000, axes.length * 1100);
    const maxBusVoltage = Math.round(nominalBusVoltage * 1.35); // Chopper turn-on threshold
    // Storable energy without chopper: 0.5 * C * (V_max^2 - V_nom^2)
    const capStorageJoules = 0.5 * (totalCapacitanceUf * 1e-6) * (Math.pow(maxBusVoltage, 2) - Math.pow(nominalBusVoltage, 2));

    // Shared bus reduces grid peak power demand by allowing motoring axis to absorb regen power
    const sharingAbsorptionKw = isShared ? Math.min(totalPeakPowerKw * 0.4, totalRegenPowerKw * 0.85) : 0;
    const netPeakInfeedKw = Math.max(totalRatedPowerKw * 1.2, totalPeakPowerKw - sharingAbsorptionKw);

    // Net energy needing resistor dissipation per cycle
    const recoverableEnergyJ = isShared ? Math.min(totalKineticEnergyJ * 0.6, totalKineticEnergyJ - capStorageJoules * 0.5) : 0;
    const excessEnergyJ = Math.max(0, totalKineticEnergyJ - capStorageJoules - recoverableEnergyJ);
    const continuousResistorWatts = Math.round(excessEnergyJ / cycleTimeSec);
    const peakResistorWatts = Math.round(totalRegenPowerKw * 1000);

    // Recommended braking resistance
    const chopperVoltage = Math.round(nominalBusVoltage * 1.25);
    const minResistanceOhm = peakResistorWatts > 500 ? Math.max(10, Math.round((chopperVoltage * chopperVoltage) / peakResistorWatts)) : 50;

    // Annual Energy Savings (4000 operating hours/year)
    const cyclesPerHour = 3600 / cycleTimeSec;
    const annualHours = 4000;
    const annualCycles = cyclesPerHour * annualHours;
    const annualEnergySavedKwh = isShared ? Math.round((recoverableEnergyJ * annualCycles) / (3.6e6)) : 0;
    const annualCo2SavedKg = Math.round(annualEnergySavedKwh * 0.4);

    return {
      totalRatedPowerKw: parseFloat(totalRatedPowerKw.toFixed(2)),
      totalPeakPowerKw: parseFloat(totalPeakPowerKw.toFixed(2)),
      netPeakInfeedKw: parseFloat(netPeakInfeedKw.toFixed(2)),
      totalKineticEnergyJ: Math.round(totalKineticEnergyJ),
      capStorageJoules: Math.round(capStorageJoules),
      excessEnergyJ: Math.round(excessEnergyJ),
      continuousResistorWatts,
      peakResistorWatts,
      chopperVoltage,
      minResistanceOhm,
      annualEnergySavedKwh,
      annualCo2SavedKg,
      sharingAbsorptionKw: parseFloat(sharingAbsorptionKw.toFixed(2))
    };
  }, [axisDetails, axes.length, cycleTimeSec, nominalBusVoltage, params.configuration]);

  return (
    <div className="space-y-6">
      {/* Top Summary Cards */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded p-3 shadow-sm flex items-center space-x-3">
          <div className="p-2 bg-blue-50 text-blue-600 rounded">
            <Zap size={20} />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold uppercase">Continuous Power</div>
            <div className="text-base font-bold text-gray-800">{powerMetrics.totalRatedPowerKw} kW</div>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded p-3 shadow-sm flex items-center space-x-3">
          <div className="p-2 bg-amber-50 text-amber-600 rounded">
            <Flame size={20} />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold uppercase">Net Peak Grid Infeed</div>
            <div className="text-base font-bold text-amber-600">
              {powerMetrics.netPeakInfeedKw} kW
              {params.configuration !== 'Independent' && (
                <span className="text-[10px] text-green-700 ml-1.5 font-normal">(-{powerMetrics.sharingAbsorptionKw}kW shared)</span>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded p-3 shadow-sm flex items-center space-x-3">
          <div className="p-2 bg-green-50 text-green-600 rounded">
            <BatteryCharging size={20} />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold uppercase">Kinetic Energy Buffer</div>
            <div className="text-base font-bold text-green-700">{powerMetrics.totalKineticEnergyJ} J</div>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded p-3 shadow-sm flex items-center space-x-3">
          <div className="p-2 bg-purple-50 text-purple-600 rounded">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="text-[10px] text-gray-500 font-bold uppercase">Capacitor Buffer (Est.)</div>
            <div className="text-base font-bold text-purple-700">{powerMetrics.capStorageJoules} J</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-8 gap-y-4">
        {/* Left Column: Grid Supply & DC Bus */}
        <div className="space-y-3">
          <SectionHeader title="Mains Supply & DC Bus System" />
          
          <InputGroup label="Supply Voltage">
            <div className="flex w-full space-x-1 items-center">
              <Select 
                value={String(params.supplyVoltage || 400)} 
                options={['230', '400', '480']} 
                onChange={(e) => {
                  const v = Number(e.target.value);
                  handleChange('supplyVoltage', v);
                  handleChange('nominalBusVoltage', Math.round(v * 1.35));
                }} 
              />
              <span className="text-xs text-gray-500 mx-1">Vac</span>
              <Select value={String(params.supplyPhase || 3)} options={['1', '3']} onChange={(e) => handleChange('supplyPhase', Number(e.target.value))} />
              <span className="text-xs text-gray-500">Phase</span>
            </div>
          </InputGroup>

          <InputGroup label="Nominal Bus Voltage">
            <div className="flex w-full items-center">
              <div className="flex-1">
                <UnitInput 
                  value={params.nominalBusVoltage || Math.round(supplyVoltage * 1.35)} 
                  onChange={(v) => handleChange('nominalBusVoltage', v)} 
                  type="voltage" 
                />
              </div>
              <div className="ml-2 flex items-center shrink-0 text-xs text-gray-500">
                <span>(Vdc)</span>
              </div>
            </div>
          </InputGroup>

          <InputGroup label="Cycle Time">
            <UnitInput value={params.cycleTime || 10} onChange={(v) => handleChange('cycleTime', v)} type="time" />
          </InputGroup>

          <InputGroup label="Bus Configuration">
            <Select 
              value={params.configuration || 'Multi-Axis'} 
              options={['Multi-Axis', 'Independent', 'Robotic']} 
              onChange={(e) => handleChange('configuration', e.target.value)} 
            />
          </InputGroup>
        </div>

        {/* Right Column: Braking Resistor & Energy Sharing */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeader title="Regenerative Energy & Braking Resistor Sizing" />
            <button
              onClick={() => setIsBusModalOpen(true)}
              className="flex items-center space-x-1 px-2 py-1 bg-purple-50 hover:bg-purple-100 border border-purple-300 text-purple-800 text-[11px] font-bold rounded shadow-sm transition-colors"
            >
              <SlidersHorizontal size={12} />
              <span>Full DC Bus Simulation</span>
            </button>
          </div>

          <div className="bg-slate-50 border border-gray-200 rounded p-3 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-gray-600">Chopper Trigger Threshold:</span>
              <span className="font-mono font-bold text-gray-800">{powerMetrics.chopperVoltage} Vdc</span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-gray-600">Peak Braking Power:</span>
              <span className="font-mono font-bold text-amber-600">{(powerMetrics.peakResistorWatts / 1000).toFixed(1)} kW</span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-gray-600">Continuous Resistor Wattage:</span>
              <span className="font-mono font-bold text-blue-700">{powerMetrics.continuousResistorWatts} W</span>
            </div>

            <div className="flex justify-between items-center border-t border-gray-200 pt-2">
              <span className="text-gray-800 font-bold">Recommended Minimum Resistor:</span>
              <span className="font-mono font-black text-purple-700 text-sm">{powerMetrics.minResistanceOhm} Ω</span>
            </div>
          </div>

          <div className="p-2.5 bg-green-50 border border-green-200 rounded text-[11px] text-green-800 space-y-1">
            <div className="flex items-center justify-between font-bold">
              <span>DC Bus Energy Sharing Status:</span>
              <span className="text-xs bg-green-200 px-2 py-0.5 rounded text-green-900">
                {params.configuration === 'Independent' ? 'DISABLED' : 'ACTIVE'}
              </span>
            </div>
            {params.configuration !== 'Independent' ? (
              <div className="flex items-center space-x-4 pt-1 text-[10px]">
                <span className="flex items-center text-emerald-800 font-medium">
                  <Leaf size={12} className="mr-1 text-emerald-600" />
                  Annual Energy Saved: <strong>{powerMetrics.annualEnergySavedKwh.toLocaleString()} kWh/yr</strong>
                </span>
                <span className="text-slate-600">
                  CO₂ Reduction: <strong>{powerMetrics.annualCo2SavedKg.toLocaleString()} kg/yr</strong>
                </span>
              </div>
            ) : (
              <div className="text-[10px] text-gray-600">
                Independent configuration dissipates braking energy on individual axis chopper resistors. Switch to Multi-Axis to enable direct DC bus energy exchange.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Axis Energy Breakdown Table */}
      {axisDetails.length > 0 && (
        <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
          <div className="bg-slate-100 px-3 py-2 border-b border-gray-200 flex items-center justify-between text-xs font-bold text-gray-700">
            <span className="flex items-center space-x-1.5">
              <Zap size={14} className="text-blue-600" />
              <span>Multi-Axis Power & Energy Exchange Breakdown</span>
            </span>
            <span className="text-[10px] font-normal text-gray-500">({axisDetails.length} Connected Axes)</span>
          </div>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-[10px] text-gray-600 border-b border-gray-200 uppercase font-bold">
                <th className="p-2 pl-3">Axis Name</th>
                <th className="p-2">Mechanism</th>
                <th className="p-2 text-right">Inertia (kg·cm²)</th>
                <th className="p-2 text-right">Rated (kW)</th>
                <th className="p-2 text-right">Peak Motoring (kW)</th>
                <th className="p-2 text-right">Peak Regen (kW)</th>
                <th className="p-2 text-right pr-3">Kinetic Energy (J)</th>
              </tr>
            </thead>
            <tbody>
              {axisDetails.map((ax, idx) => (
                <tr key={ax.id} className={`border-b border-gray-100 hover:bg-blue-50/40 ${idx % 2 === 1 ? 'bg-slate-50/50' : 'bg-white'}`}>
                  <td className="p-2 pl-3 font-semibold text-slate-800">{ax.label}</td>
                  <td className="p-2 text-gray-500">{ax.mech}</td>
                  <td className="p-2 text-right font-mono text-slate-600">{ax.inertiaKgCm2}</td>
                  <td className="p-2 text-right font-mono text-slate-600">{ax.ratedPowerKw}</td>
                  <td className="p-2 text-right font-mono font-bold text-amber-700 flex items-center justify-end space-x-0.5">
                    <ArrowUpRight size={12} className="text-amber-500" />
                    <span>{ax.peakMotoringKw}</span>
                  </td>
                  <td className="p-2 text-right font-mono font-bold text-blue-700">
                    <span className="flex items-center justify-end space-x-0.5">
                      <ArrowDownRight size={12} className="text-blue-500" />
                      <span>{ax.peakRegenKw}</span>
                    </span>
                  </td>
                  <td className="p-2 text-right pr-3 font-mono text-green-700 font-bold">{ax.kineticEnergyJ} J</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Shared DC Bus Modal */}
      <SharedDcBusModal
        isOpen={isBusModalOpen}
        onClose={() => setIsBusModalOpen(false)}
        data={groupNode ? [groupNode] : []}
      />
    </div>
  );
};
