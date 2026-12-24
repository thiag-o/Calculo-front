// The search of Ctrl K (E11-25, D334): the results by group and the filter by name, done in the browser over the pages read.

/** The groups of the search, in the order they show. */
export type CommandGroup = 'screens' | 'workflows' | 'states' | 'datasets';

export const GROUP_LABELS: Readonly<Record<CommandGroup, string>> = {
  screens: 'Telas',
  workflows: 'Workflows',
  states: 'Estados',
  datasets: 'Datasets',
};

export const GROUP_ORDER: readonly CommandGroup[] = ['screens', 'workflows', 'states', 'datasets'];

/** One result: what it is called and where it goes (a module route). */
export interface CommandItem {
  group: CommandGroup;
  id: string;
  label: string;
  path: string;
}

/** How many workflows and how many states the search reads, at most (D334). */
export const SEARCH_LIMIT = 1000;

/** The last line of a group that has more than `SEARCH_LIMIT` items, before the name of the list it takes to. */
export const MORE_ITEMS_TEXT = 'Há mais itens. Procure na ';
export const MORE_ITEMS_LISTS = {
  workflows: { name: 'lista de workflows', path: '/workflows' },
  states: { name: 'lista de Estados', path: '/states' },
} as const;

/** The text compared: without accents and in lower case, so "camp" finds "Campanha" and "pontuacao" finds "Pontuação". */
export function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

/** The items whose name has the typed text anywhere (`""`: all of them), keeping the order. */
export function filterItems(items: readonly CommandItem[], query: string): CommandItem[] {
  const wanted = searchable(query.trim());
  if (wanted === '') return [...items];
  return items.filter((item) => searchable(item.label).includes(wanted));
}

/** Ctrl K, or ⌘K on the Mac: the shortcut that opens the search (estilos.md §11). Another modifier together is another shortcut. */
export function isSearchShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
}

/** Whether the person is on a Mac, where the shortcut is shown as ⌘K. */
export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
}
