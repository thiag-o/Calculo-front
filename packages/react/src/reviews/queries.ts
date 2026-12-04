import { useInfiniteQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas } from '../api';

/** A version of any workflow of the tenant, with its `workflow` (generated from the contract). */
export type TenantVersion = Schemas['WorkflowVersion'];
/** `in_review`, `approved`, `published`, `superseded` or `returned` (generated from the contract). */
export type TenantVersionStatus = Schemas['WorkflowVersionStatus'];

/** What a section of Revisões asks for: the states of the versions (`?status=in_review&status=approved`). */
export interface ReviewsFilter {
  status: readonly TenantVersionStatus[];
}

/** The cache root of Revisões (E10-33): `['reviews', filter]`. */
export const REVIEWS_KEY = ['reviews'] as const;

export function reviewsKey(filter: ReviewsFilter) {
  return [...REVIEWS_KEY, { status: [...filter.status] }] as const;
}

/**
 * The versions of the tenant (`GET /v1/versions`), newest first by the submission, 20 per page, with the workflow of each:
 * `fetchNextPage` brings the next page. One query per section, keyed by its filter. The decisions of the version screen live
 * under `['workflows', …]`, so this key is not invalidated by them: the screen reads it again every time it mounts.
 */
export function useReviews(filter: ReviewsFilter) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: reviewsKey(filter),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(
        client.GET('/v1/versions', {
          params: { query: { status: [...filter.status], ...(pageParam ? { cursor: pageParam } : {}) } },
          signal,
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}
