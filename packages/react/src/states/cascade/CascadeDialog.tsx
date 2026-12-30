import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { Button, Dialog, DialogClose, Notice, Select, Skeleton, TextField } from '../../design-system';
import { readNewValue } from '../adjustment';
import { readErrorMessage, shortExecutionId, useStateApplications, type CascadeSimulation, type State, type StateKey } from '../api';
import { applicationText } from './format';
import {
  isFinalSimulateError,
  NO_BEFORE_VALUE_MESSAGE,
  NO_EXECUTION_MESSAGE,
  NO_KEY_MESSAGE,
  readTraceExecutions,
  simulateErrorMessage,
  simulateFieldErrors,
} from './messages';
import { useSimulateCascade } from './queries';
import './cascade.css';

const TRACE_LEVEL_LABELS: Readonly<Record<string, string>> = { minimal: 'Mínimo', standard: 'Padrão', full: 'Completo' };

export interface CascadeDialogProps {
  state: Pick<State, 'id' | 'key' | 'value_type' | 'scale'>;
  open: boolean;
  /** Called when the dialog closes (Esc, "Cancelar", "Fechar" or after the simulation starts). */
  onClose: () => void;
  /** Called with the simulation the API accepted (`pending`), before the dialog closes: the screen opens it. */
  onSimulated: (simulation: CascadeSimulation) => void;
  /** The key the fields start with when the dialog opens (the address of the screen, E11-24); parts the state lacks are ignored. */
  initialKey?: StateKey;
  /** Who gets the focus when the dialog closes: the button that opened it. */
  focusOnClose?: ComponentProps<typeof Dialog>['focusOnClose'];
}

/** The key typed part by part, with the parts in the order of the state; `undefined` while some part is empty. */
function typedKey(parts: State['key'], values: Readonly<Record<string, string>>): StateKey | undefined {
  const key: StateKey = {};
  for (const part of parts) {
    const value = (values[part.name] ?? '').trim();
    if (value === '') return undefined;
    key[part.name] = value;
  }
  return key;
}

/** The fields of the key at the start: the parts of the state that `initialKey` fills in. */
function startingKey(parts: State['key'], initialKey: StateKey | undefined): Record<string, string> {
  const values: Record<string, string> = {};
  for (const part of parts) {
    const value = initialKey?.[part.name];
    if (value !== undefined) values[part.name] = value;
  }
  return values;
}

