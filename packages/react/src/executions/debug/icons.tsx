// Lucide icons (estilos.md §6) used by the "Depurar" screen: 1.5 stroke, currentColor, decorative.
import type { ReactNode } from 'react';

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

/** Lucide "arrow-left": "Voltar para a execução". */
export function BackIcon() {
  return (
    <Svg>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </Svg>
  );
}

/** Lucide "chevron-left": **Anterior** (14px in a small button). */
export function PreviousIcon() {
  return (
    <Svg size={14}>
      <path d="m15 18-6-6 6-6" />
    </Svg>
  );
}

/** Lucide "chevron-right": **Próximo** (14px in a small button). */
export function NextIcon() {
  return (
    <Svg size={14}>
      <path d="m9 18 6-6-6-6" />
    </Svg>
  );
}

/** Lucide "mouse-pointer-click": no block selected yet. */
export function PickIcon() {
  return (
    <Svg>
      <path d="M14 4.1 12 6" />
      <path d="m5.1 8-2.9-.8" />
      <path d="m6 12-1.9 2" />
      <path d="M7.2 2.2 8 5.1" />
      <path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" />
    </Svg>
  );
}

/** Lucide "chevron-down": a component or a group that is open. */
export function ChevronDownIcon() {
  return (
    <Svg size={14}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

/** Lucide "chevron-right": a component or a group that is closed. */
export function ChevronRightIcon() {
  return (
    <Svg size={14}>
      <path d="m9 18 6-6-6-6" />
    </Svg>
  );
}
