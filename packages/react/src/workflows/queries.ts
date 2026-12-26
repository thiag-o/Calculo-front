import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { ApiError, dataOrError, useApiClient, type Schemas } from '../api';
import { isSameSessionData, sessionDataMark } from '../session';

/** A workflow in the list, with the draft summary (generated from the contract). */
export type WorkflowSummary = Schemas['WorkflowSummary'];
/** A workflow, with the draft summary and who created it (generated from the contract). */
export type Workflow = Schemas['Workflow'];
/** Body for creating a workflow (generated from the contract). */
export type NewWorkflow = Schemas['NewWorkflow'];
/** Body for changing a workflow's name and objective (generated from the contract). */
export type WorkflowUpdate = Schemas['WorkflowUpdate'];
/** The type of a workflow, fixed at creation: `batch` runs alone over a source, `function` is used as a component (E12-23). */
export type WorkflowKind = Schemas['WorkflowKind'];

/** Filter of the workflow list. */
export interface WorkflowListFilter {
  /** Part of the name (the API ignores case). Empty or blank: no filter. */
  name?: string;
  /** Only the workflows of this type (`?kind`). Without it, all of them. */
  kind?: WorkflowKind;
  /** Items per page (1 to 200). Without it, the API default. */
  limit?: number;
}

/**
 * Cache keys (plan, "Contrato do épico 4"; ADR 0033 and 0034). They do not carry the tenant: switching tenant resets
 * the cache (ADR 0015). The draft sits under the workflow, so removing the workflow takes the draft along.
 */
export const WORKFLOWS_KEY = ['workflows'] as const;
export const WORKFLOW_LISTS_KEY = [...WORKFLOWS_KEY, 'list'] as const;

/** The normalized filter: the same search always gives the same key. */
function normalizedFilter(filter: WorkflowListFilter): WorkflowListFilter {
  const name = filter.name?.trim() ?? '';
  return {
    ...(name ? { name } : {}),
    ...(filter.kind ? { kind: filter.kind } : {}),
    ...(filter.limit !== undefined ? { limit: filter.limit } : {}),
  };
}

export function workflowListKey(filter: WorkflowListFilter = {}) {
  return [...WORKFLOW_LISTS_KEY, normalizedFilter(filter)] as const;
}

export function workflowKey(id: string) {
  return [...WORKFLOWS_KEY, id] as const;
}

/** The draft of a workflow, under its key (the editor's queries use it). */
export function workflowDraftKey(id: string) {
  return [...workflowKey(id), 'draft'] as const;
}

/**
 * The versions of a workflow and everything under them (plan, E10-28 and E10-30; ADR 0088): the list
 * `['workflows', id, 'versions', 'list']`, each version `['workflows', id, 'versions', number]` and, under a version, the run
 * of its tests (`…, 'test-run'`) and the results saved in it (`…, 'test-results'`).
 */
export function workflowVersionsKey(id: string) {
  return [...workflowKey(id), 'versions'] as const;
}

export function workflowVersionListKey(id: string) {
  return [...workflowVersionsKey(id), 'list'] as const;
}

export function workflowVersionKey(id: string, number: number) {
  return [...workflowVersionsKey(id), number] as const;
}

/** The queries under a version that do not change with it: its "Calcular" runs and its frozen definition. */
function isFrozenVersionQuery(queryKey: readonly unknown[]): boolean {
  return typeof queryKey[3] === 'number' && (queryKey[4] === 'unit-run' || queryKey[4] === 'definition');
}

/**
 * What changes once a version is submitted, decided or published, read again: the workflow (its `published_version` and
 * `open_version`), the lists of workflows (the version on the card), the versions (the list, each version and the saved
 * results of its tests) and the descriptions (the published one is the default of the Description screen). The run of the
 * tests of the version that changed is dropped (`resetQueries`: a run is a POST without effect, ADR 0025, that only goes on
 * **Rodar testes**), so the screen shows the results saved by the decision. The draft is not touched.
 *
 * What a version freezes is not read again: the "Calcular" runs (`…, number, 'unit-run', runId`, a POST without effect that
 * would run again and could change the result on screen) and its definition (it never changes).
 */
export function refreshAfterVersionChange(queryClient: QueryClient, id: string, number?: number): Promise<void> {
  if (number !== undefined) void queryClient.resetQueries({ queryKey: [...workflowVersionKey(id, number), 'test-run'], exact: true });
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: workflowKey(id), exact: true }),
    queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY }),
    queryClient.invalidateQueries({ queryKey: workflowVersionsKey(id), predicate: (query) => !isFrozenVersionQuery(query.queryKey) }),
    queryClient.invalidateQueries({ queryKey: [...workflowKey(id), 'description'] }),
  ]).then(() => undefined);
}

