import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, dataOrError, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTION_LISTS_KEY, executionKey, type Execution } from '../api';

/** A record ignored with a justification (generated from the contract). */
export type Dismissal = Schemas['Dismissal'];
/** The body of a dismissal (generated from the contract): `result_keys` or `error_group`, with the justification. */
export type DismissalRequest = Schemas['DismissalRequest'];
/** What a dismissal answers: how many records were ignored and the totals of the execution after it. */
export type DismissalResult = Schemas['DismissalResult'];

/** The dismissals of an execution: `['executions', id, 'dismissals']`. */
export function dismissalsKey(id: string) {
  return [...executionKey(id), 'dismissals'] as const;
}

/**
 * The records ignored with a justification (`GET /v1/executions/{id}/dismissals`, `executions.view`), 50 per page, newest
 * first, paginated by cursor.
 */
export function useDismissals(id: string, enabled = true) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: dismissalsKey(id),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/executions/{id}/dismissals', {
          params: { path: { id }, query: pageParam ? { cursor: pageParam } : {} },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    enabled,
  });
}

/**
 * Ignores records with error, with a justification (`POST /v1/executions/{id}/dismissals`, `errors.ignore`, E11-7). The
 * totals of the answer go to the execution in the cache at once; the execution, its records, error groups and dismissals
 * are then read again, and so are the lists. Errors are `ApiError`: `409 record_not_failed` (nothing was written; the data on
 * screen is read again, since it is outdated), `409 execution_not_finished`, `409 execution_not_reprocessable` and
 * `422 unknown_records`.
 */
export function useDismissRecords(executionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DismissalRequest) =>
      dataOrError(client.POST('/v1/executions/{id}/dismissals', { params: { path: { id: executionId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (result, _body, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData<Execution>(executionKey(executionId), (current) => (current ? { ...current, totals: result.totals } : current));
      void queryClient.invalidateQueries({ queryKey: executionKey(executionId) });
      void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
    },
    onError: (error, _body, mark) => {
      // A `409` says the records changed under the person (reprocessed, dismissed by someone else): the screen reads them again.
      // Another failure (a `422` of the field, a network error) says nothing about the execution.
      if (!isSameSessionData(queryClient, mark) || !(error instanceof ApiError) || error.status !== 409) return;
      void queryClient.invalidateQueries({ queryKey: executionKey(executionId) });
    },
  });
}
