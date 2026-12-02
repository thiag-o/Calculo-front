import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, dataOrError, useApiClient, type Schemas } from '../../api';
import { isSameSessionData, sessionDataMark } from '../../session';
import { STATE_LISTS_KEY, stateKey } from '../api';

/** The body of an adjustment, as the contract writes it (generated from the contract). */
export type AdjustmentBody = Schemas['NewStateAdjustment'];
/** The statement line the API answers with: the adjustment, in the new version (generated from the contract). */
export type AdjustmentLine = Schemas['StatementLine'];

/** Errors after which what is on screen may be stale: the value changed, the lock is held or the state is gone. */
function staleAfter(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 409 || error.status === 404);
}

/**
 * Adjusts the value of the state, or of one key, with a reason (`POST /v1/states/{id}/adjustments`, E9-28). On success the
 * state and everything under it (values, statement) and the list are fetched again, so the new value and the new line of the
 * statement show up. After a `409` or `404` the state is fetched again too, so the screen shows the value it has now.
 * Errors are `ApiError`: `409 state_version_conflict` (with `current` in the body), `409 state_locked`, `422 invalid_data`.
 */
export function useAdjustState(stateId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AdjustmentBody) =>
      dataOrError(client.POST('/v1/states/{id}/adjustments', { params: { path: { id: stateId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (_line, _body, mark) => {
      if (!isSameSessionData(queryClient, mark)) return undefined;
      void queryClient.invalidateQueries({ queryKey: STATE_LISTS_KEY });
      return queryClient.invalidateQueries({ queryKey: stateKey(stateId) });
    },
    onError: (error, _body, mark) => {
      if (!isSameSessionData(queryClient, mark) || !staleAfter(error)) return;
      void queryClient.invalidateQueries({ queryKey: stateKey(stateId) });
    },
  });
}
