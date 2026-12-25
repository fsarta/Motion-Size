import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Language, translate } from './translations';

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  /** Translate a dictionary key in the active language. */
  t: (key: string) => string;
  /** Format a number consistently using the active locale. */
  fmt: (value: number, decimals?: number) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => undefined,
  t: (key) => translate('en', key),
  fmt: (value, decimals) => (decimals !== undefined ? value.toFixed(decimals) : String(value))
});

const LANG_STORAGE_KEY = 'motion-size-lang';

const readStoredLang = (): Language => {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    return stored === 'it' || stored === 'en' ? stored : 'en';
  } catch {
    return 'en';
  }
};

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => readStoredLang());

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      /* storage unavailable */
    }
  }, [lang]);

  const fmt = useCallback(
    (value: number, decimals?: number) => {
      if (!Number.isFinite(value)) return '—';
      const locale = lang === 'it' ? 'it-IT' : 'en-US';
      return new Intl.NumberFormat(locale, {
        minimumFractionDigits: decimals ?? 0,
        maximumFractionDigits: decimals ?? 2
      }).format(value);
    },
    [lang]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang: setLangState,
      t: (key: string) => translate(lang, key),
      fmt
    }),
    [lang, fmt]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export const useI18n = (): I18nContextValue => useContext(I18nContext);
