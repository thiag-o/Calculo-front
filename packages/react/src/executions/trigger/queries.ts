import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { completeDefinition, dataOrError, useApiClient, type Schemas } from '../../api';
import { useSessionGeneration } from '../../session';
import { EXECUTIONS_KEY } from '../api';

/** The workflow, read for its published version (generated from the contract). */
export type TriggerWorkflow = Schemas['Workflow'];

/** The frozen definition of a version (generated from the contract): where the parameters of the batch are declared. */
export type PublishedDefinition = Schemas['WorkflowVersionDefinition'];

/** Under `['executions', 'published-version', workflowId]`, apart from `['workflows', id]` (ADR 0062): read again at every opening. */
export function publishedVersionKey(workflowId: string) {
  return [...PUBLISHED_VERSIONS_KEY, workflowId] as const;
}

/** The prefix of every `publishedVersionKey`: what a failure that says "the workflow has no published version" reads again. */
export const PUBLISHED_VERSIONS_KEY = [...EXECUTIONS_KEY, 'published-version'] as const;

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
 *
 * Only a fresh answer is pinned: a cached copy that is being read again (`isFetching`) or whose reading failed is not, so
 * the dialog never shows "hoje vN" with the parameters of an older version. The pin remembers the workflow and the session
 * it was read in: it is ignored when either changes with the dialog mounted (the dialog is exported, and a tenant switch
 * clears the data of the previous one, ADR 0015).
 */
export function usePinnedWorkflow(workflowId: string) {
  const query = useWorkflowForTrigger(workflowId);
  const generation = useSessionGeneration();
  const [pin, setPin] = useState<{ workflowId: string; generation: number; workflow: TriggerWorkflow } | undefined>(undefined);
  const pinned = pin?.workflowId === workflowId && pin.generation === generation ? pin.workflow : undefined;
  if (pinned === undefined && query.isSuccess && !query.isFetching) {
    setPin({ workflowId, generation, workflow: query.data });
  }
  async function reread() {
    const result = await query.refetch();
    if (result.isSuccess) setPin({ workflowId, generation, workflow: result.data });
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
    queryFn: async ({ signal }) => {
      const read = await dataOrError(
        client.GET('/v1/workflows/{id}/versions/{number}/definition', {
          params: { path: { id: workflowId, number: number ?? 0 } },
          signal,
        }),
      );
      return { ...read, definition: completeDefinition(read.definition) };
    },
    enabled: number !== undefined,
    staleTime: Infinity,
  });
}
