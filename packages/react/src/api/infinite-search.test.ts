import type { InfiniteData } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { searchPage, uniqueById } from './infinite-search';

interface Page {
  name: string;
  next_cursor: string | null;
}

/** Two pages already read: the first one led to the second by the cursor "c1". */
const kept: InfiniteData<Page, string | null> = {
  pageParams: [null, 'c1'],
  pages: [
    { name: 'first', next_cursor: 'c1' },
    { name: 'second', next_cursor: 'c2' },
  ],
};

describe('Página da busca rápida', () => {
  it('sem nada lido, vai à API', async () => {
    const page: Page = { name: 'new', next_cursor: 'x' };
    const read = vi.fn().mockResolvedValue(page);

    await expect(searchPage<Page>(undefined, null, read)).resolves.toBe(page);
    expect(read).toHaveBeenCalledOnce();
  });

  it('relê a primeira página e mantém o cursor que levou à segunda', async () => {
    const read = vi.fn().mockResolvedValue({ name: 'new', next_cursor: 'changed' });

    await expect(searchPage<Page>(kept, null, read)).resolves.toEqual({ name: 'new', next_cursor: 'c1' });
  });

  it('uma página seguinte já lida não vai à API', async () => {
    const read = vi.fn();

    await expect(searchPage<Page>(kept, 'c1', read)).resolves.toBe(kept.pages[1]);
    expect(read).not.toHaveBeenCalled();
  });

  it('uma página ainda não lida vai à API e fica com o próprio cursor', async () => {
    const page: Page = { name: 'third', next_cursor: 'c3' };

    await expect(searchPage<Page>(kept, 'c2', () => Promise.resolve(page))).resolves.toBe(page);
  });

  it('com uma página só lida, a relida traz o cursor novo', async () => {
    const one: InfiniteData<Page, string | null> = { pageParams: [null], pages: [kept.pages[0]!] };
    const page: Page = { name: 'new', next_cursor: null };

    await expect(searchPage<Page>(one, null, () => Promise.resolve(page))).resolves.toBe(page);
  });
});

describe('Itens sem repetição', () => {
  it('fica com o primeiro de cada id, na ordem', () => {
    const items = [
      { id: 'a', name: 'newer' },
      { id: 'b', name: 'other' },
      { id: 'a', name: 'older' },
    ];

    expect(uniqueById(items)).toEqual([items[0], items[1]]);
  });

  it('com a lista vazia, devolve vazia', () => {
    expect(uniqueById([])).toEqual([]);
  });
});
