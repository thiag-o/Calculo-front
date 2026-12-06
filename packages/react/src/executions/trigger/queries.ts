import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { EXECUTIONS_KEY } from '../api';

/** The workflow, read for its published version (generated from the contract). */
export type TriggerWorkflow = Schemas['Workflow'];

/** The frozen definition of a version (generated from the contract): where the parameters of the batch are declared. */
export type PublishedDefinition = Schemas['WorkflowVersionDefinition'];

/** Under `['executions', 'published-version', workflowId]`, apart from `['workflows', id]` (ADR 0062): read again at every opening. */
export function publishedVersionKey(workflowId: string) {
  return [...EXECUTIONS_KEY, 'published-version', workflowId] as const;
}

/**
 * The workflow (`GET /v1/workflows/{id}`): its `published_version` is the version the batch runs (E10-12). The button reads
 * it to say "Publique uma versão para executar o lote." and the dialog to send the number the person saw.
 */
export function useWorkflowForTrigger(workflowId: string, options: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useQuery({
    queryKey: publishedVersionKey(workflowId),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}', { params: { path: { id: workflowId } }, signal })),
    gcTime: 0,
    staleTime: 0,
    enabled: options.enabled ?? true,
  });
}

/**
 * The workflow as a dialog sees it: the published version it read when it opened, kept while it is open. The cache entry is
 * shared with the button and the schedule list, which read again on window focus; if the dialog followed it, a version
 * published meanwhile would swap the parameters under the person and lose what was typed. The new version enters only by
 * `reread` (what the `409` of the server calls for) or "Tentar de novo". `query` is the live query, for its state and error.
 */
export function usePinnedWorkflow(workflowId: string) {
  const query = useWorkflowForTrigger(workflowId);
  const [pinned, setPinned] = useState<TriggerWorkflow | undefined>(undefined);
  if (pinned === undefined && query.data !== undefined) setPinned(query.data);
  async function reread() {
    const result = await query.refetch();
    if (result.data !== undefined) setPinned(result.data);
  }
  return { query, workflow: pinned, reread };
}

/** Under `['executions', 'version-definition', workflowId, number]`: a version never changes, so it is kept as fresh. */
export function versionDefinitionKey(workflowId: string, number: number) {
  return [...EXECUTIONS_KEY, 'version-definition', workflowId, number] as const;
}

/**
 * The frozen definition of the published version (`GET /v1/workflows/{id}/versions/{number}/definition`): the parameters the
 * dialog asks for. Not read without a version (`number` undefined). The batch runs the version, never the draft (E10-12).
 */
export function usePublishedDefinition(workflowId: string, number: number | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: versionDefinitionKey(workflowId, number ?? 0),
    queryFn: ({ signal }) =>
      dataOrError(
        client.GET('/v1/workflows/{id}/versions/{number}/definition', {
          params: { path: { id: workflowId, number: number ?? 0 } },
          signal,
        }),
      ),
    enabled: number !== undefined,
    staleTime: Infinity,
  });
}
