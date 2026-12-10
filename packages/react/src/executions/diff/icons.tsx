// Lucide icons (estilos.md §6) used by the diff against the deliveries: 1.5 stroke, currentColor, decorative.
import type { ReactNode } from 'react';
import type { DiffClass } from './queries';

function Svg({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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

/** Lucide "arrow-right-left": the key changes. */
function ChangedIcon() {
  return (
    <Svg size={12}>
      <path d="m16 3 4 4-4 4" />
      <path d="M20 7H4" />
      <path d="m8 21-4-4 4-4" />
      <path d="M4 17h16" />
    </Svg>
  );
}

/** Lucide "equal": the key stays as delivered. */
function EqualIcon() {
  return (
    <Svg size={12}>
      <line x1="5" x2="19" y1="9" y2="9" />
      <line x1="5" x2="19" y1="15" y2="15" />
    </Svg>
  );
}

/** Lucide "plus": the key had no delivery in the period. */
function NewIcon() {
  return (
    <Svg size={12}>
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </Svg>
  );
}

/** Lucide "circle-x": the key failed now. */
function FailedIcon() {
  return (
    <Svg size={12}>
      <circle cx="12" cy="12" r="10" />
      <path d="m15 9-6 6" />
      <path d="m9 9 6 6" />
    </Svg>
  );
}

/** Lucide "circle-minus": the key is not in the new result. */
function NotInResultIcon() {
  return (
    <Svg size={12}>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12h8" />
    </Svg>
  );
}

/** The icon of each class, beside the word in the badge. */
export const CLASS_ICONS: Readonly<Record<DiffClass, () => ReactNode>> = {
  changed: ChangedIcon,
  equal: EqualIcon,
  new: NewIcon,
  failed: FailedIcon,
  not_in_result: NotInResultIcon,
};

/** Lucide "file-check": nothing differs from what was delivered. */
export function FileCheckIcon() {
  return (
    <Svg>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="m9 15 2 2 4-4" />
    </Svg>
  );
}

/** Lucide "filter-x": nothing in the chosen class. */
export function EmptyFilterIcon() {
  return (
    <Svg>
      <path d="M13.013 3H2l8 9.46V19l4 2v-8.54l.9-1.055" />
      <path d="m22 3-5 5" />
      <path d="m17 3 5 5" />
    </Svg>
  );
}
