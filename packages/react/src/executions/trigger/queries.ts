import { useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { EXECUTIONS_KEY } from '../api';

/** The saved draft of a workflow (generated from the contract). */
export type SavedDraft = Schemas['Draft'];

/**
 * The saved draft the trigger dialog runs, under `['executions', 'saved-draft', workflowId]`: its own key, apart from the
 * editor's `['workflows', id, 'draft']` (ADR 0038), because the dialog reads what is saved, never what the editor still
 * holds. Read again at every opening (`gcTime: 0`) and kept only while the dialog is open.
 */
export function savedDraftKey(workflowId: string) {
  return [...EXECUTIONS_KEY, 'saved-draft', workflowId] as const;
}

/** The saved draft (`GET /v1/workflows/{id}/draft`): revision, parameters and problems. */
export function useSavedDraft(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: savedDraftKey(workflowId),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}/draft', { params: { path: { id: workflowId } }, signal })),
    gcTime: 0,
    staleTime: 0,
  });
}

/** The workflow, read for its published version (generated from the contract). */
export type TriggerWorkflow = Schemas['Workflow'];

/** Under `['executions', 'published-version', workflowId]`, apart from `['workflows', id]` (ADR 0062): read again at every opening. */
export function publishedVersionKey(workflowId: string) {
  return [...EXECUTIONS_KEY, 'published-version', workflowId] as const;
}

/** The workflow (`GET /v1/workflows/{id}`): its `published_version` is the version the batch runs (E10-12). */
export function useWorkflowForTrigger(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: publishedVersionKey(workflowId),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}', { params: { path: { id: workflowId } }, signal })),
    gcTime: 0,
    staleTime: 0,
  });
}
