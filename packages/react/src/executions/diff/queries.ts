import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, dataOrError, useApiClient, type Schemas, type operations } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTION_LISTS_KEY, executionKey, type Execution } from '../api';

/** The summary of the diff against the deliveries (generated from the contract). */
export type ExecutionDiff = Schemas['ExecutionDiff'];
/** The counts of the diff by class (generated from the contract). */
export type DiffCounts = Schemas['DiffCounts'];
/** The class of one key in the diff (generated from the contract). */
export type DiffClass = Schemas['DiffClass'];
/** One key of the diff, with the delivered side and the new one (generated from the contract). */
export type DiffRecord = Schemas['DiffRecord'];

type DiffRecordsQuery = NonNullable<operations['list_execution_diff_records']['parameters']['query']>;

/** The classes asked, sorted and without repeats: the same choice always gives the same key. Empty: every class. */
export function normalizedClasses(classes: readonly DiffClass[]): DiffClass[] {
  return [...new Set(classes)].sort();
}

/** The summary of the diff: `['executions', id, 'diff']`. Every page of the list sits under it. */
export function diffKey(id: string) {
  return [...executionKey(id), 'diff'] as const;
}

/** Every page of the diff list, whatever the classes: `['executions', id, 'diff', 'records']`. */
export function diffRecordListsKey(id: string) {
  return [...diffKey(id), 'records'] as const;
}

/** The diff list of the classes: `['executions', id, 'diff', 'records', classes]`. */
export function diffRecordsKey(id: string, classes: readonly DiffClass[] = []) {
  return [...diffRecordListsKey(id), normalizedClasses(classes)] as const;
}

/** The `GET /v1/executions/{id}/diff/records` parameters: `class` repeated for each class, and the page cursor. */
export function buildDiffRecordsQuery(classes: readonly DiffClass[], cursor: string | null): DiffRecordsQuery {
  const query: DiffRecordsQuery = {};
  if (classes.length > 0) query.class = normalizedClasses(classes);
  if (cursor) query.cursor = cursor;
  return query;
}

/**
 * The summary of the diff against the deliveries (`GET /v1/executions/{id}/diff`, `executions.view`), with the counts by
 * class and whether the old values are there. It exists only once the `comparing` ended (before that, `409
 * diff_not_ready`) and never changes afterwards. Without `enabled` nothing is asked.
 */
export function useExecutionDiff(id: string, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: diffKey(id),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/executions/{id}/diff', { params: { path: { id } }, signal })),
    enabled,
    staleTime: Infinity,
  });
}

/**
 * The keys of the diff (`GET /v1/executions/{id}/diff/records`, `simulations.run` or `traces.view`), 50 per page, in the
 * order of the batch, paginated by cursor; only the classes asked (none: all of them). Without `enabled` nothing is asked.
 */
export function useDiffRecords(id: string, classes: readonly DiffClass[], enabled: boolean) {
  const client = useApiClient();
  const asked = normalizedClasses(classes);
  return useInfiniteQuery({
    queryKey: diffRecordsKey(id, asked),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/executions/{id}/diff/records', {
          params: { path: { id }, query: buildDiffRecordsQuery(asked, pageParam) },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    enabled,
    staleTime: Infinity,
  });
}

/**
 * **Confirmar entrega** (`POST /v1/executions/{id}/confirmation`, `executions.reprocess`): `200` with the execution in
 * `delivering`, which goes to the cache (the panel follows it as a batch); the lists are fetched again. A 2 s refresh in
 * flight is cancelled before and after, so an answer read before the confirmation does not overwrite it. Errors are
 * `ApiError`: `409 reprocessing_outdated` (the execution stays in `awaiting_confirmation`) and `409
 * not_awaiting_confirmation` (cancelled, expired or confirmed by someone else: the execution is fetched again).
 */
export function useConfirmDelivery(id: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => dataOrError(client.POST('/v1/executions/{id}/confirmation', { params: { path: { id } } })),
    onMutate: async () => {
      const mark = sessionDataMark(queryClient);
      await queryClient.cancelQueries({ queryKey: executionKey(id), exact: true });
      return mark;
    },
    onSuccess: async (execution: Execution, _variables, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return;
      await queryClient.cancelQueries({ queryKey: executionKey(id), exact: true });
      if (!isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData<Execution>(executionKey(id), execution);
      void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
    },
    onError: (error, _variables, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      if (error instanceof ApiError && error.code === 'not_awaiting_confirmation') {
        void queryClient.invalidateQueries({ queryKey: executionKey(id), exact: true });
        void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
      }
    },
  });
}
