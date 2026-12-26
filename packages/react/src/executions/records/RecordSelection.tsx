import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Checkbox, textClasses } from '../../design-system';
import { selectionDismissReason } from '../dismissals';
import { selectedText, selectionReason } from '../reprocessing';
import { failedAndBlockedText } from './labels';
import type { ExecutionRecordSummary, RecordStatus } from '../api';

/** The choice of records of the list (E11-18): on or off, and the result keys chosen, kept across pages and filters. */
export interface RecordSelectionState {
  /** "Selecionar registros" turned the boxes on. */
  active: boolean;
  selected: ReadonlySet<string>;
  /**
   * The chosen records that had the status `error` when they were chosen (E11-21): with the blocked ones, the ones
   * **Ignorar com justificativa** takes. A subset of `selected`.
   */
  errorKeys?: ReadonlySet<string>;
  /** The chosen records with the status `blocked` (E13-48). A subset of `selected`, apart from `errorKeys`. */
  blockedKeys?: ReadonlySet<string>;
  /** Turns the boxes on, or off clearing the choice. */
  setActive: (active: boolean) => void;
  /** Marks or unmarks one record. */
  toggle: (resultKey: string, checked: boolean) => void;
  /** Marks or unmarks every loaded record that has a result key. */
  toggleAll: (resultKeys: readonly string[], checked: boolean) => void;
}

const NONE: ReadonlySet<string> = new Set();

/** The statuses a dismissal takes. */
type FailedStatus = 'error' | 'blocked';
const NO_FAILURES: ReadonlyMap<string, FailedStatus> = new Map();

/** A copy of the set with the keys added or taken away. */
function withKeys(current: ReadonlySet<string>, keys: readonly string[], checked: boolean): ReadonlySet<string> {
  const next = new Set(current);
  for (const key of keys) {
    if (checked) next.add(key);
    else next.delete(key);
  }
  return next;
}

/**
 * @param statusOf The status of a loaded record by its result key: the choice remembers which chosen records had an error
 *   (`errorKeys`, `blockedKeys`), because the list may show other records, or other pages, when the person acts on the choice.
 */
export function useRecordSelection(statusOf?: (resultKey: string) => RecordStatus | undefined): RecordSelectionState {
  const [active, setActiveState] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE);
  // What each chosen key was when it was chosen: the list may not show it any more (another filter, another page).
  const [chosenFailures, setFailures] = useState<ReadonlyMap<string, FailedStatus>>(NO_FAILURES);
  // The loaded records say what they are now (a refresh can turn an error into something else, or the reverse); the
  // others keep what they were when chosen.
  const chosenWith = (status: FailedStatus) => new Set([...selected].filter((key) => (statusOf?.(key) ?? chosenFailures.get(key)) === status));
  const errorKeys = chosenWith('error');
  const blockedKeys = chosenWith('blocked');

  function change(resultKeys: readonly string[], checked: boolean) {
    setSelected((current) => withKeys(current, resultKeys, checked));
    // Unmarking always takes the keys away; marking adds only the ones with error or blocked.
    setFailures((current) => {
      const next = new Map(current);
      for (const key of resultKeys) {
        const status = statusOf?.(key);
        if (checked && (status === 'error' || status === 'blocked')) next.set(key, status);
        else if (!checked) next.delete(key);
      }
      return next;
    });
  }

  return {
    active,
    selected,
    errorKeys,
    blockedKeys,
    setActive: (next) => {
      setActiveState(next);
      if (!next) {
        setSelected(NONE);
        setFailures(NO_FAILURES);
      }
    },
    toggle: (resultKey, checked) => change([resultKey], checked),
    toggleAll: (resultKeys, checked) => change(resultKeys, checked),
  };
}

/** The result keys of the loaded records: a record that failed before it had one cannot be chosen (nothing to reprocess). */
export function selectableKeys(records: readonly ExecutionRecordSummary[] | undefined): string[] {
  return (records ?? []).flatMap((record) => (record.result_key ? [record.result_key] : []));
}

interface RecordSelectionBarProps {
  selection: RecordSelectionState;
  /** The result keys of the records loaded now. */
  loadedKeys: readonly string[];
  /** **Reprocessar selecionados**: the chosen keys and the button, which gets the focus back when the dialog closes. */
  onReprocessSelected?: (resultKeys: readonly string[], opener: HTMLElement) => void;
  /**
   * **Ignorar com justificativa** (E11-21): the chosen keys with error or blocked (up to 1.000) and the button, which gets the focus
   * back when the modal closes. Without it, the bar has no such action.
   */
  onDismissSelected?: (resultKeys: readonly string[], opener: HTMLElement) => void;
  /**
   * Who gets the focus when the bar goes away with the choice on and the focus inside it (the permission or the status of the
   * execution changed): the title of the table. Without it, the focus falls to the body.
   */
  fallbackFocus?: () => HTMLElement | null;
}

