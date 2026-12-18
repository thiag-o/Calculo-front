import { useId, useRef, type KeyboardEvent } from 'react';
import { textClasses } from '../../design-system';
import './workflow-list.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedChoiceProps<T extends string> {
  /** Visible label above the control; it names the radio group. */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Text under the control (what the chosen option means); it describes the group. */
  help?: string;
  className?: string;
}

/**
 * Segmented control (estilos §7.2) as a radio group: Tab enters on the chosen option; the arrows (and Home and End) move
 * and choose, as in the WAI-ARIA radio group. The same control of the editor lives in another vertical, which this one
 * cannot import (ADR 0003), so it is drawn here with the `fc-workflows-` classes.
 */
export function SegmentedChoice<T extends string>({ label, options, value, onChange, help, className }: SegmentedChoiceProps<T>) {
  const id = useId();
  const labelId = `fc-workflows-segmented-${id}`;
  const helpId = `fc-workflows-segmented-help-${id}`;
  const buttons = useRef(new Map<T, HTMLButtonElement>());

  function choose(next: T) {
    buttons.current.get(next)?.focus();
    if (next !== value) onChange(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    let target: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') target = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') target = index === 0 ? last : index - 1;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = last;
    if (target === null) return;
    event.preventDefault();
    choose(options[target]!.value);
  }

  return (
    <div className={['fc-workflows-segmented-field', className].filter(Boolean).join(' ')}>
      <span id={labelId} className={textClasses({ variant: 'label-13', emphasis: 'secondary' })}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} aria-describedby={help ? helpId : undefined} className="fc-workflows-segmented">
        {options.map((option, index) => (
          <button
            key={option.value}
            ref={(node) => {
              if (node) buttons.current.set(option.value, node);
              else buttons.current.delete(option.value);
            }}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            tabIndex={option.value === value ? 0 : -1}
            className="fc-workflows-segmented-option"
            onClick={() => choose(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {option.label}
          </button>
        ))}
      </div>
      {help ? (
        <p id={helpId} className={`fc-workflows-segmented-help ${textClasses({ variant: 'label-12', emphasis: 'tertiary' })}`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}
