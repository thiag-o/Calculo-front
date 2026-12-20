import { useQuery } from '@tanstack/react-query';
import { completeDefinition, dataOrError, useApiClient, type CompleteDefinition, type Schemas } from '../../api';
import { executionKey } from './queries';

type AnsweredExecutionDefinition = Schemas['ExecutionDefinition'];
/** A component frozen with the execution, its definition completed. */
export type ExecutionComponent = Omit<Schemas['ExecutionComponent'], 'definition'> & { definition: CompleteDefinition };
/** The frozen definition of an execution and the draft revision it came from (generated from the contract); the definitions, and the ones of the components inside, completed. */
export type ExecutionDefinition = Omit<AnsweredExecutionDefinition, 'definition' | 'components'> & {
  definition: CompleteDefinition;
  components: { [nodeId: string]: ExecutionComponent };
};

/** The frozen definition with its own and each component's definition completed; `schema_version` stays the one of the origin. */
// The contract always brings `components` (empty before the epic 12); the tolerance only keeps a missing one from taking the screen down
// (some test mocks in executions/detail and executions/records leave it out).
export function completeExecutionDefinition(frozen: AnsweredExecutionDefinition): ExecutionDefinition {
  return {
    ...frozen,
    definition: completeDefinition(frozen.definition),
    components: Object.fromEntries(Object.entries(frozen.components ?? {}).map(([path, each]) => [path, { ...each, definition: completeDefinition(each.definition) }])),
  };
}

/** The frozen definition of the execution: `['executions', id, 'definition']`. */
export function executionDefinitionKey(id: string) {
  return [...executionKey(id), 'definition'] as const;
}

/**
 * The definition the execution ran, frozen (`GET /v1/executions/{id}/definition`, `traces.view`): it names the blocks and
 * gives the type of each value in the trace, even if the draft changed afterwards. It never changes, so it is not fetched
 * again. Without `enabled` nothing is asked.
 */
export function useExecutionDefinition(id: string, enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: executionDefinitionKey(id),
    queryFn: async ({ signal }) => completeExecutionDefinition(await dataOrError(client.GET('/v1/executions/{id}/definition', { params: { path: { id } }, signal }))),
    enabled,
    staleTime: Infinity,
  });
}
