import { useId, useRef, useState, type ComponentProps } from 'react';
import { Button, Dialog, DialogClose, FieldMessage, Label, Notice, Select, TextField } from '../../design-system';
import {
  scalarText,
  stateKeyText,
  versionText,
  type State,
  type StateKey,
  type StateScalar,
  type StatementLine,
} from '../api';
import { REASON_MAX_LENGTH, REASON_REQUIRED_MESSAGE, SAME_VALUE_MESSAGE, adjustErrorMessage, adjustFieldErrors, lockedAdjustMessage, notAppliedAdjustMessage, readConflictCurrent } from './messages';
import { DATETIME_HELP, initialValueText, isSameValue, readNewValue } from './newValue';
import { useAdjustState } from './queries';
import './adjustment.css';

/** What is being adjusted: the global value (`key` null) or one key, with the value and the version the screen showed. */
export interface AdjustTarget {
  key: StateKey | null;
  value: StateScalar;
  version: number;
}

export interface AdjustValueDialogProps {
  state: Pick<State, 'id' | 'key' | 'value_type' | 'scale'>;
  /** What to adjust. `null`: the modal is closed. */
  target: AdjustTarget | null;
  /** Called when the modal closes (Esc, "Cancelar", "Fechar" or after the adjustment). */
  onClose: () => void;
  /** Called with the new line of the statement after the adjustment, before the modal closes. */
  onAdjusted?: (line: StatementLine) => void;
  /** Who gets the focus when the modal closes: the button that opened it. */
  focusOnClose?: ComponentProps<typeof Dialog>['focusOnClose'];
  /** The "Novo valor" the field starts with, as typed (the simulation of the cascade proposes one, E9-29). Default: the current. */
  initialValue?: string;
  /** The "Motivo" the field starts with. Default: empty. */
  initialReason?: string;
  /** The simulation of the cascade the adjustment comes from (`cascade_simulation_id`). Default: none. */
  cascadeSimulationId?: string;
}

