// Reads of the dependencies (E13-41, E13-42): the workflows that can be the origin, the versions one of them can be pinned to
// and the columns and parameters of a version's result (C2). Like the component instance (ADR 0105), the editor goes straight to
// the API, each under its own key, and does not import `workflows` for them.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type ApiClient, type Schemas } from '../../api';

/** A workflow in the list of origins (generated from the contract). */
export type OriginWorkflow = Schemas['WorkflowSummary'];
/** The columns and the parameters of the result of a version (generated from the contract, C2). */
export type ResultInterface = Schemas['ResultInterface'];
/** A version of the workflow of origin (generated from the contract). */
export type OriginVersion = Schemas['WorkflowVersion'];

/** The states a version can have to be pinned: the ones that were published (E13-2). */
const PINNABLE_STATUSES = ['published', 'superseded'] as const;
/** An origin with more versions than this (20 per page) is read up to here: the newest come first. */
const MAX_VERSION_PAGES = 10;
/** How many workflows each page of the search brings. */
const PAGE_SIZE = 50;

export const DEPENDENCIES_KEY = ['dependencies'] as const;

export function originsKey(search: string) {
  return [...DEPENDENCIES_KEY, 'origins', search] as const;
}

export function originVersionsKey(workflowId: string) {
  return [...DEPENDENCIES_KEY, workflowId, 'versions'] as const;
}

export function resultInterfaceKey(workflowId: string, version: number) {
  return [...DEPENDENCIES_KEY, workflowId, 'versions', version, 'result-interface'] as const;
}

/**
 * The workflows that can be the origin of a dependency (`GET /v1/workflows?kind=batch&name=`): the batch ones that have a published
 * version (a function is a component, not an origin). `name` is the part of the name the person typed (sent trimmed; empty sends
 * nothing). `fetchNextPage` brings the next page.
 */
export function useOriginWorkflows(search: string) {
  const client = useApiClient();
  const name = search.trim();
  return useInfiniteQuery({
    queryKey: originsKey(name),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/workflows', {
          params: { query: { kind: 'batch', limit: PAGE_SIZE, ...(name ? { name } : {}), ...(pageParam ? { cursor: pageParam } : {}) } },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items).filter((workflow) => workflow.published_version !== null),
  });
}

/** The result of a version (`GET /v1/workflows/{id}/versions/{number}/result-interface`, C2). */
export function fetchResultInterface(client: ApiClient, workflowId: string, version: number, signal?: AbortSignal): Promise<ResultInterface> {
  return dataOrError(client.GET('/v1/workflows/{id}/versions/{number}/result-interface', { params: { path: { id: workflowId, number: version } }, signal }));
}

/** A version never changes, so its result is read once (`staleTime: Infinity`). Without a version there is nothing to read. */
export function useResultInterface(workflowId: string, version: number | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: resultInterfaceKey(workflowId, version ?? 0),
    queryFn: ({ signal }) => fetchResultInterface(client, workflowId, version!, signal),
    staleTime: Infinity,
    enabled: version !== null,
  });
}

/**
 * The versions of the origin that can be chosen: `published` and `superseded`
 * (`GET /v1/workflows/{id}/versions?status=published&status=superseded`), newest first. All the pages are read, since the
 * selector has no "load more".
 */
export function useOriginVersions(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: originVersionsKey(workflowId),
    queryFn: async ({ signal }) => {
      const versions: OriginVersion[] = [];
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
