import { useId, useRef, useState } from 'react';
import { Button, Menu, TextField, type SelectOption } from '../../../design-system';
import { SuggestionList, suggestionId, useSuggestionKeys, type ParameterReference } from '../../../formula';
import { READ_ONLY_REASON, useDraftEditor, type WorkflowProblem } from '../../draft';
import { PathSelect, scopedName, useFieldsState, useFocusOnSelection } from '../../properties';
import { fromLiteral, toLiteral } from '../../literals';
import { NOT_SAVED_NOTE } from '../messages';
import type { TargetParameter } from './compatibility';
import { NO_PARAMETER_FITS, NO_VALUE, USE_PARAMETER, VALUE_LABEL } from './messages';

/** The value of the option that leaves the parameter without a value (a select item cannot be empty). */
const NONE = 'none';
const DATE_INPUT = /^\d{4}-\d{2}-\d{2}$/;

export interface ParameterValueFieldProps {
  target: TargetParameter;
  /** What the accessible names add to the label: the parameter and the dependency. */
  scope: string;
  /** The value in the definition: `@parametro`, a literal, or empty. */
  value: string;
  /** The `@parameters` of the workflow that fit. */
  references: readonly ParameterReference[];
  /** Called with each value that can be written; empty leaves the parameter without one. */
  onCommit: (value: string) => void;
  path: string | null;
  problems: readonly WorkflowProblem[];
}

/**
 * The value of a parameter of the origin (E13-43; D371). A period and a list only take a `@parameter`, chosen in a select; a
 * boolean is chosen too (Verdadeiro, Falso or a `@parameter`). The other types are typed, as in the filters: `@` opens the
 * list of the parameters that fit, and a date has the date picker with "Usar parâmetro" beside it.
 */
export function ParameterValueField(props: ParameterValueFieldProps) {
  const { type, list } = props.target;
  return type === 'period' || type === 'boolean' || list === true ? <ChoiceField {...props} /> : <TypedField {...props} />;
}

function ChoiceField({ target, scope, value, references, onCommit, path, problems }: ParameterValueFieldProps) {
  const options: SelectOption[] = [{ value: NONE, label: NO_VALUE }];
  if (target.type === 'boolean' && target.list !== true) {
    options.push({ value: 'verdadeiro', label: 'Verdadeiro' }, { value: 'falso', label: 'Falso' });
  }
  options.push(...references.map((reference) => ({ value: reference.text, label: reference.text })));
  if (value !== '' && !options.some((option) => option.value === value)) options.push({ value, label: value });
  return (
    <PathSelect
      label={VALUE_LABEL}
      scope={scope}
      value={value === '' ? NONE : value}
      options={options}
      path={path}
      problems={problems}
      onChange={(next) => onCommit(next === NONE ? '' : next)}
    />
  );
}

function TypedField({ target, scope, value, references, onCommit, path, problems }: ParameterValueFieldProps) {
  const { readOnly, reasonId } = useFieldsState();
  const { definition } = useDraftEditor();
  const type = target.type === 'period' ? 'date' : target.type;
  const scale = target.scale ?? null;
  const read = (text: string) => toLiteral(type, scale, text);
  // The text follows the definition; a text that already gives the value stays as typed (`1500` is not rewritten as `1.500`).
  const [shown, setShown] = useState({ text: fromLiteral(type, value), from: value, definition });
  if (shown.from !== value || shown.definition !== definition) {
    const typed = read(shown.text);
    setShown({ text: typed.ok && typed.value === value ? shown.text : fromLiteral(type, value), from: value, definition });
  }
  const input = useRef<HTMLInputElement>(null);
  useFocusOnSelection(path, () => input.current);
  const [focused, setFocused] = useState(false);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const listId = `fc-dependency-parameter-${useId()}`;

  const parameter = shown.text.trimStart().startsWith('@');
  const reading = read(shown.text);
  const problem = problems.length === 0 ? undefined : problems.map((item) => item.message).join(' ');
  const error = reading.ok ? problem : `${reading.message} ${NOT_SAVED_NOTE}`;
  const datePicker = type === 'date' && !parameter && (value === '' || DATE_INPUT.test(fromLiteral('date', value)));
  const numeric = type === 'integer' || type === 'decimal';

  const typed = shown.text.trim().toLowerCase();
  const items =
    focused && parameter && !readOnly && closedFor !== shown.text
      ? references.filter((reference) => reference.text.toLowerCase().startsWith(typed) && reference.text.toLowerCase() !== typed)
      : [];
  const open = items.length > 0;

  function write(text: string) {
    setShown((current) => ({ ...current, text }));
    const next = read(text);
    if (next.ok && next.value !== value) onCommit(next.value);
  }

  const keys = useSuggestionKeys(
    shown.text,
    items.length,
    (index) => write(items[index]!.text),
    () => setClosedFor(shown.text),
  );

  const reason = readOnly ? READ_ONLY_REASON : references.length === 0 ? NO_PARAMETER_FITS : undefined;
  const button = (
    <Button
      size="small"
      className="fc-properties-add"
      aria-label={scopedName(USE_PARAMETER, scope)}
      disabledReason={reason}
    >
      {USE_PARAMETER}
    </Button>
  );

  return (
    <div className="fc-dependency-parameter-value">
      <TextField
        ref={input}
        label={VALUE_LABEL}
        aria-label={scopedName(VALUE_LABEL, scope)}
        type={datePicker ? 'date' : 'text'}
        value={shown.text}
        inputMode={numeric && !parameter ? 'decimal' : undefined}
        maxLength={10000}
        spellCheck={false}
        autoComplete="off"
        error={error}
        disabled={readOnly}
        aria-describedby={reasonId}
        aria-autocomplete={!datePicker && references.length > 0 && !readOnly ? 'list' : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && keys.active >= 0 ? suggestionId(listId, keys.active) : undefined}
        className={numeric || type === 'datetime' || parameter ? 'fc-dependency-parameter-mono' : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (open) keys.onKeyDown(event);
        }}
        onChange={(event) => write(event.target.value)}
      />
      {open ? (
        <SuggestionList
          id={listId}
          label={scopedName('Sugestões de parâmetros', scope)}
          items={items.map((reference) => ({ key: reference.text, label: reference.text, detail: reference.typeLabel }))}
          active={keys.active}
          onPick={(index) => write(items[index]!.text)}
          onActivate={keys.setActive}
        />
      ) : null}
      {type === 'date' ? (
        reason ? (
          button
        ) : (
          <Menu align="start" trigger={button} items={references.map((reference) => ({ label: reference.text, onSelect: () => write(reference.text) }))} />
        )
      ) : null}
    </div>
  );
}
