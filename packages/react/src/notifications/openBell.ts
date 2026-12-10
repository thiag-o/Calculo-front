import { useCallback, useEffect, useRef } from 'react';
import { useFluxoPortal } from '../design-system';

/**
 * The event that asks the bell of this module to open (the **Ver todos** of "Precisa de você", E11-25). It goes to the portal
 * container of the module root, never to the document: two modules on the same page each open only their own bell (ADR 0002).
 */
const OPEN_EVENT = 'fc-notifications-open';

/**
 * Opens the bell of the module the caller is in. Without the module root yet, or without a bell (no `executions.view`, a
 * standalone screen), nothing happens: whoever offers the action only offers it where the bell exists.
 */
export function useOpenNotificationBell(): () => void {
  const portal = useFluxoPortal();
  return useCallback(() => {
    portal?.dispatchEvent(new Event(OPEN_EVENT));
  }, [portal]);
}

/** The bell side: calls `open` when someone in the same module asks for it. */
export function useOpenRequests(open: () => void) {
  const portal = useFluxoPortal();
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    if (!portal) return undefined;
    const listener = () => latest.current();
    portal.addEventListener(OPEN_EVENT, listener);
    return () => portal.removeEventListener(OPEN_EVENT, listener);
  }, [portal]);
}
