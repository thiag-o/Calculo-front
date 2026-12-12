import { type QueryClient, skipToken, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { dataOrError, useApiClient, type Schemas } from '../api';
import { isSameSessionData, sessionDataMark } from '../session';

export type Notification = Schemas['Notification'];
export type NotificationList = Schemas['NotificationList'];

/** The bell asks the API again every 30 s (E7-27, E7-13). */
export const NOTIFICATIONS_REFRESH_MS = 30_000;

/** Every query of the vertical lives under this prefix. */
export const NOTIFICATIONS_KEY = ['notifications'] as const;
/** The first page of the alerts (the newest 20), with the unread count of the person. */
export const NOTIFICATION_LIST_KEY = [...NOTIFICATIONS_KEY, 'list'] as const;

/**
 * The alerts whose action is still pending (`GET /v1/notifications?needs_action=true`, first page): the "Precisa de você" of
 * the Início (E11-25). The API decides which ones are pending, when it reads them.
 */
export const NEEDS_ACTION_KEY = [...NOTIFICATIONS_KEY, 'needs-action'] as const;

/** The size of a page of the API: the first page of the pending alerts is read until it has this many. */
const NEEDS_ACTION_PAGE_SIZE = 20;
/** The most calls one read of the pending alerts makes while following the cursor (the scan ceiling of the API, D170). */
export const NEEDS_ACTION_MAX_READS = 5;

/**
 * What the person found by searching further back than the first read of the pending alerts (**Procurar nos mais antigos**):
 * the alerts found so far and where the next search goes on. Kept apart from `NEEDS_ACTION_KEY`, so the 30 s refresh of the
 * first read neither erases it nor reads it all again.
 */
export const NEEDS_ACTION_OLDER_KEY = [...NOTIFICATIONS_KEY, 'needs-action-older'] as const;

/** The key of the search that fills `NEEDS_ACTION_OLDER_KEY`: a marking finds the ones still running by it. */
const SEARCH_OLDER_KEY = [...NOTIFICATIONS_KEY, 'search-older'] as const;

/** The key of the two "marcar como lido" mutations: while one runs, the 30 s refresh waits. */
const MARKING_KEY = [...NOTIFICATIONS_KEY, 'marking'] as const;

/**
 * The tenant alerts (`GET /v1/notifications`, first page: the newest 20) with `unread_count`, fetched again every 30 s.
 * The refresh stops after a failed fetch, even with older data in the cache (ADR 0067): the bell says the update failed
 * and offers "Tentar de novo", which starts it again, and nothing else does (a "marcar como lido" leaves a list in error
 * as it is, see `listFailed`). It also waits while a "marcar como lido" is pending, so a refresh read before the marking
 * does not undo the alert read on screen. Errors are `ApiError` (`403 no_permission`).
 */
export function useNotifications() {
  const client = useApiClient();
  const marking = useIsMutating({ mutationKey: MARKING_KEY }) > 0;
  return useQuery({
    queryKey: NOTIFICATION_LIST_KEY,
    queryFn: ({ signal }) => dataOrError(client.GET('/v1/notifications', { signal })),
    refetchInterval: (query) => (query.state.status === 'error' || marking ? false : NOTIFICATIONS_REFRESH_MS),
  });
}

/**
 * The alerts that still wait for the person (`GET /v1/notifications?needs_action=true`, the first page: up to 20, newest
 * first), for the "Precisa de você" of the Início (E11-25). The API looks at a limited number of alerts in each call, so a page
 * may come with fewer items than the limit, even none, and a `next_cursor` (D170): the read follows the cursor until it has
 * a page of 20, or the cursor ends, or it made 5 calls; the answer has all the items found and the last `next_cursor`.
 * Fetched again every 30 s, like the bell, and stops after a failure (ADR 0067): the Início offers "Tentar de novo".
 * `enabled` false (no `executions.view`): no request.
 */
export function useNeedsActionNotifications(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: NEEDS_ACTION_KEY,
    enabled,
    queryFn: async ({ signal }) => {
      let page = await dataOrError(client.GET('/v1/notifications', { params: { query: { needs_action: true } }, signal }));
      let items = page.items;
      for (let reads = 1; reads < NEEDS_ACTION_MAX_READS && page.next_cursor !== null && items.length < NEEDS_ACTION_PAGE_SIZE; reads += 1) {
        const cursor = page.next_cursor;
        page = await dataOrError(client.GET('/v1/notifications', { params: { query: { needs_action: true, cursor } }, signal }));
        items = [...items, ...page.items];
      }
      return { ...page, items };
    },
    refetchInterval: (query) => (query.state.status === 'error' ? false : NOTIFICATIONS_REFRESH_MS),
  });
}

