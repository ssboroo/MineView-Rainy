import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  title: string;
  retryLabel: string;
  onReset?: () => void;
};

type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Recovery UI is enough; avoid console.error so production sessions stay clean.
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid h-full min-h-40 place-items-center p-4 text-center text-sm text-[var(--text)]">
        <div className="max-w-sm rounded-xl border border-[var(--line)] bg-[var(--card)] p-4 shadow-lg">
          <div className="font-medium">{this.props.title}</div>
          <p className="mt-2 text-xs text-[var(--muted)]">{this.state.error.message}</p>
          <button
            className="mt-3 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-medium text-slate-950"
            onClick={() => {
              this.setState({ error: null });
              this.props.onReset?.();
            }}
          >
            {this.props.retryLabel}
          </button>
        </div>
      </div>
    );
  }
}
