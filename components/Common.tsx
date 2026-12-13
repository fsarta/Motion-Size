import React, { useState, useMemo, useEffect } from 'react';
import { Calculator } from 'lucide-react';
import {
  UNIT_DEFINITIONS,
  toDisplay,
  toBase,
  getDefaultUnit,
  getDefaultUnitForSystem,
  getUnitsForType,
  UnitType
} from '../utils/unitConversion';
import { useUnitSystem } from '../utils/unitSystem';

export const InputGroup = ({
  label,
  children,
  className = ''
}: {
  label: string;
  children?: React.ReactNode;
  className?: string;
}) => (
  <div className={`flex items-center gap-2 mb-1.5 ${className}`}>
    <div
      className="w-28 sm:w-36 text-[11px] text-slate-600 dark:text-slate-300 font-medium truncate text-right shrink-0"
      title={label}
    >
      {label}
    </div>
    <div className="flex-1 flex items-center min-w-0">{children}</div>
  </div>
);

export const SectionHeader = ({
  title,
  rightContent
}: {
  title: string;
  rightContent?: React.ReactNode;
}) => (
  <div className="flex justify-between items-center border-b border-slate-200 dark:border-slate-700 mb-2.5 pb-1 mt-3 gap-2">
    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
      {title}
    </div>
    {rightContent}
  </div>
);

export const FormTabs = ({
  tabs,
  activeTab,
  onTabClick
}: {
  tabs: string[];
  activeTab: string;
  onTabClick: (t: string) => void;
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.indexOf(activeTab);
    if (idx === -1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      onTabClick(tabs[(idx + 1) % tabs.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onTabClick(tabs[(idx - 1 + tabs.length) % tabs.length]);
    }
  };

  return (
    <div
      role="tablist"
      onKeyDown={handleKeyDown}
      className="flex border-b border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 px-2 pt-1.5 gap-1 overflow-x-auto shrink-0"
    >
      {tabs.map((tab) => {
        const active = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onTabClick(tab)}
            className={`px-3 py-1.5 text-xs rounded-t-md border-t-2 border-x transition-colors whitespace-nowrap ${
              active
                ? 'bg-white dark:bg-slate-900 font-bold text-sky-700 dark:text-sky-400 border-t-sky-600 border-x-slate-200 dark:border-x-slate-700 -mb-px pb-2'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800'
            }`}
          >
            {tab}
          </button>
        );
      })}
    </div>
  );
};

export const Select = ({
  value,
  options,
  onChange,
  className
}: {
  value?: string | number;
  options: string[];
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  className?: string;
}) => (
  <select
    value={value}
    onChange={onChange}
    className={`w-full text-xs border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 h-7 ${className || ''}`}
  >
    {options.map((o) => (
      <option key={o} value={o}>
        {o}
      </option>
    ))}
  </select>
);

export const UnitInput = ({
  value,
  onChange,
  type,
  readOnly,
  hasCalculator,
  onCalculatorClick,
  unitFilter,
  unitAsTextbox = false
}: {
  value: string | number | undefined;
  onChange: (val: string) => void;
  type: UnitType;
  readOnly?: boolean;
  hasCalculator?: boolean;
  onCalculatorClick?: () => void;
  unitFilter?: string[];
  unitAsTextbox?: boolean;
}) => {
  const { system } = useUnitSystem();

  const availableUnits = useMemo(() => {
    const units = getUnitsForType(type);
    if (unitFilter && unitFilter.length > 0) {
      const filtered = units.filter((u) => unitFilter.includes(u));
      if (filtered.length > 0) return filtered;
    }
    return units;
  }, [type, unitFilter]);

  const resolvePreferredUnit = useMemo(() => {
    const sysDefault = getDefaultUnitForSystem(type, system);
    if (availableUnits.includes(sysDefault)) return sysDefault;
    return availableUnits[0] || getDefaultUnit(type);
  }, [type, system, availableUnits]);

  const [currentUnit, setCurrentUnit] = useState<string>(() => resolvePreferredUnit);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    setCurrentUnit(resolvePreferredUnit);
    setIsEditing(false);
  }, [resolvePreferredUnit]);

  const computedDisplay = useMemo(() => {
    if (typeof value === 'number' && isNaN(value)) return '0';
    if (typeof value === 'string' && isNaN(parseFloat(value))) return '0';
    return toDisplay(value, type, currentUnit);
  }, [value, type, currentUnit]);
  const [localValue, setLocalValue] = useState(computedDisplay);

  useEffect(() => {
    if (!isEditing) {
      setLocalValue(computedDisplay);
    }
  }, [computedDisplay, isEditing]);

  useEffect(() => {
    if (availableUnits.length > 0 && !availableUnits.includes(currentUnit)) {
      setCurrentUnit(availableUnits[0]);
    }
  }, [availableUnits, currentUnit]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setLocalValue(raw);
    // Sync complete numeric values immediately (skip trailing dot/minus while typing) so Ctrl+S stays fresh
    if (raw.trim() !== '' && !raw.endsWith('.') && raw !== '-') {
      const parsed = parseFloat(raw);
      if (!isNaN(parsed)) {
        const baseVal = toBase(raw, type, currentUnit);
        if (!isNaN(parseFloat(baseVal))) {
          onChange(baseVal);
        }
      }
    }
  };

  const submitValue = (val: string) => {
    let baseVal = toBase(val, type, currentUnit);
    if (isNaN(parseFloat(baseVal))) {
      baseVal = '0';
    }
    onChange(baseVal);
  };

  const handleBlur = () => {
    setIsEditing(false);
    submitValue(localValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  const handleFocus = () => {
    if (!readOnly) setIsEditing(true);
  };

  const handleUnitChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newUnit = e.target.value;
    setCurrentUnit(newUnit);
    setIsEditing(false);
  };

  const unitLabel = (u: string) => UNIT_DEFINITIONS[type]?.[u]?.label || u;

  return (
    <div className="flex w-full items-center gap-1">
      <div className="relative flex-1 flex items-center min-w-0">
        <input
          type="text"
          value={localValue}
          onChange={handleInputChange}
          onBlur={handleBlur}
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
          readOnly={readOnly}
          className={`w-full min-w-0 text-right font-mono tabular-nums text-xs border border-slate-300 dark:border-slate-600 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 h-7 ${
            readOnly
              ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-default'
              : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
          }`}
        />
      </div>

      {hasCalculator && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCalculatorClick?.();
          }}
          className="p-1 bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-md flex items-center justify-center w-7 h-7 shrink-0 transition-colors"
          title="Open Calculator"
          aria-label="Open Calculator"
        >
          <Calculator size={13} className="text-sky-600 dark:text-sky-400" />
        </button>
      )}

      {availableUnits.length > 0 &&
        (unitAsTextbox || type === 'ratio' ? (
          <input
            type="text"
            readOnly
            aria-label="Unit"
            value={unitLabel(currentUnit)}
            className="w-16 text-[11px] border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 rounded-md py-0.5 h-7 focus:outline-none text-slate-700 dark:text-slate-300 shrink-0 text-center font-semibold"
          />
        ) : (
          <select
            value={currentUnit}
            onChange={handleUnitChange}
            disabled={availableUnits.length < 2}
            aria-label="Unit"
            className="w-20 text-[11px] border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 rounded-md px-1 py-0.5 h-7 focus:outline-none text-slate-700 dark:text-slate-200 shrink-0"
          >
            {availableUnits.map((u) => (
              <option key={u} value={u}>
                {unitLabel(u)}
              </option>
            ))}
          </select>
        ))}
    </div>
  );
};
