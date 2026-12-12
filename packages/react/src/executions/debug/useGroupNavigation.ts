// **Anterior** and **Próximo** between the records of the same error group (E11-22): the records of the group in the reading
// order, page by page; the next page is read when the record on screen is the last one loaded.
import { useEffect, useMemo, useState } from 'react';
import type { Execution } from '../api';
import { FIRST_OF_GROUP_REASON, GROUP_FAILED_REASON, LAST_OF_GROUP_REASON, UNKNOWN_POSITION_REASON } from './messages';
import { useGroupRecords, type DebugGroup } from './queries';

const LOADING_REASON = 'Carregando os registros do grupo.';

/**
 * How many pages (50 records each) are read by themselves to find the record on screen: a record far in the group, or one
 * the filter of the group does not bring, stops here, with the position unknown.
 */
export const MAX_SEARCH_PAGES = 20;

export interface GroupNavigation {
  /** Where the record is in the group (from 1), or `null` while it is not found. */
  position: number | null;
  /** The record was not found in the pages read (or the list failed): the position is unknown, nothing to go to. */
  unknown: boolean;
  /** How many records the group has (the count of the panel). */
  total: number;
  previousReason: string | undefined;
  nextReason: string | undefined;
  previous: () => void;
  next: () => void;
  /** The list of the group failed: "Tentar de novo" reads it again; `null` otherwise. */
  retry: (() => void) | null;
}

/** The navigation in the group of `resultKey`, or `null` when the record has no error (it belongs to no group). */
export function useGroupNavigation(
  execution: Execution | undefined,
  resultKey: string,
  group: DebugGroup | null,
  onOpenRecord: (resultKey: string) => void,
): GroupNavigation | null {
  const list = useGroupRecords(execution?.id ?? '', execution ? group : null);
  const keys = useMemo(() => (list.data ?? []).flatMap((record) => (record.result_key ? [record.result_key] : [])), [list.data]);
  const index = keys.indexOf(resultKey);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  // Pages read by the search of the record on screen, counted again for each record.
  const [search, setSearch] = useState({ resultKey, pages: 0 });
  const searched = search.resultKey === resultKey ? search.pages : 0;
  const failed = list.isError;

  // The record on screen is further than the pages loaded (opened from a later page of the panel): the pages are read until
  // it, up to the limit.
  useEffect(() => {
    if (index !== -1 || !list.isSuccess || failed || !hasNextPage || isFetchingNextPage || searched >= MAX_SEARCH_PAGES) return;
    setSearch({ resultKey, pages: searched + 1 });
    void fetchNextPage();
  }, [index, list.isSuccess, failed, hasNextPage, isFetchingNextPage, fetchNextPage, searched, resultKey]);

  if (!execution || !group) return null;
  const summary = execution.error_groups.find((item) => item.node_id === group.nodeId && item.code === group.code);
  const found = index >= 0;
  const searching = !found && !failed && (list.isPending || isFetchingNextPage || (hasNextPage && searched < MAX_SEARCH_PAGES));
  const unknown = !found && !searching;
  const atEnd = found && index === keys.length - 1 && !hasNextPage;
  // The list failed before the record was found: nothing is known, nothing opens. A page that failed after it was found (the
  // next page, at the last record read) leaves the position known: **Anterior** still goes, and only **Próximo**, at the end of
  // what was read, waits for "Tentar de novo".
  const blocked = failed && !found ? GROUP_FAILED_REASON : searching ? LOADING_REASON : unknown ? UNKNOWN_POSITION_REASON : undefined;
  const lastRead = found && index === keys.length - 1;
  const previousReason = blocked ?? (index === 0 ? FIRST_OF_GROUP_REASON : undefined);
  const nextReason = blocked ?? (failed && lastRead ? GROUP_FAILED_REASON : atEnd ? LAST_OF_GROUP_REASON : isFetchingNextPage ? LOADING_REASON : undefined);

  return {
    position: found ? index + 1 : null,
    unknown,
    total: Math.max(summary?.count ?? 0, keys.length),
    previousReason,
    nextReason,
    retry: failed ? () => void list.refetch() : null,
    previous: () => {
      if (previousReason === undefined) onOpenRecord(keys[index - 1]!);
    },
    next: () => {
      if (nextReason !== undefined) return;
      if (index < keys.length - 1) {
        onOpenRecord(keys[index + 1]!);
        return;
      }
      // The last one loaded: the next page brings the next record. A failure shows in the list (`retry`), nothing opens.
      void fetchNextPage().then((result) => {
        if (result.isError) return;
        const more = (result.data ?? []).flatMap((record) => (record.result_key ? [record.result_key] : []));
        const after = more[more.indexOf(resultKey) + 1];
        if (after) onOpenRecord(after);
      });
    },
  };
}
