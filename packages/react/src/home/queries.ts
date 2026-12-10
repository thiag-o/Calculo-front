import { useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient } from '../api';
import type { WorkflowVersion } from '../workflows';

type VersionStatus = 'in_review' | 'approved';

/** Every query of the Home lives under this prefix. */
export const HOME_KEY = ['home'] as const;

/**
 * The versions that wait for the person (E10-33, `GET /v1/versions`, the first page, newest first): the `approved` ones for
 * who has `versions.publish`, and the `in_review` ones for who approves but cannot read the alerts (no `executions.view`);
 * with it, a version in review comes as an alert (`version_submitted`, E11-25). Without any state, no request. The key
 * carries the states.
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
