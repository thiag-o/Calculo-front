import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { FormulaLanguage } from '../queries';
import { SuggestionList, suggestionId, useSuggestionKeys } from '../SuggestionList';
import { lineCompletions, type ComponentNames } from './completions';
import { lineSegments, type LineSegmentKind } from './highlight';
import type { TestLineNames, TestLineProblem } from './queries';
import { lineSlotAt, type LineSlot } from './slots';

interface TestLinePlainFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** The language, when it loaded (only Monaco failed): the reserved words and functions of the highlight. */
  language: FormulaLanguage | undefined;
  /** The names of the last analysis; `null` before the first one (nothing is offered). */
  names: TestLineNames | null;
  /** The name of each component instance, for the detail of the qualified names. */
  componentNames: ComponentNames | undefined;
  /** The problems computed on this very text: their stretches are underlined. */
  problems: readonly TestLineProblem[];
  readOnly: boolean;
  ariaLabel: string;
  describedBy: string | undefined;
  invalid: boolean;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
}

const SLOT_LABELS: Record<LineSlot['kind'], string> = {
  input: 'Entradas, estados e parâmetros',
  parameter: 'Parâmetros',
  field: 'Campos do item',
  output: 'Saídas',
};

const SEGMENT_CLASSES: Record<Exclude<LineSegmentKind, null>, string> = {
  parameter: 'fc-formula-parameter',
  arrow: 'fc-formula-parameter',
  keyword: 'fc-formula-keyword',
  number: 'fc-test-line-number',
  function: 'fc-test-line-function',
};

/**
 * The plain test line field, used when Monaco or the language does not load (E4-21): a monospaced textarea with the
 * autocomplete of the slot under the caret (the names of the analysis) and the highlight drawn under the transparent text,
 * as the plain formula field.
 */
export function TestLinePlainField({
  value,
  onChange,
  language,
  names,
  componentNames,
  problems,
  readOnly,
  ariaLabel,
  describedBy,
  invalid,
  fieldRef,
}: TestLinePlainFieldProps) {
  const listId = `fc-test-line-names-${useId()}`;
  const highlight = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [closedAt, setClosedAt] = useState<string | null>(null);
  const pendingCaret = useRef<number | null>(null);

  const before = caret === null ? null : value.slice(0, caret);
  const slot = before === null || readOnly ? null : lineSlotAt(before);
  const query = before === null || !slot ? '' : before.slice(slot.from);
  const items =
    slot && closedAt !== `${slot.from}:${value}` ? lineCompletions(slot, names, componentNames).filter((item) => matches(item.label, query)) : [];

  function pick(index: number) {
    const item = items[index];
    if (!slot || !item || caret === null) return;
    const next = value.slice(0, slot.from) + item.insertText + value.slice(caret);
    pendingCaret.current = slot.from + item.insertText.length;
    onChange(next);
  }

  const keys = useSuggestionKeys(`${slot?.from}:${query}`, items.length, pick, () => {
    if (slot) setClosedAt(`${slot.from}:${value}`);
  });

  useLayoutEffect(() => {
    const field = fieldRef.current;
    const position = pendingCaret.current;
    if (!field || position === null || field.value !== value) return;
    pendingCaret.current = null;
    field.setSelectionRange(position, position);
    setCaret(position);
  }, [value, fieldRef]);

  const readCaret = (field: HTMLTextAreaElement) => setCaret(field.selectionStart === field.selectionEnd ? field.selectionStart : null);
  const open = items.length > 0;

  return (
    <div className="fc-formula-plain-field">
      <div ref={highlight} className="fc-formula-plain-highlight" aria-hidden="true">
        {lineSegments(value, language, problems).map((segment, index) => {
          const className = [segment.kind ? SEGMENT_CLASSES[segment.kind] : null, segment.problem ? 'fc-formula-problem' : null]
            .filter(Boolean)
            .join(' ');
          return className ? (
            <span key={index} className={className}>
              {segment.text}
            </span>
          ) : (
            segment.text
          );
        })}
        {/* A last line break needs a character after it to take its height, as in the textarea. */}
        {'​'}
      </div>
      <textarea
        ref={fieldRef}
        className="fc-formula-plain"
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-autocomplete={readOnly ? undefined : 'list'}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && keys.active >= 0 ? suggestionId(listId, keys.active) : undefined}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        rows={2}
        onChange={(event) => {
          pendingCaret.current = null;
          readCaret(event.target);
          onChange(event.target.value);
        }}
        onSelect={(event) => readCaret(event.currentTarget)}
        onBlur={() => setCaret(null)}
        onKeyDown={(event) => {
          if (open) keys.onKeyDown(event);
        }}
        onScroll={(event) => {
          if (!highlight.current) return;
          highlight.current.scrollTop = event.currentTarget.scrollTop;
          highlight.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
      />
      {open && slot ? (
        <SuggestionList
          id={listId}
          label={SLOT_LABELS[slot.kind]}
          items={items.map((item) => ({ key: item.label, label: item.label, detail: `${item.typeLabel} · ${item.originLabel}` }))}
          active={keys.active}
          onPick={pick}
          onActivate={keys.setActive}
        />
      ) : null}
    </div>
  );
}

/** Whether an item starts with what was typed of it, without case; a complete one is done. */
function matches(label: string, query: string): boolean {
  const typed = query.toLowerCase();
  return label.toLowerCase().startsWith(typed) && label.toLowerCase() !== typed;
}
