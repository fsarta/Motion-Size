import React, { useState, useMemo, useEffect } from 'react';
import { Plus, Trash2, Maximize, Save, Layers, AlertCircle, Download, FileCode, RotateCcw } from 'lucide-react';
import { CamTable, CamSector, CamMotionLaw } from '../types';
import { ConfirmationModal } from './modals/ConfirmationModal';
import { MotionLaws } from '../utils/motionLaws';
import { exportCamTableToDXF, downloadFile } from '../utils/exportUtils';
import { InteractiveChart } from './ui/InteractiveChart';
import { useI18n } from '../i18n/I18nContext';

interface CamPoint {
  x: number;
  y: number;
  v: number;
  a: number;
  j: number;
}

type GraphType = 'pos' | 'vel' | 'acc' | 'jerk';

const formatEng = (val: number) => {
  if (!Number.isFinite(val) || val === 0) return '0.0000';
  const abs = Math.abs(val);
  if (abs < 0.001 || abs >= 10000) return val.toExponential(4);
  return val.toFixed(4);
};

export const CamEditor = ({
  camTable,
  onChange
}: {
  camTable: CamTable;
  onChange: (updated: CamTable) => void;
}) => {
  const { t } = useI18n();
  const [draftTable, setDraftTable] = useState<CamTable>(camTable);
  const [isDirty, setIsDirty] = useState(false);
  const [viewMode, setViewMode] = useState<GraphType>('pos');
  const [isStacked, setIsStacked] = useState(false);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [isSaveConfirmOpen, setIsSaveConfirmOpen] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setDraftTable(camTable);
    setIsDirty(false);
  }, [camTable]);

  const sortedSectors = useMemo(() => {
    return [...draftTable.sectors].sort((a, b) => a.masterStart - b.masterStart);
  }, [draftTable]);

  const plotData = useMemo(() => {
    const points: CamPoint[] = [];
    const resolution = 1.0;

    sortedSectors.forEach((sector) => {
      const rangeX = sector.masterEnd - sector.masterStart;
      const rangeY = sector.slaveEnd - sector.slaveStart;
      const steps = Math.ceil(rangeX / resolution);
      if (rangeX <= 0) return;

      for (let i = 0; i <= steps; i++) {
        const xLocal = i * resolution;
        const currentX = sector.masterStart + xLocal;
        if (points.length > 0 && Math.abs(points[points.length - 1].x - currentX) < 0.01) continue;
        if (currentX > sector.masterEnd) break;

        const u = Math.min(1, Math.max(0, xLocal / rangeX));
        const lawFunc = MotionLaws[sector.law] || MotionLaws['Poly5'];
        const [s_norm, v_norm, a_norm, j_norm] = lawFunc(u);

        points.push({
          x: currentX,
          y: sector.slaveStart + rangeY * s_norm,
          v: (rangeY / rangeX) * v_norm,
          a: (rangeY / (rangeX * rangeX)) * a_norm,
          j: (rangeY / Math.pow(rangeX, 3)) * j_norm
        });
      }
    });
    return points;
  }, [sortedSectors]);

  const hoverPoint = useMemo(() => {
    if (hoverX === null || plotData.length === 0) return null;
    return plotData.reduce((prev, curr) =>
      Math.abs(curr.x - hoverX) < Math.abs(prev.x - hoverX) ? curr : prev
    );
  }, [hoverX, plotData]);

  const updateSector = (id: string, field: keyof CamSector, value: string | number) => {
    let finalValue: string | number = value;
    if (field === 'masterEnd' || field === 'slaveEnd' || field === 'masterStart' || field === 'slaveStart') {
      const num = typeof value === 'number' ? value : parseFloat(value);
      if (isNaN(num)) return;
      finalValue = field === 'masterEnd' ? Math.min(draftTable.masterRange, Math.max(0, num)) : num;
    }

    const newSectors = draftTable.sectors.map((s) =>
      s.id === id ? { ...s, [field]: finalValue } : s
    );

    if (field === 'masterEnd' || field === 'slaveEnd') {
      const idx = newSectors.findIndex((s) => s.id === id);
      if (idx >= 0 && idx < newSectors.length - 1) {
        const nextSec = { ...newSectors[idx + 1] };
        if (field === 'masterEnd') nextSec.masterStart = Number(finalValue);
        if (field === 'slaveEnd') nextSec.slaveStart = Number(finalValue);
        newSectors[idx + 1] = nextSec;
      }
    }

    setDraftTable({ ...draftTable, sectors: newSectors });
    setIsDirty(true);
  };

  const handleMasterRangeChange = (val: string) => {
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      setDraftTable({ ...draftTable, masterRange: num });
      setIsDirty(true);
    }
  };

  const addSector = () => {
    const last = sortedSectors[sortedSectors.length - 1];
    const newStartM = last ? last.masterEnd : 0;
    const newStartS = last ? last.slaveEnd : 0;

    if (newStartM >= draftTable.masterRange) {
      setValidationError('Cannot add more sectors. The Master Cycle is already fully defined.');
      return;
    }

    const newSector: CamSector = {
      id: `sec_${Date.now()}`,
      masterStart: newStartM,
      masterEnd: Math.min(draftTable.masterRange, newStartM + 90),
      slaveStart: newStartS,
      slaveEnd: newStartS,
      law: 'Poly5'
    };
    setDraftTable({ ...draftTable, sectors: [...draftTable.sectors, newSector] });
    setIsDirty(true);
  };

  const removeSector = (id: string) => {
    if (draftTable.sectors.length <= 1) return;
    setDraftTable({ ...draftTable, sectors: draftTable.sectors.filter((s) => s.id !== id) });
    setIsDirty(true);
  };

  const handleExportDxf = (isRotary: boolean) => {
    const dxf = exportCamTableToDXF(
      plotData.map((p) => ({ x: p.x, y: p.y })),
      draftTable.name,
      { isRotaryDiscCam: isRotary, baseRadiusMm: 60 }
    );
    downloadFile(dxf, `${draftTable.name}_${isRotary ? 'RotaryDisc' : 'Linear'}.dxf`, 'application/dxf');
  };

  const handleExportCsv = () => {
    const headers = ['Master_Pos_deg', 'Slave_Pos', 'Velocity', 'Acceleration', 'Jerk'];
    const rows = [
      headers,
      ...plotData.map((p) => [p.x.toFixed(4), p.y.toFixed(4), p.v.toFixed(4), p.a.toFixed(4), p.j.toFixed(4)])
    ];
    downloadFile(rows.map((r) => r.join(',')).join('\n'), `${draftTable.name}_cam_profile.csv`, 'text/csv');
  };

  const handleRequestSave = () => {
    if (sortedSectors.length === 0) {
      setValidationError('Validation Error: Cam table must contain at least one sector.');
      return;
    }
    const lastSector = sortedSectors[sortedSectors.length - 1];
    const diff = lastSector.masterEnd - draftTable.masterRange;

    if (Math.abs(diff) > 0.001) {
      if (diff < 0) {
        setValidationError(`Validation Error: The profile ends at ${lastSector.masterEnd} but the cycle is ${draftTable.masterRange}.`);
      } else {
        setValidationError(`Validation Error: The profile ends at ${lastSector.masterEnd} exceeding the Master Cycle (${draftTable.masterRange}).`);
      }
      return;
    }
    setIsSaveConfirmOpen(true);
  };

  const handleSaveConfirm = () => {
    onChange(draftTable);
    setIsDirty(false);
    setIsSaveConfirmOpen(false);
  };

  const chartXValues = useMemo(() => plotData.map((p) => p.x), [plotData]);

  const camChartSpecs: Record<GraphType, { label: string; unit: string; color: string; values: number[] }> = useMemo(
    () => ({
      pos: { label: 'Slave Position', unit: 'mm / °', color: '#2563eb', values: plotData.map((p) => p.y) },
      vel: { label: 'Velocity', unit: 'u/°', color: '#16a34a', values: plotData.map((p) => p.v) },
      acc: { label: 'Acceleration', unit: 'u/°²', color: '#dc2626', values: plotData.map((p) => p.a) },
      jerk: { label: 'Jerk', unit: 'u/°³', color: '#f97316', values: plotData.map((p) => p.j) }
    }),
    [plotData]
  );

  return (
    <div className="flex flex-col h-full bg-slate-100 dark:bg-slate-900">
      <ConfirmationModal
        isOpen={isSaveConfirmOpen}
        title="Confirm Save"
        message={
          <p>
            Apply changes to cam table <br />
            <span className="font-bold">"{draftTable.name}"</span>?
          </p>
        }
        variant="info"
        confirmLabel="Save"
        onConfirm={handleSaveConfirm}
        onCancel={() => setIsSaveConfirmOpen(false)}
      />

      <ConfirmationModal
        isOpen={!!validationError}
        title="Validation Error"
        message={
          <div className="flex flex-col items-center">
            <AlertCircle size={24} className="text-red-500 mb-2" />
            <p className="text-slate-700 dark:text-slate-200">{validationError}</p>
          </div>
        }
        variant="danger"
        confirmLabel="OK"
        onConfirm={() => setValidationError(null)}
        onCancel={() => setValidationError(null)}
        cancelLabel="Close"
      />

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center px-4 py-2 justify-between gap-2 shrink-0">
        <div className="flex items-center space-x-3">
          <span className="font-bold text-slate-800 dark:text-slate-100">{draftTable.name}</span>
          {isDirty && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">
              {t('common.unsaved')}
            </span>
          )}
          <div className="h-4 w-px bg-slate-300 dark:bg-slate-700" />
          <div className="flex space-x-1.5 text-xs items-center">
            <span className="text-slate-500">{t('cam.masterCycle')}:</span>
            <input
              className="w-16 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded text-center focus:border-blue-500 focus:outline-none h-6 font-mono"
              type="number"
              value={draftTable.masterRange}
              onChange={(e) => handleMasterRangeChange(e.target.value)}
            />
            <span className="text-slate-500">deg</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded p-0.5 border border-slate-300 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setIsStacked(false)}
              title={t('cam.singleView')}
              aria-label={t('cam.singleView')}
              className={`p-1 rounded ${!isStacked ? 'bg-white dark:bg-slate-700 shadow text-sky-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Maximize size={14} />
            </button>
            <button
              type="button"
              onClick={() => setIsStacked(true)}
              title={t('cam.stackedView')}
              aria-label={t('cam.stackedView')}
              className={`p-1 rounded ${isStacked ? 'bg-white dark:bg-slate-700 shadow text-sky-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <Layers size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleExportDxf(draftTable.masterRange === 360)}
            className="flex items-center space-x-1 px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs rounded-md shadow-sm"
            title="Export 2D Vector DXF for SolidWorks, Inventor, CNC"
          >
            <FileCode size={13} className="text-sky-600" />
            <span>{t('cam.exportDxf')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center space-x-1 px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs rounded-md shadow-sm"
            title="Export High-Resolution Profile CSV"
          >
            <Download size={13} className="text-emerald-600" />
            <span>{t('cam.exportCsv')}</span>
          </button>

          {isDirty && (
            <button
              type="button"
              onClick={() => {
                setDraftTable(camTable);
                setIsDirty(false);
              }}
              className="flex items-center px-2.5 py-1 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs rounded-md hover:bg-slate-300"
            >
              <RotateCcw size={12} className="mr-1" /> {t('cam.revert')}
            </button>
          )}

          <button
            type="button"
            onClick={handleRequestSave}
            className="flex items-center px-3 py-1 bg-sky-600 text-white text-xs font-bold rounded-md shadow hover:bg-sky-700"
          >
            <Save size={12} className="mr-1.5" /> {t('cam.saveTable')}
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left: Data Grid */}
        <div className="w-[360px] lg:w-[420px] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 flex flex-col shrink-0">
          <div className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 p-2 flex justify-between items-center">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase">{t('cam.sectors')}</span>
            <button
              type="button"
              onClick={addSector}
              aria-label="Add cam sector"
              className="p-1 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 hover:bg-green-50 text-green-600 rounded"
            >
              <Plus size={14} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold sticky top-0 z-10">
                <tr>
                  <th className="p-2 border-b dark:border-slate-700">#</th>
                  <th className="p-2 border-b dark:border-slate-700 w-16">M. Start</th>
                  <th className="p-2 border-b dark:border-slate-700 w-20">M. End</th>
                  <th className="p-2 border-b dark:border-slate-700 w-20">S. End</th>
                  <th className="p-2 border-b dark:border-slate-700">Law</th>
                  <th className="p-2 border-b dark:border-slate-700 w-7"></th>
                </tr>
              </thead>
              <tbody>
                {sortedSectors.map((sector, idx) => (
                  <tr key={sector.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-blue-50/50 dark:hover:bg-slate-800/60 group">
                    <td className="p-2 text-slate-400">{idx + 1}</td>
                    <td className="p-2 font-mono">{sector.masterStart.toFixed(1)}</td>
                    <td className="p-2">
                      <input
                        className={`w-16 border border-slate-200 dark:border-slate-700 rounded bg-transparent px-1 py-0.5 font-mono focus:bg-white dark:focus:bg-slate-800 focus:outline-none ${
                          sector.masterEnd === draftTable.masterRange ? 'font-bold' : ''
                        }`}
                        type="number"
                        value={sector.masterEnd}
                        onChange={(e) => updateSector(sector.id, 'masterEnd', e.target.value)}
                      />
                    </td>
                    <td className="p-2">
                      <input
                        className="w-16 border border-slate-200 dark:border-slate-700 rounded bg-transparent px-1 py-0.5 font-mono focus:bg-white dark:focus:bg-slate-800 focus:outline-none font-bold text-blue-700 dark:text-blue-400"
                        type="number"
                        value={sector.slaveEnd}
                        onChange={(e) => updateSector(sector.id, 'slaveEnd', e.target.value)}
                      />
                    </td>
                    <td className="p-2">
                      <select
                        className="bg-transparent w-24 outline-none"
                        value={sector.law}
                        onChange={(e) => updateSector(sector.id, 'law', e.target.value as CamMotionLaw)}
                      >
                        {Object.keys(MotionLaws).map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        aria-label={`Remove sector ${idx + 1}`}
                        onClick={() => removeSector(sector.id)}
                        className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="p-4 text-slate-400 text-[11px] italic text-center">
              Note: The last segment must end at <strong>{draftTable.masterRange}</strong>.
            </div>
          </div>
        </div>

        {/* Right: Visualization */}
        <div className="flex-1 bg-slate-50 dark:bg-slate-950 flex flex-col relative min-w-0">
          {!isStacked && (
            <div className="px-3 pt-2 flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase">
                {camChartSpecs[viewMode].label}
              </span>
              <div className="flex space-x-1">
                {(['pos', 'vel', 'acc', 'jerk'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className={`px-2 py-0.5 text-[11px] font-bold border rounded capitalize ${
                      viewMode === m
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {isStacked ? (
              (['pos', 'vel', 'acc', 'jerk'] as const).map((m) => {
                const spec = camChartSpecs[m];
                return (
                  <div key={m} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-2">
                    <InteractiveChart
                      xValues={chartXValues}
                      series={[{ id: m, label: spec.label, unit: spec.unit, color: spec.color, values: spec.values }]}
                      xLabel={m === 'jerk' ? `Master Position (0 – ${draftTable.masterRange}°)` : undefined}
                      yLabel={spec.label}
                      yUnit={spec.unit}
                      height={140}
                      showLegend={false}
                      onHoverX={setHoverX}
                    />
                  </div>
                );
              })
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-sm rounded p-2.5">
                <InteractiveChart
                  xValues={chartXValues}
                  series={[
                    {
                      id: viewMode,
                      label: camChartSpecs[viewMode].label,
                      unit: camChartSpecs[viewMode].unit,
                      color: camChartSpecs[viewMode].color,
                      values: camChartSpecs[viewMode].values,
                      type: 'area'
                    }
                  ]}
                  xLabel="Master Position"
                  xUnit="°"
                  yLabel={camChartSpecs[viewMode].label}
                  yUnit={camChartSpecs[viewMode].unit}
                  height={330}
                  onHoverX={setHoverX}
                />
              </div>
            )}
          </div>

          <div className="h-7 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 px-3 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
            <div className="font-mono font-medium">
              {hoverX !== null ? `Master: ${hoverX.toFixed(1)}°` : t('cam.hoverHint')}
            </div>
            <div className="flex space-x-3 font-mono">
              <span className="text-blue-600">P: {hoverPoint ? formatEng(hoverPoint.y) : '---'}</span>
              <span className="text-green-600">V: {hoverPoint ? formatEng(hoverPoint.v) : '---'}</span>
              <span className="text-red-600">A: {hoverPoint ? formatEng(hoverPoint.a) : '---'}</span>
              <span className="text-orange-500">J: {hoverPoint ? formatEng(hoverPoint.j) : '---'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
