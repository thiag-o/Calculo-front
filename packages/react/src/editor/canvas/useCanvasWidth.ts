import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * From this canvas width up, the toolbar shows the names of its tools (D293: a 1440px window leaves the canvas 840px). The
 * toolbar with names is about 740px wide: when it does not fit centered without touching the library's "React Flow" mark,
 * it hugs the left (see {@link chooseToolbarPlacement}). Below it, only the category squares remain, with the name in the
 * tooltip (estilos.md §15, D277).
 */
export const FULL_TOOLBAR_FROM = 840;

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

/** The air kept between the toolbar and the mark (px). */
export const TOOLBAR_MARK_GAP = 8;
/** The margin of the panels of the canvas (px, --fc-space-12): where the toolbar hugs the left. */
const PANEL_MARGIN = 12;

/**
 * Where the toolbar sits: **center** (bottom center of the canvas), **start** (hugging the left margin, when the centered one
 * would touch the mark) or **lifted** (above the mark, when not even beside it the toolbar fits). All the widths are the
 * canvas's (D293). Without a measure of the mark (`markLeft` null, no mark) the toolbar stays centered.
 */
export type ToolbarPlacement = 'center' | 'start' | 'lifted';

export function chooseToolbarPlacement({ canvasWidth, toolbarWidth, markLeft }: { canvasWidth: number; toolbarWidth: number; markLeft: number | null }): ToolbarPlacement {
  if (canvasWidth <= 0 || toolbarWidth <= 0 || markLeft === null) return 'center';
  const centeredRight = (canvasWidth + toolbarWidth) / 2;
  if (centeredRight + TOOLBAR_MARK_GAP <= markLeft) return 'center';
  if (PANEL_MARGIN + toolbarWidth + TOOLBAR_MARK_GAP <= markLeft) return 'start';
  return 'lifted';
}

/**
 * The placement of the toolbar in the canvas `frame`, re-measured when the canvas or the toolbar changes size. The toolbar's
 * natural width is read with its wrapping off (it only wraps when it is wider than the canvas itself), so the answer does not
 * depend on the placement it is already in.
 */
export function useToolbarPlacement(frame: RefObject<HTMLElement | null>, compact: boolean): ToolbarPlacement {
  const [placement, setPlacement] = useState<ToolbarPlacement>('center');

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const measure = () => {
      const toolbar = element.querySelector<HTMLElement>('.fc-canvas-toolbar');
      if (!toolbar) return;
      const { flexWrap, maxWidth } = toolbar.style;
      toolbar.style.flexWrap = 'nowrap';
      toolbar.style.maxWidth = 'none';
      const toolbarWidth = toolbar.getBoundingClientRect().width;
      toolbar.style.flexWrap = flexWrap;
      toolbar.style.maxWidth = maxWidth;
      const frameBox = element.getBoundingClientRect();
      const mark = element.querySelector('.react-flow__attribution')?.getBoundingClientRect();
      setPlacement(
        chooseToolbarPlacement({ canvasWidth: frameBox.width, toolbarWidth, markLeft: mark && mark.width > 0 ? mark.left - frameBox.left : null }),
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame, compact]);

  return placement;
}
