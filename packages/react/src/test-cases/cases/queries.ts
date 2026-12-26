import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ApiError, completeDefinition, dataOrError, useApiClient, type ApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { componentNamesOf } from './componentNames';
import { missingVersionOf } from './missingVersion';

/** A test of the workflow: a line with the inputs and the expected outputs (generated from the contract). */
export type TestCase = Schemas['TestCase'];
/** `client` (imported, with the file) or `configurator` (written by hand), fixed since the creation. */
export type TestCaseOrigin = Schemas['TestCaseOrigin'];
/** One line of the history of a test (generated from the contract). */
export type TestCaseChange = Schemas['TestCaseChange'];
/** The tests created by an import and the file (generated from the contract). */
export type TestCaseImport = Schemas['TestCaseImport'];
/** A refused line of an imported file (generated from the contract). */
export type TestFileError = Schemas['TestFileError'];
/** A problem of a test line, with `start` and `end` in code points (generated from the contract). */
export type TestLineProblem = Schemas['TestLineProblem'];
/** The body of the change of a test (generated from the contract). */
export type TestCaseUpdate = Schemas['TestCaseUpdate'];

/** Permission to change and delete the tests that came from the client (E10-8); enough on its own for them. */
export const CLIENT_TEST_CASES_EDIT = 'client_test_cases.edit';

/**
 * Cache keys, under the vertical's `['test-cases', workflowId, …]` (ADR 0078): the list of the tests
 * (`['test-cases', workflowId, 'list']`) and, under it, the history of each test, so a change to the list also reads the
 * histories again. The saved draft whose revision the line editor checks against has its own key, read again at every
 * opening of the editor (`gcTime: 0`).
 */
export function testCaseListKey(workflowId: string) {
  return ['test-cases', workflowId, 'list'] as const;
}

export function testCaseChangesKey(workflowId: string, testId: string) {
  return [...testCaseListKey(workflowId), 'changes', testId] as const;
}

export function draftRevisionKey(workflowId: string) {
  return ['test-cases', workflowId, 'draft-revision'] as const;
}

/** The saved draft with its definition complete, as every other read of it (`completeDefinition`). */
async function readSavedDraft(client: ApiClient, workflowId: string, signal: AbortSignal) {
  const draft = await dataOrError(client.GET('/v1/workflows/{id}/draft', { params: { path: { id: workflowId } }, signal }));
  return { ...draft, definition: completeDefinition(draft.definition) };
}

function refreshList(queryClient: QueryClient, workflowId: string) {
  return queryClient.invalidateQueries({ queryKey: testCaseListKey(workflowId) });
}

/** The tests of the workflow (`GET /v1/workflows/{id}/test-cases`), by name, all of them (up to 500, no paging). */
export function useTestCaseList(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: testCaseListKey(workflowId),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}/test-cases', { params: { path: { id: workflowId } }, signal })),
    select: (data) => data.items,
  });
}

/** The history of a test (`GET …/test-cases/{test_id}/changes`), newest first, 50 per page by the cursor. */
export function useTestCaseChanges(workflowId: string, testId: string) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: testCaseChangesKey(workflowId, testId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/workflows/{id}/test-cases/{test_id}/changes', {
          params: { path: { id: workflowId, test_id: testId }, query: pageParam ? { cursor: pageParam } : {} },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

/**
 * The revision of the saved draft (`GET /v1/workflows/{id}/draft`), the one the line editor checks the line against. Read
 * again at every opening of the editor (`gcTime: 0`) and when the window gets the focus back; a request of the tests of the
 * workflow that answers `409 draft_conflict` (the draft changed while the editor was open) reads it again too, so the editor
 * gets the new revision instead of repeating the old one.
 */
export function useDraftRevision(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: draftRevisionKey(workflowId),
    queryFn: ({ signal }) => readSavedDraft(client, workflowId, signal),
    select: (draft) => draft.revision,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const { refetch } = query;
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'error') return;
        const [vertical, workflow] = event.query.queryKey;
        const error = event.action.error;
        if (vertical === 'test-cases' && workflow === workflowId && error instanceof ApiError && error.code === 'draft_conflict') {
          void refetch();
        }
      }),
    [queryClient, workflowId, refetch],
  );
  return query;
}

