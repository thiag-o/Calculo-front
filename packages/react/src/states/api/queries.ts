import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { dataOrError, useApiClient, type ApiClient, type Schemas, type operations } from '../../api';

/** `GET /v1/states/{id}`, the one read every screen of a state starts from. */
function fetchState(client: ApiClient, id: string, signal?: AbortSignal) {
  return dataOrError(client.GET('/v1/states/{id}', { params: { path: { id } }, signal }));
}

/**
 * A state, with the current value (global), the count of keys (per key) and the lock, as the client reads it (generated
 * from the contract). Taken from the answer and not from `Schemas['State']`: openapi-fetch drops from the answers the fields
 * whose only type is `null` (the `scale` of each key part), so the two types differ.
 */
export type State = Awaited<ReturnType<typeof fetchState>>;
/** One part of the key of a per-key state (generated from the contract): the name and the type. */
export type StateKeyPart = State['key'][number];
/** The key of a per-key state: the value of each part, by name, as text (generated from the contract). */
export type StateKey = Schemas['StateKey'];
/** A value of the state, in the state type (generated from the contract). */
export type StateScalar = Schemas['StateScalar'];
/** The value of one key, or of the global state with `key` null (generated from the contract). */
export type StateValue = Schemas['StateValue'];
/** One line of the statement (generated from the contract). */
export type StatementLine = Schemas['StatementLine'];
/** Where a line of the statement came from: `initial`, `record` or `adjustment` (generated from the contract). */
export type StatementOriginKind = Schemas['StatementOriginKind'];
/** A batch execution that applied the state (generated from the contract). */
export type StateApplication = Schemas['StateApplication'];
/** The initial value of the state: fixed or read from a dataset (generated from the contract). */
export type StateInitialValue = Schemas['StateInitialValue'];

type StateListQuery = NonNullable<operations['list_states']['parameters']['query']>;
type StatementQuery = NonNullable<operations['list_statement_lines']['parameters']['query']>;

/** The permission of the Estados screen and of the statement (E9-27, Q13). */
export const STATES_VIEW_PERMISSION = 'states.view';
/** The permission of "Ajustar valor" (E9-28); "Simular cascata" takes it or `simulations.run` (E9-29). */
export const STATES_ADJUST_PERMISSION = 'states.adjust';
export const SIMULATIONS_RUN_PERMISSION = 'simulations.run';

/** While a state on screen is locked by an execution ("● Aplicando"), it is asked again every 5 s. */
export const LOCK_REFRESH_MS = 5000;

/** Filter of the state list. Empty: every state of the tenant. */
export interface StateListFilter {
  /** Only the states of this workflow. */
  workflowId?: string;
}

/** Filter of the statement. Empty: every line of the state. */
export interface StatementFilter {
  /** Only the lines of these origins (none: all of them). */
  origins?: readonly StatementOriginKind[];
  /** Only the lines of this key (per-key state), with the parts in the order of the state. */
  key?: StateKey;
}

/**
 * Cache keys, under `['states', …]` (like ADRs 0033 and 0063). They do not carry the tenant: switching tenant resets the
 * cache (ADR 0015). Each list filter is a list of its own; one state sits under its id, and its values, statement and
 * applications sit under it, so invalidating `['states', id]` refreshes the whole screen of the state.
 */
export const STATES_KEY = ['states'] as const;
export const STATE_LISTS_KEY = [...STATES_KEY, 'list'] as const;

function normalizedListFilter(filter: StateListFilter): StateListFilter {
  return filter.workflowId ? { workflowId: filter.workflowId } : {};
}

function normalizedStatementFilter(filter: StatementFilter): StatementFilter {
  const origins = [...new Set(filter.origins ?? [])].sort();
  return {
    ...(origins.length > 0 ? { origins } : {}),
    ...(filter.key ? { key: filter.key } : {}),
  };
}

export function stateListKey(filter: StateListFilter = {}) {
  return [...STATE_LISTS_KEY, normalizedListFilter(filter)] as const;
}

export function stateKey(id: string) {
  return [...STATES_KEY, id] as const;
}

/** Every page of values of the state, whatever the search. */
export function stateValuesListsKey(id: string) {
  return [...stateKey(id), 'values'] as const;
}

export function stateValuesKey(id: string, search = '') {
  return [...stateValuesListsKey(id), { search }] as const;
}

