import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * Whether the module is narrower than `below` px. Measures the module root (`.fc-root`), never the window: inside a host app,
 * the host app decides the width (ADR 0002 and 0018). Width 0 (no layout yet) counts as wide. Each screen passes its own
 * cut (estilos.md §15): the hook has no default, so no screen takes the number of another one by accident.
 */
export function useNarrowModule(ref: RefObject<HTMLElement | null>, below: number): boolean {
  const [narrow, setNarrow] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current?.closest<HTMLElement>('.fc-root') ?? ref.current;
    if (!element) return undefined;
    const measure = (width: number) => setNarrow(width > 0 && width < below);
    measure(element.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) measure(last.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, below]);

  return narrow;
}
