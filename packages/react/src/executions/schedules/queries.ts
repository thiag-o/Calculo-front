import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { ApiError, dataOrError, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTIONS_KEY } from '../api';
import { WORKFLOW_OPTIONS_KEY, useWorkflowOptions } from '../list/queries';
import { PUBLISHED_VERSIONS_KEY, useWorkflowForTrigger } from '../trigger/queries';

/** A schedule (generated from the contract). */
export type Schedule = Schemas['Schedule'];
/** The body of the creation and of the change of a schedule (generated from the contract). */
export type ScheduleData = Schemas['ScheduleData'];
/** A page of the schedule list (generated from the contract). */
type ScheduleList = Schemas['ScheduleList'];

/** Permission to create, change, turn on or off and remove schedules (E7-14). */
export const SCHEDULE_PERMISSION = 'executions.schedule';
/** Permission to read the schedules (`GET /v1/schedules`). */
export const SCHEDULES_VIEW_PERMISSION = 'executions.view';

/**
 * Cache keys, under `['executions', 'schedules', …]` (ADR 0063): the list of the tenant or of one workflow, from the first
 * page.
 */
export const SCHEDULES_KEY = [...EXECUTIONS_KEY, 'schedules'] as const;
export const SCHEDULE_LISTS_KEY = [...SCHEDULES_KEY, 'list'] as const;

export function scheduleListKey(workflowId?: string) {
  return [...SCHEDULE_LISTS_KEY, workflowId ? { workflowId } : {}] as const;
}

/**
 * The schedules of the tenant (`GET /v1/schedules`) or of one workflow (`workflowId`), in name order, 50 per page:
 * `fetchNextPage` brings the next page.
 */
export function useScheduleList(workflowId?: string, options: { enabled?: boolean } = {}) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: scheduleListKey(workflowId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/schedules', {
          params: { query: { ...(workflowId ? { workflow_id: workflowId } : {}), ...(pageParam ? { cursor: pageParam } : {}) } },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    enabled: options.enabled ?? true,
  });
}

/**
 * The number of the published version of a workflow today, for "Roda a versão publicada (hoje v2)" (E10-32): `null` when it
 * has none, `undefined` while it is not known (loading, an error, no `workflows.view`, or a workflow beyond the first 200 of
 * the tenant list). With `workflowId`, only that workflow is read; without it, the workflow list of the tenant.
 */
export function usePublishedVersionOf(workflowId: string | undefined, canViewWorkflows: boolean): (id: string) => number | null | undefined {
  const one = useWorkflowForTrigger(workflowId ?? '', { enabled: workflowId !== undefined && canViewWorkflows });
  const all = useWorkflowOptions(workflowId === undefined && canViewWorkflows);
  return (id) => {
    if (workflowId !== undefined) return id === workflowId && one.data ? (one.data.published_version?.number ?? null) : undefined;
    return all.data?.items.find((item) => item.id === id)?.publishedVersion;
  };
}

/** Puts the schedule the API returned in every loaded list that has it, in place. */
function replaceInLists(queryClient: QueryClient, schedule: Schedule) {
  queryClient.setQueriesData<InfiniteData<ScheduleList>>({ queryKey: SCHEDULE_LISTS_KEY }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === schedule.id ? schedule : item)),
          })),
        }
      : data,
  );
}

/**
 * Creates a schedule of the workflow (`POST /v1/workflows/{id}/schedules`); the lists are fetched again. It runs the
 * published version, so the body has no `revision` (D161). Errors are `ApiError`: `409 schedule_name_taken`,
 * `too_many_schedules`, `no_published_version`, `no_batch_source`, `workflow_busy`; `422 missing_parameter`,
 * `invalid_parameter` (by parameter in `fields`) and `invalid_data` (by field).
 */
export function useCreateSchedule(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ScheduleData) =>
      dataOrError(client.POST('/v1/workflows/{id}/schedules', { params: { path: { id: workflowId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_schedule, _body, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return;
      void queryClient.invalidateQueries({ queryKey: SCHEDULE_LISTS_KEY });
    },
  });
}

/** The errors of a change that say the schedule the screen holds is out of date. */
const REFRESH_LISTS_CODES: ReadonlySet<string> = new Set(['not_found', 'schedule_name_taken']);

/**
 * Changes a schedule (`PUT /v1/schedules/{id}`), replacing every field: the dialog and the "Ativo" switch both send the
 * whole body. Changing or turning on needs a published version (`409 no_published_version`); turning off does not (D162). The schedule returned goes into the loaded lists in place, and they are fetched again.
 * Errors as in the creation, plus `404 not_found` (the schedule was removed: the lists are fetched again).
 */
export function useUpdateSchedule() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ScheduleData }) =>
      dataOrError(client.PUT('/v1/schedules/{id}', { params: { path: { id } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (schedule, _variables, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      replaceInLists(queryClient, schedule);
      void queryClient.invalidateQueries({ queryKey: SCHEDULE_LISTS_KEY });
    },
    onError: (error, _variables, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      // The schedule on screen is older than the one in the API (removed, re-frozen or renamed by someone else): the lists are
      // read again, and what shows the schedule takes it from them, so sending it again does not repeat the conflict.
      if (error instanceof ApiError && REFRESH_LISTS_CODES.has(error.code)) void queryClient.invalidateQueries({ queryKey: SCHEDULE_LISTS_KEY });
      // The workflow lost its published version since the screen read it: what says "hoje vN" and enables the switch is read again.
      if (error instanceof ApiError && error.code === 'no_published_version') {
        void queryClient.invalidateQueries({ queryKey: PUBLISHED_VERSIONS_KEY });
        void queryClient.invalidateQueries({ queryKey: WORKFLOW_OPTIONS_KEY });
      }
    },
  });
}

/**
 * Removes a schedule (`DELETE /v1/schedules/{id}`). The executions it already triggered stay, with the name it had. A
 * `404` means it was already removed: the lists are fetched again either way.
 */
export function useDeleteSchedule() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => dataOrError(client.DELETE('/v1/schedules/{id}', { params: { path: { id } } })),
    onMutate: () => sessionDataMark(queryClient),
    onSettled: (_data, error, _id, mark) => {
      if (!isSameSessionData(queryClient, mark)) return undefined;
      if (error && !(error instanceof ApiError && error.code === 'not_found')) return undefined;
      return queryClient.invalidateQueries({ queryKey: SCHEDULE_LISTS_KEY });
    },
  });
}

/** The body that keeps a schedule as it is, with the changes given. */
export function scheduleBody(schedule: Schedule, changes: Partial<ScheduleData> = {}): ScheduleData {
  return {
    name: schedule.name,
    enabled: schedule.enabled,
    recurrence: schedule.recurrence,
    parameters: schedule.parameters,
    ...changes,
  };
}
