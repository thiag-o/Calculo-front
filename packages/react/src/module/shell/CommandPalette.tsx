import * as RadixDialog from '@radix-ui/react-dialog';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { Text, useFluxoPortal } from '../../design-system';
import { useDatasetList } from '../../catalog';
import { statesPath, useStateList } from '../../states';
import { useWorkflowList } from '../../workflows';
import type { ScreenDefinition } from '../screens';
import {
  GROUP_LABELS,
  GROUP_ORDER,
  MORE_ITEMS_LISTS,
  MORE_ITEMS_TEXT,
  SEARCH_LIMIT,
  filterItems,
  isMac,
  isSearchShortcut,
  type CommandGroup,
  type CommandItem,
} from './commandSearch';
import './command-palette.css';

/** What a list of the search has: its items once read, or that it is still loading or failed. */
interface SourceResult {
  status: 'pending' | 'error' | 'success';
  items: readonly CommandItem[];
  /** There are pages still to read (under the limit). */
  more?: boolean;
  /** There are more items than the search reads. */
  truncated?: boolean;
}

type ReportSource = (group: CommandGroup, result: SourceResult) => void;

/** One line of the results: a result, or the one that says there are more and takes to the list (`list`: its name). */
type PaletteOption = CommandItem & { key: string; list?: string };

const PENDING: SourceResult = { status: 'pending', items: [] };

/** The shortcut as the person types it: "⌘K" on the Mac, "Ctrl K" elsewhere. */
export function shortcutText(): string {
  return isMac() ? '⌘K' : 'Ctrl K';
}

/**
 * Listens to Ctrl K (⌘K on the Mac) on the document of the module and calls `onOpen` (E11-25). In the shell the module is the
 * page; embedded, only when the host asked for it (`commandPalette`), so it does not take the host's own shortcut. A
 * shortcut someone already handled (`defaultPrevented`) is left alone.
 */
export function useSearchShortcut(reference: RefObject<HTMLElement | null>, enabled: boolean, onOpen: () => void) {
  const latest = useRef(onOpen);
  useEffect(() => {
    latest.current = onOpen;
  });
  useEffect(() => {
    const element = reference.current;
    if (!enabled || element === null) return undefined;
    const target = element.ownerDocument;
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isSearchShortcut(event)) return;
      event.preventDefault();
      latest.current();
    };
    target.addEventListener('keydown', listener);
    return () => target.removeEventListener('keydown', listener);
  }, [reference, enabled]);
}

