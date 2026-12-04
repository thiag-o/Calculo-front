import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { testCaseListKey } from '../cases';

/** The line proposed from a real record: the suggested name, the line and the warnings of the record (generated from the contract). */
export type TestCaseProposal = Schemas['TestCaseProposal'];
/** Where the record comes from: the "Calcular" of the draft by its key, or a record of an execution (generated from the contract). */
export type TestCaseProposalSource = Schemas['TestCaseProposalSource'];

/**
 * Asks the API for the line of a test from a real record (`POST /v1/workflows/{id}/test-cases/proposals`, E10-29). Nothing is
 * saved. It is a mutation, not a query (ADR 0025 is for what a screen reads again): each click asks again, and the answer
 * is kept only by the component that opened the dialog. Errors are `ApiError`: `409 draft_conflict`, `draft_has_problems`,
 * `trace_lacks_values`, `trace_lacks_items` and `record_not_ok`; `404 not_found` and `record_not_found`; `422` of the run.
 */
export function useProposeTestCase(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (source: TestCaseProposalSource) =>
      dataOrError(client.POST('/v1/workflows/{id}/test-cases/proposals', { params: { path: { id: workflowId } }, body: { source } })),
    onMutate: () => sessionDataMark(queryClient),
  });
}

/** Creates the test (`POST /v1/workflows/{id}/test-cases`, `{name, line}`); the list of the tests is read again. */
export function useSaveProposedTest(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['NewTestCase']) =>
      dataOrError(client.POST('/v1/workflows/{id}/test-cases', { params: { path: { id: workflowId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
    onSuccess: (_created, _body, mark) =>
      isSameSessionData(queryClient, mark) ? queryClient.invalidateQueries({ queryKey: testCaseListKey(workflowId) }) : undefined,
  });
}
