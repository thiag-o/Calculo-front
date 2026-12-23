import { useLayoutEffect, useRef, useState } from 'react';
import { TextField } from '../../design-system';
import { useDraftEditor, type WorkflowProblem } from '../draft';
import { problemText, scopedName, useFieldsState, useFocusOnSelection } from '../properties';
import { ALIAS_LABEL, ALIAS_TOOLTIP, NOT_SAVED_NOTE } from './messages';

export interface AliasFieldProps {
  /** The alias in the definition. */
  value: string;
  /** Why the text cannot go to the definition, or `null`. */
  validate: (text: string) => string | null;
  /** Called once, with a valid alias that differs from the one in the definition: when confirmed, or when the field leaves. */
  onCommit: (alias: string) => void;
  /** The field's `path` in the analysed definition: its problems and the focus from the Problems tab. */
  path: string | null;
  problems: readonly WorkflowProblem[];
}

/**
 * The alias of a dependency. Unlike the other name fields, which write each valid text as it is typed, this one writes only
 * when the person confirms (Enter, or leaving the field) or the field leaves the screen (panel closed, another item selected,
 * editor left): the alias renames the sources that use it, so a text typed on the way (`fre` of an alias already taken) must
 * never reach the draft. While the text is invalid, the definition keeps the alias it had, and an invalid text that leaves
 * the screen is dropped. Undo, redo and reload replace the text with the definition's.
 */
export function AliasField({ value, validate, onCommit, path, problems }: AliasFieldProps) {
  const { readOnly, reasonId } = useFieldsState();
  const { definition } = useDraftEditor();
  const [shown, setShown] = useState({ text: value, from: value, definition });
  if (shown.from !== value || shown.definition !== definition) setShown({ text: value, from: value, definition });
  const input = useRef<HTMLInputElement>(null);
  useFocusOnSelection(path, () => input.current);

  const invalid = validate(shown.text);
  const error = invalid ? `${invalid} ${NOT_SAVED_NOTE}` : problemText(problems);

  function confirm() {
    if (shown.text !== value && invalid === null) onCommit(shown.text);
  }

  // A field removed from the screen gets no blur. The layout cleanup runs before the editor's own, which saves on leaving.
  const confirmOnLeave = useRef(confirm);
  useLayoutEffect(() => {
    confirmOnLeave.current = confirm;
  });
  useLayoutEffect(() => () => confirmOnLeave.current(), []);

  return (
    <TextField
      ref={input}
      label={ALIAS_LABEL}
      aria-label={scopedName(ALIAS_LABEL, value)}
      value={shown.text}
      maxLength={63}
      spellCheck={false}
      autoComplete="off"
      tooltip={ALIAS_TOOLTIP}
      error={error}
      disabled={readOnly}
      aria-describedby={reasonId}
      className="fc-properties-mono"
      onChange={(event) => {
        const text = event.target.value;
        setShown((current) => ({ ...current, text }));
      }}
      onBlur={confirm}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        confirm();
      }}
    />
  );
}
