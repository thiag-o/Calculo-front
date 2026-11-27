import { useId, useMemo, useRef, useState } from 'react';
import { DATA_TYPE_LABELS } from '../../../catalog';
import { Text, TextField } from '../../../design-system';
import { SuggestionList, suggestionId, useSuggestionKeys } from '../../../formula';
import type { WorkflowProblem } from '../../draft';
import { problemText, useFieldsState, useFocusOnSelection } from '../../properties';
import { isRecordVariable, sameTypeFamily, type DataType } from './filterRules';
import { NOT_SAVED_NOTE } from './LiteralField';
import { scopedName } from './paths';

/** A variable of the record a Source block filter can compare with: what the analysis' symbols say of it. */
export interface RecordVariable {
  name: string;
  /** `null` for a list (a Múltiplo's) or a symbol without a type: never offered. */
  type: DataType | null;
}

export const VARIABLE_NAME_MESSAGE = 'Use o nome de uma variável, como cliente_id.';

export interface RecordVariableFieldProps {
  label: string;
  scope: string;
  /** The type of the filter's variable: only the record's variables of this type are offered (`integer` with `decimal`). */
  type: DataType;
  /** The variables read and visible where the block is (never a calculated one). */
  variables: readonly RecordVariable[];
  /** The name in the definition (`emissao`), or empty. */
  value: string;
  path: string | null;
  problems: readonly WorkflowProblem[];
  onCommit: (name: string) => void;
}

/**
 * "Variável" in a Source block filter (E8-20; design §7, `= {cliente_id}`): a search over the variables of the record that
 * are read and visible where the block is, only of the type of the filter's variable (an integer and a decimal together),
 * in mono. The name goes to the draft without quotes; a typed one that is not a name stays only in the field (ADR 0046), and
 * a name that is not offered goes as typed: the analysis decides (`unknown_variable`, `not_visible`, `link_to_calculated`,
 * `filter_type_mismatch`, `multiple_in_link`), and its problem shows on the field.
 */
export function RecordVariableField({ label, scope, type, variables, value, path, problems, onCommit }: RecordVariableFieldProps) {
  const { readOnly, reasonId } = useFieldsState();
  // The text on screen follows the definition (undo, redo, another field); a text that is not a name stays as typed.
  const [shown, setShown] = useState({ text: value, from: value });
  if (shown.from !== value) setShown({ text: shown.text.trim() === value ? shown.text : value, from: value });
  const input = useRef<HTMLInputElement>(null);
  useFocusOnSelection(path, () => input.current);
  const [focused, setFocused] = useState(false);
  const [closedFor, setClosedFor] = useState<string | null>(null);
  const listId = `fc-filters-variables-${useId()}`;
  const helpId = `fc-filters-variables-help-${useId()}`;

  const serving = useMemo(
    () => variables.filter((variable): variable is RecordVariable & { type: DataType } => variable.type !== null && sameTypeFamily(variable.type, type)),
    [variables, type],
  );
  const typed = shown.text.trim();
  const valid = typed === '' || isRecordVariable(typed);
  const error = valid ? problemText(problems) : `${VARIABLE_NAME_MESSAGE} ${NOT_SAVED_NOTE}`;

  // The search: the variables whose name has what was typed, while the field has the focus.
  const query = typed.toLowerCase();
  const items =
    focused && !readOnly && closedFor !== shown.text
      ? serving.filter((variable) => variable.name.includes(query) && variable.name !== typed)
      : [];
  const open = items.length > 0;
  const empty = serving.length === 0 && !readOnly ? `Nenhuma variável lida e visível aqui é do tipo ${DATA_TYPE_LABELS[type]}.` : null;

  function commit(text: string) {
    const name = text.trim();
    if ((name === '' || isRecordVariable(name)) && name !== value) onCommit(name);
  }

  function pick(variable: RecordVariable) {
    setShown((current) => ({ ...current, text: variable.name }));
    setClosedFor(variable.name);
    if (variable.name !== value) onCommit(variable.name);
  }

  const keys = useSuggestionKeys(
    shown.text,
    items.length,
    (index) => pick(items[index]!),
    () => setClosedFor(shown.text),
  );
  const describedBy = [empty && !error ? helpId : null, reasonId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="fc-filters-value">
      <div className="fc-filters-value-field">
        <TextField
          ref={input}
          label={label}
          aria-label={scopedName(label, scope)}
          value={shown.text}
          maxLength={63}
          spellCheck={false}
          autoComplete="off"
          placeholder="Buscar variável"
          error={error}
          disabled={readOnly}
          role="combobox"
          aria-expanded={open}
          aria-describedby={describedBy}
          aria-autocomplete={readOnly ? undefined : 'list'}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && keys.active >= 0 ? suggestionId(listId, keys.active) : undefined}
          className="fc-filters-mono"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (open) keys.onKeyDown(event);
          }}
          onChange={(event) => {
            const text = event.target.value;
            setShown((current) => ({ ...current, text }));
            setClosedFor(null);
            commit(text);
          }}
        />
        {open ? (
          <SuggestionList
            id={listId}
            label={scopedName('Variáveis', `${label}, ${scope}`)}
            items={items.map((variable) => ({ key: variable.name, label: variable.name, detail: DATA_TYPE_LABELS[variable.type] }))}
            active={keys.active}
            onPick={(index) => pick(items[index]!)}
            onActivate={keys.setActive}
          />
        ) : null}
      </div>
      {empty && !error ? (
        <Text as="p" id={helpId} variant="label-12" emphasis="secondary" className="fc-filters-parameter-hint">
          {empty}
        </Text>
      ) : null}
    </div>
  );
}
