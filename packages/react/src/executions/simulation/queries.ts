import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { completeDefinition, dataOrError, useApiClient, type CompleteDefinition, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { EXECUTIONS_KEY, EXECUTION_LISTS_KEY, executionKey } from '../api';

/** The body of a simulation without a file (generated from the contract): `{revision}` or `{version}`, and the parameters. */
export type NewSimulationWithoutFile = Schemas['SimulationRequest'];

/** The saved draft, as the dialog reads it (generated from the contract): its revision, parameters and problems; the definition completed. */
export type SimulationDraft = Omit<Schemas['Draft'], 'definition'> & { definition: CompleteDefinition };

/** The frozen definition of a version (generated from the contract): where the parameters of the simulation are declared; the definition completed. */
export type SimulationVersionDefinition = Omit<Schemas['WorkflowVersionDefinition'], 'definition'> & { definition: CompleteDefinition };

/** Under `['executions', 'simulation-draft', workflowId]`, apart from the editor's `['workflows', id, 'draft']` (ADR 0038). */
export function simulationDraftKey(workflowId: string) {
  return [...EXECUTIONS_KEY, 'simulation-draft', workflowId] as const;
}

/** Under `['executions', 'simulation-version', workflowId, number]`: a version never changes, so it is kept as fresh. */
export function simulationVersionKey(workflowId: string, number: number) {
  return [...EXECUTIONS_KEY, 'simulation-version', workflowId, number] as const;
}

/**
 * The saved draft (`GET /v1/workflows/{id}/draft`), read again at every opening (`gcTime: 0`): the simulation runs the
 * revision the person saw, so a copy kept from before must never stand in for it.
 */
export function useSimulationDraft(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: simulationDraftKey(workflowId),
    queryFn: async ({ signal }): Promise<SimulationDraft> => {
      const draft = await dataOrError(client.GET('/v1/workflows/{id}/draft', { params: { path: { id: workflowId } }, signal }));
      return { ...draft, definition: completeDefinition(draft.definition) };
    },
    gcTime: 0,
    staleTime: 0,
  });
}

/** The frozen definition of a version (`GET /v1/workflows/{id}/versions/{number}/definition`): its parameters. */
export function useSimulationVersion(workflowId: string, number: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: simulationVersionKey(workflowId, number),
    queryFn: async ({ signal }): Promise<SimulationVersionDefinition> => {
      const read = await dataOrError(client.GET('/v1/workflows/{id}/versions/{number}/definition', { params: { path: { id: workflowId, number } }, signal }));
      return { ...read, definition: completeDefinition(read.definition) };
    },
    staleTime: Infinity,
  });
}

/**
 * Simulates the whole batch without a file (`POST /v1/workflows/{id}/simulations`, E11-3). The new execution (`pending`)
 * goes to the cache under its id and the execution lists are read again. Errors are `ApiError`: `409 draft_conflict`,
 * `409 draft_has_problems`, `409 version_returned`, `409 no_batch_source`, `404 version_not_found` and `422` of a parameter.
 */
export function useSimulateWorkflow(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NewSimulationWithoutFile) =>
      dataOrError(client.POST('/v1/workflows/{id}/simulations', { params: { path: { id: workflowId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (execution, _body, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData(executionKey(execution.id), execution);
      // Not awaited: the panel of the simulation opens without waiting for the lists.
      void queryClient.invalidateQueries({ queryKey: EXECUTION_LISTS_KEY });
    },
  });
}
