import type { QueryClient } from '@tanstack/react-query';

/**
 * Forgets the server answers kept for screens that are no longer on screen, so the screen that failed (and whatever it read) fetches
 * everything again instead of drawing the same bad answer from the cache. What stays:
 * - what a screen still open is reading: a query with an observer. That is the session (the module reads it for as long as it is on
 *   screen, and the chosen tenant comes with it, so it is not asked again) and, for one, the bell;
 * - a read in progress (see below);
 * - the memories that must outlive a screen (`gcTime: Infinity`, such as the outcome of an upload that ended while its screen was closed).
 * Same rule `replaceSessionInCache` uses to drop "the queries nobody shows" (ADR 0015), minus the memories. Queries have no
 * tenant in the key (ADR 0015, 0038), and the tenant does not change here, so nothing of another tenant is involved.
 */
export function discardClosedScreens(queryClient: QueryClient): void {
  const cache = queryClient.getQueryCache();
  for (const query of cache.getAll()) {
    if (query.getObserversCount() > 0) continue;
    if (query.options.gcTime === Infinity) continue;
    if (query.state.fetchStatus === 'fetching') {
      // A read in progress with no screen on it (a `fetchQuery`, such as the editor's **Recarregar rascunho**) stays: removing the query
      // would cancel it, and whoever waits for it would get a `CancelledError`. What it already held from before is dropped, so the screen
      // that comes back does not draw the old answer (the bad one): it waits for the read, which writes the new one when it ends.
      if (query.state.data !== undefined) query.setState({ data: undefined, status: 'pending', dataUpdatedAt: 0, isInvalidated: false });
      continue;
    }
    cache.remove(query);
  }
}

/**
 * Reads again what is still in use around the screen that failed (the screen outside it, the session, the bell), without
 * dropping what is already there: nothing blinks, and the screen that comes back gets the new answer, not the bad one it had
 * in common with them. It resolves when the reads end, failed or not. A read already on the way is joined, not restarted.
 */
export function refreshOpenScreens(queryClient: QueryClient): Promise<void> {
  return queryClient.refetchQueries({ type: 'active', predicate: (query) => query.options.gcTime !== Infinity }, { cancelRefetch: false });
}
