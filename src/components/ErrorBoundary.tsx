import { Component, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** Catches render errors anywhere in the app and offers a recovery path
 *  instead of a blank screen. Draft form/history live in localStorage +
 *  IndexedDB, so a reload loses nothing important. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('ATIS render error:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-dvh bg-slate-50 text-slate-900 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-sm p-6 text-center space-y-3">
          <h1 className="text-base font-semibold font-mono">Something went wrong</h1>
          <p className="text-sm text-slate-600">
            The console hit an unexpected error. Your draft form and history are saved
            locally and will still be here after a reload.
          </p>
          <p className="text-xs font-mono text-rose-700 break-words">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
          >
            Reload ATIS
          </button>
        </div>
      </div>
    );
  }
}
