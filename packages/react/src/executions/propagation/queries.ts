import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTION_LISTS_KEY, executionKey } from '../api';

/** While a dependent is `pending`, the list is read again every 30 s (E14-46): each read plans up to 20 dependents. */
export const DEPENDENTS_REFRESH_MS = 30_000;

export function dependentsKey(executionId: string) {
  return [...executionKey(executionId), 'dependents'] as const;
}

/**
 * The dependents of an execution (`GET /v1/executions/{id}/dependents`), 20 per page. Every loaded page is read again every
 * 30 s while an item is `pending` (never with the tab hidden, the TanStack default) and on returning to the screen. It stops
 * after a failed read (ADR 0067).
 */
export function useDependents(executionId: string, enabled: boolean) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: dependentsKey(executionId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/executions/{id}/dependents', {
          params: { path: { id: executionId }, query: pageParam ? { cursor: pageParam } : {} },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) => {
      if (query.state.status === 'error') return false;
      const pending = query.state.data?.pages.some((page) => page.items.some((item) => item.status === 'pending'));
      return pending ? DEPENDENTS_REFRESH_MS : false;
    },
  });
}

/**
 * Asks for the reprocessing of the chosen dependents (`POST /v1/executions/{id}/propagations`). After the answer, a `202` or an error, the list,
 * the execution and the execution lists are read again.
 */
export function usePropagate(executionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (baseIds: readonly string[]) =>
      dataOrError(
        client.POST('/v1/executions/{id}/propagations', {
          params: { path: { id: executionId } },
          body: { execution_ids: [...baseIds] },
        }),
      ),
    onMutate: () => sessionDataMark(queryClient),
    // After an error too: the request may have created some before failing to answer.
    onSettled: (_result, _error, _baseIds, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) does nothing (ADR 0015).
      if (mark === undefined || !isSameSessionData(queryClient, mark)) return;
      void queryClient.invalidateQueries({ queryKey: dependentsKey(executionId) });
      void queryClient.invalidateQueries({ queryKey: executionKey(executionId), exact: true });
      void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
    },
  });
}