/** Creates a test of the configurator (`POST /v1/workflows/{id}/test-cases`, `{name, line}`); the list is read again. */
export function useCreateTestCase(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['NewTestCase']) =>
      dataOrError(client.POST('/v1/workflows/{id}/test-cases', { params: { path: { id: workflowId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
    onSuccess: (_created, _body, mark) => (isSameSessionData(queryClient, mark) ? refreshList(queryClient, workflowId) : undefined),
  });
}

/** The codes after which the list on screen is no longer the truth: someone else changed or deleted the test. */
const STALE_LIST_CODES: ReadonlySet<string> = new Set(['test_case_conflict', 'test_case_not_found']);

/**
 * Changes a test (`PUT …/test-cases/{test_id}`, the name and the line, with the `expected_revision` the person saw and the
 * `justification` when the expected output changed). The list (and the histories under it) is read again after the change
 * and after a `409 test_case_conflict` or `404 test_case_not_found`.
 */
export function useUpdateTestCase(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ testId, body }: { testId: string; body: TestCaseUpdate }) =>
      dataOrError(client.PUT('/v1/workflows/{id}/test-cases/{test_id}', { params: { path: { id: workflowId, test_id: testId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_updated, _variables, mark) => (isSameSessionData(queryClient, mark) ? refreshList(queryClient, workflowId) : undefined),
    onError: (error, _variables, mark) =>
      isSameSessionData(queryClient, mark) && error instanceof ApiError && STALE_LIST_CODES.has(error.code)
        ? refreshList(queryClient, workflowId)
        : undefined,
  });
}

/** Deletes a test (`DELETE …/test-cases/{test_id}`, always with the justification); its history stays. */
export function useDeleteTestCase(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ testId, justification }: { testId: string; justification: string }) =>
      dataOrError(
        client.DELETE('/v1/workflows/{id}/test-cases/{test_id}', {
          params: { path: { id: workflowId, test_id: testId } },
          body: { justification },
        }),
      ),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_data, _variables, mark) => (isSameSessionData(queryClient, mark) ? refreshList(queryClient, workflowId) : undefined),
    // Someone else deleted it first: the list is read again, without it.
    onError: (error, _variables, mark) =>
      isSameSessionData(queryClient, mark) && error instanceof ApiError && error.code === 'test_case_not_found'
        ? refreshList(queryClient, workflowId)
        : undefined,
  });
}

/**
 * Imports the tests of the client (`POST …/test-cases/imports`, `multipart/form-data` with the `file` field, by
 * `client.upload` with the `pathParams`, ADRs 0035 and 0078). All or nothing: on success the list is read again; on a
 * `422 invalid_test_file` nothing was saved and the list stays.
 */
export function useImportTestCases(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return client.upload('/v1/workflows/{id}/test-cases/imports', body, { pathParams: { id: workflowId } });
    },
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_imported, _file, mark) => (isSameSessionData(queryClient, mark) ? refreshList(queryClient, workflowId) : undefined),
  });
}

/**
 * The name of each component instance of the saved draft (E12-31), for the detail of the qualified names in the line
 * editor. The same request and cache entry as `useDraftRevision`; an id without a name shows as the id.
 */
export function useDraftComponentNames(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: draftRevisionKey(workflowId),
    queryFn: ({ signal }) => readSavedDraft(client, workflowId, signal),
    select: (draft) => componentNamesOf(draft.definition),
    gcTime: 0,
    staleTime: 0,
  });
}

/**
 * The component without a version of the saved draft, or `null` (D324), for the notice on the Testes screen. Its own cache
 * entry: it stays while the screen is open, and the line editor still reads the draft again at every opening. Read again when
 * the window gets the focus back, as after publishing the function elsewhere.
 */
export function useDraftMissingVersion(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: ['test-cases', workflowId, 'missing-version'] as const,
    queryFn: ({ signal }) => readSavedDraft(client, workflowId, signal),
    select: missingVersionOf,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

/** The same of the draft the line editor is checked against (the request of `useDraftRevision`). */
export function useEditorMissingVersion(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: draftRevisionKey(workflowId),
    queryFn: ({ signal }) => readSavedDraft(client, workflowId, signal),
    select: missingVersionOf,
    gcTime: 0,
    staleTime: 0,
  });
}