/** Every page of the statement of the state, whatever the filter. */
export function statementListsKey(id: string) {
  return [...stateKey(id), 'statement'] as const;
}

export function statementKey(id: string, filter: StatementFilter = {}) {
  return [...statementListsKey(id), normalizedStatementFilter(filter)] as const;
}

export function stateApplicationsKey(id: string) {
  return [...stateKey(id), 'applications'] as const;
}

/** The `GET /v1/states` parameters for the filter and the page cursor. */
export function buildStateListQuery(filter: StateListFilter, cursor: string | null): StateListQuery {
  const query: StateListQuery = {};
  if (filter.workflowId) query.workflow_id = filter.workflowId;
  if (cursor) query.cursor = cursor;
  return query;
}

/**
 * The `GET /v1/states/{id}/statement` parameters: the origins repeated (`?origin=initial&origin=record`) and the key as
 * the JSON the contract asks for (`{"cliente_id":"1"}`).
 */
export function buildStatementQuery(filter: StatementFilter, cursor: string | null): StatementQuery {
  const query: StatementQuery = {};
  if (filter.origins && filter.origins.length > 0) query.origin = [...filter.origins];
  if (filter.key) query.key = JSON.stringify(filter.key);
  if (cursor) query.cursor = cursor;
  return query;
}

/** Whether some state of the loaded pages is held by an execution. */
function anyLocked(pages: readonly { items: readonly Pick<State, 'lock'>[] }[]): boolean {
  return pages.some((page) => page.items.some((state) => state.lock !== null));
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
 * The tenant states (`GET /v1/states`), by name, paginated by cursor: `fetchNextPage` brings the next page. While a state of
 * the loaded pages is locked ("● Aplicando"), every page is fetched again every 5 s; it stops once none is locked, or once
 * a fetch failed (the list says so and offers "Tentar de novo", ADR 0067). The copy of the search of Ctrl K (`search`),
 * invalidated while it is open, reads only its first page again.
 */
export function useStateList(filter: StateListFilter = {}, { search = false }: { search?: boolean } = {}) {
  const client = useApiClient();
  const query = normalizedListFilter(filter);
  const queryClient = useQueryClient();
  const queryKey = search ? [...stateListKey(query), 'search'] : stateListKey(query);
  return useInfiniteQuery({
    queryKey,
    // The copy of the search of Ctrl K (D334): many pages, kept only while the search is open and never asked again on its own.
    ...(search ? { gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false } : {}),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const read = () => dataOrError(client.GET('/v1/states', { params: { query: buildStateListQuery(query, pageParam) }, signal }));
      if (!search) return read();
      return searchPage(queryClient.getQueryData<InfiniteData<Awaited<ReturnType<typeof read>>, string | null>>(queryKey), pageParam, read);
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => {
      const items = data.pages.flatMap((page) => page.items);
      return search ? uniqueById(items) : items;
    },
    refetchInterval: (current) => {
      if (search || current.state.status === 'error') return false;
      return anyLocked(current.state.data?.pages ?? []) ? LOCK_REFRESH_MS : false;
    },
  });
}

/**
 * One state (`GET /v1/states/{id}`), under `['states', id]`. While it is locked, it is fetched again every 5 s; it stops
 * once the lock is released or after a failed fetch. Errors are `ApiError`: `404 not_found`, `403 no_permission`.
 */
export function useStateDetail(id: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: stateKey(id),
    queryFn: ({ signal }) => fetchState(client, id, signal),
    refetchInterval: (query) => {
      if (query.state.status === 'error') return false;
      return query.state.data?.lock ? LOCK_REFRESH_MS : false;
    },
  });
}

/**
 * The values of the keys of a state (`GET /v1/states/{id}/values`), 50 per page, in the order of the key text. `search`
 * keeps the keys whose text starts with it. While a new search loads, the previous rows stay (`isPlaceholderData`).
 */
export function useStateValues(id: string, search = '', enabled = true) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: stateValuesKey(id, search),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/states/{id}/values', {
          params: { path: { id }, query: { ...(search ? { search } : {}), ...(pageParam ? { cursor: pageParam } : {}) } },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/**
 * The statement of a state (`GET /v1/states/{id}/statement`), 50 lines per page, newest first. While a new filter loads,
 * the previous lines stay (`isPlaceholderData`).
 */
