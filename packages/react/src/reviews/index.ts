// Vertical "reviews" (ADR 0003, ADR 0089): the tenant screen Revisões (`/reviews`), the versions waiting for a decision and
// the decided ones. This file is the vertical's public interface; the rest of the folder is private.

// The whole screen (E10-33): the module hands in how a version opens (its route is `/workflows/:id/versions/:number`).
export { Reviews } from './Reviews';
export type { ReviewsProps } from './Reviews';
export { REVIEWS_PATH } from './routes';

// The cache key (`['reviews', filter]`) and the query, for whoever needs to read the versions of the tenant again.
export { REVIEWS_KEY, reviewsKey, useReviews } from './queries';
export type { ReviewsFilter, TenantVersion, TenantVersionStatus } from './queries';
