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
}

type ReportSource = (group: CommandGroup, result: SourceResult) => void;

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
 * Workflows, Estados and Datasets, over the lists that already exist (their first pages, filtered in the browser; only the
 * ones the person can open). Arrows move, Enter opens, Esc closes; the focus goes back to where it was.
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
  const [active, setActive] = useState(0);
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
    return [{ group, status: source.status, items: filterItems(source.items, query) }];
  });
  const results = groups.flatMap((group) => group.items);
  const current = Math.min(active, Math.max(results.length - 1, 0));
  const optionId = (index: number) => `${id}-opcao-${index}`;

  function choose(item: CommandItem | undefined) {
    if (!item) return;
    onClose();
    void navigate(item.path);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((current + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[current]);
    }
  }

  const loading = groups.some((group) => group.status === 'pending');
  const failed = groups.filter((group) => group.status === 'error').map((group) => GROUP_LABELS[group.group].toLowerCase());
  let index = -1;

  return (
    <>
      {allowed.has('workflows') ? <WorkflowsSource report={report} /> : null}
      {allowed.has('states') ? <StatesSource report={report} /> : null}
      {allowed.has('catalog') ? <DatasetsSource report={report} /> : null}

      <div className="fc-command-field">
        <SearchIcon />
        <input
          className="fc-command-input"
          type="text"
          role="combobox"
          aria-label="Buscar workflows, estados, datasets e telas"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={results.length > 0 ? optionId(current) : undefined}
          placeholder="Buscar workflows, estados, datasets e telas"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd className="fc-command-kbd">Esc</kbd>
      </div>

      <div id={listId} role="listbox" aria-label="Resultados" className="fc-command-list">
        {groups.map(({ group, items }) =>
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
                    key={`${item.group}-${item.id}`}
                    id={optionId(position)}
                    role="option"
                    aria-selected={position === current}
                    className="fc-command-option"
                    onMouseMove={() => {
                      if (position !== current) setActive(position);
                    }}
                    onClick={() => choose(item)}
                  >
                    <span className="fc-command-option-label">{item.label}</span>
                  </div>
                );
              })}
            </div>
          ),
        )}
      </div>

      <div className="fc-command-status" role="status">
        {results.length === 0 && !loading ? (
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

/** The workflows of the first page of the list (`workflows.view`); each opens its Visão geral. */
function WorkflowsSource({ report }: { report: ReportSource }) {
  const list = useWorkflowList();
  const result = useMemo(
    () =>
      sourceResult(
        list.status,
        list.data?.map((workflow) => ({
          group: 'workflows' as const,
          id: workflow.id,
          label: workflow.name,
          path: `/workflows/${encodeURIComponent(workflow.id)}`,
        })),
      ),
    [list.status, list.data],
  );
  useReport(report, 'workflows', result);
  return null;
}

/** The states of the first page of the list (`states.view`); each opens its screen. */
function StatesSource({ report }: { report: ReportSource }) {
  const list = useStateList();
  const result = useMemo(
    () =>
      sourceResult(
        list.status,
        list.data?.map((state) => ({
          group: 'states' as const,
          id: state.id,
          label: state.name,
          path: statesPath({ view: 'detail', id: state.id }),
        })),
      ),
    [list.status, list.data],
  );
  useReport(report, 'states', result);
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
