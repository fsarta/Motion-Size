import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MotorSpec, DriveSpec, GearboxSpec } from '../types';

/* catalogData.ts is ~8.400 lines of vendor data. It is loaded via dynamic
 * import so it stays out of the application's initial bundle and is shared
 * as a single chunk by every consumer (forms + lazy modals). */

export type CatalogApi = typeof import('../catalogData');

let cachedApi: CatalogApi | null = null;
let pending: Promise<CatalogApi> | null = null;

export function loadCatalogApi(): Promise<CatalogApi> {
  if (cachedApi) return Promise.resolve(cachedApi);
  if (!pending) {
    pending = import('../catalogData')
      .then((m) => {
        cachedApi = m;
        return m;
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

export interface Catalogs {
  motors: MotorSpec[];
  drives: DriveSpec[];
  gearboxes: GearboxSpec[];
}

const EMPTY_CATALOGS: Catalogs = { motors: [], drives: [], gearboxes: [] };

/**
 * Loads the vendor catalogs asynchronously.
 * `refresh` re-reads the catalogs (e.g. after saving a custom component),
 * so local additions appear without a page reload.
 */
export function useCatalogs(): {
  catalogs: Catalogs;
  api: CatalogApi | null;
  refresh: () => void;
  loading: boolean;
  error: string | null;
} {
  const [catalogs, setCatalogs] = useState<Catalogs>(EMPTY_CATALOGS);
  const [api, setApi] = useState<CatalogApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadCatalogApi()
      .then((m) => {
        if (!alive) return;
        setApi(m);
        setCatalogs({
          motors: m.getFullMotorCatalog(),
          drives: m.getFullDriveCatalog(),
          gearboxes: m.getFullGearboxCatalog()
        });
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : 'Failed to load catalog module');
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const refresh = useCallback(() => {
    if (!cachedApi) return;
    setCatalogs({
      motors: cachedApi.getFullMotorCatalog(),
      drives: cachedApi.getFullDriveCatalog(),
      gearboxes: cachedApi.getFullGearboxCatalog()
    });
  }, []);

  return useMemo(
    () => ({ catalogs, api, refresh, loading, error }),
    [catalogs, api, refresh, loading, error]
  );
}
