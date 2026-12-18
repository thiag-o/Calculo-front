import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ApiError, useApiClient } from '../../../api';
import { Button, Dialog, DialogClose, EmptyState, Loading, Notice, TextField, textClasses } from '../../../design-system';
import { useDraftEditor } from '../../draft';
import { fetchComponentInterface, componentInterfaceKey, type ComponentInterface } from '../properties/queries';
import { dayMonth } from '../properties/messages';
import { appendNode, defaultCenter, newComponentNode, type Position } from './autoLink';
import {
  CANCEL_LABEL,
  CREATING_TEXT,
  EMPTY_DESCRIPTION,
  EMPTY_TITLE,
  INSERT_COMPONENT_ACTION,
  INSERT_COMPONENT_DESCRIPTION,
  INTERFACE_ERROR_TITLE,
  LIST_LABEL,
  LOADING_LABEL,
  LOAD_ERROR_TITLE,
  LOAD_MORE_LABEL,
  NO_MATCH_TITLE,
  RETRY_LABEL,
  SEARCH_LABEL,
  SEARCH_PLACEHOLDER,
  interfaceCounts,
  noMatchDescription,
  publishedText,
} from './messages';
import { useComponents, type ComponentSummary } from './queries';
import './insert.css';

/** How long the search waits after the last key before it asks the API. */
const SEARCH_DELAY_MS = 250;

export interface InsertComponentDialogProps {
  /** The center of the view, where the instance goes (on a free place near it). Without it, to the right of the last node. */
  center?: Position;
  onClose: () => void;
  /** Who gets the focus back when the dialog closes (the button that opened it). */
  focusOnClose?: () => HTMLElement | null | undefined;
}

/**
 * **Inserir componente** (E12-26): a search over the components of the tenant (`GET /v1/components?name=`), each with the
 * goal, the published version and "5 entradas · 2 saídas". Choosing one reads the interface of that version and puts the
 * instance, pinned to it, in the root group: the inputs linked by name where a visible variable has the same name and a
 * compatible type, every output under its own name. The instance is selected afterwards.
 * Keyboard: the arrows go from the search to the items and between them; Enter or Space chooses; Esc closes.
 */
export function InsertComponentDialog({ center, onClose, focusOnClose }: InsertComponentDialogProps) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const { choosing, failure, choose } = useChoose(center, onClose);
  const list = useRef<HTMLUListElement>(null);
  const items = () => [...(list.current?.querySelectorAll<HTMLButtonElement>('button.fc-insert-item') ?? [])];

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowDown') return;
    const first = items()[0];
    if (!first) return;
    event.preventDefault();
    first.focus();
  };

  return (
    <Dialog
      open
      title={INSERT_COMPONENT_ACTION}
      description={INSERT_COMPONENT_DESCRIPTION}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      focusOnClose={focusOnClose}
      actions={
        <DialogClose>
          <Button variant="secondary">{CANCEL_LABEL}</Button>
        </DialogClose>
      }
    >
      <div className="fc-insert-body">
        <TextField
          type="search"
          label={SEARCH_LABEL}
          placeholder={SEARCH_PLACEHOLDER}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onSearchKeyDown}
        />
        {failure ? (
          <Notice type="error" title={INTERFACE_ERROR_TITLE}>
            {failure}
          </Notice>
        ) : null}
        <Results search={search} typing={text.trim() !== search.trim()} choosing={choosing} onChoose={choose} list={list} items={items} />
      </div>
    </Dialog>
  );
}

interface ResultsProps {
  search: string;
  /** The text is newer than the search: the list on screen is about to change. */
  typing: boolean;
  choosing: string | null;
  onChoose: (component: ComponentSummary) => void;
  list: RefObject<HTMLUListElement | null>;
  items: () => HTMLButtonElement[];
}