/** The alerts found in older pages and the cursor to go on from (`null`: the history ended). */
interface OlderNeedsAction {
  items: Notification[];
  next_cursor: string | null;
}

/** One search for older alerts, while it runs. */
interface OlderSearch {
  /** The cursor of its first page. */
  from: string;
  /** Aborted when the screen that started it is left: the calls stop, and nothing that arrives after that is kept. */
  signal: AbortSignal;
  /** The alerts marked as read since it started (`null`: all of them), filled in by the markings (`dropReadFromOlder`). */
  readMeanwhile: Set<string | null>;
}

/** What one search for older alerts found: how many alerts, and whether the history still goes on. */
export interface OlderSearchOutcome {
  found: number;
  more: boolean;
}

/**
 * **Procurar nos mais antigos** (E11-25): when the first read of the pending alerts found nothing and the API still has a
 * cursor, each call reads up to 5 more pages from the cursor (it stops earlier with a page of 20 alerts, like the first
 * read) and adds what it found to the list. `head` is the first read; the answer has:
 * - `items`: the alerts found by the searches, without the ones the first read already has;
 * - `nextCursor`: where the next search goes on: the first read's cursor until a search is made, then the cursor of the last
 *   page read; `null` when the history ended (or the first read itself reached its end);
 * - `search`, `isSearching`, `error` (the last search failed: nothing was kept, the next one repeats the same pages) and
 *   `outcome` (what the last search found).
 * The result lives in the cache under `NEEDS_ACTION_OLDER_KEY` and only while a screen watches it: leaving the Início, a
 * sign-out, another person or a tenant switch clear it, and an answer that arrives after that is dropped (ADR 0015). Leaving
 * also aborts the search on its way, which is not a failure. An alert read while a search runs does not come back with it.
 */
