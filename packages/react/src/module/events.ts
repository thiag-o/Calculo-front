import type { QueryClient } from '@tanstack/react-query';

/**
 * Events the module reports to the host app (design.md §3: execution finished, version published…), for information only: the
 * delivery of results stays the CSV. Each epic adds its own to this union.
 * - `version_published`: someone published a version in this module (**Publicar versão**, E10-35). `number` is the version.
 */
export type FluxoEvent = { type: 'version_published'; workflowId: string; number: number };

/**
 * Watches the cache for what the module's own actions did and tells the host app. The answer of **Publicar versão** is written
 * to the key of the version (`['workflows', id, 'versions', number]`, `setQueryData`) as `published`: that write, and only that
 * one, is the event; a version read from the API (a fetch, not a write) says nothing, so another person's publication does not
 * count and a reload does not repeat it. Each version is announced once. Returns the function that stops watching.
 */
export function watchModuleEvents(queryClient: QueryClient, emit: (event: FluxoEvent) => void): () => void {
  const announced = new Set<string>();
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success' || !event.action.manual) return;
    const [root, workflowId, segment, number, ...rest] = event.query.queryKey;
    if (root !== 'workflows' || segment !== 'versions' || rest.length > 0) return;
    if (typeof workflowId !== 'string' || typeof number !== 'number') return;
    const data: unknown = event.action.data;
    if (typeof data !== 'object' || data === null || !('status' in data) || data.status !== 'published') return;
    const id = `${workflowId}/${String(number)}`;
    if (announced.has(id)) return;
    announced.add(id);
    emit({ type: 'version_published', workflowId, number });
  });
}