/**
 * The dialog **Simular cascata** (E9-29): the **Execução de partida** (the executions that applied the state, "27/11 14:05 ·
 * fev/2026 · 1.000,00 → 0,00"), the **Valor antes desta execução** (in the Brazilian pattern, with the places of the type)
 * and, in the per-key state, the **Chave**, one field per part. **Simular cascata** says why it is disabled until everything is
 * filled in. A final refusal (`isFinalSimulateError`) takes
 * the button away until a field changes. The `409 cascade_needs_trace` lists the executions without the trace values, with the text of the API. Needs
 * `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function CascadeDialog({ state, open, onClose, onSimulated, initialKey, focusOnClose }: CascadeDialogProps) {
  const formId = useId();
  const perKey = state.key.length > 0;
  const applications = useStateApplications(state.id, open);
  const mutation = useSimulateCascade(state.id);
  const [executionId, setExecutionId] = useState('');
  const [beforeText, setBeforeText] = useState('');
  const [keyValues, setKeyValues] = useState<Record<string, string>>({});
  const [wasOpen, setWasOpen] = useState(false);
  const [seenInitialKey, setSeenInitialKey] = useState(initialKey);
  // The failure of a key that is no longer in the fields.
  const [staleError, setStaleError] = useState<Error | null>(null);

  // Opening the dialog starts the form again.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setExecutionId('');
      setBeforeText('');
      setKeyValues(startingKey(state.key, initialKey));
    }
  }

  // A new key while the dialog is open (another link to the same state) fills the key fields in and takes away the error of the
  // key before, unless a request is on its way: what is being sent is not changed under it, and that key is not applied later
  // either.
  if (initialKey !== seenInitialKey) {
    setSeenInitialKey(initialKey);
    if (open && wasOpen && initialKey !== undefined && !mutation.isPending) {
      setKeyValues(startingKey(state.key, initialKey));
      setStaleError(mutation.error);
    }
  }
  const submitError = mutation.error === staleError ? null : mutation.error;
  // A refusal that sending the same again does not change: **Simular cascata** goes away until a field changes.
  const finalRefusal = isFinalSimulateError(submitError);
  const errorRef = useRef<HTMLDivElement>(null);
  // The button that had the focus is gone: the focus goes to the text of the API.
  useEffect(() => {
    if (finalRefusal) errorRef.current?.focus();
  }, [finalRefusal]);

  const options = (applications.data ?? []).map((application) => ({
    value: application.execution_id,
    label: applicationText(application, state.value_type),
  }));
  // An execution that is no longer in the list (it was reloaded without it) is no longer chosen, nor sent.
  const chosenId = options.some((option) => option.value === executionId) ? executionId : '';

  const key = perKey ? typedKey(state.key, keyValues) : null;
  const reading = readNewValue(state.value_type, state.scale, beforeText);

  // Why the main button is disabled, in the order of the fields.
  let disabledReason: string | undefined;
  if (chosenId === '') disabledReason = NO_EXECUTION_MESSAGE;
  else if (key === undefined) disabledReason = NO_KEY_MESSAGE;
  else if (beforeText.trim() === '') disabledReason = NO_BEFORE_VALUE_MESSAGE;
  else if (!reading.ok) disabledReason = reading.message;

  // The dialog stays open while the request is on its way: closing it would let the form be sent again and start a second
  // simulation. Esc, the overlay and "Cancelar" wait for the answer.
  function close() {
    if (mutation.isPending) return;
    mutation.reset();
    onClose();
  }

  function submit() {
    if (disabledReason || !reading.ok || key === undefined || mutation.isPending || finalRefusal) return;
    mutation.mutate(
      { from_execution_id: chosenId, key, before_value: reading.value },
      {
        onSuccess: (simulation) => {
          onSimulated(simulation);
          mutation.reset();
          onClose();
        },
      },
    );
  }

  function typed(change: () => void) {
    change();
    if (mutation.isError) mutation.reset();
  }

  const fieldErrors = simulateFieldErrors(submitError);
  const fieldOnly = fieldErrors.key !== undefined || fieldErrors.beforeValue !== undefined;
  const errorNote = submitError !== null && (fieldErrors.others || !fieldOnly);
  const traceExecutions = readTraceExecutions(submitError);

  let executionField;
  if (applications.isPending) {
    executionField = (
      <div className="fc-field" aria-busy="true">
        <span className="fc-cascade-field-label">Execução de partida</span>
        <Skeleton width="100%" />
        <span className="fc-cascade-visually-hidden" role="status">
          Carregando as execuções
        </span>
      </div>
    );
  } else if (applications.isError && options.length === 0) {
    executionField = (
      <Notice
        type="error"
        title="Não foi possível carregar as execuções"
        actions={
          <Button size="small" loading={applications.isFetching} onClick={() => void applications.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {readErrorMessage(applications.error)}
      </Notice>
    );
  } else if (options.length === 0) {
    executionField = (
      <Notice type="warning" title="Nenhuma execução aplicou este estado">
        A simulação parte de uma execução de lote que aplicou o estado. Execute o lote e volte aqui.
      </Notice>
    );
  } else {
    executionField = (
      <div className="fc-cascade-execution">
        <Select
          label="Execução de partida"
          placeholder="Escolha a execução"
          value={chosenId}
          onValueChange={(next) => typed(() => setExecutionId(next))}
          options={options}
        />
        {applications.hasNextPage ? (
          <Button size="small" variant="ghost" loading={applications.isFetchingNextPage} onClick={() => void applications.fetchNextPage()}>
            Carregar mais execuções
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <Dialog
      title="Simular cascata"
      description="Refaz, só como simulação, a execução escolhida e as que aplicaram o estado depois dela. Nada muda no estado."
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      focusOnClose={focusOnClose}
      className="fc-cascade-dialog"
      actions={
        <>
          <DialogClose>
            <Button>Cancelar</Button>
          </DialogClose>
          {finalRefusal ? null : (
            <Button
              variant="primary"
              type="submit"
              form={formId}
              loading={mutation.isPending}
              disabledReason={disabledReason}
              showReason="beside"
            >
              Simular cascata
            </Button>
          )}
        </>
      }
    >
      <form
        id={formId}
        className="fc-cascade-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {executionField}
        {perKey ? (
          <fieldset className="fc-cascade-key">
            <legend className="fc-cascade-field-label">Chave</legend>
            {state.key.map((part, index) => (
              <TextField
                key={part.name}
                label={part.name}
                type={part.type === 'date' ? 'date' : 'text'}
                inputMode={part.type === 'integer' ? 'numeric' : undefined}
                autoComplete="off"
                value={keyValues[part.name] ?? ''}
                error={index === 0 ? fieldErrors.key : undefined}
                onChange={(event) => typed(() => setKeyValues({ ...keyValues, [part.name]: event.target.value }))}
              />
            ))}
          </fieldset>
        ) : null}
        {state.value_type === 'boolean' ? (
          <Select
            label="Valor antes desta execução"
            value={beforeText}
            onValueChange={(next) => typed(() => setBeforeText(next))}
            options={[
              { value: 'true', label: 'Verdadeiro' },
              { value: 'false', label: 'Falso' },
            ]}
            error={fieldErrors.beforeValue}
          />
        ) : (
          <TextField
            label="Valor antes desta execução"
            type={state.value_type === 'date' ? 'date' : 'text'}
            inputMode={state.value_type === 'integer' || state.value_type === 'decimal' ? 'decimal' : undefined}
            autoComplete="off"
            value={beforeText}
            error={fieldErrors.beforeValue}
            onChange={(event) => typed(() => setBeforeText(event.target.value))}
          />
        )}
        {errorNote ? (
          <div ref={errorRef} tabIndex={-1}>
            <Notice type="error">
              {simulateErrorMessage(submitError)}
              {traceExecutions.length > 0 ? (
                <ul className="fc-cascade-trace-list" aria-label="Execuções sem os valores do trace">
                  {traceExecutions.map((execution) => (
                    <li key={execution.id}>
                      {`Execução ${shortExecutionId(execution.id)} · trace ${TRACE_LEVEL_LABELS[execution.trace_level] ?? execution.trace_level}`}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Notice>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
