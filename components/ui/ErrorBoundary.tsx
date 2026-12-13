import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/** Isolates runtime rendering errors in workspace panels or lazy modals. */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering failure'
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.scope || 'app'}]`, error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center p-6 m-4 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100 text-xs space-y-3"
      >
        <div className="flex items-center space-x-2 font-bold text-sm">
          <AlertTriangle size={18} className="text-rose-600 dark:text-rose-400" />
          <span>Recoverable View Error ({this.props.scope || 'Workspace'})</span>
        </div>
        <p className="text-center text-rose-700 dark:text-rose-300 max-w-md font-mono text-[11px]">
          {this.state.errorMessage}
        </p>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={this.handleReset}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs"
          >
            <RotateCcw size={13} />
            <span>Retry View</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-800 text-rose-800 dark:text-rose-200 font-semibold hover:bg-rose-100 dark:hover:bg-slate-700"
          >
            Reload Workspace
          </button>
        </div>
      </div>
    );
  }
}
