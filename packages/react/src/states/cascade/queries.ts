import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { cascadeKey, type CascadeSimulation } from '../api';

/** The body of a cascade simulation, as the contract writes it (generated from the contract). */
export type CascadeSimulationBody = Schemas['NewCascadeSimulation'];

/**
 * Starts a cascade simulation of the state (`POST /v1/states/{id}/cascade-simulations`, E9-29): "what if the state was
 * `before_value` before the execution `from_execution_id`?". The `202` brings the simulation `pending`, which goes to the
 * cache of its screen, so the screen opens with it. Errors are `ApiError`: `409 cascade_needs_trace` (with `executions`),
 * `409 execution_not_applied`, `409 cascade_too_long`, `422 invalid_data` (with `fields.key` or `fields.before_value`).
 */
export function useSimulateCascade(stateId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CascadeSimulationBody) =>
      dataOrError(client.POST('/v1/states/{id}/cascade-simulations', { params: { path: { id: stateId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (simulation: CascadeSimulation, _body, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData(cascadeKey(stateId, simulation.id), simulation);
    },
  });
}
