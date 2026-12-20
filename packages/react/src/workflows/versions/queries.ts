import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, completeDefinition, dataOrError, toWrittenDefinition, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { refreshAfterVersionChange, workflowDraftKey, workflowKey, workflowVersionKey, workflowVersionListKey } from '../queries';

/** A version of a workflow (generated from the contract): the frozen draft, its state, who decided and the tests. */
export type WorkflowVersion = Schemas['WorkflowVersion'];
/** `in_review`, `approved`, `published`, `superseded` or `returned` (generated from the contract). */
export type VersionStatus = Schemas['WorkflowVersionStatus'];
/** Body of **Enviar para revisão** (generated from the contract). */
export type NewWorkflowVersion = Schemas['NewWorkflowVersion'];
/** A test that changed between two versions, with the highlight of the client's (generated from the contract). */
export type DiffTestChange = Schemas['DiffTestChange'];

/** Permission to send the draft for review (E10-26). */
export const VERSIONS_SUBMIT = 'versions.submit';
/** Permission to approve and return a version in review (E10-30). */
export const VERSIONS_APPROVE = 'versions.approve';
/** Permission to publish an approved version (E10-30). */
export const VERSIONS_PUBLISH = 'versions.publish';

/**
 * The frozen definition of a version (`GET /v1/workflows/{id}/versions/{number}/definition`): what a "Calcular" on the version and
 * the trace of a test of it name blocks and type values with. A version never changes, so it is read once (`staleTime: Infinity`)
 * and is not read again when the version is decided (`refreshAfterVersionChange` leaves it alone).
 */
export function useVersionDefinition(workflowId: string, number: number, enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: [...workflowVersionKey(workflowId, number), 'definition'],
    queryFn: async ({ signal }) =>
      completeDefinition(
        (await dataOrError(client.GET('/v1/workflows/{id}/versions/{number}/definition', { params: { path: { id: workflowId, number } }, signal })))
          .definition,
      ),
    staleTime: Infinity,
    enabled,
  });
}

/**
 * The symbols of a definition (the types of the variables read from the catalog, which a trace needs to format their values):
 * the analysis of the definition (`POST /v1/workflows/{id}/draft/analysis`), nothing saved. Best effort: it is a help for the
 * look of the values, so a refusal (the person may not analyze) leaves the symbols out instead of breaking the trace. Read
 * once for each `scope` and definition (the definition is in the key: a draft that changed is analyzed again, so the trace never
 * formats values with the types of an older one) and not kept (`gcTime: 0`).
 */
export function useDefinitionSymbols(workflowId: string, scope: readonly unknown[], definition: Schemas['WorkflowDefinition'] | undefined) {
  const client = useApiClient();
  const analysis = useQuery({
    queryKey: [...workflowKey(workflowId), 'symbols', ...scope, definition],
    queryFn: ({ signal }) => dataOrError(client.POST('/v1/workflows/{id}/draft/analysis', { params: { path: { id: workflowId } }, body: { definition: toWrittenDefinition(definition!) }, signal })),
    enabled: definition !== undefined,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return analysis.data?.symbols;
}

/** The `409` of the submission that say the draft is not what the screen thought. */
const DRAFT_CHANGED_CODES: ReadonlySet<string> = new Set(['draft_conflict', 'draft_has_problems']);

/** The `409` and `404` after which what is on screen is no longer the truth: the version and the workflow are read again. */
function isStale(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 409 || error.status === 404);
}

/**
 * The versions of a workflow (`GET /v1/workflows/{id}/versions`), newest first, with the gaps of the returned ones, 20 per
 * page: `fetchNextPage` brings the next one.
 */
export function useWorkflowVersions(workflowId: string) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: workflowVersionListKey(workflowId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/workflows/{id}/versions', {
          params: { path: { id: workflowId }, query: pageParam ? { cursor: pageParam } : {} },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

/** One version (`GET /v1/workflows/{id}/versions/{number}`), with the summary of its tests and of the tests that changed. */
export function useWorkflowVersion(workflowId: string, number: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: workflowVersionKey(workflowId, number),
    queryFn: ({ signal }) =>
      dataOrError(client.GET('/v1/workflows/{id}/versions/{number}', { params: { path: { id: workflowId, number } }, signal })),
  });
}