export function useOlderNeedsAction(head: NotificationList | undefined) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const stored = useQuery<OlderNeedsAction>({ queryKey: NEEDS_ACTION_OLDER_KEY, queryFn: skipToken, gcTime: 0 });
  const older = stored.data;
  const headIds = new Set((head?.items ?? []).map((notification) => notification.id));
  const items = (older?.items ?? []).filter((notification) => !headIds.has(notification.id));
  const nextCursor = head === undefined || head.next_cursor === null ? null : older ? older.next_cursor : head.next_cursor;

  // One per mount of the screen: a search belongs to the visit that started it, even when the person is back already (the new
  // visit watches the same cache entry). `running` is the search of this visit, known at once: the button is only busy after
  // the mutation tells the screen, and a second click may come before that.
  const [ownVisit] = useState(() => ({ leaving: new AbortController(), running: null as OlderSearch | null }));

  const searching = useMutation({
    mutationKey: SEARCH_OLDER_KEY,
    // A mutation gets no `signal` from TanStack Query: the one of the visit comes with the search.
    mutationFn: async ({ from, signal, readMeanwhile }: OlderSearch): Promise<OlderNeedsAction> => {
      let found: Notification[] = [];
      let cursor: string | null = from;
      for (let reads = 0; reads < NEEDS_ACTION_MAX_READS && cursor !== null && found.length < NEEDS_ACTION_PAGE_SIZE; reads += 1) {
        signal.throwIfAborted();
        const page: NotificationList = await dataOrError(
          client.GET('/v1/notifications', { params: { query: { needs_action: true, cursor } }, signal }),
        );
        found = [...found, ...page.items];
        cursor = page.next_cursor;
      }
      return { items: withoutRead(found, readMeanwhile), next_cursor: cursor };
    },
    onMutate: () => sessionDataMark(queryClient),
    onSuccess: (read, { signal }, mark) => {
      // The screen was left (even if the person came back) or the session changed: the answer is dropped.
      if (signal.aborted || !isSameSessionData(queryClient, mark)) return;
      queryClient.setQueryData<OlderNeedsAction>(NEEDS_ACTION_OLDER_KEY, (previous) => {
        const kept = new Set((previous?.items ?? []).map((notification) => notification.id));
        return {
          items: [...(previous?.items ?? []), ...read.items.filter((notification) => !kept.has(notification.id))],
          next_cursor: read.next_cursor,
        };
      });
    },
    onSettled: (_read, _error, search) => {
      // A search of a visit that is over ends without letting go of the one of this visit.
      if (ownVisit.running === search) ownVisit.running = null;
    },
  });

  // Leaving ends the visit: its search is aborted and forgotten, even if it takes long to end, so a screen that was only hidden
  // comes back neither busy nor in error. An effect that runs again (StrictMode, a screen shown again) starts a new visit.
  const { reset } = searching;
  useEffect(() => {
    if (ownVisit.leaving.signal.aborted) ownVisit.leaving = new AbortController();
    return () => {
      ownVisit.leaving.abort();
      ownVisit.running = null;
      reset();
    };
  }, [ownVisit, reset]);

  // The failure stays while the retry runs, so the "Tentar de novo" that started it keeps its place (and the focus).
  const [lastFailure, setLastFailure] = useState<unknown>(null);
  const failure: unknown = searching.error;
  if (!searching.isPending && failure !== lastFailure) setLastFailure(failure);
  const error = searching.isPending ? lastFailure : failure;

  // The same object until the next search ends: the screen moves the focus once per search, not once per render.
  const { data: searched } = searching;
  const outcome = useMemo<OlderSearchOutcome | null>(
    () => (searched ? { found: searched.items.length, more: searched.next_cursor !== null } : null),
    [searched],
  );
  return {
    items,
    nextCursor,
    search: () => {
      if (nextCursor === null || ownVisit.running !== null) return;
      const next: OlderSearch = { from: nextCursor, signal: ownVisit.leaving.signal, readMeanwhile: new Set() };
      ownVisit.running = next;
      searching.mutate(next);
    },
    isSearching: searching.isPending,
    error,
    outcome,
  };
}

/**
 * Whether the list is in error (its last fetch failed). Writing it or reading it again would turn it back to `success` and
 * start the refresh again, behind the back of the bell, which shows the failure and has "Tentar de novo" for that (ADR 0067).
 */
function listFailed(queryClient: QueryClient): boolean {
  return queryClient.getQueryState(NOTIFICATION_LIST_KEY)?.status === 'error';
}

/**
 * Before marking: takes the session data mark (ADR 0049) and cancels a refresh in flight, so an answer read before the
 * marking does not bring the alert back as unread.
 */
async function stopRefresh(queryClient: QueryClient) {
  const mark = sessionDataMark(queryClient);
  await queryClient.cancelQueries({ queryKey: NOTIFICATION_LIST_KEY, exact: true });
  return mark;
}

/** Writes the list with the given alerts read; the unread count goes down by the ones that were unread. */
function markInCache(queryClient: QueryClient, read: (notification: Notification) => boolean) {
  if (listFailed(queryClient)) return;
  queryClient.setQueryData<NotificationList>(NOTIFICATION_LIST_KEY, (list) => {
    if (!list) return list;
    let newlyRead = 0;
    const items = list.items.map((notification) => {
      if (notification.read || !read(notification)) return notification;
      newlyRead += 1;
      return { ...notification, read: true };
    });
    return { ...list, items, unread_count: Math.max(0, list.unread_count - newlyRead) };
  });
}

