import { CamTable, TreeNode } from '../types';
import { Language } from '../i18n/translations';
import { UnitSystem, getDefaultUnitForSystem, toDisplay } from './unitConversion';
import {
  calculateDriveCurrentVerification,
  calculateEquivalentBearingLife,
  calculateHoldingBrakeVerification,
  calculatePwmAndCableEffects,
  calculateSharedDcBusEnergy,
  calculateThermalDerating,
  calculateTwoMassResonance,
  calculateVoltageSpeedEnvelope,
  resolveAxisBusVoltage
} from './physics';
import { evaluateAxisMotionProfile, evaluatePowerGroupBus } from './motionSimulation';

export interface StandaloneReportInput {
  data: TreeNode[];
  camTables: CamTable[];
  lang: Language;
  unitSystem: UnitSystem;
}

export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMotionSvg(timeSeries: Array<{ t: number; vel: number; torque: number }>): string {
  if (timeSeries.length < 2) return '';
  const w = 440;
  const h = 120;
  const maxT = Math.max(0.1, timeSeries[timeSeries.length - 1].t);
  const maxAbsV = Math.max(1, ...timeSeries.map((pt) => Math.abs(pt.vel)));
  const maxAbsM = Math.max(0.5, ...timeSeries.map((pt) => Math.abs(pt.torque)));

  const velPath = timeSeries
    .map((pt, i) => {
      const x = 12 + (pt.t / maxT) * (w - 24);
      const y = h / 2 - (pt.vel / maxAbsV) * (h * 0.38);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const trqPath = timeSeries
    .map((pt, i) => {
      const x = 12 + (pt.t / maxT) * (w - 24);
      const y = h / 2 - (pt.torque / maxAbsM) * (h * 0.38);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" class="chart">
    <line x1="12" y1="${h / 2}" x2="${w - 12}" y2="${h / 2}" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3,2"/>
    <path d="${velPath}" fill="none" stroke="#2563eb" stroke-width="1.8"/>
    <path d="${trqPath}" fill="none" stroke="#7c3aed" stroke-width="1.8"/>
    <text x="14" y="14" font-size="10" fill="#2563eb" font-weight="bold">Vel</text>
    <text x="40" y="14" font-size="10" fill="#7c3aed" font-weight="bold">Torque</text>
    <text x="${w - 14}" y="${h - 6}" text-anchor="end" font-size="9" fill="#64748b">${maxT.toFixed(2)} s</text>
  </svg>`;
}

function buildTnSvg(
  ratedTorqueNm: number,
  peakTorqueNm: number,
  ratedSpeedRpm: number,
  peakSpeedRpm: number,
  reqRmsT: number,
  reqPeakT: number,
  reqRmsN: number,
  reqPeakN: number,
  envelopeCurve: Array<{ speedRpm: number; maxTorqueNm: number }>,
  torqueUnitLabel: string,
  displayFn: (nm: number) => number
): string {
  const w = 440;
  const h = 140;
  const padL = 42;
  const padB = 22;
  const padT = 14;
  const padR = 16;
  const maxSpd = Math.max(peakSpeedRpm * 1.1, reqPeakN * 1.15, 1000);
  const maxTrq = Math.max(peakTorqueNm * 1.15, reqPeakT * 1.15, 5);
  const sx = (spd: number) => padL + (spd / maxSpd) * (w - padL - padR);
  const sy = (t: number) => h - padB - (t / maxTrq) * (h - padT - padB);

  const s1End = ratedTorqueNm * (ratedSpeedRpm / Math.max(1, peakSpeedRpm));
  const s3End = peakTorqueNm * (ratedSpeedRpm / Math.max(1, peakSpeedRpm));

  const pathS3 = `M ${sx(0)} ${sy(peakTorqueNm)} L ${sx(ratedSpeedRpm * 0.9)} ${sy(peakTorqueNm)} L ${sx(peakSpeedRpm)} ${sy(s3End)} L ${sx(peakSpeedRpm)} ${sy(0)} L ${sx(0)} ${sy(0)} Z`;
  const pathS1 = `M ${sx(0)} ${sy(ratedTorqueNm)} L ${sx(ratedSpeedRpm)} ${sy(ratedTorqueNm)} L ${sx(peakSpeedRpm)} ${sy(s1End)} L ${sx(peakSpeedRpm)} ${sy(0)} L ${sx(0)} ${sy(0)} Z`;
  const voltPath =
    envelopeCurve.length > 1
      ? `M ${envelopeCurve.map((pt) => `${sx(Math.min(pt.speedRpm, maxSpd)).toFixed(1)},${sy(pt.maxTorqueNm).toFixed(1)}`).join(' L ')}`
      : '';

  return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" class="chart">
    <path d="${pathS3}" fill="rgba(245,158,11,0.18)" stroke="#d97706" stroke-width="1.2"/>
    <path d="${pathS1}" fill="rgba(16,185,129,0.22)" stroke="#059669" stroke-width="1.5"/>
    ${voltPath ? `<path d="${voltPath}" fill="none" stroke="#9333ea" stroke-width="1.5" stroke-dasharray="4,2"/>` : ''}
    <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#64748b" stroke-width="1"/>
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#64748b" stroke-width="1"/>
    <circle cx="${sx(reqRmsN).toFixed(1)}" cy="${sy(reqRmsT).toFixed(1)}" r="3.5" fill="#2563eb" stroke="#fff" stroke-width="1"/>
    <circle cx="${sx(reqPeakN).toFixed(1)}" cy="${sy(reqPeakT).toFixed(1)}" r="3.5" fill="#dc2626" stroke="#fff" stroke-width="1"/>
    <text x="${padL - 4}" y="${sy(ratedTorqueNm) + 3}" text-anchor="end" font-size="8.5" fill="#059669" font-weight="bold">${displayFn(ratedTorqueNm).toFixed(1)}</text>
    <text x="${padL - 4}" y="${sy(peakTorqueNm) + 3}" text-anchor="end" font-size="8.5" fill="#d97706" font-weight="bold">${displayFn(peakTorqueNm).toFixed(1)}</text>
    <text x="${padL}" y="${padT - 3}" font-size="8.5" fill="#475569" font-weight="bold">T (${escapeHtml(torqueUnitLabel)})</text>
    <text x="${w - padR}" y="${h - 6}" text-anchor="end" font-size="8.5" fill="#475569" font-weight="bold">RPM</text>
  </svg>`;
}

export function generateStandaloneReportHtml({
  data,
  camTables,
  lang,
  unitSystem
}: StandaloneReportInput): string {
  const isIt = lang === 'it';
  const torqueUnit = getDefaultUnitForSystem('torque', unitSystem);
  const massUnit = getDefaultUnitForSystem('mass', unitSystem);
  const inertiaUnit = getDefaultUnitForSystem('inertia', unitSystem);
  const tempUnit = getDefaultUnitForSystem('temperature', unitSystem);
  const fmtT = (nm: number) => `${Number(toDisplay(nm, 'torque', torqueUnit)).toFixed(2)} ${torqueUnit}`;
  const fmtM = (kg: number) => `${Number(toDisplay(kg, 'mass', massUnit)).toFixed(1)} ${massUnit}`;
  const fmtJ = (kgCm2: number) => `${Number(toDisplay(kgCm2, 'inertia', inertiaUnit)).toFixed(2)} ${inertiaUnit}`;
  const fmtTemp = (c: number) => `${Number(toDisplay(c, 'temperature', tempUnit)).toFixed(0)} ${tempUnit}`;

  const rootParams = data[0]?.parameters || {};
  const projectTitle = rootParams.projectTitle || (isIt ? 'Report Tecnico Dimensionamento Elettromeccanico' : 'Electromechanical Sizing Technical Report');
  const author = rootParams.projectAuthor || 'Automation Engineering';
  const company = rootParams.projectCompany || 'Motion Engineering Department';
  const date = rootParams.projectDate || new Date().toISOString().split('T')[0];
  const notes = rootParams.projectNotes || '';

  const axes: TreeNode[] = [];
  const groups: TreeNode[] = [];
  const walk = (nodes: TreeNode[]) => {
    for (const n of nodes) {
      if (n.type === 'group') groups.push(n);
      if (n.type === 'axis') axes.push(n);
      if (n.children) walk(n.children);
    }
  };
  walk(data);

  const labels = isIt
    ? {
        docTag: 'RELAZIONE DI CALCOLO UFFICIALE',
        units: unitSystem === 'imperial' ? 'Unità US (Imperial)' : 'Unità SI (Metrico)',
        author: 'Autore',
        company: 'Azienda',
        date: 'Data',
        groupsTitle: 'Gruppi Potenza e Bilancio Bus DC Condiviso',
        axesTitle: 'Verifica Dinamica e Riepilogo Assi',
        notesTitle: 'Note Tecniche di Progetto',
        groupCol: 'Gruppo',
        supplyCol: 'Alimentazione',
        sharingCol: 'Scambio Diretto',
        savedCol: 'Risparmio Annuo',
        capCol: 'Condensatori Bus',
        statusOk: 'CONFORME',
        statusCheck: 'VERIFICARE',
        preparedBy: 'Redatto da',
        verifiedBy: 'Verificato da',
        approvedBy: 'Approvato per Acquisti',
        phaseOffset: 'Sfasamento Fase',
        motor: 'Motore',
        drive: 'Azionamento',
        gearbox: 'Riduttore'
      }
    : {
        docTag: 'OFFICIAL CALCULATION REPORT',
        units: unitSystem === 'imperial' ? 'US (Imperial) Units' : 'SI (Metric) Units',
        author: 'Author',
        company: 'Company',
        date: 'Date',
        groupsTitle: 'Power Groups & Shared DC Bus Balance',
        axesTitle: 'Axis Verification & Component Summary',
        notesTitle: 'Project Technical Notes',
        groupCol: 'Power Group',
        supplyCol: 'Supply / DC Bus',
        sharingCol: 'Direct Sharing',
        savedCol: 'Annual Savings',
        capCol: 'Bus Capacitance',
        statusOk: 'COMPLIANT',
        statusCheck: 'CHECK REQUIRED',
        preparedBy: 'Prepared by',
        verifiedBy: 'Verified by',
        approvedBy: 'Approved for Procurement',
        phaseOffset: 'Phase Offset',
        motor: 'Motor',
        drive: 'Drive',
        gearbox: 'Gearbox'
      };

  const groupRowsHtml = groups
    .map((g) => {
      const gp = g.parameters || {};
      const busEval = evaluatePowerGroupBus(g, data, camTables);
      const busV = Number(gp.nominalBusVoltage) || Math.round((Number(gp.supplyVoltage) || 400) * 1.35);
      const totalCapUf =
        busEval.axes.reduce((s, a) => s + (Number(a.parameters?.driveInternalBusCapacitance) || 1100), 0) +
        Math.max(0, Number(gp.externalBusCapacitance) || 0);
      const sim = calculateSharedDcBusEnergy(
        busEval.evaluations.map((ev, idx) => ({
          axisName: ev.axisLabel,
          timePoints: ev.electricalPower.timePoints,
          powerWatts: ev.electricalPower.powerWatts,
          phaseOffsetSec: Number(busEval.axes[idx]?.parameters?.phaseOffsetSec || 0)
        })),
        Math.max(0.5, Number(gp.cycleTime) || busEval.cycleTimeSec || 4),
        busV,
        Math.round(busV * 1.25),
        Math.max(1, Number(gp.operatingHoursPerYear) || 4000),
        Math.max(0, Number(gp.electricityCostPerKwh) || 0.22),
        totalCapUf
      );
      return `<tr>
        <td><strong>${escapeHtml(g.label)}</strong> (${busEval.axes.length} ${isIt ? 'assi' : 'axes'})</td>
        <td class="mono">${Number(gp.supplyVoltage || 400)} Vac / ${busV} Vdc</td>
        <td class="mono">${sim.directExchangePercent}%</td>
        <td class="mono">€ ${sim.annualCostSavedEur.toLocaleString()} (${sim.annualEnergySavedKwh.toLocaleString()} kWh/yr)</td>
        <td class="mono">${totalCapUf.toLocaleString()} µF</td>
      </tr>`;
    })
    .join('');

  const axisCardsHtml = axes
    .map((axis) => {
      const p = axis.parameters || {};
      const parentGroup = groups.find((g) => g.children?.some((c) => c.id === axis.id));
      const busV = resolveAxisBusVoltage(p, parentGroup?.parameters);
      const evalRes = evaluateAxisMotionProfile(axis, data, camTables);
      const dyn = evalRes.dynamics;
      const amb = p.ambientTemp !== undefined ? Number(p.ambientTemp) : 40;
      const alt = Number(p.altitude) || 1000;
      const derating = calculateThermalDerating(amb, alt, p.insulationClass);
      const ratedT = Number(p.ratedTorque || 0);
      const deratedT = ratedT * derating;
      const peakT = Number(p.peakTorque || 0);
      const ratedN = Number(p.ratedSpeed || 3000);
      const peakN = Number(p.peakSpeed || 6000);

      const cable = calculatePwmAndCableEffects(
        Number(p.driveRatedCurrent || p.driveMaxCurrent || 10),
        Number(p.pwmFrequency || 8),
        Number(p.cableLength || 25),
        Number(p.cableCrossSection || 2.5),
        busV
      );
      const env = calculateVoltageSpeedEnvelope(
        {
          ratedSpeed: ratedN,
          peakSpeed: peakN,
          ratedTorque: ratedT || 6,
          peakTorque: peakT || 18,
          ratedCurrent: Number(p.ratedCurrent || 4),
          torqueConstant: p.torqueConstant,
          voltageConstant: p.voltageConstant,
          windingResistance: p.windingResistance,
          windingInductance: p.windingInductance,
          polePairs: p.polePairs
        },
        busV,
        evalRes.metrics.peakSpeed,
        evalRes.metrics.peakTorque,
        cable.cableResistanceOhm
      );
      const driveChk =
        p.motorModel && p.driveModel
          ? calculateDriveCurrentVerification(
              { ratedTorque: ratedT || 6, ratedCurrent: Number(p.ratedCurrent || 4), torqueConstant: p.torqueConstant },
              {
                ratedOutputCurrent: p.driveRatedCurrent,
                maxCurrent: Number(p.driveMaxCurrent || 10),
                pwmFrequency: p.pwmFrequency
              },
              evalRes.metrics.rmsTorque,
              evalRes.metrics.peakTorque,
              Number(p.pwmFrequency || 8),
              amb,
              alt
            )
          : null;
      const brakeChk =
        p.hasBrakeOption && p.brakeTorque
          ? calculateHoldingBrakeVerification(
              dyn.gravityTorqueNm,
              dyn.totalInertiaKgM2,
              evalRes.metrics.peakSpeed,
              Number(p.brakeTorque)
            )
          : null;
      const resInfo = p.gearboxTorsionalRigidity
        ? calculateTwoMassResonance(
            dyn.motorInertiaKgCm2 || Number(p.motorInertia || 2.5),
            dyn.reflectedLoadInertiaKgM2 * 10000,
            Number(p.gearboxTorsionalRigidity),
            0.05,
            dyn.gearboxRatio
          )
        : null;
      const permissibleFrN = Number(p.gearboxMaxRadialForce || p.maxRadialForce || 1200);
      const driverDiaM = Number(p.driverDiameter || p.pinionPCD || p.pinionDiameter || 50) / 1000;
      const estRadialN = driverDiaM > 0 ? (2 * evalRes.metrics.peakTorque * dyn.gearboxRatio) / driverDiaM : 0;
      const actualRadialN = estRadialN > 0 ? estRadialN : permissibleFrN * 0.45;
      const bearing = calculateEquivalentBearingLife(
        Number(p.gearboxServiceLife || 20000),
        permissibleFrN,
        Math.max(100, (Number(p.ratedSpeed || 3000)) / Math.max(0.1, dyn.gearboxRatio)),
        actualRadialN,
        Math.max(10, evalRes.avgOutputSpeedRpm),
        'ball',
        0
      );

      const isThermalPass = ratedT > 0 && evalRes.metrics.rmsTorque <= deratedT;
      const isPeakPass = peakT > 0 && evalRes.metrics.peakTorque <= peakT;
      const isSpeedPass = peakN > 0 && evalRes.metrics.peakSpeed <= peakN;
      const isDrivePass = !driveChk || (driveChk.isContinuousPass && driveChk.isPeakPass);
      const isBrakePass = !brakeChk || (brakeChk.isBrakeSafe && brakeChk.isThermalSafe);
      const isAllPass = isThermalPass && isPeakPass && isSpeedPass && env.isVoltageCompliant && isDrivePass && isBrakePass;

      return `<section class="card">
        <div class="card-head">
          <div>
            <h3>${escapeHtml(axis.label)}</h3>
            <span class="sub">${escapeHtml(p.mechanismType || 'Ball Screw')} (${escapeHtml(p.axisUsage || 'Linear')}) · ${fmtM(dyn.totalMovingMassKg)} · ${fmtTemp(amb)} · ${alt} m${Number(p.phaseOffsetSec || 0) > 0.001 ? ` · ${escapeHtml(labels.phaseOffset)} +${Number(p.phaseOffsetSec).toFixed(2)} s` : ''}</span>
          </div>
          <span class="badge ${isAllPass ? 'ok' : 'warn'}">${isAllPass ? labels.statusOk : labels.statusCheck}</span>
        </div>

        <div class="kpi-grid">
          <div class="kpi"><span>T_rms</span><strong class="mono">${fmtT(evalRes.metrics.rmsTorque)}</strong></div>
          <div class="kpi"><span>T_peak</span><strong class="mono">${fmtT(evalRes.metrics.peakTorque)}</strong></div>
          <div class="kpi"><span>n_peak</span><strong class="mono">${Math.round(evalRes.metrics.peakSpeed)} rpm</strong></div>
          <div class="kpi"><span>JL / JM</span><strong class="mono">${dyn.inertiaRatio.toFixed(2)} : 1</strong></div>
          <div class="kpi"><span>J_load (refl.)</span><strong class="mono">${fmtJ(dyn.reflectedLoadInertiaKgCm2)}</strong></div>
          <div class="kpi"><span>DC Bus</span><strong class="mono">${busV} Vdc</strong></div>
        </div>

        <div class="charts-grid">
          <div>${buildMotionSvg(evalRes.timeSeries)}</div>
          <div>${buildTnSvg(deratedT || 6, peakT || 18, ratedN, peakN, evalRes.metrics.rmsTorque, evalRes.metrics.peakTorque, evalRes.metrics.rmsSpeed, evalRes.metrics.peakSpeed, env.curve, torqueUnit, (nm) => Number(toDisplay(nm, 'torque', torqueUnit)))}</div>
        </div>

        <table class="mini-table">
          <tbody>
            <tr><th>${labels.motor}</th><td>${escapeHtml(p.motorVendor || '')} ${escapeHtml(p.motorModel || '—')}</td><th>S1 Thermal</th><td class="${isThermalPass ? 'pass' : 'fail'}">${isThermalPass ? 'PASS' : 'FAIL'} (${Math.round(derating * 100)}% derating)</td></tr>
            <tr><th>${labels.drive}</th><td>${escapeHtml(p.driveVendor || '')} ${escapeHtml(p.driveModel || '—')}</td><th>Drive I_rms / I_pk</th><td class="${isDrivePass ? 'pass' : 'fail'}">${driveChk ? `${driveChk.continuousUtilizationPercent.toFixed(0)}% / ${driveChk.peakUtilizationPercent.toFixed(0)}%` : '—'}</td></tr>
            <tr><th>${labels.gearbox}</th><td>${escapeHtml(p.gearboxModel ? `${p.gearboxVendor || ''} ${p.gearboxModel}` : 'Direct 1:1')} (i=${dyn.gearboxRatio}:1)</td><th>Volt Envelope</th><td class="${env.isVoltageCompliant ? 'pass' : 'fail'}">${env.isVoltageCompliant ? `OK (+${env.voltageMarginPercent}%)` : 'SATURATED'}</td></tr>
            <tr><th>Bearing L₁₀ₕ</th><td class="mono">${bearing.lifeHours.toLocaleString()} h (${escapeHtml(bearing.status.toUpperCase())})</td><th>${resInfo ? '2-Mass f_res' : 'Holding Brake'}</th><td class="mono">${resInfo ? `${resInfo.resonanceFreqHz} Hz / ${resInfo.antiResonanceFreqHz} Hz` : brakeChk ? `S=${brakeChk.safetyFactor}` : '—'}</td></tr>
          </tbody>
        </table>
      </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(projectTitle)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.45; }
  .page { max-width: 1000px; margin: 0 auto; background: #fff; padding: 32px; border: 1px solid #cbd5e1; border-radius: 8px; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0284c7; padding-bottom: 16px; margin-bottom: 24px; }
  .tag { font-size: 11px; font-weight: 800; color: #0284c7; letter-spacing: 0.08em; }
  h1 { margin: 4px 0; font-size: 24px; color: #0f172a; }
  h2 { font-size: 15px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin: 24px 0 12px; color: #0f172a; }
  .meta { font-size: 12px; color: #475569; text-align: right; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 700; color: #334155; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; margin-bottom: 16px; break-inside: avoid; }
  .card-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
  .card-head h3 { margin: 0; font-size: 15px; }
  .sub { font-size: 11px; color: #64748b; }
  .badge { font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 999px; }
  .badge.ok { background: #d1fae5; color: #065f46; }
  .badge.warn { background: #fee2e2; color: #991b1b; }
  .kpi-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 10px; }
  .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 6px 8px; }
  .kpi span { display: block; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
  .kpi strong { font-size: 12px; color: #0f172a; }
  .charts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
  .chart { width: 100%; height: auto; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; }
  .mini-table th { width: 18%; font-size: 11px; }
  .mini-table td { width: 32%; font-size: 11px; }
  .pass { color: #059669; font-weight: 700; }
  .fail { color: #dc2626; font-weight: 700; }
  .notes { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; font-size: 12px; white-space: pre-wrap; }
  .signoff { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 32px; padding-top: 16px; border-top: 2px solid #cbd5e1; text-align: center; font-size: 12px; break-inside: avoid; }
  .sig-line { border-bottom: 1px solid #64748b; height: 34px; margin-bottom: 6px; }
  @media print { body { background: #fff; padding: 0; } .page { border: none; padding: 0; } }
</style>
</head>
<body>
  <div class="page">
    <header>
      <div>
        <div class="tag">${escapeHtml(labels.docTag)} · ${escapeHtml(labels.units)}</div>
        <h1>${escapeHtml(projectTitle)}</h1>
        <div class="sub">${escapeHtml(company)}</div>
      </div>
      <div class="meta">
        <div><strong>${escapeHtml(labels.author)}:</strong> ${escapeHtml(author)}</div>
        <div><strong>${escapeHtml(labels.date)}:</strong> ${escapeHtml(date)}</div>
        <div><strong>Motion-Size v2.5.0</strong></div>
      </div>
    </header>

    ${notes ? `<h2>${escapeHtml(labels.notesTitle)}</h2><div class="notes">${escapeHtml(notes)}</div>` : ''}

    <h2>${escapeHtml(labels.groupsTitle)}</h2>
    <table>
      <thead><tr><th>${escapeHtml(labels.groupCol)}</th><th>${escapeHtml(labels.supplyCol)}</th><th>${escapeHtml(labels.sharingCol)}</th><th>${escapeHtml(labels.savedCol)}</th><th>${escapeHtml(labels.capCol)}</th></tr></thead>
      <tbody>${groupRowsHtml}</tbody>
    </table>

    <h2>${escapeHtml(labels.axesTitle)}</h2>
    ${axisCardsHtml}

    <div class="signoff">
      <div><div class="sig-line"></div><strong>${escapeHtml(labels.preparedBy)}: ${escapeHtml(author)}</strong></div>
      <div><div class="sig-line"></div><strong>${escapeHtml(labels.verifiedBy)}</strong></div>
      <div><div class="sig-line"></div><strong>${escapeHtml(labels.approvedBy)}</strong></div>
    </div>
  </div>
</body>
</html>`;
}
