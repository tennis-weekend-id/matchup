import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        className="pt-safe flex min-h-screen items-center justify-center bg-slate-50 px-6 dark:bg-slate-950"
      >
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
            Something went wrong
          </h1>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            The app hit an unexpected error. Reloading usually fixes it.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                window.location.hash = '#/';
                this.setState({ error: null });
              }}
              className="min-h-[44px] rounded-xl border border-slate-200 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Go home
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