/**
 * A page of the search of Ctrl K when its list is read again after an invalidation: only the first page goes to the API, and
 * the ones already read are kept (D368, D477). The first page keeps the cursor that led to the second, so the chain stays.
 */
async function searchPage<Page extends { next_cursor: string | null }>(
  kept: InfiniteData<Page, string | null> | undefined,
  cursor: string | null,
  read: () => Promise<Page>,
): Promise<Page> {
  if (kept === undefined) return read();
  const index = kept.pageParams.indexOf(cursor);
  if (index > 0) return kept.pages[index]!;
  const page = await read();
  const second = kept.pageParams[1];
  return index === 0 && second !== undefined ? { ...page, next_cursor: second } : page;
}

/** Each item once: the first page read again may bring one that a kept page has too (the first one is the newer). */
function uniqueById<Item extends { id: string }>(items: readonly Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
}

/**
 * The tenant workflows (`GET /v1/workflows`), the most recently changed first, paginated by cursor: `fetchNextPage`
 * brings the next page. While a new filter loads, the previous result stays on screen (`isPlaceholderData`).
 *
 * `search`: the copy of the search of Ctrl K, which reads many pages (D334). It has its own key, so those pages never show
 * up in the list screen, and it is dropped when the search closes (the reads in flight are cancelled). Invalidated while the
 * search is open, only its first page is read again.
 */
export function useWorkflowList(filter: WorkflowListFilter = {}, { search = false }: { search?: boolean } = {}) {
  const client = useApiClient();
  const query = normalizedFilter(filter);
  const queryClient = useQueryClient();
  const queryKey = search ? [...workflowListKey(query), 'search'] : workflowListKey(query);
  return useInfiniteQuery({
    queryKey,
    ...(search ? { gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false } : {}),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const read = () =>
        dataOrError(client.GET('/v1/workflows', { params: { query: { ...query, ...(pageParam ? { cursor: pageParam } : {}) } }, signal }));
      if (!search) return read();
      return searchPage(queryClient.getQueryData<InfiniteData<Awaited<ReturnType<typeof read>>, string | null>>(queryKey), pageParam, read);
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => {
      const items = data.pages.flatMap((page) => page.items);
      return search ? uniqueById(items) : items;
    },
    placeholderData: keepPreviousData,
  });
}

/** One workflow (`GET /v1/workflows/{id}`), with the draft summary. */
export function useWorkflow(id: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: workflowKey(id),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}', { params: { path: { id } }, signal })),
  });
}

/** Creates a workflow with the empty draft (`POST /v1/workflows`). The new one goes to the cache and the lists are fetched again. */
export function useCreateWorkflow() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NewWorkflow) => dataOrError(client.POST('/v1/workflows', { body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (workflow, _vars, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return undefined;
      queryClient.setQueryData(workflowKey(workflow.id), workflow);
      return queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY });
    },
  });
}

/**
 * Replaces a workflow's name and objective (`PUT /v1/workflows/{id}`). The answer goes to the cache (the draft does not
 * change) and the lists are fetched again. `not_found`: the workflow is gone, so the lists are fetched again too.
 */
export function useUpdateWorkflow() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: WorkflowUpdate }) =>
      dataOrError(client.PUT('/v1/workflows/{id}', { params: { path: { id } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (workflow, _vars, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return undefined;
      queryClient.setQueryData(workflowKey(workflow.id), workflow);
      return queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY });
    },
    onError: (error, _vars, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      if (error instanceof ApiError && error.code === 'not_found') void queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY });
    },
  });
}

/**
 * Removes a workflow and its draft (`DELETE /v1/workflows/{id}`). On success the workflow and its draft leave the cache
 * (without being fetched again) and the lists are fetched again. The caller leaves the workflow's screens in the
 * `mutate` `onSuccess`.
 */
export function useDeleteWorkflow() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dataOrError(client.DELETE('/v1/workflows/{id}', { params: { path: { id } } })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_, id, mark) => {
      if (!isSameSessionData(queryClient, mark)) return undefined;
      queryClient.removeQueries({ queryKey: workflowKey(id) });
      return queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY });
    },
    onError: (error, _id, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      if (error instanceof ApiError && error.code === 'not_found') void queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY });
    },
  });
}