/**
 * The modal **Ajustar valor** (E9-28; estilos §7.7, "Modal de confirmação com motivo"): the current value and version (and the
 * key, in the per-key state), the field **Novo valor** (in the Brazilian pattern, with the places of the type) and the
 * **Motivo**, required, up to 500 characters with the counter. The main button says why it is disabled, beside it. The value
 * and the version shown are those of the moment the modal opened; after a `409 state_version_conflict` they become the ones
 * the API says, and the next adjustment goes with that version. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function AdjustValueDialog({
  state,
  target,
  onClose,
  onAdjusted,
  focusOnClose,
  initialValue,
  initialReason = '',
  cascadeSimulationId,
}: AdjustValueDialogProps) {
  const open = target !== null;
  const formId = useId();
  const reasonId = useId();
  const reasonCountId = useId();
  const reasonErrorId = useId();
  const mutation = useAdjustState(state.id);
  // What the modal shows as current: the target when it opened, then what a conflict says.
  const [current, setCurrent] = useState<AdjustTarget | null>(target);
  const [valueText, setValueText] = useState('');
  const [reason, setReason] = useState(initialReason);
  const [wasOpen, setWasOpen] = useState(false);

  // Opening the modal starts the form again, with the target of that moment (not the one of an earlier opening).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (target) {
      setCurrent(target);
      setValueText(initialValue ?? initialValueText(state.value_type, target.value));
      setReason(initialReason);
    }
  }

  const type = state.value_type;
  const reading = readNewValue(type, state.scale, valueText);
  const trimmedReason = reason.trim();

  // After a `409 state_locked` the button stays disabled, with the lock as the reason, until something is typed or the modal closes.
  const lockedMessage = lockedAdjustMessage(mutation.error);
  // After a `409 execution_not_applied` it stays disabled, with the text of the API, until the modal closes: typing does not change it.
  const notAppliedMessage = notAppliedAdjustMessage(mutation.error);

  // Why the main button is disabled (E9-28); the lock of the last try, then the value, then the reason.
  let disabledReason: string | undefined;
  if (lockedMessage) disabledReason = lockedMessage;
  else if (notAppliedMessage) disabledReason = notAppliedMessage;
  else if (!reading.ok) disabledReason = reading.message;
  else if (current && isSameValue(type, reading.value, current.value)) disabledReason = SAME_VALUE_MESSAGE;
  else if (trimmedReason === '') disabledReason = REASON_REQUIRED_MESSAGE;

  // Counts the closings: an answer that comes after the modal closed (or opened again) is not about what is on screen.
  const closings = useRef(0);

  // Closing forgets the error of the last try, so the next opening starts clean.
  function close() {
    closings.current += 1;
    mutation.reset();
    onClose();
  }

  function submit() {
    if (!current || !reading.ok || disabledReason || mutation.isPending) return;
    const startedAt = closings.current;
    mutation
      .mutateAsync({
        key: current.key,
        expected_version: current.version,
        value: reading.value,
        reason: trimmedReason,
        cascade_simulation_id: cascadeSimulationId ?? null,
      })
      .then(
        (line) => {
          // The adjustment was written, even if the modal was closed meanwhile: the screen still learns of the new line.
          // A host that throws there neither keeps the modal open nor leaves a rejection nobody handles.
          try {
            onAdjusted?.(line);
          } catch (error) {
            reportError(error);
          }
          if (closings.current === startedAt) close();
        },
        (error: unknown) => {
          if (closings.current !== startedAt) return;
          // The value changed meanwhile: what is shown as current, and the version of the next adjustment, are now the API's.
          const now = readConflictCurrent(error);
          if (now) setCurrent((previous) => (previous ? { ...previous, value: now.value, version: now.version } : previous));
        },
      );
  }

  const fieldErrors = adjustFieldErrors(mutation.error);
  const fieldOnly = fieldErrors.value !== undefined || fieldErrors.reason !== undefined;
  const errorNote = mutation.error !== null && (fieldErrors.others || !fieldOnly);
  const keyText = current?.key ? stateKeyText(current.key, state.key) : null;
  const currentText = current ? `Valor atual ${scalarText(current.value, type)} · ${versionText(current.version)}` : '';

  function typed(change: () => void) {
    change();
    // What was typed again answers the message under the field.
    if (fieldOnly || lockedMessage) mutation.reset();
  }

  return (
    <Dialog
      title="Ajustar valor"
      description={keyText ? `Chave ${keyText} · ${currentText}` : currentText}
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      focusOnClose={focusOnClose}
      className="fc-adjust"
      actions={
        <>
          <DialogClose>
            <Button>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            loading={mutation.isPending}
            disabledReason={disabledReason}
            showReason="beside"
          >
            Ajustar valor
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="fc-adjust-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {type === 'boolean' ? (
          <Select
            label="Novo valor"
            value={valueText}
            onValueChange={(next) => typed(() => setValueText(next))}
            options={[
              { value: 'true', label: 'Verdadeiro' },
              { value: 'false', label: 'Falso' },
            ]}
            error={fieldErrors.value}
          />
        ) : (
          <TextField
            label="Novo valor"
            type={type === 'date' ? 'date' : 'text'}
            inputMode={type === 'integer' || type === 'decimal' ? 'decimal' : undefined}
            autoComplete="off"
            value={valueText}
            tooltip={type === 'datetime' ? DATETIME_HELP : undefined}
            error={fieldErrors.value}
            onChange={(event) => typed(() => setValueText(event.target.value))}
          />
        )}
        <div className="fc-field">
          <Label htmlFor={reasonId}>Motivo</Label>
          <textarea
            id={reasonId}
            className="fc-adjust-reason"
            rows={3}
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            aria-required="true"
            aria-invalid={fieldErrors.reason ? true : undefined}
            aria-describedby={fieldErrors.reason ? `${reasonErrorId} ${reasonCountId}` : reasonCountId}
            onChange={(event) => typed(() => setReason(event.target.value))}
          />
          {fieldErrors.reason ? (
            <FieldMessage id={reasonErrorId} type="error">
              {fieldErrors.reason}
            </FieldMessage>
          ) : null}
          <FieldMessage id={reasonCountId}>{`${reason.length}/${REASON_MAX_LENGTH} caracteres`}</FieldMessage>
        </div>
        {errorNote ? <Notice type="error">{adjustErrorMessage(mutation.error, type)}</Notice> : null}
      </form>
    </Dialog>
  );
}
