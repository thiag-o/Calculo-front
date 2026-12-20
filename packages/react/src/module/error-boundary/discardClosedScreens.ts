import type { QueryClient } from '@tanstack/react-query';

/**
 * Forgets the server answers kept for screens that are no longer on screen, so the screen that failed (and whatever it read) fetches
 * everything again instead of drawing the same bad answer from the cache. What stays:
 * - what a screen still open is reading: a query with an observer. That is the session (the module reads it for as long as it is on
 *   screen, and the chosen tenant comes with it, so it is not asked again) and, for one, the bell;
 * - the memories that must outlive a screen (`gcTime: Infinity`, such as the outcome of an upload that ended while its screen was closed).
 * Same rule `replaceSessionInCache` uses to drop "the queries nobody shows" (ADR 0015), minus the memories. Queries have no
 * tenant in the key (ADR 0015, 0038), and the tenant does not change here, so nothing of another tenant is involved.
 */
export function discardClosedScreens(queryClient: QueryClient): void {
  const cache = queryClient.getQueryCache();
  for (const query of cache.getAll()) {
    if (query.getObserversCount() > 0) continue;
    if (query.options.gcTime === Infinity) continue;
    cache.remove(query);
  }
}