/**
 * **Enviar para revisão** (`POST /v1/workflows/{id}/versions` with `{revision, message}`): the saved draft at that revision
 * becomes the next version, `in_review`. The new version goes to its key and the workflow, its lists and versions are read
 * again. The `409` (`draft_conflict`, `draft_has_problems`, `version_open`, `test_cases_failing`) also read the workflow again:
 * the open version or the revision may have changed.
 */
export function useSubmitVersion(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NewWorkflowVersion) => dataOrError(client.POST('/v1/workflows/{id}/versions', { params: { path: { id: workflowId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (version, _body, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return undefined;
      queryClient.setQueryData(workflowVersionKey(workflowId, version.number), version);
      return refreshAfterVersionChange(queryClient, workflowId);
    },
    onError: (error, _body, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      if (isStale(error)) void refreshAfterVersionChange(queryClient, workflowId);
      // The revision sent is no longer the saved one (`draft_conflict`) or the saved draft has problems the screen did not
      // know: the draft is read again, so the next try goes with what is saved, not with the same old revision.
      if (error instanceof ApiError && DRAFT_CHANGED_CODES.has(error.code ?? '')) {
        void queryClient.invalidateQueries({ queryKey: workflowDraftKey(workflowId), exact: true });
      }
    },
  });
}

/**
 * The three decisions on a version, each a POST that answers the version in its new state: **Aprovar**
 * (`…/approval`, no body), **Devolver** (`…/return` with `{reason}`) and **Publicar versão** (`…/publication`, no body). The
 * answer goes to the key of the version and everything that depends on it is read again (the previous published version
 * becomes `superseded`). A `409` (`version_not_in_review`, `version_not_approved`, `test_cases_failing`) or `404` reloads the
 * screen, since the version is no longer what it shows.
 */
function useDecision<Variables>(workflowId: string, number: number, request: (variables: Variables) => Promise<WorkflowVersion>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (version, _variables, mark) => {
      if (!isSameSessionData(queryClient, mark)) return undefined;
      queryClient.setQueryData(workflowVersionKey(workflowId, number), version);
      return refreshAfterVersionChange(queryClient, workflowId, number);
    },
    onError: (error, _variables, mark) => {
      if (isSameSessionData(queryClient, mark) && isStale(error)) void refreshAfterVersionChange(queryClient, workflowId, number);
    },
  });
}

/** **Aprovar** (`POST …/versions/{number}/approval`): the API runs the tests of the version again before approving. */
export function useApproveVersion(workflowId: string, number: number) {
  const client = useApiClient();
  return useDecision(workflowId, number, () =>
    dataOrError(client.POST('/v1/workflows/{id}/versions/{number}/approval', { params: { path: { id: workflowId, number } } })),
  );
}

/** **Devolver** (`POST …/versions/{number}/return` with `{reason}`): the reason goes to whoever sent the version. */
export function useReturnVersion(workflowId: string, number: number) {
  const client = useApiClient();
  return useDecision(workflowId, number, (reason: string) =>
    dataOrError(
      client.POST('/v1/workflows/{id}/versions/{number}/return', { params: { path: { id: workflowId, number } }, body: { reason } }),
    ),
  );
}

/** **Publicar versão** (`POST …/versions/{number}/publication`): from now on the batches and the schedules run this version. */
export function usePublishVersion(workflowId: string, number: number) {
  const client = useApiClient();
  return useDecision(workflowId, number, () =>
    dataOrError(client.POST('/v1/workflows/{id}/versions/{number}/publication', { params: { path: { id: workflowId, number } } })),
  );
}
