import { useMemo, useRef, useState } from 'react';
import { Text, TextField, type SelectOption } from '../../../design-system';
import { useDraftEditor, type WorkflowProblem } from '../../draft';
import { PathSelect, problemText, useFieldsState, useFocusOnSelection } from '../../properties';
import { NOW_ANCHOR, formatDays, readLastDays, relativeWindowText } from './filterRules';
import { NOT_SAVED_NOTE } from './LiteralField';
import { servingReferences } from './parameterHints';
import { scopedName } from './paths';

export interface RelativeDateFieldsProps {
  scope: string;
  /** The days in the definition (`"30"`), or empty. */
  days: string;
  /** The anchor in the definition: `now`, `@data_corte`, `@periodo.inicio`… */
  anchor?: string | null;
  daysPath: string | null;
  anchorPath: string | null;
  problems: { days: readonly WorkflowProblem[]; anchor: readonly WorkflowProblem[] };
  onDays: (days: string) => void;
  onAnchor: (anchor: string) => void;
}

/** The label of the anchor "now": the injected now of the run, the preview or Calcular. */
export const NOW_LABEL = 'Hoje';

/**
 * "Nos últimos [30] dias antes de [Hoje | @periodo.inicio | …]" (E8-20; design §7, "últimos 30 dias"): the days, from 1 to
 * 3.650 (a number out of it stays only in the field, ADR 0046), and the anchor, "Hoje" or a parameter of the draft that is a
 * date (a `date`, or `.inicio` and `.fim` of a period). Below, the window: "Da data − 30 dias até a véspera." (D-E8-5).
 */
export function RelativeDateFields({ scope, days, anchor, daysPath, anchorPath, problems, onDays, onAnchor }: RelativeDateFieldsProps) {
  const { readOnly } = useFieldsState();
  const { definition } = useDraftEditor();
  const [shown, setShown] = useState({ text: formatDays(days), from: days });
  if (shown.from !== days) {
    const typed = readLastDays(shown.text);
    setShown({ text: typed.ok && typed.value === days ? shown.text : formatDays(days), from: days });
  }
  const input = useRef<HTMLInputElement>(null);
  useFocusOnSelection(daysPath, () => input.current);

  const reading = readLastDays(shown.text);
  const daysError = reading.ok ? problemText(problems.days) : `${reading.message} ${NOT_SAVED_NOTE}`;
  const windowText = reading.ok && !daysError ? relativeWindowText(reading.value) : null;

  // The anchors: "Hoje" and the references of the draft's parameters that are a date (a list never serves: one date only).
  const options = useMemo<SelectOption[]>(() => {
    const references = servingReferences(definition.parameters, 'date', '=').map((reference) => ({ value: reference.text, label: reference.text }));
    const all = [{ value: NOW_ANCHOR, label: NOW_LABEL }, ...references];
    // An anchor the list does not have (a parameter removed or renamed) stays, so the select shows it and its problem.
    // A missing anchor is the same as `null`: no option for it (the API leaves it out of a filter that has none).
    if (anchor && !all.some((option) => option.value === anchor)) all.push({ value: anchor, label: anchor });
    return all;
  }, [definition.parameters, anchor]);

  return (
    <div className="fc-filters-value">
      <div className="fc-filters-relative">
        <TextField
          ref={input}
          label="Nos últimos"
          aria-label={scopedName('Nos últimos', scope)}
          value={shown.text}
          inputMode="numeric"
          maxLength={10}
          spellCheck={false}
          autoComplete="off"
          error={daysError}
          disabled={readOnly}
          className="fc-filters-mono"
          onChange={(event) => {
            const text = event.target.value;
            setShown((current) => ({ ...current, text }));
            const next = readLastDays(text);
            if (next.ok && next.value !== days) onDays(next.value);
          }}
        />
        <PathSelect
          label="Dias antes de"
          scope={scope}
          value={anchor ?? ''}
          options={options}
          placeholder="Escolha a data"
          path={anchorPath}
          problems={problems.anchor}
          onChange={onAnchor}
        />
      </div>
      {windowText ? (
        <Text as="p" variant="label-12" emphasis="tertiary" className="fc-filters-parameter-hint">
          {windowText}
        </Text>
      ) : null}
    </div>
  );
}
