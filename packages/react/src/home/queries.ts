import { useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient } from '../api';
import type { WorkflowVersion } from '../workflows';

type VersionStatus = 'in_review' | 'approved';

/** Every query of the Home lives under this prefix. */
export const HOME_KEY = ['home'] as const;

/**
 * The versions that wait for the person (E10-33): the ones `in_review` for who has `versions.approve` and the `approved`
 * ones for who has `versions.publish` (`GET /v1/versions`, the first page, newest first). Without either state, no request.
 * The key carries the states, so a person with both permissions has one list.
 */
export function useVersionsAwaiting(statuses: readonly VersionStatus[]) {
  const client = useApiClient();
  return useQuery({
    queryKey: [...HOME_KEY, 'versions', ...statuses],
    enabled: statuses.length > 0,
    queryFn: ({ signal }): Promise<WorkflowVersion[]> =>
      dataOrError(client.GET('/v1/versions', { params: { query: { status: [...statuses] } }, signal })).then(
        (page) => page.items,
      ),
  });
}