/** Writes the list with every alert read and no unread left: `{all: true}` reaches the alerts beyond this page too. */
function markAllInCache(queryClient: QueryClient) {
  if (listFailed(queryClient)) return;
  queryClient.setQueryData<NotificationList>(NOTIFICATION_LIST_KEY, (list) => {
    if (!list) return list;
    const items = list.items.map((notification) =>
      notification.read ? notification : { ...notification, read: true },
    );
    return { ...list, items, unread_count: 0 };
  });
}

/**
 * Reads the list again once a marking is settled (a failure brings the alert back as unread), unless the list is in error.
 * The pending alerts are read again too: a `pre_validation_alert` stops waiting for the person once it is read. A pending list
 * in error is left as it is, like the bell's: its "Tentar de novo" starts it again.
 */
function refetchList(queryClient: QueryClient, mark: number | undefined) {
  if (!isSameSessionData(queryClient, mark)) return;
  if (queryClient.getQueryState(NEEDS_ACTION_KEY)?.status !== 'error') {
    void queryClient.invalidateQueries({ queryKey: NEEDS_ACTION_KEY, exact: true });
  }
  if (listFailed(queryClient)) return;
  void queryClient.invalidateQueries({ queryKey: NOTIFICATION_LIST_KEY, exact: true });
}

/**
 * The alerts that still wait for the person after the ones in `read` were marked as read (`null` among them: all were). A
 * `pre_validation_alert` stops waiting once it is read; the other kinds keep waiting (`listing.py` of the API).
 */
function withoutRead(notifications: Notification[], read: ReadonlySet<string | null>): Notification[] {
  return notifications.filter(
    (notification) => !(notification.kind === 'pre_validation_alert' && (read.has(null) || read.has(notification.id))),
  );
}

/**
 * Takes the alert just read (`id`, or every one with `null`) out of what the search for older alerts found, and tells the
 * searches still running: a page they read before the marking brings the alert as pending.
 */
function dropReadFromOlder(queryClient: QueryClient, id: string | null) {
  for (const search of queryClient.getMutationCache().findAll({ mutationKey: SEARCH_OLDER_KEY, status: 'pending' })) {
    (search.state.variables as OlderSearch | undefined)?.readMeanwhile.add(id);
  }
  queryClient.setQueryData<OlderNeedsAction>(NEEDS_ACTION_OLDER_KEY, (older) =>
    older ? { ...older, items: withoutRead(older.items, new Set([id])) } : older,
  );
}

/**
 * Marks one alert as read (`POST /v1/notifications/read` with `{ids: [id]}`), when it is opened. The cache changes at
 * once (the person is already on the way to the execution); the list is fetched again when the answer arrives, so a
 * failure brings the alert back as unread.
 */
export function useMarkNotificationRead() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: MARKING_KEY,
    mutationFn: (id: string) =>
      dataOrError(client.POST('/v1/notifications/read', { body: { ids: [id] } })),
    onMutate: async (id) => {
      const mark = await stopRefresh(queryClient);
      if (isSameSessionData(queryClient, mark)) markInCache(queryClient, (notification) => notification.id === id);
      return mark;
    },
    onSuccess: (_data, id, mark) => {
      if (isSameSessionData(queryClient, mark)) dropReadFromOlder(queryClient, id);
    },
    onSettled: (_data, _error, _id, mark) => refetchList(queryClient, mark),
  });
}

/**
 * "Marcar todos como lidos" (`POST /v1/notifications/read` with `{all: true}`): all the tenant alerts, in every page.
 * The cache changes only after the `204`; an error stays with the caller (the bell shows it).
 */
export function useMarkAllNotificationsRead() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: MARKING_KEY,
    mutationFn: () => dataOrError(client.POST('/v1/notifications/read', { body: { all: true } })),
    onMutate: () => stopRefresh(queryClient),
    onSuccess: (_data, _variables, mark) => {
      if (!isSameSessionData(queryClient, mark)) return;
      markAllInCache(queryClient);
      dropReadFromOlder(queryClient, null);
    },
    onSettled: (_data, _error, _variables, mark) => refetchList(queryClient, mark),
  });
}
