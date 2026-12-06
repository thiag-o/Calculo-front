// Icons of the bell, with Lucide (ISC) strokes, estilos.md §6: 16px, currentColor, 1.5 stroke.
import type { ReactNode } from 'react';

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      className="fc-icon"
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** Lucide "bell". */
export function BellIcon() {
  return (
    <Svg>
      <path d="M10.268 21a2 2 0 0 0 3.464 0" />
      <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
    </Svg>
  );
}

/** Lucide "play": the alerts of an execution (decision, abort, errors, a delivery that stalled). */
export function ExecutionIcon() {
  return (
    <Svg>
      <polygon points="6 3 20 12 6 21 6 3" />
    </Svg>
  );
}

/** Lucide "calendar": the alerts of a schedule. */
export function ScheduleIcon() {
  return (
    <Svg>
      <path d="M8 2v4" />
      <path d="M16 2v4" />
      <rect width="18" height="18" x="3" y="4" rx="2" />
      <path d="M3 10h18" />
    </Svg>
  );
}

/** Lucide "git-pull-request": the alerts of a version (sent for review, returned). */
export function VersionIcon() {
  return (
    <Svg>
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M13 6h3a2 2 0 0 1 2 2v7" />
      <line x1="6" x2="6" y1="9" y2="21" />
    </Svg>
  );
}
