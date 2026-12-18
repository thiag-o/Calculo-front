// Reads of the component instance (E12-26) that the properties and the Inserir componente dialog share: the interface of a
// version and the versions an instance can be pinned to. The editor does not import `workflows` for them (ADR 0105, E12-22):
// they go straight to the API, each under its own `components` key.
import { useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type ApiClient, type Schemas } from '../../../api';

/** The entries and exits of a version of a function workflow (generated from the contract). */
export type ComponentInterface = Schemas['ComponentInterface'];
export type ComponentInterfaceInput = Schemas['ComponentInterfaceInput'];
export type ComponentInterfaceOutput = Schemas['ComponentInterfaceOutput'];
/** A version of the function workflow (generated from the contract). */
export type ComponentVersion = Schemas['WorkflowVersion'];

/** The states a version can have to be pinned: the ones that were published (E12-3). */
const PINNABLE_STATUSES = ['published', 'superseded'] as const;
/** A function with more versions than this (20 per page) is read up to here: the newest come first. */
const MAX_VERSION_PAGES = 10;

export const COMPONENTS_KEY = ['components'] as const;

export function componentInterfaceKey(workflowId: string, version: number) {
  return [...COMPONENTS_KEY, workflowId, 'versions', version, 'interface'] as const;
}

export function componentVersionsKey(workflowId: string) {
  return [...COMPONENTS_KEY, workflowId, 'versions'] as const;
}

/** The interface of a version (`GET /v1/workflows/{id}/versions/{number}/interface`). */
export function fetchComponentInterface(client: ApiClient, workflowId: string, version: number, signal?: AbortSignal): Promise<ComponentInterface> {
  return dataOrError(client.GET('/v1/workflows/{id}/versions/{number}/interface', { params: { path: { id: workflowId, number: version } }, signal }));
}

/** A version never changes, so its interface is read once (`staleTime: Infinity`). Without a version there is nothing to read. */
export function useComponentInterface(workflowId: string, version: number | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: componentInterfaceKey(workflowId, version ?? 0),
    queryFn: ({ signal }) => fetchComponentInterface(client, workflowId, version!, signal),
    staleTime: Infinity,
    enabled: version !== null,
  });
}

/**
 * The versions of the function that can be chosen: `published` and `superseded` (`GET /v1/workflows/{id}/versions?status=published&status=superseded`),
 * newest first. All the pages are read, since the selector has no "load more".
 */
export function useComponentVersions(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: componentVersionsKey(workflowId),
    queryFn: async ({ signal }) => {
      const versions: ComponentVersion[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < MAX_VERSION_PAGES; page++) {
        const result: Schemas['WorkflowVersionList'] = await dataOrError(
          client.GET('/v1/workflows/{id}/versions', {
            params: { path: { id: workflowId }, query: { status: [...PINNABLE_STATUSES], ...(cursor ? { cursor } : {}) } },
            signal,
          }),
        );
        versions.push(...result.items);
        if (!result.next_cursor) break;
        cursor = result.next_cursor;
      }
      return versions;
    },
  });
}
