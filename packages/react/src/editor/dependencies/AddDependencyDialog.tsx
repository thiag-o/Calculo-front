import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ApiError } from '../../api';
import { Badge, Button, Dialog, DialogClose, EmptyState, Loading, Notice, TextField, textClasses } from '../../design-system';
import { DEPENDENCIES_MAX, suggestAlias, type DependencyDeclaration } from '../definition';
import { useDraftEditor } from '../draft';
import { newDependency, updateDependencies } from './dependencyIdentity';
import {
  ADD_LABEL,
  CANCEL_LABEL,
  DIALOG_DESCRIPTION,
  EMPTY_DESCRIPTION,
  EMPTY_TITLE,
  FALLBACK_ERROR,
  LOADING_LABEL,
  LOAD_ERROR_TITLE,
  LOAD_MORE_LABEL,
  NO_MATCH_TITLE,
  ORIGINS_LABEL,
  RETRY_LABEL,
  SEARCH_LABEL,
  SEARCH_PLACEHOLDER,
  SELF_REASON,
  noMatchDescription,
  publishedText,
} from './messages';
import { linkMergeKey, useAutoLink } from './parameters';
import { useOriginWorkflows, type OriginWorkflow } from './queries';
import './dependencies.css';

/** How long the search waits after the last key before it asks the API. */
const SEARCH_DELAY_MS = 250;
const ITEM_SELECTOR = 'button.fc-dependencies-origin';

export interface AddDependencyDialogProps {
  onClose: () => void;
  /** Who gets the focus back when the dialog closes (the button that opened it). */
  focusOnClose?: () => HTMLElement | null | undefined;
}

/**
 * **Adicionar dependência** (E13-42): a search over the batch workflows that have a published version
 * (`GET /v1/workflows?kind=batch&name=`). Choosing one declares the dependency with the published version, an alias taken from
 * the first word of its name (free among the ones declared) and no parameters. The workflow being edited is in the list,
 * disabled, with the reason. Keyboard: the arrows go from the search to the items and between them; Enter or Space chooses;
 * Esc closes.
 */
export function AddDependencyDialog({ onClose, focusOnClose }: AddDependencyDialogProps) {
  const { change } = useDraftEditor();
  const autoLink = useAutoLink();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const list = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  function choose(workflow: OriginWorkflow) {
    const published = workflow.published_version;
    if (published === null) return;
    const mergeKey = linkMergeKey();
    let added: DependencyDeclaration | undefined;
    change(
      (current) => {
        if (current.dependencies.length >= DEPENDENCIES_MAX) return current;
        const alias = suggestAlias(workflow.name, current.dependencies.map((dependency) => dependency.alias));
        const dependency = newDependency(alias, workflow, published.number);
        added = dependency;
        return updateDependencies(current, (all) => [...all, dependency]);
      },
      { mergeKey },
    );
    if (added) autoLink(added, published.number, mergeKey);
    onClose();
  }

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'ArrowDown') return;
    const first = list.current?.querySelector<HTMLButtonElement>(ITEM_SELECTOR);
    if (!first) return;
    event.preventDefault();
    first.focus();
  };

  return (
    <Dialog
      open
      title={ADD_LABEL}
      description={DIALOG_DESCRIPTION}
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
      <div className="fc-dependencies-dialog">
        <TextField
          ref={searchRef}
          type="search"
          label={SEARCH_LABEL}
          placeholder={SEARCH_PLACEHOLDER}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onSearchKeyDown}
        />
        <Results search={search} typing={text.trim() !== search.trim()} onChoose={choose} list={list} searchRef={searchRef} />
      </div>
    </Dialog>
  );
}

interface ResultsProps {
  search: string;
  /** The text is newer than the search: the list on screen is about to change. */
  typing: boolean;
  onChoose: (workflow: OriginWorkflow) => void;
  list: RefObject<HTMLUListElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
}

/** The four states of the list (estilos §14): carregando, erro, vazio and the items. */
function Results({ search, typing, onChoose, list, searchRef }: ResultsProps) {
  const { workflowId } = useDraftEditor();
  const origins = useOriginWorkflows(search);
  if (origins.isPending) return <Loading label={LOADING_LABEL} rows={3} />;
  if (origins.isError) {
    return (
      <Notice
        type="error"
        title={LOAD_ERROR_TITLE}
        actions={
          <Button size="small" loading={origins.isFetching} onClick={() => void origins.refetch()}>
            {RETRY_LABEL}
          </Button>
        }
      >
        {origins.error instanceof ApiError ? origins.error.message : FALLBACK_ERROR}
      </Notice>
    );
  }

  const more = origins.hasNextPage ? (
    <Button variant="ghost" size="small" loading={origins.isFetchingNextPage} onClick={() => void origins.fetchNextPage()}>
      {LOAD_MORE_LABEL}
    </Button>
  ) : null;

  if (origins.data.length === 0) {
    const trimmed = search.trim();
    return (
      <>
        {trimmed ? (
          <EmptyState title={NO_MATCH_TITLE} description={noMatchDescription(trimmed)} />
        ) : (
          <EmptyState title={EMPTY_TITLE} description={EMPTY_DESCRIPTION} />
        )}
        {more}
      </>
    );
  }

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>(ITEM_SELECTOR) ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    // Inside a shadow root `document.activeElement` is the host: the event tells which item had the key.
    const from = index === -1 ? buttons.indexOf(event.target as HTMLButtonElement) : index;
    if (from === -1) return;
    let next: HTMLElement | null | undefined;
    if (event.key === 'ArrowDown') next = buttons[from + 1];
    else if (event.key === 'ArrowUp') next = from === 0 ? searchRef.current : buttons[from - 1];
    else if (event.key === 'Home') next = buttons[0];
    else if (event.key === 'End') next = buttons[buttons.length - 1];
    else return;
    event.preventDefault();
    next?.focus();
  };

  return (
    <>
      <ul ref={list} className="fc-dependencies-origins" aria-label={ORIGINS_LABEL} aria-busy={typing || undefined} onKeyDown={onKeyDown}>
        {origins.data.map((workflow) => (
          <li key={workflow.id}>
            <Origin workflow={workflow} self={workflow.id === workflowId} onChoose={onChoose} />
          </li>
        ))}
      </ul>
      {more}
    </>
  );
}

interface OriginProps {
  workflow: OriginWorkflow;
  /** The workflow being edited: it cannot depend on itself. */
  self: boolean;
  onChoose: (workflow: OriginWorkflow) => void;
}

function Origin({ workflow, self, onChoose }: OriginProps) {
  const published = workflow.published_version;
  const reasonId = `fc-dependencies-self-${workflow.id}`;
  return (
    <button
      type="button"
      className="fc-dependencies-origin"
      aria-disabled={self || undefined}
      aria-describedby={self ? reasonId : undefined}
      onClick={() => {
        if (!self) onChoose(workflow);
      }}
    >
      <span className="fc-dependencies-origin-head">
        <span className={textClasses({ variant: 'heading-14' })}>{workflow.name}</span>
        {published ? <Badge>{`v${published.number}`}</Badge> : null}
      </span>
      {published ? (
        <span className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>{publishedText(published.number, published.published_at)}</span>
      ) : null}
      {self ? (
        <span id={reasonId} className={textClasses({ variant: 'label-12', emphasis: 'secondary' })}>
          {SELF_REASON}
        </span>
      ) : null}
    </button>
  );
}
