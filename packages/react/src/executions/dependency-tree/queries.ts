import { useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient } from '../../api';
import { PANEL_REFRESH_MS, executionKey, isRunning } from '../api';

/**
 * The tree of composite executions (`GET /v1/executions/{id}/tree`), from the root, under `['executions', id, 'tree']`. It is
 * fetched again at the interval of the panel while any execution of the tree runs, and stops after a failed fetch.
 */
export function useExecutionTree(id: string, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: [...executionKey(id), 'tree'],
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/executions/{id}/tree', { params: { path: { id } }, signal })),
    enabled,
    refetchInterval: (query) => {
      if (query.state.status === 'error') return false;
      return query.state.data?.nodes.some((node) => isRunning(node.status)) ? PANEL_REFRESH_MS : false;
    },
  });
}
