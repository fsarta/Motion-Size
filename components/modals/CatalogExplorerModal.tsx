import React, { useEffect, useState } from 'react';
import {
  Search,
  Cpu,
  Zap,
  Cog,
  SlidersHorizontal,
  CheckCircle2,
  Eye,
  Download,
  Upload,
  Columns
} from 'lucide-react';
import { MotorSpec, DriveSpec, GearboxSpec } from '../../types';
import { exportCustomCatalog, importCustomCatalog } from '../../catalogData';
import { useCatalogs } from '../../utils/catalogLoader';
import { useToast } from '../ui/Toast';
import { useI18n } from '../../i18n/I18nContext';
import { ModalShell } from '../ui/ModalShell';

type CatalogItem = MotorSpec | DriveSpec | GearboxSpec;

interface CatalogExplorerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectMotor?: (motor: MotorSpec) => void;
  onSelectDrive?: (drive: DriveSpec) => void;
  onSelectGearbox?: (gearbox: GearboxSpec) => void;
  onOpenDatasheet?: (type: 'motor' | 'drive' | 'gearbox', item: CatalogItem) => void;
  initialTab?: 'motors' | 'drives' | 'gearboxes';
  activeAxisName?: string;
}

export const CatalogExplorerModal: React.FC<CatalogExplorerModalProps> = ({
  isOpen,
  onClose,
  onSelectMotor,
  onSelectDrive,
  onSelectGearbox,
  onOpenDatasheet,
  initialTab = 'motors',
  activeAxisName = 'Active Axis'
}) => {
  const { t } = useI18n();
  const toast = useToast();
  const { catalogs, refresh } = useCatalogs();
  const motorCatalog = catalogs.motors;
  const driveCatalog = catalogs.drives;
  const gearboxCatalog = catalogs.gearboxes;

  const [activeTab, setActiveTab] = useState<'motors' | 'drives' | 'gearboxes'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [vendorFilter, setVendorFilter] = useState('All');
  const [minTorque, setMinTorque] = useState<number | ''>('');
  const [maxTorque, setMaxTorque] = useState<number | ''>('');
  const [minSpeed, setMinSpeed] = useState<number | ''>('');
  const [ratioFilter, setRatioFilter] = useState('All');

  // Side-by-side comparison state
  const [compareList, setCompareList] = useState<CatalogItem[]>([]);
  const [showCompareView, setShowCompareView] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Vendors per category
  const motorVendors = ['All', ...Array.from(new Set(motorCatalog.map((m) => m.vendor)))];
  const driveVendors = ['All', ...Array.from(new Set(driveCatalog.map((d) => d.vendor)))];
  const gearboxVendors = ['All', ...Array.from(new Set(gearboxCatalog.map((g) => g.vendor)))];
  const uniqueRatios = [
    'All',
    ...Array.from(new Set(gearboxCatalog.map((g) => String(g.ratio)))).sort(
      (a, b) => Number(a) - Number(b)
    )
  ];

  // Filtering
  const filteredMotors = motorCatalog.filter((m) => {
    if (vendorFilter !== 'All' && m.vendor !== vendorFilter) return false;
    if (
      searchQuery &&
      !m.model.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !m.series?.toLowerCase().includes(searchQuery.toLowerCase())
    )
      return false;
    if (minTorque !== '' && m.ratedTorque < Number(minTorque)) return false;
    if (maxTorque !== '' && m.ratedTorque > Number(maxTorque)) return false;
    if (minSpeed !== '' && m.ratedSpeed < Number(minSpeed)) return false;
    return true;
  });

  const filteredDrives = driveCatalog.filter((d) => {
    if (vendorFilter !== 'All' && d.vendor !== vendorFilter) return false;
    if (
      searchQuery &&
      !d.model.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !d.series?.toLowerCase().includes(searchQuery.toLowerCase())
    )
      return false;
    return true;
  });

  const filteredGearboxes = gearboxCatalog.filter((g) => {
    if (vendorFilter !== 'All' && g.vendor !== vendorFilter) return false;
    if (
      searchQuery &&
      !g.model.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !g.series?.toLowerCase().includes(searchQuery.toLowerCase())
    )
      return false;
    if (ratioFilter !== 'All' && String(g.ratio) !== ratioFilter) return false;
    return true;
  });

  const handleExportJson = () => {
    const jsonStr = exportCustomCatalog();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MotionSize_OEM_Catalog_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success('Exported OEM Catalog JSON');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const res = importCustomCatalog(content);
        if (res.success) {
          refresh();
          const msg = `Imported ${res.motorsCount} motors, ${res.drivesCount} drives, ${res.gearboxesCount} gearboxes.`;
          setImportStatus(msg);
          toast.success(msg);
        } else {
          const err = `Import error: ${res.error}`;
          setImportStatus(err);
          toast.error(err);
        }
      }
    };
    reader.readAsText(file);
  };

  const toggleCompare = (item: CatalogItem) => {
    const key = `${item.vendor}-${item.model}`;
    if (compareList.some((c) => `${c.vendor}-${c.model}` === key)) {
      const next = compareList.filter((c) => `${c.vendor}-${c.model}` !== key);
      setCompareList(next);
      if (next.length === 0) setShowCompareView(false);
    } else {
      if (compareList.length >= 3) {
        toast.warning('You can compare up to 3 models side-by-side.');
        return;
      }
      setCompareList([...compareList, item]);
    }
  };

  const currentCount =
    activeTab === 'motors'
      ? filteredMotors.length
      : activeTab === 'drives'
        ? filteredDrives.length
        : filteredGearboxes.length;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={t('catalog.title')}
      subtitle={`Target Axis: ${activeAxisName} • Browse, filter & compare verified components`}
      icon={<SlidersHorizontal size={18} />}
      iconBgClass="bg-sky-600 text-white"
      maxWidthClass="max-w-6xl"
      heightClass="h-[92vh]"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      headerActions={
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center space-x-1 px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded text-xs font-semibold border border-slate-600"
            title="Export Custom OEM Catalog to JSON file"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Export OEM JSON</span>
          </button>

          <label
            className="flex items-center space-x-1 px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-xs font-semibold cursor-pointer border border-sky-500"
            title="Import Custom OEM Catalog from JSON file"
          >
            <Upload size={13} />
            <span className="hidden sm:inline">Import OEM JSON</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>
      }
      footer={
        <div className="flex justify-between items-center w-full text-xs text-slate-600 dark:text-slate-300">
          <div>
            Showing <strong>{currentCount}</strong> certified catalog items.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-semibold text-xs"
          >
            {t('catalog.close')}
          </button>
        </div>
      }
    >
      {/* Import Notification Banner */}
      {importStatus && (
        <div className="bg-sky-50 dark:bg-sky-950/30 border-b border-sky-200 dark:border-sky-800 px-5 py-2 text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2 font-semibold">
            <CheckCircle2 size={16} className="text-sky-600" />
            <span>{importStatus}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportStatus(null)}
            className="text-sky-700 hover:underline text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tab Selector & Search Filters Bar */}
      <div className="bg-slate-100 dark:bg-slate-800/70 border-b border-slate-300 dark:border-slate-700 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap gap-1 bg-slate-200 dark:bg-slate-900 p-0.5 rounded border border-slate-300 dark:border-slate-700">
          <button
            type="button"
            onClick={() => {
              setActiveTab('motors');
              setVendorFilter('All');
              setCompareList([]);
              setShowCompareView(false);
            }}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all ${
              activeTab === 'motors'
                ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Cpu size={14} />
            <span>Servo Motors ({filteredMotors.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('drives');
              setVendorFilter('All');
              setCompareList([]);
              setShowCompareView(false);
            }}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all ${
              activeTab === 'drives'
                ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Zap size={14} />
            <span>Servo Inverters ({filteredDrives.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('gearboxes');
              setVendorFilter('All');
              setCompareList([]);
              setShowCompareView(false);
            }}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs font-bold transition-all ${
              activeTab === 'gearboxes'
                ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
            }`}
          >
            <Cog size={14} />
            <span>Precision Gearboxes ({filteredGearboxes.length})</span>
          </button>
        </div>

        {/* Quick Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center space-x-1.5">
            <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase">
              Vendor:
            </span>
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-xs bg-white dark:bg-slate-900 font-medium"
            >
              {(activeTab === 'motors'
                ? motorVendors
                : activeTab === 'drives'
                  ? driveVendors
                  : gearboxVendors
              ).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {activeTab === 'motors' && (
            <>
              <div className="flex items-center space-x-1">
                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase">
                  Torque (Nm):
                </span>
                <input
                  type="number"
                  placeholder="Min"
                  value={minTorque}
                  onChange={(e) => setMinTorque(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-14 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded px-1.5 py-1 text-xs text-center"
                />
                <span className="text-slate-400">-</span>
                <input
                  type="number"
                  placeholder="Max"
                  value={maxTorque}
                  onChange={(e) => setMaxTorque(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-14 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded px-1.5 py-1 text-xs text-center"
                />
              </div>

              <div className="flex items-center space-x-1">
                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase">
                  Min RPM:
                </span>
                <input
                  type="number"
                  placeholder="0"
                  value={minSpeed}
                  onChange={(e) => setMinSpeed(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-16 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 rounded px-1.5 py-1 text-xs text-center"
                />
              </div>
            </>
          )}

          {activeTab === 'gearboxes' && (
            <div className="flex items-center space-x-1.5">
              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase">
                Ratio:
              </span>
              <select
                value={ratioFilter}
                onChange={(e) => setRatioFilter(e.target.value)}
                className="border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-xs bg-white dark:bg-slate-900 font-medium"
              >
                {uniqueRatios.map((r) => (
                  <option key={r} value={r}>
                    {r === 'All' ? 'All Ratios' : `i = ${r}:1`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
            <input
              type="text"
              placeholder="Search model, series..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1 border border-slate-300 dark:border-slate-600 rounded text-xs w-44 bg-white dark:bg-slate-900 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>
      </div>

      {/* Comparison Drawer */}
      {compareList.length > 0 && (
        <div className="bg-sky-50 dark:bg-sky-950/30 border-b border-sky-200 dark:border-sky-800 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-sky-900 dark:text-sky-200 text-xs">
              Compare ({compareList.length}/3):
            </span>
            {compareList.map((c) => (
              <span
                key={`${c.vendor}-${c.model}`}
                className="inline-flex items-center bg-white dark:bg-slate-800 px-2 py-0.5 rounded border border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200 text-[11px] font-semibold"
              >
                {c.vendor} {c.model}
                <button
                  type="button"
                  onClick={() => toggleCompare(c)}
                  className="ml-1.5 text-slate-400 hover:text-rose-500 font-bold"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setShowCompareView((v) => !v)}
              className="flex items-center space-x-1 px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded text-[11px] font-bold shadow-xs"
            >
              <Columns size={12} />
              <span>{showCompareView ? 'Back to Catalog List' : 'Side-by-Side Matrix'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCompareList([]);
                setShowCompareView(false);
              }}
              className="text-xs text-sky-600 dark:text-sky-400 hover:underline font-semibold"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison View OR Catalog Table */}
      <div className="flex-1 overflow-auto p-4 bg-slate-50 dark:bg-slate-950">
        {showCompareView && compareList.length > 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded shadow-xs overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700">
                <tr>
                  <th className="p-3 border-r w-44 text-[10px] font-bold uppercase text-slate-500">
                    Specification
                  </th>
                  {compareList.map((item) => (
                    <th key={`${item.vendor}-${item.model}`} className="p-3 border-r font-bold text-sky-900 dark:text-sky-300">
                      <div>{item.vendor}</div>
                      <div className="text-sm font-mono">{item.model}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {(activeTab === 'motors'
                  ? [
                      { label: 'Rated Torque (Nm)', val: (x: CatalogItem) => `${(x as MotorSpec).ratedTorque} Nm` },
                      { label: 'Peak Torque (Nm)', val: (x: CatalogItem) => `${(x as MotorSpec).peakTorque} Nm` },
                      { label: 'Rated Speed (RPM)', val: (x: CatalogItem) => `${(x as MotorSpec).ratedSpeed} RPM` },
                      { label: 'Max Speed (RPM)', val: (x: CatalogItem) => `${(x as MotorSpec).peakSpeed} RPM` },
                      { label: 'Rotor Inertia (Jₘ)', val: (x: CatalogItem) => `${(x as MotorSpec).inertia} kg·cm²` },
                      { label: 'Allowable Ratio', val: (x: CatalogItem) => `${(x as MotorSpec).allowableInertiaRatio}:1` },
                      { label: 'Rated Current', val: (x: CatalogItem) => `${(x as MotorSpec).ratedCurrent} Arms` },
                      { label: 'Flange / Shaft', val: (x: CatalogItem) => `${(x as MotorSpec).flangeSize || 100} mm / Ø${(x as MotorSpec).shaftDiameter || 19} mm` },
                      { label: 'Weight', val: (x: CatalogItem) => `${(x as MotorSpec).motorMass || 6.5} kg` },
                      { label: 'Cost Index', val: (x: CatalogItem) => (x as MotorSpec).costIndex.toFixed(2) }
                    ]
                  : activeTab === 'drives'
                    ? [
                        { label: 'Supply Voltage', val: (x: CatalogItem) => `${(x as DriveSpec).supplyVoltage} V AC` },
                        { label: 'Rated Current', val: (x: CatalogItem) => `${(x as DriveSpec).ratedOutputCurrent || ((x as DriveSpec).maxCurrent / 2).toFixed(1)} Arms` },
                        { label: 'Peak Current', val: (x: CatalogItem) => `${(x as DriveSpec).maxCurrent} Arms` },
                        { label: 'Bus Capacitance', val: (x: CatalogItem) => `${(x as DriveSpec).internalBusCapacitance || 220} μF` },
                        { label: 'PWM Frequency', val: (x: CatalogItem) => `${(x as DriveSpec).pwmFrequency} kHz` },
                        { label: 'Weight', val: (x: CatalogItem) => `${(x as DriveSpec).weight || 4.5} kg` }
                      ]
                    : [
                        { label: 'Ratio (i)', val: (x: CatalogItem) => `${(x as GearboxSpec).ratio}:1` },
                        { label: 'Nominal Torque (T2N)', val: (x: CatalogItem) => `${(x as GearboxSpec).nominalTorque || 45} Nm` },
                        { label: 'Max Accel Torque (T2B)', val: (x: CatalogItem) => `${(x as GearboxSpec).maxAccelerationTorque || 72} Nm` },
                        { label: 'Backlash', val: (x: CatalogItem) => `${(x as GearboxSpec).backlash} arcmin` },
                        { label: 'Efficiency', val: (x: CatalogItem) => `${(x as GearboxSpec).efficiency}%` },
                        { label: 'Input Inertia (J₁)', val: (x: CatalogItem) => `${(x as GearboxSpec).inertia} kg·cm²` },
                        { label: 'Output Shaft', val: (x: CatalogItem) => `Ø${(x as GearboxSpec).outputShaftDiameter || 16} mm` },
                        { label: 'Max Radial Load (Fr2)', val: (x: CatalogItem) => `${(x as GearboxSpec).maxRadialForce || 1650} N` }
                      ]
                ).map((row) => (
                  <tr key={row.label} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-2.5 border-r font-semibold text-slate-600 dark:text-slate-300">
                      {row.label}
                    </td>
                    {compareList.map((item) => (
                      <td key={`${item.vendor}-${item.model}-${row.label}`} className="p-2.5 border-r font-mono">
                        {row.val(item)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="p-2.5 border-r font-semibold text-slate-600">Select Component</td>
                  {compareList.map((item) => (
                    <td key={`${item.vendor}-${item.model}-act`} className="p-2.5 border-r">
                      <button
                        type="button"
                        onClick={() => {
                          if (activeTab === 'motors') onSelectMotor?.(item as MotorSpec);
                          else if (activeTab === 'drives') onSelectDrive?.(item as DriveSpec);
                          else onSelectGearbox?.(item as GearboxSpec);
                          onClose();
                        }}
                        className="px-3 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded text-xs font-bold"
                      >
                        Apply {item.model}
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded shadow-xs overflow-hidden">
            {/* MOTORS TABLE */}
            {activeTab === 'motors' && (
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 text-[10px] text-slate-700 dark:text-slate-300 font-bold uppercase sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5 border-r">Vendor</th>
                    <th className="p-2.5 border-r">Series</th>
                    <th className="p-2.5 border-r">Model Part No.</th>
                    <th className="p-2.5 border-r text-center">Rated Torque</th>
                    <th className="p-2.5 border-r text-center">Peak Torque</th>
                    <th className="p-2.5 border-r text-center">Rated Speed</th>
                    <th className="p-2.5 border-r text-center">Max Speed</th>
                    <th className="p-2.5 border-r text-center">Inertia (Jₘ)</th>
                    <th className="p-2.5 border-r text-center">Flange</th>
                    <th className="p-2.5 border-r text-center">Shaft</th>
                    <th className="p-2.5 border-r text-center">Weight</th>
                    <th className="p-2.5 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredMotors.map((m) => {
                    const isCompared = compareList.some((c) => c.vendor === m.vendor && c.model === m.model);
                    return (
                      <tr key={`${m.vendor}-${m.series || ''}-${m.model}`} className="hover:bg-sky-50/50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="p-2.5 border-r font-bold text-slate-700 dark:text-slate-200">{m.vendor}</td>
                        <td className="p-2.5 border-r text-slate-500 font-medium">{m.series || '-'}</td>
                        <td className="p-2.5 border-r font-mono font-bold text-sky-900 dark:text-sky-300">{m.model}</td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {m.ratedTorque} Nm
                        </td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-amber-700 dark:text-amber-400">
                          {m.peakTorque} Nm
                        </td>
                        <td className="p-2.5 border-r text-center font-mono">{m.ratedSpeed} RPM</td>
                        <td className="p-2.5 border-r text-center font-mono">{m.peakSpeed} RPM</td>
                        <td className="p-2.5 border-r text-center font-mono">{m.inertia} kg·cm²</td>
                        <td className="p-2.5 border-r text-center font-mono">{m.flangeSize || 100} mm</td>
                        <td className="p-2.5 border-r text-center font-mono">Ø{m.shaftDiameter || 19} mm</td>
                        <td className="p-2.5 border-r text-center font-mono">{m.motorMass || 6.5} kg</td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDatasheet?.('motor', m)}
                              className="p-1 hover:bg-slate-100 text-slate-600 rounded border border-slate-300"
                              title="View Full Technical Datasheet"
                            >
                              <Eye size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleCompare(m)}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                                isCompared
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {isCompared ? 'Compared' : 'Compare'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectMotor?.(m);
                                onClose();
                              }}
                              className="px-2.5 py-0.5 bg-sky-600 hover:bg-sky-700 text-white rounded text-[10px] font-bold shadow-xs"
                            >
                              Apply
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredMotors.length === 0 && (
                    <tr>
                      <td colSpan={12} className="p-8 text-center text-slate-400 italic">
                        No servo motors match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {/* DRIVES TABLE */}
            {activeTab === 'drives' && (
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 text-[10px] text-slate-700 dark:text-slate-300 font-bold uppercase sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5 border-r">Vendor</th>
                    <th className="p-2.5 border-r">Series</th>
                    <th className="p-2.5 border-r">Model Part No.</th>
                    <th className="p-2.5 border-r">Type</th>
                    <th className="p-2.5 border-r text-center">Supply Voltage</th>
                    <th className="p-2.5 border-r text-center">Continuous Current</th>
                    <th className="p-2.5 border-r text-center">Peak Current</th>
                    <th className="p-2.5 border-r text-center">Bus Capacitance</th>
                    <th className="p-2.5 border-r text-center">PWM Freq</th>
                    <th className="p-2.5 border-r text-center">Dimensions</th>
                    <th className="p-2.5 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredDrives.map((d) => {
                    const isCompared = compareList.some((c) => c.vendor === d.vendor && c.model === d.model);
                    return (
                      <tr key={`${d.vendor}-${d.series || ''}-${d.model}`} className="hover:bg-sky-50/50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="p-2.5 border-r font-bold text-slate-700 dark:text-slate-200">{d.vendor}</td>
                        <td className="p-2.5 border-r text-slate-500 font-medium">{d.series || '-'}</td>
                        <td className="p-2.5 border-r font-mono font-bold text-sky-900 dark:text-sky-300">{d.model}</td>
                        <td className="p-2.5 border-r text-slate-600 dark:text-slate-300">{d.driveType || 'Single Axis'}</td>
                        <td className="p-2.5 border-r text-center font-mono">{d.supplyVoltage} V AC</td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {d.ratedOutputCurrent || (d.maxCurrent / 2).toFixed(1)} Arms
                        </td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-amber-700 dark:text-amber-400">
                          {d.maxCurrent} Arms
                        </td>
                        <td className="p-2.5 border-r text-center font-mono">{d.internalBusCapacitance || 220} μF</td>
                        <td className="p-2.5 border-r text-center font-mono">{d.pwmFrequency} kHz</td>
                        <td className="p-2.5 border-r text-center font-mono text-[11px]">
                          {d.dimensions ? `${d.dimensions.width}×${d.dimensions.height}×${d.dimensions.depth}` : '50×380×270'}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDatasheet?.('drive', d)}
                              className="p-1 hover:bg-slate-100 text-slate-600 rounded border border-slate-300"
                              title="View Full Technical Datasheet"
                            >
                              <Eye size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleCompare(d)}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                isCompared
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300'
                              }`}
                            >
                              {isCompared ? 'Compared' : 'Compare'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectDrive?.(d);
                                onClose();
                              }}
                              className="px-2.5 py-0.5 bg-sky-600 hover:bg-sky-700 text-white rounded text-[10px] font-bold shadow-xs"
                            >
                              Apply
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDrives.length === 0 && (
                    <tr>
                      <td colSpan={11} className="p-8 text-center text-slate-400 italic">
                        No servo inverters match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {/* GEARBOXES TABLE */}
            {activeTab === 'gearboxes' && (
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 text-[10px] text-slate-700 dark:text-slate-300 font-bold uppercase sticky top-0 z-10">
                  <tr>
                    <th className="p-2.5 border-r">Vendor</th>
                    <th className="p-2.5 border-r">Series</th>
                    <th className="p-2.5 border-r">Model Part No.</th>
                    <th className="p-2.5 border-r text-center">Ratio</th>
                    <th className="p-2.5 border-r text-center">Nominal Torque (T2N)</th>
                    <th className="p-2.5 border-r text-center">Max Accel (T2B)</th>
                    <th className="p-2.5 border-r text-center">Backlash</th>
                    <th className="p-2.5 border-r text-center">Efficiency</th>
                    <th className="p-2.5 border-r text-center">Input Inertia (J₁)</th>
                    <th className="p-2.5 border-r text-center">Output Shaft</th>
                    <th className="p-2.5 border-r text-center">Max Radial (Fr2)</th>
                    <th className="p-2.5 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredGearboxes.map((g) => {
                    const isCompared = compareList.some((c) => c.vendor === g.vendor && c.model === g.model);
                    return (
                      <tr key={`${g.vendor}-${g.series || ''}-${g.model}`} className="hover:bg-sky-50/50 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="p-2.5 border-r font-bold text-slate-700 dark:text-slate-200">{g.vendor}</td>
                        <td className="p-2.5 border-r text-slate-500 font-medium">{g.series || '-'}</td>
                        <td className="p-2.5 border-r font-mono font-bold text-sky-900 dark:text-sky-300">{g.model}</td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-sky-800 dark:text-sky-300">{g.ratio}:1</td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {g.nominalTorque || 45} Nm
                        </td>
                        <td className="p-2.5 border-r text-center font-mono font-bold text-amber-700 dark:text-amber-400">
                          {g.maxAccelerationTorque || 72} Nm
                        </td>
                        <td className="p-2.5 border-r text-center font-mono font-bold">{g.backlash} arcmin</td>
                        <td className="p-2.5 border-r text-center font-mono">{g.efficiency}%</td>
                        <td className="p-2.5 border-r text-center font-mono">{g.inertia} kg·cm²</td>
                        <td className="p-2.5 border-r text-center font-mono">Ø{g.outputShaftDiameter || 16} mm</td>
                        <td className="p-2.5 border-r text-center font-mono">{g.maxRadialForce || 1650} N</td>
                        <td className="p-2.5 text-center">
                          <div className="flex items-center justify-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDatasheet?.('gearbox', g)}
                              className="p-1 hover:bg-slate-100 text-slate-600 rounded border border-slate-300"
                              title="View Full Technical Datasheet"
                            >
                              <Eye size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleCompare(g)}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                isCompared
                                  ? 'bg-sky-600 text-white border-sky-600'
                                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300'
                              }`}
                            >
                              {isCompared ? 'Compared' : 'Compare'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectGearbox?.(g);
                                onClose();
                              }}
                              className="px-2.5 py-0.5 bg-sky-600 hover:bg-sky-700 text-white rounded text-[10px] font-bold shadow-xs"
                            >
                              Apply
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredGearboxes.length === 0 && (
                    <tr>
                      <td colSpan={12} className="p-8 text-center text-slate-400 italic">
                        No precision gearboxes match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
