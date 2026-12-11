import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTION_LISTS_KEY, executionKey } from '../api';

/** The body of a reprocessing (generated from the contract): `{}` is the whole scope on the published version. */
export type ReprocessingRequest = Schemas['ReprocessingRequest'];

/**
 * Reprocesses a finished execution (`POST /v1/executions/{id}/reprocessings`, E11-4). The new execution (`pending`) goes to
 * the cache under its id; the origin is read again (its `derived_executions` gained one) and so are the lists. Errors are
 * `ApiError`: `409 reprocessing_pending` (with `pending_execution`), `409 version_not_published`, `409 no_published_version`,
 * `409 execution_not_reprocessable`, `409 execution_not_finished`, `409 workflow_busy` and `422 unknown_records`.
 */
export function useReprocessExecution(originId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ReprocessingRequest) =>
      dataOrError(client.POST('/v1/executions/{id}/reprocessings', { params: { path: { id: originId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (execution, _body, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData(executionKey(execution.id), execution);
      // Not awaited: the panel of the reprocessing opens without waiting for them.
      void queryClient.invalidateQueries({ queryKey: executionKey(originId), exact: true });
      void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
    },
  });
}
