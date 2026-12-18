import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../api';

/** A workflow função with a published version, in the tenant's list of components (generated from the contract). */
export type ComponentSummary = Schemas['ComponentSummary'];
/** The interface of a version of a workflow função: the declared inputs and the outputs (generated from the contract). */
export type ComponentInterface = Schemas['ComponentInterface'];
export type ComponentInterfaceInput = Schemas['ComponentInterfaceInput'];
export type ComponentInterfaceOutput = Schemas['ComponentInterfaceOutput'];
/** The workflows that use a function as a component, and the latest published version of it (generated from the contract). */
export type WorkflowUsages = Schemas['WorkflowUsages'];
export type WorkflowUsage = Schemas['WorkflowUsage'];

/** Filter of the list of components. */
export interface ComponentsFilter {
  /** Part of the name (the API ignores case and accents). Empty or blank: no filter. */
  name?: string;
  /** Items per page (1 to 100). Without it, the API default. */
  limit?: number;
}

/** Cache keys of the contract (plan, E12-29): `['components', filter]`, and the interface and the usages under the workflow. */
export const COMPONENTS_KEY = ['components'] as const;

function normalizedFilter(filter: ComponentsFilter): ComponentsFilter {
  const name = filter.name?.trim() ?? '';
  return { ...(name ? { name } : {}), ...(filter.limit !== undefined ? { limit: filter.limit } : {}) };
}

export function componentsKey(filter: ComponentsFilter = {}) {
  return [...COMPONENTS_KEY, normalizedFilter(filter)] as const;
}

/** The interface of a version: `['workflows', id, 'versions', number, 'interface']`. A published version never changes. */
export function componentInterfaceKey(workflowId: string, number: number) {
  return ['workflows', workflowId, 'versions', number, 'interface'] as const;
}

/** Who uses the function: `['workflows', id, 'usages']`. */
export function workflowUsagesKey(workflowId: string) {
  return ['workflows', workflowId, 'usages'] as const;
}

/**
 * The components of the tenant (`GET /v1/components`): the workflows função with a published version, by name, paginated by
 * cursor (`fetchNextPage` brings the next page). While a new filter loads, the previous result stays on screen.
 */
export function useComponents(filter: ComponentsFilter = {}) {
  const client = useApiClient();
  const query = normalizedFilter(filter);
  return useInfiniteQuery({
    queryKey: componentsKey(query),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(client.GET('/v1/components', { params: { query: { ...query, ...(pageParam ? { cursor: pageParam } : {}) } }, signal })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    placeholderData: keepPreviousData,
  });
}

/**
 * The interface of a version of a workflow função (`GET /v1/workflows/{id}/versions/{number}/interface`). Without a version
 * (`number` null) nothing is asked.
 */
export function useComponentInterface(workflowId: string, number: number | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: componentInterfaceKey(workflowId, number ?? 0),
    enabled: number !== null,
    queryFn: ({ signal }) =>
      dataOrError(
        client.GET('/v1/workflows/{id}/versions/{number}/interface', {
          params: { path: { id: workflowId, number: number ?? 0 } },
          signal,
        }),
      ),
  });
}

/** The workflows that use this function as a component (`GET /v1/workflows/{id}/usages`), with the latest published version. */
export function useWorkflowUsages(workflowId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: workflowUsagesKey(workflowId),
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/workflows/{id}/usages', { params: { path: { id: workflowId } }, signal })),
  });
}
