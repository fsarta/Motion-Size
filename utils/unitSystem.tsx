import React, { createContext, useContext, useState } from 'react';
import type { UnitSystem } from './unitConversion';

interface UnitSystemContextValue {
  system: UnitSystem;
  setSystem: (s: UnitSystem) => void;
  toggleSystem: () => void;
}

const STORAGE_KEY = 'motion-size-unit-system';

const UnitSystemContext = createContext<UnitSystemContextValue>({
  system: 'metric',
  setSystem: () => {},
  toggleSystem: () => {},
});

export const UnitSystemProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [system, setSystemState] = useState<UnitSystem>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      return saved === 'imperial' ? 'imperial' : 'metric';
    } catch {
      return 'metric';
    }
  });

  const setSystem = (next: UnitSystem) => {
    setSystemState(next);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  };

  const toggleSystem = () => setSystem(system === 'metric' ? 'imperial' : 'metric');

  return (
    <UnitSystemContext.Provider value={{ system, setSystem, toggleSystem }}>
      {children}
    </UnitSystemContext.Provider>
  );
};

export const useUnitSystem = (): UnitSystemContextValue => useContext(UnitSystemContext);
