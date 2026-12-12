import type { QueryClient } from '@tanstack/react-query';
import { executionKey } from '../executions';
import { onSessionDataCleared } from '../session';
import { workflowVersionKey } from '../workflows';

/**
 * Events the module reports to the host app (design.md §3: execution finished, version published…), for information only: the
 * delivery of results stays the CSV. Each epic adds its own to this union.
 * - `version_published`: someone published a version in this module (**Publicar versão**, E10-35). `number` is the version.
 * - `reprocessing_confirmed`: someone confirmed a reprocessing in this module (**Confirmar entrega**, E11-26): the delivery of
 *   what changed started. `executionId` is the reprocessing, `originExecutionId` the execution it ran again.
 */
export type FluxoEvent =
  | { type: 'version_published'; workflowId: string; number: number }
  | { type: 'reprocessing_confirmed'; executionId: string; originExecutionId: string; workflowId: string };

/** Reports an error the way the browser reports an uncaught one; where `reportError` does not exist, to the console. */
function report(error: unknown): void {
  if (typeof reportError === 'function') reportError(error);
  else console.error(error);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Whether `key` is `expected` entirely (the same length and the same parts): a deeper key is another query. */
function isKey(key: readonly unknown[], expected: readonly unknown[]): boolean {
  return key.length === expected.length && expected.every((part, index) => part === key[index]);
}

/** The event of a manual write to the key of a version: only the answer of **Publicar versão**, already `published`. */
function versionPublished(key: readonly unknown[], data: unknown): { id: string; event: FluxoEvent } | null {
  const [, workflowId, , number] = key;
  if (typeof workflowId !== 'string' || typeof number !== 'number') return null;
  if (!isKey(key, workflowVersionKey(workflowId, number))) return null;
  if (!isObject(data) || data.status !== 'published') return null;
  return { id: `version:${workflowId}/${String(number)}`, event: { type: 'version_published', workflowId, number } };
}

/**
 * The event of a manual write to the key of an execution: only the answer of **Confirmar entrega**, a reprocessing already
 * `delivering` with its confirmation (who and when) and not under a cancellation. Writes of other actions leave
 * `confirmation.confirmed_at` empty (the reprocessing still waits) or are not in `delivering`.
 */
function reprocessingConfirmed(key: readonly unknown[], data: unknown): { id: string; event: FluxoEvent } | null {
  const [, executionId] = key;
  if (typeof executionId !== 'string' || !isKey(key, executionKey(executionId))) return null;
  if (!isObject(data) || data.id !== executionId || data.mode !== 'reprocessing' || data.status !== 'delivering') return null;
  if (data.cancel_requested_at !== null && data.cancel_requested_at !== undefined) return null;
  const { confirmation, origin_execution: origin, workflow_id: workflowId } = data;
  if (!isObject(confirmation) || typeof confirmation.confirmed_at !== 'string') return null;
  if (!isObject(origin) || typeof origin.id !== 'string' || typeof workflowId !== 'string') return null;
  return { id: `reprocessing:${executionId}`, event: { type: 'reprocessing_confirmed', executionId, originExecutionId: origin.id, workflowId } };
}

/**
 * Watches the cache for what the module's own actions did and tells the host app. The answer of **Publicar versão** is written
 * to the key of the version (`['workflows', id, 'versions', number]`, `setQueryData`) as `published`, and the one of **Confirmar
 * entrega** to the key of the execution (`['executions', id]`) as a reprocessing `delivering` with its confirmation: those
 * writes, and only those, are the events; a version or an execution read from the API (a fetch, not a write) says nothing, so
 * another person's publication or confirmation does not count and a reload does not repeat it. Each one is announced once
 * (until the session data leaves the module). A host callback that throws is reported (`reportError`) and breaks nothing: the
 * write to the cache and the `onSuccess` of whoever wrote it go on. Returns the function that stops watching.
 */
export function watchModuleEvents(queryClient: QueryClient, emit: (event: FluxoEvent) => void): () => void {
  const announced = new Set<string>();
  const forget = onSessionDataCleared(queryClient, () => announced.clear());
  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success' || !event.action.manual) return;
    const key = event.query.queryKey;
    const data: unknown = event.action.data;
    const found = versionPublished(key, data) ?? reprocessingConfirmed(key, data);
    if (found === null || announced.has(found.id)) return;
    announced.add(found.id);
    try {
      emit(found.event);
    } catch (error) {
      // The host app's callback is not ours to break: the write to the cache that triggered it must finish.
      report(error);
    }
  });
  return () => {
    unsubscribe();
    forget();
  };
}
