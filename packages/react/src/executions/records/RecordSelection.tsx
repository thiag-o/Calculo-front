import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, textClasses } from '../../design-system';
import { selectedText, selectionReason } from '../reprocessing';
import type { ExecutionRecordSummary } from '../api';

/** The choice of records of the list (E11-18): on or off, and the result keys chosen, kept across pages and filters. */
export interface RecordSelectionState {
  /** "Selecionar registros" turned the boxes on. */
  active: boolean;
  selected: ReadonlySet<string>;
  /** Turns the boxes on, or off clearing the choice. */
  setActive: (active: boolean) => void;
  /** Marks or unmarks one record. */
  toggle: (resultKey: string, checked: boolean) => void;
  /** Marks or unmarks every loaded record that has a result key. */
  toggleAll: (resultKeys: readonly string[], checked: boolean) => void;
}

const NONE: ReadonlySet<string> = new Set();

export function useRecordSelection(): RecordSelectionState {
  const [active, setActiveState] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(NONE);
  return {
    active,
    selected,
    setActive: (next) => {
      setActiveState(next);
      if (!next) setSelected(NONE);
    },
    toggle: (resultKey, checked) =>
      setSelected((current) => {
        const next = new Set(current);
        if (checked) next.add(resultKey);
        else next.delete(resultKey);
        return next;
      }),
    toggleAll: (resultKeys, checked) =>
      setSelected((current) => {
        const next = new Set(current);
        for (const key of resultKeys) {
          if (checked) next.add(key);
          else next.delete(key);
        }
        return next;
      }),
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
  onReprocessSelected: (resultKeys: readonly string[], opener: HTMLElement) => void;
}

/**
 * The bar of the choice of records (E11-18): **Selecionar registros** turns the boxes on; then "Todos os carregados", the
 * count ("312 selecionados"), **Reprocessar selecionados** (disabled with the reason with none or above 10.000) and "Cancelar
 * seleção", which turns them off and clears the choice.
 */
export function RecordSelectionBar({ selection, loadedKeys, onReprocessSelected }: RecordSelectionBarProps) {
  const startButton = useRef<HTMLButtonElement>(null);
  const allBox = useRef<HTMLButtonElement>(null);
  const reprocessButton = useRef<HTMLButtonElement>(null);
  const total = selection.selected.size;
  // Turning the boxes on or off takes away the button that was pressed: the focus goes to the first control of the new bar.
  const active = selection.active;
  const lastActive = useRef(active);
  useEffect(() => {
    if (lastActive.current === active) return;
    lastActive.current = active;
    (active ? allBox.current : startButton.current)?.focus();
  }, [active]);

  if (!selection.active) {
    return (
      <div className="fc-records-selection">
        <Button ref={startButton} size="small" onClick={() => selection.setActive(true)}>
          Selecionar registros
        </Button>
      </div>
    );
  }

  const loadedChosen = loadedKeys.filter((key) => selection.selected.has(key)).length;
  const allState = loadedKeys.length > 0 && loadedChosen === loadedKeys.length ? true : loadedChosen > 0 ? 'indeterminate' : false;
  const reason = selectionReason(total);

  return (
    <div className="fc-records-selection" role="group" aria-label="Seleção de registros">
      <Checkbox
        ref={allBox}
        label="Todos os carregados"
        checked={allState}
        disabled={loadedKeys.length === 0}
        onCheckedChange={(checked) => selection.toggleAll(loadedKeys, checked === true)}
      />
      <span role="status" className={`${textClasses({ variant: 'label-13', emphasis: 'secondary' })} fc-records-selected`}>
        {selectedText(total)}
      </span>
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
      <Button
        size="small"
        variant="ghost"
        onClick={() => selection.setActive(false)}
      >
        Cancelar seleção
      </Button>
    </div>
  );
}

