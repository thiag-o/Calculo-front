// The copy of the lists the search of Ctrl K reads (D334), invalidated while it is open: only the first page is read again
// (D368, D477).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api';
import { useStateList } from '../../states';
import { useWorkflowList } from '../../workflows';
import { API, json } from '../module.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const item = (id: string, name = id) => ({ id, name });

/** A list by cursor whose first page can change between reads; it records the cursor of each read. */
function serve(firstPage: () => { id: string; name: string }[]) {
  const reads: (string | null)[] = [];
  vi.stubGlobal('fetch', (request: Request) => {
    const cursor = new URL(request.url).searchParams.get('cursor');
    reads.push(cursor);
    if (cursor === null) return Promise.resolve(json({ items: firstPage(), next_cursor: 'second' }));
    if (cursor === 'second') return Promise.resolve(json({ items: [item('b')], next_cursor: 'third' }));
    return Promise.resolve(json({ items: [item('c')], next_cursor: null }));
  });
  return reads;
}

/** What the test reads of either list. */
interface SearchList {
  data: readonly { id: string; name: string }[] | undefined;
  hasNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
}

const lists: [string, () => SearchList][] = [
  ['workflows', () => useWorkflowList({}, { search: true })],
  ['states', () => useStateList({}, { search: true })],
];

describe.each(lists)('busca rápida de %s: invalidação com a busca aberta', (name, useList) => {
  it('relê só a primeira página e mantém as já lidas, sem repetir item', async () => {
    let first = [item('a', 'Antes')];
    const reads = serve(() => first);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </ApiProvider>
    );
    const { result } = renderHook(useList, { wrapper });
    const ids = () => result.current.data?.map((each) => each.id);
    await waitFor(() => expect(ids()).toEqual(['a']));
    await act(() => result.current.fetchNextPage());
    await act(() => result.current.fetchNextPage());
    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(reads).toEqual([null, 'second', 'third']);

    // Read again: the first page is another one now, and one of its items came from a page kept.
    first = [item('c'), item('a', 'Depois')];
    await act(() => client.invalidateQueries({ queryKey: [name, 'list'] }));

    await waitFor(() => expect(ids()).toEqual(['c', 'a', 'b']));
    expect(result.current.data?.find((each) => each.id === 'a')?.name).toBe('Depois');
    expect(reads).toEqual([null, 'second', 'third', null]);
    expect(result.current.hasNextPage).toBe(false);
  });
});
