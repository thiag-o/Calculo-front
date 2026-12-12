import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { dataOrError, useApiClient, type ApiClient, type Schemas } from '../../api';
import { withRunDeadline } from './deadline';

/** A run of the tests (generated from the contract): the target, when it ran, the summary and the result of each test. */
export type TestRun = Schemas['TestRun'];
/** The result of one test in a run (generated from the contract). */
export type TestResult = Schemas['TestResult'];
/** `passed`, `failed` or `invalid` (generated from the contract). Only `passed` counts to send and approve. */
export type TestOutcome = Schemas['TestOutcome'];
/** The trace of one test: the `UnitRunTrace` of the Calcular, without a record key. */
export type TestTrace = NonNullable<TestResult['trace']>;

/**
 * What the tests run on (the target by prop):
 * - `draft`: the saved draft at a `revision` (the editor knows it);
 * - `version`: a version of the workflow, by its number;
 * - `saved-draft`: the saved draft, at whatever revision it has when **Rodar testes** is pressed (the Testes screen, which
 *   does not read the draft until then).
 */
export type TestRunTarget = { kind: 'draft'; revision: number } | { kind: 'version'; number: number } | { kind: 'saved-draft' };

type ConcreteTarget = Exclude<TestRunTarget, { kind: 'saved-draft' }>;

/**
 * Cache keys (ADR 0025: a POST without effect is a query). The run of the draft is under the vertical,
 * `['test-cases', workflowId, 'run', revision]`; the run of a version and the results saved in it are under the version,
 * `['workflows', id, 'versions', number, 'test-run']` and `[…, 'test-results']`, as the plan says (E10-28).
 */
export function testRunKey(workflowId: string, target: ConcreteTarget) {
  return target.kind === 'draft'
    ? (['test-cases', workflowId, 'run', target.revision] as const)
    : (['workflows', workflowId, 'versions', target.number, 'test-run'] as const);
}

export function versionTestResultsKey(workflowId: string, number: number) {
  return ['workflows', workflowId, 'versions', number, 'test-results'] as const;
}

function savedRevisionKey(workflowId: string) {
  return ['test-cases', workflowId, 'run-revision'] as const;
}

function requestRun(client: ApiClient, workflowId: string, target: ConcreteTarget, signal?: AbortSignal): Promise<TestRun> {
  if (target.kind === 'draft') {
    // Only the run of the draft has a deadline (the `saved-draft` of the Testes screen ends here too); the run of a version has none.
    return withRunDeadline(signal, (deadlineSignal) =>
      dataOrError(
        client.POST('/v1/workflows/{id}/draft/test-runs', {
          params: { path: { id: workflowId } },
          body: { revision: target.revision },
          signal: deadlineSignal,
        }),
      ),
    );
  }
  return dataOrError(
    client.POST('/v1/workflows/{id}/versions/{number}/test-runs', { params: { path: { id: workflowId, number: target.number } }, signal }),
  );
}

function runOptions(client: ApiClient, workflowId: string, target: ConcreteTarget) {
  return {
    queryKey: testRunKey(workflowId, target),
    queryFn: ({ signal }: { signal: AbortSignal }) => requestRun(client, workflowId, target, signal),
    staleTime: 0,
    retry: false,
  };
}

/** Reads the revision of the saved draft now (`GET /v1/workflows/{id}/draft`), never from the cache. */
function readSavedRevision(queryClient: QueryClient, client: ApiClient, workflowId: string): Promise<number> {
  return queryClient.fetchQuery({
    queryKey: savedRevisionKey(workflowId),
    queryFn: async ({ signal }) => (await dataOrError(client.GET('/v1/workflows/{id}/draft', { params: { path: { id: workflowId } }, signal }))).revision,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/**
 * Runs the tests of a workflow (`POST …/draft/test-runs` with the `revision`, `POST …/versions/{number}/test-runs` without a
 * body): every test runs the whole workflow with its own values, nothing is saved, so the run is a query (ADR 0025) that
 * only goes when `runTests` is called. Pressing it again runs again (nothing is kept as fresh). The run of another
 * revision starts empty: a result is only about the revision it ran on. Errors are `ApiError`: `409 draft_conflict`,
 * `409 draft_has_problems` (with `problems`), `404 version_not_found`, `403`.
 *
 * With a version target the results saved in it (the last run of the submission or of the approval, without traces) are read
 * at once, so the screen of the version shows them before anyone runs the tests; the run on demand has the traces.
 */
export function useTestRun(workflowId: string, target: TestRunTarget) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  // `saved-draft`: the revision read at the last press, and whether it is being read now.
  const [savedRevision, setSavedRevision] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<unknown>(null);

  const concrete: ConcreteTarget | null = target.kind === 'saved-draft' ? (savedRevision === null ? null : { kind: 'draft', revision: savedRevision }) : target;
  // Before the first press of the screen there is no revision to run on: nothing is read under the "unread" key.
  const key: readonly (string | number)[] = concrete ? testRunKey(workflowId, concrete) : ['test-cases', workflowId, 'run', 'unread'];
  const run = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => (concrete ? requestRun(client, workflowId, concrete, signal) : Promise.reject(new Error('unread'))),
    enabled: false,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const stored = useQuery({
    queryKey: versionTestResultsKey(workflowId, target.kind === 'version' ? target.number : 0),
    queryFn: ({ signal }) =>
      dataOrError(
        client.GET('/v1/workflows/{id}/versions/{number}/test-results', {
          params: { path: { id: workflowId, number: target.kind === 'version' ? target.number : 0 } },
          signal,
        }),
      ),
    enabled: target.kind === 'version',
    retry: false,
  });

  const kind = target.kind;
  const targetRevision = target.kind === 'draft' ? target.revision : null;
  const targetNumber = target.kind === 'version' ? target.number : null;
  const runTests = useCallback(async () => {
    setReadError(null);
    let next: ConcreteTarget;
    if (kind === 'saved-draft') {
      setReading(true);
      try {
        const revision = await readSavedRevision(queryClient, client, workflowId);
        setSavedRevision(revision);
        next = { kind: 'draft', revision };
      } catch (error) {
        setReadError(error);
        return;
      } finally {
        setReading(false);
      }
    } else if (kind === 'draft' && targetRevision !== null) {
      next = { kind: 'draft', revision: targetRevision };
    } else if (kind === 'version' && targetNumber !== null) {
      next = { kind: 'version', number: targetNumber };
    } else {
      return;
    }
    try {
      await queryClient.fetchQuery(runOptions(client, workflowId, next));
    } catch {
      // The error is in the state of the query, which the screen shows.
    }
  }, [kind, targetRevision, targetNumber, queryClient, client, workflowId]);

  const isStoredPending = target.kind === 'version' && stored.isPending;
  const runError = readError ?? (run.isError ? run.error : null);
  return {
    /** The last run (with traces) or, in a version never run since, the results saved in it (without traces). */
    run: run.data ?? stored.data,
    /** The tests are running (or the draft is being read for it). */
    isRunning: reading || run.isFetching,
    /** The results saved in the version are being read. */
    isLoadingStored: isStoredPending,
    /** Why the last press did not give a run. */
    error: runError,
    /** The results saved in the version could not be read (and there is no run to show). */
    storedError: target.kind === 'version' && stored.isError && run.data === undefined ? stored.error : null,
    retryStored: () => void stored.refetch(),
    runTests,
  };
}
