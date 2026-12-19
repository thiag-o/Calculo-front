import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * From this canvas width up, the toolbar shows the names of its tools. The toolbar with names is about 740px wide, and the
 * space of the library's "React Flow" mark (the CSS variable `--fc-canvas-mark-room`, 96px) stays free on both sides, so it
 * stays centered; below it, only the category squares remain, with the name in the tooltip (estilos.md §15, D277).
 */
export const FULL_TOOLBAR_FROM = 960;

/**
 * The width of the canvas area itself, which is what the toolbar competes for: the editor panels (Camadas and Propriedades)
 * are always open beside it, so the window (or the module root) is always wider than the space the toolbar has. Width 0 (no
 * layout yet) is reported as 0.
 */
export function useCanvasWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    setWidth(element.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) setWidth(last.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

/** The toolbar goes compact when the canvas is known and narrower than {@link FULL_TOOLBAR_FROM}. */
export function isToolbarCompact(canvasWidth: number): boolean {
  return canvasWidth > 0 && canvasWidth < FULL_TOOLBAR_FROM;
}
