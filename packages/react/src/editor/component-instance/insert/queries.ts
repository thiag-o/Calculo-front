import { useInfiniteQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../../../api';
import { COMPONENTS_KEY } from '../properties/queries';

/** A function workflow with a published version, in the list of components (generated from the contract). */
export type ComponentSummary = Schemas['ComponentSummary'];

/** How many components each page brings. */
const PAGE_SIZE = 50;

/**
 * The components of the tenant (`GET /v1/components?name=`), by name: the function workflows that have a published version, with
 * that version and how many inputs and outputs it has. `name` is the part of the name the person typed (sent as it is, trimmed;
 * empty sends nothing). `fetchNextPage` brings the next page.
 */
export function useComponents(name: string) {
  const client = useApiClient();
  const search = name.trim();
  return useInfiniteQuery({
    queryKey: [...COMPONENTS_KEY, 'list', search],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/components', {
          params: { query: { limit: PAGE_SIZE, ...(search ? { name: search } : {}), ...(pageParam ? { cursor: pageParam } : {}) } },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}
