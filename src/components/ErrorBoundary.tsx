import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log summary internally without exposing stack traces in the UI
    console.error('Veronica UI error boundary caught:', error.name, info.componentStack ? '(component error)' : '');
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#060D1F] px-4 py-12 text-[#F1F5F9]">
          <div
            role="alert"
            className="w-full max-w-md rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-6 text-center shadow-2xl"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-[#F59E0B]/40 bg-[#78350F]/35">
              <AlertTriangle className="h-6 w-6 text-[#FCD34D]" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-[#F1F5F9]">
              Something went wrong
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
              Veronica hit an unexpected display error. Your session stays strictly in memory, so reloading will restore a clean workspace.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reload Veronica
            </button>
            <p className="mt-4 text-[11px] text-[#94A3B8]">
              Veronica · Team Six Spartans
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
