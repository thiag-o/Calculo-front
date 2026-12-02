// The states of the workflow, as the editor reads and writes them (E9-21, E9-22): the definitions of the workflow's states
// (`GET /v1/workflows/{id}/states`, with `workflows.view`), the creation by the workflow's route (`POST`) and the edit
// (`PUT /v1/states/{id}`), both with `workflows.edit`. The editor never imports the `states` vertical (E9-21).
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient, type ApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { workflowKey } from '../../workflows';

function fetchWorkflowStates(client: ApiClient, workflowId: string, signal?: AbortSignal) {
  return dataOrError(client.GET('/v1/workflows/{id}/states', { params: { path: { id: workflowId } }, signal }));
}

/**
 * The definition of a state of the workflow (generated from the contract): name, type, places, key and initial value. Taken
 * from the answer and not from `Schemas['StateDefinition']`: openapi-fetch drops from the answers the fields whose only
 * type is `null` (the `scale` of each key part).
 */
export type WorkflowState = Awaited<ReturnType<typeof fetchWorkflowStates>>['items'][number];
/** One part of the key of a state: the name and the type (`text`, `integer` or `date`). */
export type StateKeyPart = WorkflowState['key'][number];
export type StateKeyType = Schemas['StateKeyType'];
export type StateInitialValue = Schemas['StateInitialValue'];
export type NewState = Schemas['NewState'];
export type StateUpdate = Schemas['StateUpdate'];
/** A filter of the dataset of the initial value: literals only (`AllowedValuesFilter`). */
export type InitialValueFilter = Schemas['AllowedValuesFilter'];

/**
 * The cache key of the workflow's states, under the workflow (`['workflows', id, 'states']`). The tenant's states screen
 * keeps its own keys under `['states']` (ADR 0081): a state created or changed here refreshes them too.
 */
export function workflowStatesKey(workflowId: string) {
  return [...workflowKey(workflowId), 'states'] as const;
}

/** The cache prefix of the `states` vertical (ADR 0081), refreshed after a state is created or changed here. */
const TENANT_STATES_KEY = ['states'] as const;

/** The definitions of the workflow's states (up to 5), in name order. */
export function useWorkflowStates(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: workflowStatesKey(workflowId),
    queryFn: async ({ signal }) => (await fetchWorkflowStates(client, workflowId, signal)).items,
  });
}

/** Refreshes the states of the workflow and the tenant's states screen, unless the session data changed meanwhile. */
function refreshStates(queryClient: QueryClient, workflowId: string, mark: ReturnType<typeof sessionDataMark>) {
  if (!isSameSessionData(queryClient, mark)) return undefined;
  void queryClient.invalidateQueries({ queryKey: TENANT_STATES_KEY });
  return queryClient.invalidateQueries({ queryKey: workflowStatesKey(workflowId) });
}

/**
 * Creates a state owned by the workflow (`POST /v1/workflows/{id}/states`). Errors are `ApiError`: `409 state_name_taken`,
 * `409 too_many_states` and `422 invalid_data` with `fields` (like `initial_value.variable_id`).
 */
export function useCreateState(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: NewState) =>
      dataOrError(
        client.POST('/v1/workflows/{id}/states', {
          params: { path: { id: workflowId } },
          // The client's types leave out the fields whose only type is `null` (the `scale` of each key part), but the
          // contract requires it: it goes back in when the body is written.
          body: { ...body, key: body.key.map(({ name, type }) => ({ name, type })) },
          bodySerializer: (sent) => JSON.stringify({ ...sent, key: sent.key.map((part) => ({ ...part, scale: null })) }),
        }),
      ),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_state, _body, mark) => refreshStates(queryClient, workflowId, mark),
  });
}

/**
 * Changes the name, the description and the initial value of a state (`PUT /v1/states/{id}`); the type and the key never
 * change. Errors are `ApiError`: `404 state_not_found`, `409 state_name_taken` and `422 invalid_data` with `fields`.
 */
export function useUpdateState(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: StateUpdate }) => dataOrError(client.PUT('/v1/states/{id}', { params: { path: { id } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_state, _vars, mark) => refreshStates(queryClient, workflowId, mark),
  });
}
