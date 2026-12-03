import { useInfiniteQuery } from '@tanstack/react-query';
import { dataOrError, useApiClient, type Schemas, type operations } from '../../api';
import { sinceParam, untilParam } from '../access';
import { DRAFT_SAVED, EVENT_KINDS, type ConfigurationEntity, type ConfigurationEventType } from './eventTypes';

/** A configuration audit event (generated from the contract). */
export type ConfigurationEvent = Schemas['ConfigurationEvent'];

type ConfigurationEventsQuery = NonNullable<operations['list_configuration_events']['parameters']['query']>;

/**
 * The filters applied to the list. `from` and `until` are days (`yyyy-mm-dd`) or empty; a null `type` is "todos os eventos"
 * and a null `entity` is "todas as entidades". `entityId` comes from outside (the workflow history link).
 */
export interface ConfigurationFilters {
  type: ConfigurationEventType | null;
  entity: ConfigurationEntity | null;
  entityId: string | null;
  from: string;
  until: string;
  /** "Mostrar salvamentos do rascunho": off by default, because the draft autosave goes out every 2 s (E4-23). */
  showDraftSaves: boolean;
}

export const NO_FILTERS: ConfigurationFilters = {
  type: null,
  entity: null,
  entityId: null,
  from: '',
  until: '',
  showDraftSaves: false,
};

/** Cache keys, under `['audit', 'configuration', …]` (ADR 0015: switching tenant resets the cache). */
export const CONFIGURATION_EVENTS_KEY = ['audit', 'configuration'] as const;

export function configurationEventsKey(filters: ConfigurationFilters) {
  return [...CONFIGURATION_EVENTS_KEY, filters] as const;
}

/** The types the list asks for: the chosen one, or every type but the draft saves, or none (all) when they are shown. */
function typeParam(filters: ConfigurationFilters): ConfigurationEventType[] | undefined {
  if (filters.type) return [filters.type];
  if (filters.showDraftSaves) return undefined;
  return EVENT_KINDS.map((kind) => kind.type).filter((type) => type !== DRAFT_SAVED);
}

/** The `GET /v1/audit/configuration-events` parameters for the filters and the page cursor. */
export function buildQuery(filters: ConfigurationFilters, cursor: string | null): ConfigurationEventsQuery {
  const query: ConfigurationEventsQuery = {};
  const type = typeParam(filters);
  if (type) query.type = type;
  if (filters.entity) query.entity = [filters.entity];
  if (filters.entityId) query.entity_id = filters.entityId;
  const since = sinceParam(filters.from);
  if (since) query.since = since;
  const until = untilParam(filters.until);
  if (until) query.until = until;
  if (cursor) query.cursor = cursor;
  return query;
}

/** The tenant configuration events, from newest to oldest, paginated by cursor. */
export function useConfigurationEventList(filters: ConfigurationFilters) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: configurationEventsKey(filters),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      dataOrError(client.GET('/v1/audit/configuration-events', { params: { query: buildQuery(filters, pageParam) }, signal })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    select: (data) => data.pages.flatMap((pageResponse) => pageResponse.items),
  });
}