/** The four states of the list (estilos §14): carregando, erro, vazio and the items. */
function Results({ search, typing, choosing, onChoose, list, items }: ResultsProps) {
  const components = useComponents(search);
  if (components.isPending) return <Loading label={LOADING_LABEL} rows={3} />;
  if (components.isError) {
    return (
      <Notice
        type="error"
        title={LOAD_ERROR_TITLE}
        actions={
          <Button size="small" loading={components.isFetching} onClick={() => void components.refetch()}>
            {RETRY_LABEL}
          </Button>
        }
      >
        {components.error instanceof ApiError ? components.error.message : 'Tente de novo em instantes.'}
      </Notice>
    );
  }
  if (components.data.length === 0) {
    const trimmed = search.trim();
    return trimmed ? (
      <EmptyState title={NO_MATCH_TITLE} description={noMatchDescription(trimmed)} />
    ) : (
      <EmptyState title={EMPTY_TITLE} description={EMPTY_DESCRIPTION} />
    );
  }

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const buttons = items();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    let next: HTMLElement | undefined;
    if (event.key === 'ArrowDown') next = buttons[index + 1];
    else if (event.key === 'ArrowUp') next = index === 0 ? document.querySelector<HTMLElement>('.fc-insert-body input') ?? undefined : buttons[index - 1];
    else if (event.key === 'Home') next = buttons[0];
    else if (event.key === 'End') next = buttons[buttons.length - 1];
    else return;
    event.preventDefault();
    next?.focus();
  };

  return (
    <>
      <ul ref={list} className="fc-insert-list" aria-label={LIST_LABEL} aria-busy={typing || undefined} onKeyDown={onKeyDown}>
        {components.data.map((component) => (
          <li key={component.workflow_id}>
            <Item component={component} busy={choosing === component.workflow_id} disabled={choosing !== null} onChoose={onChoose} />
          </li>
        ))}
      </ul>
      {components.hasNextPage ? (
        <Button variant="ghost" size="small" loading={components.isFetchingNextPage} onClick={() => void components.fetchNextPage()}>
          {LOAD_MORE_LABEL}
        </Button>
      ) : null}
      {choosing !== null ? (
        <p role="status" className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>
          {CREATING_TEXT}
        </p>
      ) : null}
    </>
  );
}

interface ItemProps {
  component: ComponentSummary;
  busy: boolean;
  disabled: boolean;
  onChoose: (component: ComponentSummary) => void;
}

function Item({ component, busy, disabled, onChoose }: ItemProps) {
  const published = publishedText(component.published_version.number, dayMonth(component.published_version.published_at));
  return (
    <button
      type="button"
      className="fc-insert-item"
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      onClick={() => {
        if (!disabled) onChoose(component);
      }}
    >
      <span className={textClasses({ variant: 'heading-14' })}>{component.name}</span>
      {component.objective ? <span className={textClasses({ variant: 'label-13', emphasis: 'secondary' })}>{component.objective}</span> : null}
      <span className={`fc-insert-item-meta ${textClasses({ variant: 'label-12', emphasis: 'secondary' })}`}>
        <span className={textClasses({ variant: 'mono-12' })}>{published}</span>
        <span>{interfaceCounts(component.inputs_count, component.outputs_count)}</span>
      </span>
    </button>
  );
}

/** Reads the interface of the chosen component's published version and puts the instance in the draft; closes when it is in. */
function useChoose(center: Position | undefined, onClose: () => void) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { change, select, symbols } = useDraftEditor();
  const [choosing, setChoosing] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function choose(component: ComponentSummary) {
    setChoosing(component.workflow_id);
    setFailure(null);
    const version = component.published_version.number;
    let spec: ComponentInterface;
    try {
      spec = await queryClient.fetchQuery({
        queryKey: componentInterfaceKey(component.workflow_id, version),
        queryFn: ({ signal }) => fetchComponentInterface(client, component.workflow_id, version, signal),
        staleTime: Infinity,
      });
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : 'Tente de novo em instantes.');
      setChoosing(null);
      return;
    }
    // The id, the output names and the place come from the latest definition (the draft may have moved while the interface was read).
    let created: string | null = null;
    change((current) => {
      const node = newComponentNode(current, { workflowId: component.workflow_id, name: component.name, version, spec }, symbols, center ?? defaultCenter(current));
      created = node.id;
      return appendNode(current, node);
    });
    if (created !== null) select({ type: 'node', id: created });
    onClose();
  }

  return { choosing, failure, choose };
}
