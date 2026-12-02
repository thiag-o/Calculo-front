import { useRef, type KeyboardEvent, type Ref } from 'react';
import type { StatementOriginKind } from '../api';

/** The choices of the segmented filter of the statement (E9-27): Tudo | Execuções | Ajustes. */
export type OriginChoice = 'all' | 'executions' | 'adjustments';

/**
 * The origins of each choice. "Execuções" are the lines an execution wrote: the records and the initial value, which the
 * execution that applied the state first creates; "Ajustes" are the adjustments, with the ones from the cascade.
 */
export const ORIGINS_OF: Readonly<Record<OriginChoice, readonly StatementOriginKind[]>> = {
  all: [],
  executions: ['initial', 'record'],
  adjustments: ['adjustment'],
};

const OPTIONS: readonly { value: OriginChoice; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'executions', label: 'Execuções' },
  { value: 'adjustments', label: 'Ajustes' },
];

export interface OriginFilterProps {
  value: OriginChoice;
  onChange: (value: OriginChoice) => void;
  /** The first option, for the screen to give it the focus (after clearing the filters). */
  firstRef?: Ref<HTMLButtonElement>;
}

/**
 * Segmented control (estilos.md §7.2) as a radio group: Tab enters on the chosen option; the arrows, Home and End move and
 * choose.
 */
export function OriginFilter({ value, onChange, firstRef }: OriginFilterProps) {
  const buttons = useRef(new Map<OriginChoice, HTMLButtonElement>());

  function choose(next: OriginChoice) {
    buttons.current.get(next)?.focus();
    if (next !== value) onChange(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = OPTIONS.length - 1;
    let target: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') target = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') target = index === 0 ? last : index - 1;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = last;
    if (target === null) return;
    event.preventDefault();
    choose(OPTIONS[target]!.value);
  }

  return (
    <div role="radiogroup" aria-label="Origem das linhas" className="fc-statement-segmented">
      {OPTIONS.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              if (element) buttons.current.set(option.value, element);
              else buttons.current.delete(option.value);
              if (index !== 0 || !firstRef) return;
              if (typeof firstRef === 'function') firstRef(element);
              else (firstRef as { current: HTMLButtonElement | null }).current = element;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            className="fc-statement-segmented-option"
            onClick={() => choose(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
