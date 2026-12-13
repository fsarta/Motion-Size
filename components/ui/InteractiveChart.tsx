import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Download, RotateCcw } from 'lucide-react';

export interface ChartSeries {
  id: string;
  label: string;
  color: string;
  unit?: string;
  values: number[];
  type?: 'line' | 'area' | 'dashed' | 'bar';
  strokeWidth?: number;
  independentScale?: boolean;
}

export interface ChartThreshold {
  value: number;
  label: string;
  color?: string;
}

interface InteractiveChartProps {
  xValues: number[];
  series: ChartSeries[];
  xLabel?: string;
  xUnit?: string;
  yLabel?: string;
  yUnit?: string;
  xLog?: boolean;
  height?: number;
  thresholds?: ChartThreshold[];
  showLegend?: boolean;
  emptyText?: string;
  onHoverX?: (xVal: number | null) => void;
}

const niceNum = (range: number, round: boolean): number => {
  if (range <= 0 || !Number.isFinite(range)) return 1;
  const exp = Math.floor(Math.log10(range));
  const frac = range / Math.pow(10, exp);
  let niceFrac: number;
  if (round) {
    if (frac < 1.5) niceFrac = 1;
    else if (frac < 3) niceFrac = 2;
    else if (frac < 7) niceFrac = 5;
    else niceFrac = 10;
  } else {
    if (frac <= 1) niceFrac = 1;
    else if (frac <= 2) niceFrac = 2;
    else if (frac <= 5) niceFrac = 5;
    else niceFrac = 10;
  }
  return niceFrac * Math.pow(10, exp);
};

const computeTicks = (minVal: number, maxVal: number, maxTicks: number = 5) => {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    return { min: 0, max: 1, ticks: [0, 0.5, 1] };
  }
  let lo = minVal;
  let hi = maxVal;
  if (Math.abs(hi - lo) < 1e-9) {
    const pad = Math.max(1, Math.abs(lo) * 0.2);
    lo -= pad;
    hi += pad;
  }
  const range = niceNum(hi - lo, false);
  const step = niceNum(range / Math.max(2, maxTicks - 1), true);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.5; v += step) {
    ticks.push(parseFloat(v.toPrecision(6)));
  }
  return { min, max, ticks };
};

const formatTick = (v: number): string => {
  if (Math.abs(v) < 1e-9) return '0';
  if (Math.abs(v) >= 10000 || (Math.abs(v) < 0.01 && v !== 0)) return v.toExponential(1);
  if (Math.abs(v) >= 100) return v.toFixed(0);
  if (Math.abs(v) >= 10) return v.toFixed(1);
  return parseFloat(v.toFixed(2)).toString();
};