export function useStatement(id: string, filter: StatementFilter = {}) {
  const client = useApiClient();
  const normalized = normalizedStatementFilter(filter);
  return useInfiniteQuery({
    queryKey: statementKey(id, normalized),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/states/{id}/statement', {
          params: { path: { id }, query: buildStatementQuery(normalized, pageParam) },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    placeholderData: keepPreviousData,
  });
}

/**
 * The batch executions that applied the state (`GET /v1/states/{id}/applications`), 20 per page, newest first: the
 * "Execução de partida" of the cascade simulation (E9-29).
 */
export function useStateApplications(id: string, enabled = true) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: stateApplicationsKey(id),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/states/{id}/applications', {
          params: { path: { id }, query: pageParam ? { cursor: pageParam } : {} },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    enabled,
  });
}

/** A cascade simulation of the state, with the steps, the result and the proposal (generated from the contract). */
export type CascadeSimulation = Schemas['CascadeSimulation'];
/** One step of the chain: an execution or an adjustment (generated from the contract). */
export type CascadeStep = Schemas['CascadeStep'];
/** One record of an execution step, with the original and the simulated values (generated from the contract). */
export type CascadeRecord = Schemas['CascadeRecord'];
/** The result of a record in the recalculation: `changed`, `equal` or `failed` (generated from the contract). */
export type CascadeOutcome = Schemas['CascadeOutcome'];

/** **Ver registros** of a cascade step takes `traces.view` or `simulations.run` (E9-29): whoever sees the diff sees records. */
export const TRACES_VIEW_PERMISSION = 'traces.view';

/** While the simulation is `pending` or `running`, its screen asks the API again every 2 s, like the execution panel (E9-29). */
export const CASCADE_REFRESH_MS = 2000;

/** Whether the simulation has not finished yet (`pending` or `running`). */
export function isCascadeRunning(status: CascadeSimulation['status']): boolean {
  return status === 'pending' || status === 'running';
}

/** A cascade simulation of the state, under the state (`['states', id, 'cascades', cascadeId]`), so an adjustment refreshes it. */
export function cascadeKey(stateId: string, cascadeId: string) {
  return [...stateKey(stateId), 'cascades', cascadeId] as const;
}

/** The records of one step of a simulation, with the filter "Só os que mudam". */
export function cascadeRecordsKey(stateId: string, cascadeId: string, index: number, changedOnly: boolean) {
  return [...cascadeKey(stateId, cascadeId), 'steps', index, { changedOnly }] as const;
}

/**
 * A cascade simulation (`GET /v1/cascade-simulations/{id}`), under the state it belongs to. While it is `pending` or
 * `running`, it is fetched again every 2 s; it stops once it is `completed` or `failed`, or after a failed fetch (the screen
 * says so and offers "Tentar de novo"). Errors are `ApiError`: `404 cascade_simulation_not_found`, `403 no_permission`.
 */
export function useCascadeSimulation(stateId: string, cascadeId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: cascadeKey(stateId, cascadeId),
    queryFn: ({ signal }) =>
      dataOrError(client.GET('/v1/cascade-simulations/{id}', { params: { path: { id: cascadeId } }, signal })),
    refetchInterval: (query) => {
      if (query.state.status === 'error') return false;
      const simulation = query.state.data;
      return simulation && isCascadeRunning(simulation.status) ? CASCADE_REFRESH_MS : false;
    },
  });
}

/**
 * The records of an execution step of a finished simulation (`GET /v1/cascade-simulations/{id}/steps/{index}/records`), 50
 * per page, in the order of the statement, with the original and the simulated values. `changedOnly` keeps the records whose
 * outputs change (`?outcome=changed`). While a new filter loads, the previous rows stay (`isPlaceholderData`). Errors are
 * `ApiError`: `409 cascade_not_finished`, `404 cascade_step_not_found`, `403 no_permission`.
 */
export function useCascadeRecords(stateId: string, cascadeId: string, index: number, changedOnly: boolean, enabled = true) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: cascadeRecordsKey(stateId, cascadeId, index, changedOnly),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/cascade-simulations/{id}/steps/{index}/records', {
          params: {
            path: { id: cascadeId, index },
            query: { ...(changedOnly ? { outcome: ['changed' as const] } : {}), ...(pageParam ? { cursor: pageParam } : {}) },
          },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    placeholderData: keepPreviousData,
    enabled,
  });
}
