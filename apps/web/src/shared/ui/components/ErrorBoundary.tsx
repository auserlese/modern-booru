import { Component, type ReactNode } from "react";

import { ErrorState } from "./ErrorState";

type Props = {
  children: ReactNode;
  sourceName: string;
  /** A new key (another Post) clears a caught error, so one bad Post never poisons the next. */
  resetKey?: string;
  className?: string;
  /** What to show instead of the default ErrorState; `reset` tries the subtree again. */
  fallback?: (error: unknown, reset: () => void) => ReactNode;
};

type State = { error: unknown; failed: boolean };

/**
 * Catches a render error in its subtree and shows an ErrorState with a retry in its place, so the rest of the
 * page keeps working. Wrap each independent region on its own.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, failed: false };

  static getDerivedStateFromError(error: unknown): State {
    return { error, failed: true };
  }

  override componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.reset();
    }
  }

  reset = () => {
    this.setState({ error: null, failed: false });
  };

  override render() {
    if (!this.state.failed) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback(this.state.error, this.reset);
    }

    return (
      <ErrorState
        error={this.state.error}
        sourceName={this.props.sourceName}
        onRetry={this.reset}
        className={this.props.className ?? "py-6"}
      />
    );
  }
}
