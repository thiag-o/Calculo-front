import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../../api';
import { isSameSessionData, sessionDataMark } from '../../../session';
import { WORKFLOW_LISTS_KEY, workflowKey } from '../../../workflows';

/** The body of the componentization (generated from the contract). */
export type ComponentizationRequest = Schemas['ComponentizationRequest'];
/** The function created, the origin's draft in its new revision and how many tests changed names. */
export type ComponentizationResult = Schemas['ComponentizationResult'];

/**
 * Componentizar (`POST /v1/workflows/{id}/draft/componentizations`, E12-9): the group of the saved draft becomes a function
 * workflow, and in its place the draft gets the component without a version. The function goes to the cache and the lists
 * are fetched again; the draft of the origin is read again by the editor (`adoptComponentization`), which also keeps the
 * selection. The `409`s (`draft_conflict`, `draft_has_problems`, `group_uses_parameters`, `workflow_exists`) reach the
 * dialog as `ApiError`, with the text of the API.
 */
export function useComponentizeGroup(workflowId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ComponentizationRequest) =>
      dataOrError(client.POST('/v1/workflows/{id}/draft/componentizations', { params: { path: { id: workflowId } }, body })),
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (result, _body, mark) => {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) writes nothing (ADR 0015).
      if (!isSameSessionData(queryClient, mark)) return undefined;
      queryClient.setQueryData(workflowKey(result.function.id), result.function);
      void queryClient.invalidateQueries({ queryKey: workflowKey(workflowId), exact: true });
      return queryClient.invalidateQueries({ queryKey: WORKFLOW_LISTS_KEY });
    },
  });
}
