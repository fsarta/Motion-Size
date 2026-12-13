import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

// Stack of active close handlers so Escape always closes only the topmost modal
const openModalStack: Array<() => void> = [];

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  iconBgClass?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  heightClass?: string;
  bodyClassName?: string;
  printable?: boolean;
  children: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  iconBgClass = 'bg-blue-600 text-white',
  headerActions,
  footer,
  maxWidthClass = 'max-w-4xl',
  heightClass = 'max-h-[92vh]',
  bodyClassName = 'p-5 overflow-y-auto flex-1 space-y-4',
  printable = false,
  children
}) => {
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const handler = () => closeRef.current();
    openModalStack.push(handler);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const top = openModalStack[openModalStack.length - 1];
        if (top === handler) {
          e.preventDefault();
          e.stopPropagation();
          handler();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      const idx = openModalStack.lastIndexOf(handler);
      if (idx !== -1) openModalStack.splice(idx, 1);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4 ${
        printable ? 'print:static print:inset-auto print:block print:bg-white print:p-0 print:backdrop-blur-none' : 'print:hidden'
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${maxWidthClass} max-w-[96vw] ${heightClass} bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-lg shadow-2xl border border-slate-300 dark:border-slate-700 flex flex-col overflow-hidden font-sans text-xs select-text ${
          printable ? 'printable-report print:max-w-none print:max-h-none print:h-auto print:border-none print:shadow-none print:overflow-visible print:rounded-none' : ''
        }`}
      >
        {/* Unified Industrial Slate Header */}
        <div
          className={`bg-slate-900 text-white px-4 py-3 flex justify-between items-center border-b border-slate-700 shrink-0 select-none ${
            printable ? 'print:hidden' : ''
          }`}
        >
          <div className="flex items-center space-x-3 min-w-0">
            {icon && (
              <div className={`p-1.5 rounded-md shadow-sm shrink-0 ${iconBgClass}`}>
                {icon}
              </div>
            )}
            <div className="min-w-0">
              <h2 id={titleId} className="text-sm font-bold tracking-tight truncate">
                {title}
              </h2>
              {subtitle && (
                <div className="text-[11px] text-slate-300 truncate">{subtitle}</div>
              )}
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0 ml-3">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              title="Close (Esc)"
              className="p-1.5 hover:bg-slate-700/80 rounded-md text-slate-300 hover:text-white transition-colors"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className={`${bodyClassName} ${printable ? 'print:p-0 print:overflow-visible' : ''}`}>
          {children}
        </div>

        {/* Standardized Footer */}
        {footer && (
          <div
            className={`bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 ${
              printable ? 'print:hidden' : ''
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
