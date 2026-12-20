import { Component, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** What shows in place of the children after an error. `retry` draws the children again. */
  fallback: (retry: () => void) => ReactNode;
  /** When it changes while in error, the children are drawn again (leaving the screen leaves the error). */
  resetKey?: string;
}

interface ErrorBoundaryState {
  failed: boolean;
  resetKey: string | undefined;
}

/** The region the message sits in (the screen area): what takes the focus when the screen comes back. */
const REGION = 'main, [role="tabpanel"], section[aria-label]';

/**
 * React error boundary: an error while drawing the children shows the `fallback` instead of unmounting everything. It does not log
 * and does not keep the error: React itself reports a caught error to `console.error` (once), and nothing of it reaches the screen.
 * When **Tentar de novo** brings the children back, the button is gone: the focus goes to the region of the screen, not to the `body`.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false, resetKey: this.props.resetKey };

  private regionToFocus: HTMLElement | null = null;

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: ErrorBoundaryProps, state: ErrorBoundaryState): Partial<ErrorBoundaryState> | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  override componentDidUpdate() {
    const region = this.regionToFocus;
    this.regionToFocus = null;
    // Still failing: the message takes the focus itself.
    if (!region || this.state.failed || !region.isConnected) return;
    if (!region.hasAttribute('tabindex')) region.tabIndex = -1;
    region.focus({ preventScroll: true });
  }

  private retry = () => {
    const active = document.activeElement;
    this.regionToFocus = active instanceof Element ? active.closest<HTMLElement>(REGION) : null;
    this.setState({ failed: false });
  };

  override render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
  }
}
