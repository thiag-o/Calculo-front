import type { InfiniteData } from '@tanstack/react-query';

/**
 * A page of the search of Ctrl K when its list is read again after an invalidation: only the first page goes to the API, and
 * the ones already read are kept (D368, D477). The first page keeps the cursor that led to the second, so the chain stays.
 */
export async function searchPage<Page extends { next_cursor: string | null }>(
  kept: InfiniteData<Page, string | null> | undefined,
  cursor: string | null,
  read: () => Promise<Page>,
): Promise<Page> {
  if (kept === undefined) return read();
  const index = kept.pageParams.indexOf(cursor);
  if (index > 0) return kept.pages[index]!;
  const page = await read();
  const second = kept.pageParams[1];
  return index === 0 && second !== undefined ? { ...page, next_cursor: second } : page;
}

/** Each item once: the first page read again may bring one that a kept page has too (the first one is the newer). */
export function uniqueById<Item extends { id: string }>(items: readonly Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
}