export const InteractiveChart: React.FC<InteractiveChartProps> = ({
  xValues,
  series,
  xLabel,
  xUnit = '',
  yLabel,
  yUnit = '',
  xLog = false,
  height = 220,
  thresholds = [],
  showLegend = true,
  emptyText = 'No data available',
  onHoverX
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [hiddenIds, setHiddenIds] = useState<Record<string, boolean>>({});
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [zoomDomain, setZoomDomain] = useState<[number, number] | null>(null);
  const [dragSelection, setDragSelection] = useState<{ startPx: number; currentPx: number } | null>(null);
  const [cursorMode, setCursorMode] = useState(false);
  const [cursorAIdx, setCursorAIdx] = useState<number | null>(null);
  const [cursorBIdx, setCursorBIdx] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<'A' | 'B'>('A');

  // Reset zoom/cursors when series domain changes fundamentally
  const domainKey = xValues.length > 0 ? `${xValues.length}:${xValues[0]}:${xValues[xValues.length - 1]}` : 'empty';
  useEffect(() => {
    setZoomDomain(null);
    setCursorAIdx(null);
    setCursorBIdx(null);
  }, [domainKey]);

  useEffect(() => {
    if (!containerRef.current) return;
    if (typeof ResizeObserver === 'undefined') {
      setWidth(Math.max(240, containerRef.current.clientWidth || 640));
      return;
    }
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 60) {
          setWidth(Math.round(entry.contentRect.width));
        }
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  const activeSeries = useMemo(
    () => series.filter((s) => !hiddenIds[s.id] && s.values.length > 0),
    [series, hiddenIds]
  );

  const padL = 56;
  const padR = 18;
  const padT = yLabel ? 26 : 16;
  const padB = xLabel ? 36 : 26;
  const plotW = Math.max(80, width - padL - padR);
  const plotH = Math.max(60, height - padT - padB);

  const visibleIndices = useMemo(() => {
    if (!zoomDomain || xValues.length === 0) return xValues.map((_, i) => i);
    const [zMin, zMax] = zoomDomain;
    const indices: number[] = [];
    for (let i = 0; i < xValues.length; i++) {
      if (xValues[i] >= zMin - 1e-9 && xValues[i] <= zMax + 1e-9) {
        indices.push(i);
      }
    }
    return indices.length >= 2 ? indices : xValues.map((_, i) => i);
  }, [xValues, zoomDomain]);

  const xBounds = useMemo(() => {
    if (visibleIndices.length === 0) return { min: 0, max: 1, ticks: [0, 1] };
    const visX = visibleIndices.map((i) => xValues[i]);
    const xMin = zoomDomain ? zoomDomain[0] : Math.min(...visX);
    const xMax = zoomDomain ? zoomDomain[1] : Math.max(...visX);
    if (xLog) {
      const safeMin = Math.max(0.1, xMin);
      const safeMax = Math.max(safeMin * 1.1, xMax);
      const ticks: number[] = [];
      const minExp = Math.floor(Math.log10(safeMin));
      const maxExp = Math.ceil(Math.log10(safeMax));
      for (let e = minExp; e <= maxExp; e++) {
        for (const m of [1, 2, 5]) {
          const val = m * Math.pow(10, e);
          if (val >= safeMin * 0.99 && val <= safeMax * 1.01) ticks.push(val);
        }
      }
      return { min: safeMin, max: safeMax, ticks: ticks.length >= 2 ? ticks : [safeMin, safeMax] };
    }
    return computeTicks(xMin, xMax, 6);
  }, [visibleIndices, xValues, zoomDomain, xLog]);

  const sharedYBounds = useMemo(() => {
    const sharedSeries = activeSeries.filter((s) => !s.independentScale);
    const vals: number[] = [];
    sharedSeries.forEach((s) => {
      visibleIndices.forEach((idx) => {
        const v = s.values[idx];
        if (Number.isFinite(v)) vals.push(v);
      });
    });
    thresholds.forEach((t) => {
      if (Number.isFinite(t.value)) vals.push(t.value);
    });
    if (vals.length === 0) return { min: 0, max: 1, ticks: [0, 0.5, 1] };
    return computeTicks(Math.min(...vals), Math.max(...vals), 5);
  }, [activeSeries, visibleIndices, thresholds]);

  const scaleX = (x: number): number => {
    if (xLog) {
      const lo = Math.log10(Math.max(0.1, xBounds.min));
      const hi = Math.log10(Math.max(xBounds.min * 1.1, xBounds.max));
      const v = Math.log10(Math.max(0.1, x));
      return padL + ((v - lo) / Math.max(1e-6, hi - lo)) * plotW;
    }
    return padL + ((x - xBounds.min) / Math.max(1e-9, xBounds.max - xBounds.min)) * plotW;
  };

  const getScaleY = (s: ChartSeries) => {
    if (!s.independentScale) {
      const { min, max } = sharedYBounds;
      return (v: number) => padT + plotH - ((v - min) / Math.max(1e-9, max - min)) * plotH;
    }
    const vals = s.values.filter(Number.isFinite);
    const min = Math.min(0, ...vals);
    const max = Math.max(1, ...vals);
    const span = Math.max(1e-9, max - min);
    return (v: number) => padT + plotH - ((v - min) / span) * plotH;
  };

  const pxToX = (px: number): number => {
    const clamped = Math.max(padL, Math.min(padL + plotW, px));
    const norm = (clamped - padL) / plotW;
    if (xLog) {
      const lo = Math.log10(Math.max(0.1, xBounds.min));
      const hi = Math.log10(Math.max(xBounds.min * 1.1, xBounds.max));
      return Math.pow(10, lo + norm * (hi - lo));
    }
    return xBounds.min + norm * (xBounds.max - xBounds.min);
  };

  const findNearestIndex = (targetX: number): number => {
    let bestIdx = visibleIndices[0] ?? 0;
    let bestDist = Infinity;
    for (const i of visibleIndices) {
      const d = Math.abs(xValues[i] - targetX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (xValues.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const clamped = Math.max(padL, Math.min(padL + plotW, px));
    if (cursorMode) {
      const idx = findNearestIndex(pxToX(clamped));
      if (nextCursor === 'A') {
        setCursorAIdx(idx);
        setNextCursor('B');
      } else {
        setCursorBIdx(idx);
        setNextCursor('A');
      }
      return;
    }
    setDragSelection({ startPx: clamped, currentPx: clamped });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (xValues.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const clamped = Math.max(padL, Math.min(padL + plotW, px));
    if (dragSelection) {
      setDragSelection((prev) => (prev ? { ...prev, currentPx: clamped } : null));
    }
    const bestIdx = findNearestIndex(pxToX(clamped));
    setHoverIdx(bestIdx);
    onHoverX?.(xValues[bestIdx]);
  };

  const handleMouseUp = () => {
    if (dragSelection) {
      const deltaPx = Math.abs(dragSelection.currentPx - dragSelection.startPx);
      if (deltaPx > 10) {
        const x1 = pxToX(dragSelection.startPx);
        const x2 = pxToX(dragSelection.currentPx);
        const lo = Math.min(x1, x2);
        const hi = Math.max(x1, x2);
        if (hi - lo > 1e-6) {
          setZoomDomain([lo, hi]);
        }
      }
      setDragSelection(null);
    }
  };

  const handleMouseLeave = () => {
    setHoverIdx(null);
    setDragSelection(null);
    onHoverX?.(null);
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const markup = svgRef.current.outerHTML.includes('xmlns=')
      ? svgRef.current.outerHTML
      : svgRef.current.outerHTML.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(yLabel || 'chart').replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const zeroY = sharedYBounds.min <= 0 && sharedYBounds.max >= 0
    ? padT + plotH - ((0 - sharedYBounds.min) / Math.max(1e-9, sharedYBounds.max - sharedYBounds.min)) * plotH
    : null;

  return (
    <div className="w-full flex flex-col">
      {series.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {showLegend && series.map((s) => {
              const isHidden = !!hiddenIds[s.id];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setHiddenIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                  className={`inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors ${
                    isHidden
                      ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400 line-through'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: isHidden ? '#94a3b8' : s.color }} />
                  <span>{s.label}{s.unit ? ` (${s.unit})` : ''}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center space-x-1 shrink-0">
            <button
              type="button"
              onClick={() => setCursorMode((v) => !v)}
              aria-pressed={cursorMode}
              aria-label="Toggle A/B Measurement Cursors"
              title="Toggle A/B Measurement Cursors (click chart to place A and B)"
              className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                cursorMode
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-200'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Crosshair size={11} />
              <span>Cursors A/B</span>
            </button>

            {zoomDomain && (
              <button
                type="button"
                onClick={() => setZoomDomain(null)}
                aria-label="Reset Chart Zoom"
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-sky-50 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 hover:bg-sky-100"
              >
                <RotateCcw size={11} />
                <span>Reset Zoom</span>
              </button>
            )}

            {xValues.length > 0 && (
              <button
                type="button"
                onClick={handleExportSvg}
                aria-label="Export Chart SVG"
                title="Download vector SVG of this chart"
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <Download size={11} />
                <span>SVG</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div ref={containerRef} className="w-full relative rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
        {xValues.length === 0 ? (
          <div style={{ height }} className="flex items-center justify-center text-xs text-slate-400">
            {emptyText}
          </div>
        ) : (
          <svg
            ref={svgRef}
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            className={`block select-none ${cursorMode ? 'cursor-crosshair' : 'cursor-ew-resize'}`}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
          >
            {/* Horizontal gridlines & Y ticks */}
            {sharedYBounds.ticks.map((tick, idx) => {
              const y = padT + plotH - ((tick - sharedYBounds.min) / Math.max(1e-9, sharedYBounds.max - sharedYBounds.min)) * plotH;
              return (
                <g key={`yt-${idx}`}>
                  <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                  <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="10" className="fill-slate-500 dark:fill-slate-400 font-mono">
                    {formatTick(tick)}
                  </text>
                </g>
              );
            })}

            {/* Vertical gridlines & X ticks */}
            {xBounds.ticks.map((tick, idx) => {
              const x = scaleX(tick);
              return (
                <g key={`xt-${idx}`}>
                  <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="3 3" />
                  <text x={x} y={padT + plotH + 14} textAnchor="middle" fontSize="10" className="fill-slate-500 dark:fill-slate-400 font-mono">
                    {formatTick(tick)}
                  </text>
                </g>
              );
            })}

            {/* Zero reference line */}
            {zeroY !== null && (
              <line x1={padL} y1={zeroY} x2={padL + plotW} y2={zeroY} stroke="currentColor" className="text-slate-400 dark:text-slate-600" strokeWidth="1.2" />
            )}

            {/* Threshold lines */}
            {thresholds.map((t, idx) => {
              const y = padT + plotH - ((t.value - sharedYBounds.min) / Math.max(1e-9, sharedYBounds.max - sharedYBounds.min)) * plotH;
              if (y < padT - 5 || y > padT + plotH + 5) return null;
              return (
                <g key={`th-${idx}`}>
                  <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke={t.color || '#ef4444'} strokeWidth="1.4" strokeDasharray="5 3" />
                  <text x={padL + plotW - 4} y={Math.max(padT + 10, y - 4)} textAnchor="end" fontSize="9.5" fontWeight="bold" fill={t.color || '#ef4444'}>
                    {t.label}
                  </text>
                </g>
              );
            })}

            {/* Data Series */}
            {activeSeries.map((s) => {
              const sy = getScaleY(s);
              if (s.type === 'bar') {
                const barW = Math.max(2, plotW / Math.max(1, visibleIndices.length) - 1);
                const baseValY = zeroY ?? padT + plotH;
                return (
                  <g key={s.id}>
                    {visibleIndices.map((idx) => {
                      const xv = xValues[idx];
                      const val = s.values[idx];
                      if (!Number.isFinite(val)) return null;
                      const x = scaleX(xv) - barW / 2;
                      const y = sy(val);
                      const h = Math.max(1, Math.abs(baseValY - y));
                      return (
                        <rect
                          key={`${s.id}-${idx}`}
                          x={x}
                          y={Math.min(y, baseValY)}
                          width={barW}
                          height={h}
                          fill={s.color}
                          opacity={0.85}
                        />
                      );
                    })}
                  </g>
                );
              }

              const pts: string[] = [];
              const plottedX: number[] = [];
              visibleIndices.forEach((idx) => {
                const xv = xValues[idx];
                const val = s.values[idx];
                if (!Number.isFinite(val)) return;
                plottedX.push(xv);
                pts.push(`${pts.length === 0 ? 'M' : 'L'} ${scaleX(xv).toFixed(1)} ${sy(val).toFixed(1)}`);
              });
              const pathD = pts.join(' ');
              if (!pathD || plottedX.length === 0) return null;

              return (
                <g key={s.id}>
                  {s.type === 'area' && (
                    <path
                      d={`${pathD} L ${scaleX(plottedX[plottedX.length - 1]).toFixed(1)} ${(zeroY ?? padT + plotH).toFixed(1)} L ${scaleX(plottedX[0]).toFixed(1)} ${(zeroY ?? padT + plotH).toFixed(1)} Z`}
                      fill={s.color}
                      opacity={0.14}
                    />
                  )}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={s.strokeWidth || 2}
                    strokeDasharray={s.type === 'dashed' ? '5 3' : undefined}
                  />
                </g>
              );
            })}

            {/* Drag-to-Zoom Selection Overlay */}
            {dragSelection && Math.abs(dragSelection.currentPx - dragSelection.startPx) > 2 && (
              <rect
                x={Math.min(dragSelection.startPx, dragSelection.currentPx)}
                y={padT}
                width={Math.abs(dragSelection.currentPx - dragSelection.startPx)}
                height={plotH}
                fill="#0ea5e9"
                fillOpacity={0.18}
                stroke="#0284c7"
                strokeWidth="1"
              />
            )}

            {/* A/B Measurement Cursors */}
            {cursorAIdx !== null && xValues[cursorAIdx] !== undefined && (
              <g>
                <line x1={scaleX(xValues[cursorAIdx])} y1={padT} x2={scaleX(xValues[cursorAIdx])} y2={padT + plotH} stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 2" />
                <text x={scaleX(xValues[cursorAIdx]) + 3} y={padT + 11} fontSize="9.5" fontWeight="bold" fill="#f59e0b">A</text>
              </g>
            )}
            {cursorBIdx !== null && xValues[cursorBIdx] !== undefined && (
              <g>
                <line x1={scaleX(xValues[cursorBIdx])} y1={padT} x2={scaleX(xValues[cursorBIdx])} y2={padT + plotH} stroke="#06b6d4" strokeWidth="1.5" strokeDasharray="4 2" />
                <text x={scaleX(xValues[cursorBIdx]) + 3} y={padT + 11} fontSize="9.5" fontWeight="bold" fill="#06b6d4">B</text>
              </g>
            )}

            {/* Axes borders */}
            <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="currentColor" className="text-slate-400 dark:text-slate-600" strokeWidth="1" />
            <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="currentColor" className="text-slate-400 dark:text-slate-600" strokeWidth="1" />

            {/* Axis captions */}
            {yLabel && (
              <text x={padL} y={14} fontSize="10" fontWeight="bold" className="fill-slate-600 dark:fill-slate-300">
                {yLabel}{yUnit ? ` (${yUnit})` : ''}
              </text>
            )}
            {xLabel && (
              <text x={padL + plotW / 2} y={height - 4} textAnchor="middle" fontSize="10" fontWeight="bold" className="fill-slate-600 dark:fill-slate-300">
                {xLabel}{xUnit ? ` (${xUnit})` : ''}
              </text>
            )}

            {/* Hover crosshair */}
            {hoverIdx !== null && xValues[hoverIdx] !== undefined && (
              <g>
                <line
                  x1={scaleX(xValues[hoverIdx])}
                  y1={padT}
                  x2={scaleX(xValues[hoverIdx])}
                  y2={padT + plotH}
                  stroke="#0284c7"
                  strokeWidth="1"
                  strokeDasharray="3 2"
                />
                {activeSeries.map((s) => {
                  const val = s.values[hoverIdx];
                  if (!Number.isFinite(val)) return null;
                  const sy = getScaleY(s);
                  return (
                    <circle
                      key={`dot-${s.id}`}
                      cx={scaleX(xValues[hoverIdx])}
                      cy={sy(val)}
                      r="3.5"
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  );
                })}
              </g>
            )}
          </svg>
        )}

        {/* Floating Tooltip */}
        {hoverIdx !== null && xValues[hoverIdx] !== undefined && (
          <div
            className="pointer-events-none absolute top-2 bg-slate-900/95 text-white px-2.5 py-1.5 rounded-md shadow-lg border border-slate-700 text-[11px] font-mono z-20"
            style={{
              left: scaleX(xValues[hoverIdx]) > width * 0.65 ? undefined : Math.min(width - 170, scaleX(xValues[hoverIdx]) + 10),
              right: scaleX(xValues[hoverIdx]) > width * 0.65 ? Math.max(8, width - scaleX(xValues[hoverIdx]) + 10) : undefined
            }}
          >
            <div className="text-sky-300 font-bold border-b border-slate-700 pb-0.5 mb-1">
              {xLabel || 'x'}: {formatTick(xValues[hoverIdx])}{xUnit ? ` ${xUnit}` : ''}
            </div>
            {activeSeries.map((s) => {
              const val = s.values[hoverIdx];
              if (!Number.isFinite(val)) return null;
              return (
                <div key={`tt-${s.id}`} className="flex items-center justify-between space-x-3">
                  <span className="flex items-center space-x-1.5 text-slate-300">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.label}:</span>
                  </span>
                  <span className="font-bold text-white">
                    {formatTick(val)}{s.unit ? ` ${s.unit}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {/* A/B Cursor Measurement Delta Bar */}
        {(cursorAIdx !== null || cursorBIdx !== null) && (
          <div className="px-2.5 py-1 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
            <div className="flex flex-wrap items-center gap-3 text-slate-700 dark:text-slate-200">
              {cursorAIdx !== null && xValues[cursorAIdx] !== undefined && (
                <span>
                  <strong className="text-amber-600 dark:text-amber-400">A:</strong> {formatTick(xValues[cursorAIdx])}{xUnit ? ` ${xUnit}` : ''}
                </span>
              )}
              {cursorBIdx !== null && xValues[cursorBIdx] !== undefined && (
                <span>
                  <strong className="text-cyan-600 dark:text-cyan-400">B:</strong> {formatTick(xValues[cursorBIdx])}{xUnit ? ` ${xUnit}` : ''}
                </span>
              )}
              {cursorAIdx !== null && cursorBIdx !== null && xValues[cursorAIdx] !== undefined && xValues[cursorBIdx] !== undefined && (
                <>
                  <span className="text-sky-700 dark:text-sky-300 font-bold">
                    ΔX = {formatTick(xValues[cursorBIdx] - xValues[cursorAIdx])}{xUnit ? ` ${xUnit}` : ''}
                  </span>
                  {activeSeries.slice(0, 3).map((s) => {
                    const dy = (s.values[cursorBIdx] ?? 0) - (s.values[cursorAIdx] ?? 0);
                    return (
                      <span key={`dy-${s.id}`} style={{ color: s.color }} className="font-semibold">
                        Δ{s.label} = {formatTick(dy)}{s.unit ? ` ${s.unit}` : ''}
                      </span>
                    );
                  })}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => { setCursorAIdx(null); setCursorBIdx(null); setNextCursor('A'); }}
              className="text-[10px] text-slate-500 hover:text-rose-500 font-sans underline"
            >
              Clear Cursors
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
