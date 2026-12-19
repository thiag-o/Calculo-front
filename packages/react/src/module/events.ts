import type { QueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { executionKey } from '../executions';
import { onSessionDataCleared } from '../session';
import { workflowVersionKey } from '../workflows';

/**
 * Events the module reports to the host app (design.md §3: execution finished, version published…), for information only: the
 * delivery of results stays the CSV. Each epic adds its own to this union.
 * - `version_published`: someone published a version in this module (**Publicar versão**, E10-35). `number` is the version.
 * - `reprocessing_confirmed`: someone confirmed a reprocessing in this module (**Confirmar entrega**, E11-26): the delivery of
 *   what changed started. `executionId` is the reprocessing, `originExecutionId` the execution it ran again.
 * - `group_componentized`: someone turned a group into a workflow função in this module (**Componentizar**, E12-27, design §3).
 *   `workflowId` is the workflow the group was in, `functionWorkflowId` the function created.
 */
export type FluxoEvent =
  | { type: 'version_published'; workflowId: string; number: number }
  | { type: 'reprocessing_confirmed'; executionId: string; originExecutionId: string; workflowId: string }
  | { type: 'group_componentized'; workflowId: string; functionWorkflowId: string };

/** Reports an error the way the browser reports an uncaught one; where `reportError` does not exist, to the console. */
function report(error: unknown): void {
  if (typeof reportError === 'function') reportError(error);
  else console.error(error);
}

/** Tells the host app. A callback that throws is reported and breaks nothing: what triggered the event must finish. */
function announce(emit: (event: FluxoEvent) => void, event: FluxoEvent): void {
  try {
    emit(event);
  } catch (error) {
    // The host app's callback is not ours to break.
    report(error);
  }
}

/** How a screen inside the module tells the host app about what its own action did (set by the module root; a no-op outside it). */
export const ModuleEventContext = createContext<(event: FluxoEvent) => void>(() => undefined);

export function useModuleEvent(): (event: FluxoEvent) => void {
  return useContext(ModuleEventContext);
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
    announce(emit, found.event);
  });
  return () => {
    unsubscribe();
    forget();
  };
}

/** The answer of **Componentizar** (`ComponentizationResult`): the function created, with the count of the tests renamed. */
function componentizedFunction(data: unknown, variables: unknown): string | null {
  if (!isObject(data) || !isObject(data.function) || data.function.kind !== 'function' || typeof data.function.id !== 'string') return null;
  if (typeof data.test_cases_renamed !== 'number' || !isObject(variables) || typeof variables.group_id !== 'string') return null;
  return data.function.id;
}

/**
 * Tells the host app that the group of the workflow open in the editor became a workflow função (E12-32): the answer of
 * **Componentizar** is a mutation, not a write to a key, so it is read from the mutation cache. `workflowId` is the one the
 * editor has open (the answer does not say it). Only a success counts; a `409` componentized nothing. Returns the function that
 * stops watching, for when the editor leaves the screen.
 */
export function watchComponentization(queryClient: QueryClient, workflowId: string, emit: (event: FluxoEvent) => void): () => void {
  return queryClient.getMutationCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const functionWorkflowId = componentizedFunction(event.action.data, event.mutation.state.variables);
    if (functionWorkflowId === null) return;
    announce(emit, { type: 'group_componentized', workflowId, functionWorkflowId });
  });
}
