import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'warning' | 'error' | 'info';

interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
}

interface ToastContextValue {
  addToast: (message: string, variant?: ToastVariant) => void;
  success: (message: string) => void;
  warning: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const noop = () => undefined;

const ToastContext = createContext<ToastContextValue>({
  addToast: noop,
  success: noop,
  warning: noop,
  error: noop,
  info: noop
});

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((message: string, variant: ToastVariant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, variant, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      addToast,
      success: (m) => addToast(m, 'success'),
      warning: (m) => addToast(m, 'warning'),
      error: (m) => addToast(m, 'error'),
      info: (m) => addToast(m, 'info')
    }),
    [addToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-8 right-4 z-[100] flex flex-col space-y-2 max-w-sm w-full pointer-events-none print:hidden"
        >
          {toasts.map((t) => {
            const styles =
              t.variant === 'success'
                ? 'bg-emerald-950 border-emerald-700 text-emerald-50'
                : t.variant === 'warning'
                  ? 'bg-amber-950 border-amber-700 text-amber-50'
                  : t.variant === 'error'
                    ? 'bg-red-950 border-red-700 text-red-50'
                    : 'bg-slate-900 border-slate-700 text-slate-50';
            const icon =
              t.variant === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : t.variant === 'warning' ? (
                <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              ) : t.variant === 'error' ? (
                <XCircle size={16} className="text-red-400 shrink-0" />
              ) : (
                <Info size={16} className="text-sky-400 shrink-0" />
              );

            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start space-x-2.5 px-3.5 py-2.5 rounded-lg border shadow-xl text-xs ${styles}`}
              >
                <div className="mt-0.5">{icon}</div>
                <div className="flex-1 leading-relaxed">{t.message}</div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => removeToast(t.id)}
                  className="text-slate-400 hover:text-white p-0.5 rounded"
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextValue => useContext(ToastContext);
