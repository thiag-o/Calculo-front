import { useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react';

/**
 * Keeps the focus on the screen when the control that had it goes away with a new render (a button after its action, a box
 * of an item that stopped being `ready`, the whole section): without this it falls to `body`. It goes to `target`; after
 * "Carregar mais" on the last page, to the first new item of the list. Spread `onFocus` and `onBlur` on the region watched.
 */
export function useKeptFocus(
  target: () => HTMLElement | null,
  moreButton: RefObject<HTMLButtonElement | null>,
  list: () => HTMLElement | null,
) {
  const last = useRef<HTMLElement | null>(null);
  const more = useRef<{ button: HTMLElement | null; count: number } | null>(null);

  useLayoutEffect(() => {
    const lost = last.current;
    if (!lost || lost.isConnected || lost.ownerDocument.activeElement !== lost.ownerDocument.body) return;
    last.current = null;
    const added = more.current && more.current.button === lost ? list()?.children[more.current.count] : undefined;
    more.current = null;
    if (added instanceof HTMLElement) added.focus();
    else target()?.focus();
  });

  return {
    onFocus(event: FocusEvent) {
      last.current = event.target as HTMLElement;
    },
    onBlur(event: FocusEvent) {
      const left = event.target as HTMLElement;
      // Still in the document a moment later: the person moved on. Gone: the render took it (some browsers blur then).
      queueMicrotask(() => {
        if (left.isConnected && last.current === left && left.ownerDocument.activeElement !== left) last.current = null;
      });
    },
    /** "Carregar mais" was pressed with `count` items on screen. */
    expectMore(count: number) {
      more.current = { button: moreButton.current, count };
    },
  };
}
