import { Component, type ReactNode } from 'react';

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** What shows in place of the children after an error. `retry` draws the children again. */
  fallback: (retry: (origin?: Element | null) => void) => ReactNode;
  /** When it changes while in error, the children are drawn again (leaving the screen leaves the error). */
  resetKey?: string;
}

interface ErrorBoundaryState {
  failed: boolean;
  resetKey: string | undefined;
}

/** The region the message sits in (the screen area): what takes the focus when the screen comes back. */
const REGION = 'main, [role="tabpanel"], section[aria-label]';
/** The root of the module (`FluxoRoot`): the search for the region stops here, so the host app page is never touched. */
const MODULE_ROOT = 'fc-root';

/**
 * The region of the module that holds `origin` (the button that was clicked, not the focused element: in Safari and Firefox on the Mac
 * a click does not focus a button). Only inside the module root; `null` when there is none (the outer boundary, whose message is the
 * root's whole content), and then the focus is not moved.
 */
function moduleRegion(origin: Element | null | undefined): HTMLElement | null {
  for (let node = origin ?? null; node && !node.classList.contains(MODULE_ROOT); node = node.parentElement) {
    if (node.matches(REGION)) return node as HTMLElement;
  }
  return null;
}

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
    // The `tabindex` the code adds leaves when the focus does; one the region already had stays as it was.
    if (!region.hasAttribute('tabindex')) {
      region.tabIndex = -1;
      region.addEventListener('blur', () => region.removeAttribute('tabindex'), { once: true });
    }
    region.focus({ preventScroll: true });
  }

  private retry = (origin?: Element | null) => {
    this.regionToFocus = moduleRegion(origin);
    this.setState({ failed: false });
  };

  override render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
  }
}