/**
 * The bar of the choice of records (E11-18): **Selecionar registros** turns the boxes on; then "Todos os carregados", the
 * count ("312 selecionados"), **Reprocessar selecionados** (disabled with the reason with none or above 10.000) and "Cancelar
 * seleção", which turns them off and clears the choice.
 */
export function RecordSelectionBar({ selection, loadedKeys, onReprocessSelected, onDismissSelected, fallbackFocus }: RecordSelectionBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const allBox = useRef<HTMLButtonElement>(null);
  const reprocessButton = useRef<HTMLButtonElement>(null);
  const dismissButton = useRef<HTMLButtonElement>(null);
  const total = selection.selected.size;
  // Turning the boxes on or off takes away the button that was pressed: the focus goes to the first control of the new bar.
  const active = selection.active;
  const lastActive = useRef(active);
  useEffect(() => {
    if (lastActive.current === active) return;
    lastActive.current = active;
    if (!active) {
      startButton.current?.focus();
      return;
    }
    // "Todos os carregados" is disabled while no record is loaded (empty or loading list): the first enabled control is next.
    const first = allBox.current && !allBox.current.disabled ? allBox.current : cancelButton.current;
    first?.focus();
  }, [active]);

  // The bar goes away with the choice on (the permission or the status changed): the focus inside it goes to the title of the
  // table instead of the body. Read in the cleanup of a layout effect, before the node leaves the document.
  const latest = useRef({ active, fallbackFocus });
  useLayoutEffect(() => {
    latest.current = { active, fallbackFocus };
  });
  useLayoutEffect(() => {
    const element = root.current;
    return () => {
      const focused = element?.ownerDocument.activeElement;
      if (!latest.current.active || !element || !focused || !element.contains(focused)) return;
      latest.current.fallbackFocus?.()?.focus();
    };
  }, []);

  if (!selection.active) {
    return (
      <div ref={root} className="fc-records-selection">
        <Button ref={startButton} size="small" onClick={() => selection.setActive(true)}>
          Selecionar registros
        </Button>
      </div>
    );
  }

  const loadedChosen = loadedKeys.filter((key) => selection.selected.has(key)).length;
  const allState = loadedKeys.length > 0 && loadedChosen === loadedKeys.length ? true : loadedChosen > 0 ? 'indeterminate' : false;
  const reason = selectionReason(total);
  const errors = [...selection.selected].filter((key) => selection.errorKeys?.has(key)).length;
  const blocked = [...selection.selected].filter((key) => selection.blockedKeys?.has(key)).length;
  const failedKeys = [...selection.selected].filter((key) => selection.errorKeys?.has(key) || selection.blockedKeys?.has(key));
  const dismissReason = selectionDismissReason(failedKeys.length, blocked);

  return (
    <div ref={root} className="fc-records-selection" role="group" aria-label="Seleção de registros">
      <Checkbox
        ref={allBox}
        label="Todos os carregados"
        checked={allState}
        disabled={loadedKeys.length === 0}
        onCheckedChange={(checked) => selection.toggleAll(loadedKeys, checked === true)}
      />
      {/* One live region for both counts: a click announces one phrase ("3 selecionados, 1 com erro"), not two. */}
      <div role="status" className="fc-records-selected-status">
        <span className={`${textClasses({ variant: 'label-13', emphasis: 'secondary' })} fc-records-selected`}>{selectedText(total)}</span>
        {onDismissSelected && total > 0 ? (
          <>
            <span className="fc-visually-hidden">, </span>
            <span className={`${textClasses({ variant: 'label-13', emphasis: 'secondary' })} fc-records-selected`}>
              {failedAndBlockedText(errors, blocked)}
            </span>
          </>
        ) : null}
      </div>
      {onReprocessSelected ? (
        <Button
          ref={reprocessButton}
          size="small"
          variant="primary"
          disabledReason={reason}
          showReason="beside"
          onClick={() => {
            if (reprocessButton.current) onReprocessSelected([...selection.selected], reprocessButton.current);
          }}
        >
          Reprocessar selecionados
        </Button>
      ) : null}
      {onDismissSelected ? (
        <Button
          ref={dismissButton}
          size="small"
          disabledReason={dismissReason}
          showReason="beside"
          onClick={() => {
            if (dismissButton.current) onDismissSelected(failedKeys, dismissButton.current);
          }}
        >
          Ignorar com justificativa
        </Button>
      ) : null}
      <Button ref={cancelButton} size="small" variant="ghost" onClick={() => selection.setActive(false)}>
        Cancelar seleção
      </Button>
    </div>
  );
}