/** Lucide `search`, 16px. */
function SearchIcon() {
  return (
    <svg
      className="fc-command-icon"
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export interface SearchButtonProps {
  onOpen: () => void;
  /** Only the icon (a narrow bar): the name stays for the screen reader. */
  compact?: boolean;
}

/** The search of the content bar (estilos.md §7.2 and §9): a field-like button with the magnifier and the `kbd` "Ctrl K". */
export function SearchButton({ onOpen, compact = false }: SearchButtonProps) {
  const shortcut = shortcutText();
  return (
    <button
      type="button"
      className={['fc-command-trigger', compact ? 'fc-command-trigger-compact' : null].filter(Boolean).join(' ')}
      aria-label="Buscar"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={onOpen}
    >
      <SearchIcon />
      {compact ? null : (
        <>
          <span className="fc-command-trigger-text">Buscar</span>
          <kbd className="fc-command-kbd">{shortcut}</kbd>
        </>
      )}
    </button>
  );
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The screens the person can see: the "Telas" group, and which lists can be searched (Workflows, Estados, Catálogo). */
  screens: readonly ScreenDefinition[];
}

/**
 * The search of Ctrl K (E11-25, estilos.md §11 and §12): a dialog with a field and the results by name, in Telas (the menu),
 * Workflows, Estados and Datasets, over the lists that already exist, filtered in the browser (only the ones the person can
 * open). Typing reads the rest of the pages of workflows and states, up to `SEARCH_LIMIT` of each (D334); closing cancels.
 * Arrows move, Enter opens, Esc closes; the focus goes back to where it was.
 */
export function CommandPalette({ open, onOpenChange, screens }: CommandPaletteProps) {
  const portal = useFluxoPortal();
  // The element that had the focus before the search, to give it back on closing (there is no trigger: Ctrl K opens it too).
  const previous = useRef<HTMLElement | null>(null);

  return (
    <RadixDialog.Root open={open && portal !== null} onOpenChange={onOpenChange}>
      {portal && (
        <RadixDialog.Portal container={portal}>
          <RadixDialog.Overlay className="fc-command-backdrop" />
          <RadixDialog.Content
            className="fc-command"
            aria-describedby={undefined}
            onOpenAutoFocus={() => {
              // Called before the focus moves into the search: the active element is still the one the person was on.
              const active = portal.ownerDocument.activeElement;
              previous.current = active instanceof HTMLElement ? active : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const target = previous.current;
              previous.current = null;
              if (target?.isConnected) target.focus();
            }}
          >
            <RadixDialog.Title className="fc-command-title">Buscar</RadixDialog.Title>
            <PaletteBody screens={screens} onClose={() => onOpenChange(false)} />
          </RadixDialog.Content>
        </RadixDialog.Portal>
      )}
    </RadixDialog.Root>
  );
}

function PaletteBody({ screens, onClose }: { screens: readonly ScreenDefinition[]; onClose: () => void }) {
  const navigate = useNavigate();
  const id = useId();
  const listId = `${id}-resultados`;
  const [query, setQuery] = useState('');
  // The marked option, by identity: pages arriving above it do not move the mark.
  const [marked, setMarked] = useState<string | null>(null);
  // From the first letter on, the pages that are missing are read; only closing the search stops it.
  const [reading, setReading] = useState(false);
  const [sources, setSources] = useState<Partial<Record<CommandGroup, SourceResult>>>({});
  const allowed = new Set(screens.map((screen) => screen.id));

  const screenItems = useMemo<CommandItem[]>(
    () => screens.map((screen) => ({ group: 'screens', id: screen.id, label: screen.label, path: `/${screen.path}` })),
    [screens],
  );
  const report: ReportSource = useMemo(
    () => (group, result) => setSources((current) => (current[group] === result ? current : { ...current, [group]: result })),
    [],
  );

  const groups = GROUP_ORDER.flatMap((group) => {
    const source: SourceResult | undefined = group === 'screens' ? { status: 'success', items: screenItems } : sources[group];
    if (source === undefined) return [];
    const loading = source.status === 'pending' || (source.status === 'success' && reading && source.more === true);
    const items = filterItems(source.items, query);
    const options: PaletteOption[] = items.map((item) => ({ ...item, key: `${group}-${item.id}` }));
    if (source.truncated && (group === 'workflows' || group === 'states')) {
      const { name, path } = MORE_ITEMS_LISTS[group];
      options.push({ group, id: 'more', key: `${group}:more`, label: MORE_ITEMS_TEXT, path, list: name });
    }
    return [{ group, status: source.status, loading, matches: items.length, options }];
  });
  const options = groups.flatMap((group) => group.options);
  const matches = groups.reduce((total, group) => total + group.matches, 0);
  // Without a mark of its own, the first result is marked, never the line of the limit while there is a result. That line is
  // only kept as the mark when the person goes to it.
  const chosen = options.findIndex((option) => option.key === marked);
  const firstResult = options.findIndex((option) => !option.list);
  const current = chosen !== -1 ? chosen : Math.max(firstResult, 0);
  const kept = chosen !== -1 || firstResult !== -1 ? (options[current]?.key ?? null) : null;
  if (kept !== marked) setMarked(kept);
  const optionId = (index: number) => `${id}-opcao-${index}`;

  function choose(item: CommandItem | undefined) {
    if (!item) return;
    onClose();
    void navigate(item.path);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (options.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      setMarked(options[next]?.key ?? null);
      // The options are already on the page: the list scrolls to the one being marked (D368).
      event.currentTarget.ownerDocument.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(options[current]);
    }
  }

  const loading = groups.some((group) => group.loading);
  const failed = groups.filter((group) => group.status === 'error').map((group) => GROUP_LABELS[group.group].toLowerCase());
  let index = -1;

  return (
    <>
      {allowed.has('workflows') ? <WorkflowsSource report={report} reading={reading} /> : null}
      {allowed.has('states') ? <StatesSource report={report} reading={reading} /> : null}
      {allowed.has('catalog') ? <DatasetsSource report={report} /> : null}

      <div className="fc-command-field">
        <SearchIcon />
        <input
          className="fc-command-input"
          type="text"
          role="combobox"
          aria-label="Buscar workflows, estados, datasets e telas"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={options.length > 0 ? optionId(current) : undefined}
          placeholder="Buscar workflows, estados, datasets e telas"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setMarked(null);
            if (event.target.value.trim() !== '') setReading(true);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd className="fc-command-kbd">Esc</kbd>
      </div>

      <div id={listId} role="listbox" aria-label="Resultados" className="fc-command-list">
        {groups.map(({ group, options: items }) =>
          items.length === 0 ? null : (
            <div key={group} role="group" aria-labelledby={`${id}-${group}`} className="fc-command-group">
              <div id={`${id}-${group}`} role="presentation" className="fc-command-group-label">
                {GROUP_LABELS[group]}
              </div>
              {items.map((item) => {
                index += 1;
                const position = index;
                return (
                  <div
                    key={item.key}
                    id={optionId(position)}
                    role="option"
                    aria-selected={position === current}
                    className={item.list ? 'fc-command-option fc-command-option-more' : 'fc-command-option'}
                    onMouseMove={() => {
                      if (position !== current) setMarked(item.key);
                    }}
                    onClick={() => choose(item)}
                  >
                    {item.list ? (
                      <span>
                        {item.label}
                        <span className="fc-command-option-link">{item.list}</span>.
                      </span>
                    ) : (
                      <span className="fc-command-option-label">{item.label}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ),
        )}
      </div>

      <div className="fc-command-status" role="status">
        {matches === 0 && !loading ? (
          <Text as="p" variant="label-13" emphasis="secondary">
            {query.trim() === '' ? 'Nada para buscar.' : `Nada encontrado para "${query.trim()}".`}
          </Text>
        ) : null}
        {loading ? (
          <Text as="p" variant="label-13" emphasis="secondary">
            Carregando as listas…
          </Text>
        ) : null}
        {failed.length > 0 ? (
          <Text as="p" variant="label-13" emphasis="secondary">
            {`Não foi possível carregar ${failed.join(', ')}. A busca mostra só o resto.`}
          </Text>
        ) : null}
      </div>
    </>
  );
}

/** Tells the palette what a list has, each time it changes. */
function useReport(report: ReportSource, group: CommandGroup, result: SourceResult) {
  useEffect(() => {
    report(group, result);
  }, [report, group, result]);
}

function sourceResult(status: 'pending' | 'error' | 'success', items: readonly CommandItem[] | undefined): SourceResult {
  if (items !== undefined) return { status: 'success', items };
  return status === 'error' ? { status: 'error', items: [] } : PENDING;
}

/** What a paginated list of the search reads: an infinite query of workflows or states. */
interface PagedList<T> {
  status: 'pending' | 'error' | 'success';
  data: readonly T[] | undefined;
  hasNextPage: boolean;
  isFetching: boolean;
  isError: boolean;
  fetchNextPage: () => Promise<unknown>;
}

/**
 * The items of a paginated list as the palette shows them, reading the next page, one at a time, while `reading` and up to
 * `SEARCH_LIMIT` items (D334). A page that fails stops the reading and keeps what was read.
 */
function usePagedSource<T>(list: PagedList<T>, reading: boolean, toItem: (entry: T) => CommandItem): SourceResult {
  const { status, data, hasNextPage, isFetching, isError, fetchNextPage } = list;
  const more = hasNextPage && (data?.length ?? 0) < SEARCH_LIMIT;

  useEffect(() => {
    if (reading && more && !isFetching && !isError) void fetchNextPage();
  }, [reading, more, isFetching, isError, fetchNextPage, data]);

  return useMemo(() => {
    if (data === undefined) return sourceResult(status, undefined);
    return {
      status: isError ? 'error' : 'success',
      items: data.slice(0, SEARCH_LIMIT).map(toItem),
      more,
      truncated: data.length > SEARCH_LIMIT || (data.length === SEARCH_LIMIT && hasNextPage),
    };
  }, [status, data, isError, more, hasNextPage, toItem]);
}

interface PagedSourceProps {
  report: ReportSource;
  /** The person typed: read the pages that are missing. */
  reading: boolean;
}

function workflowItem(workflow: { id: string; name: string }): CommandItem {
  return { group: 'workflows', id: workflow.id, label: workflow.name, path: `/workflows/${encodeURIComponent(workflow.id)}` };
}

function stateItem(state: { id: string; name: string }): CommandItem {
  return { group: 'states', id: state.id, label: state.name, path: statesPath({ view: 'detail', id: state.id }) };
}

/** The workflows of the list (`workflows.view`); each opens its Visão geral. */
function WorkflowsSource({ report, reading }: PagedSourceProps) {
  const list = useWorkflowList({}, { search: true });
  useReport(report, 'workflows', usePagedSource(list, reading, workflowItem));
  return null;
}

/** The states of the list (`states.view`); each opens its screen. */
function StatesSource({ report, reading }: PagedSourceProps) {
  const list = useStateList({}, { search: true });
  useReport(report, 'states', usePagedSource(list, reading, stateItem));
  return null;
}

/** The datasets of the catalog (`connections.view`); each opens its detail. */
function DatasetsSource({ report }: { report: ReportSource }) {
  const list = useDatasetList();
  const result = useMemo(
    () =>
      sourceResult(
        list.status,
        list.data?.map((dataset) => ({
          group: 'datasets' as const,
          id: dataset.id,
          label: dataset.name,
          path: `/catalog/datasets/${encodeURIComponent(dataset.id)}`,
        })),
      ),
    [list.status, list.data],
  );
  useReport(report, 'datasets', result);
  return null;
}
