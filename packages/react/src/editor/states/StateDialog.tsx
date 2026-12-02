import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../api';
import type { Variable } from '../../catalog';
import { Button, Dialog, DialogClose, Notice, Select, Text, TextField, textClasses } from '../../design-system';
import { useDraftEditor } from '../draft';
import { SegmentedControl, scopedName, PlusIcon, TrashIcon } from '../properties';
import { InitialDatasetFields } from './InitialDatasetFields';
import {
  EDIT_STATE_TITLE,
  FIXED_SHAPE_NOTE,
  INITIAL_KIND_LABELS,
  INITIAL_VALUE_HELP,
  KEY_PARTS_FULL,
  KEY_PARTS_MAX,
  KEY_TYPES,
  LAST_PART,
  NEW_STATE_TITLE,
  SAVE,
  SAVING_REASON,
  SHAPE_LABELS,
  STATE_NAME_MAX,
  VALUE_TYPES,
  VALUE_TYPE_LABELS,
  keyShapeText,
  typeText,
} from './labels';
import { useCreateState, useUpdateState, type StateKeyType, type WorkflowState } from './queries';
import {
  emptyForm,
  formField,
  formOf,
  isShownField,
  newPart,
  readNewState,
  readStateUpdate,
  withPartType,
  withoutStaleValueVariable,
  type FormErrors,
  type InitialKind,
  type KeyPartForm,
  type StateForm,
  type StateShape,
} from './stateForm';
import type { DataType } from './stateNode';
import './states.css';

const TYPE_OPTIONS = VALUE_TYPES.map((value) => ({ value, label: VALUE_TYPE_LABELS[value] }));
const KEY_TYPE_OPTIONS = KEY_TYPES.map((value) => ({ value, label: VALUE_TYPE_LABELS[value] }));
const SHAPE_OPTIONS = (['global', 'keyed'] as const).map((value) => ({ value, label: SHAPE_LABELS[value] }));
const KIND_OPTIONS = (['fixed', 'dataset'] as const).map((value) => ({ value, label: INITIAL_KIND_LABELS[value] }));
const BOOLEAN_OPTIONS = [
  { value: 'true', label: 'Verdadeiro' },
  { value: 'false', label: 'Falso' },
];

export interface StateDialogProps {
  /** The state to edit. Without it, a new state of the workflow. */
  state?: WorkflowState;
  /** The state as the API saved it. The caller closes the dialog. */
  onSaved: (state: WorkflowState) => void;
  /** Closed without saving (Cancelar, Esc or "Fechar"). */
  onClose: () => void;
  /** Who gets the focus back when the dialog closes. */
  focusOnClose?: () => HTMLElement | null | undefined;
}

/**
 * "Novo estado" and "Editar estado" (E9-22): the name; the type (with the places of a decimal) and the key, Global or Por
 * chave with up to 3 parts (name in mono, Texto, Inteiro or Data), which only show when editing ("Para mudar o tipo ou a
 * chave, crie outro estado."); and the initial value, fixed (in the Brazilian pattern, never rounded) or read from a
 * dataset (the variable of the value, one variable per part of the key and filters with fixed values only). A new state
 * goes by the workflow's route, an edit by `PUT /v1/states/{id}`; a repeated name (`409 state_name_taken`) shows in the
 * name field. While saving, the dialog stays open (ADR 0064).
 */
export function StateDialog({ state, onSaved, onClose, focusOnClose }: StateDialogProps) {
  const { workflowId, definition } = useDraftEditor();
  const formId = useId();
  const create = useCreateState(workflowId);
  const update = useUpdateState(workflowId);
  const saving = create.isPending || update.isPending;
  const [form, setForm] = useState<StateForm>(() => (state ? formOf(state) : emptyForm(definition.settings.rounding.scale)));
  const [submitted, setSubmitted] = useState(false);
  const [apiErrors, setApiErrors] = useState<FormErrors>({});
  const [apiMessage, setApiMessage] = useState<string | null>(null);
  // The variables of the chosen dataset once they loaded (the fields of the dataset write them here).
  const loadedVariables = useRef<readonly Variable[] | null>(null);
  const formElement = useRef<HTMLFormElement>(null);
  const noteElement = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  // After a refused save the focus goes back to the first field with an error, or to the note.
  const focusAfterAnswer = useRef(false);

  useEffect(() => {
    if (saving || !focusAfterAnswer.current) return;
    const target = formElement.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? noteElement.current;
    // The answer may come before the errors are on screen: the focus waits for a target (the next submit starts over).
    if (!target) return;
    focusAfterAnswer.current = false;
    target.focus();
  }, [saving, apiErrors, apiMessage]);

  const reading = state ? readStateUpdate(form, state) : readNewState(form);
  const errors = reading.ok ? {} : reading.errors;

  /** The error of a field: the API's, or the form's once "Salvar" was pressed or the field has text that cannot go. */
  function errorOf(field: string, typed = false): string | undefined {
    return apiErrors[field] ?? (submitted || typed ? errors[field] : undefined);
  }

  function edit(next: (current: StateForm) => StateForm) {
    setForm(next);
    setApiErrors({});
    setApiMessage(null);
  }

  function failed(error: unknown) {
    focusAfterAnswer.current = true;
    if (error instanceof ApiError && error.code === 'state_name_taken') {
      setApiErrors({ name: error.message });
      setApiMessage(null);
      return;
    }
    if (error instanceof ApiError && Object.keys(error.fields).length > 0) {
      const byField: FormErrors = {};
      const loose: string[] = [];
      for (const [field, message] of Object.entries(error.fields)) {
        const target = formField(field, form);
        // A field that is not on screen (the places of a type that has none, the key of a state being edited): the note.
        if (target === null || !isShownField(target, form, state !== undefined, loadedVariables.current !== null)) loose.push(message);
        else byField[target] = byField[target] ? `${byField[target]} ${message}` : message;
      }
      setApiErrors(byField);
      setApiMessage(loose.length > 0 ? loose.join(' ') : null);
      return;
    }
    setApiMessage(error instanceof Error ? error.message : String(error));
  }

  function submit() {
    setSubmitted(true);
    if (saving) return;
    focusAfterAnswer.current = false;
    // The fields are disabled while saving: the focus waits on "Salvar" (which only shows the progress) instead of being lost.
    const keepFocus = () => saveButton.current?.focus();
    if (state) {
      const read = readStateUpdate(form, state);
      if (!read.ok) return;
      keepFocus();
      update.mutate({ id: state.id, body: read.body }, { onSuccess: onSaved, onError: failed });
    } else {
      const read = readNewState(form);
      if (!read.ok) return;
      keepFocus();
      create.mutate(read.body, { onSuccess: onSaved, onError: failed });
    }
  }

  return (
    <Dialog
      open
      title={state ? EDIT_STATE_TITLE : NEW_STATE_TITLE}
      className="fc-state-dialog"
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // While saving, nothing closes the dialog (ADR 0064): the answer comes back to it.
        if (!open && !saving) onClose();
      }}
      actions={
        <>
          {saving ? (
            <Button disabledReason={SAVING_REASON}>Cancelar</Button>
          ) : (
            <DialogClose>
              <Button>Cancelar</Button>
            </DialogClose>
          )}
          <Button ref={saveButton} type="submit" form={formId} variant="primary" loading={saving}>
            {SAVE}
          </Button>
        </>
      }
    >
      <form
        ref={formElement}
        id={formId}
        className="fc-state-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {/* While saving, nothing changes what is being sent (ADR 0064). */}
        <fieldset className="fc-state-form-fields" disabled={saving}>
          <TextField
            label="Nome"
            autoComplete="off"
            maxLength={STATE_NAME_MAX}
            value={form.name}
            error={errorOf('name')}
            onChange={(event) => {
              const name = event.target.value;
              edit((current) => ({ ...current, name }));
            }}
          />

          {state ? (
            <FixedShape state={state} />
          ) : (
            <>
              <div className="fc-state-form-row">
                <Select
                  label="Tipo"
                  value={form.valueType}
                  options={TYPE_OPTIONS}
                  onValueChange={(value) => {
                    const valueType = VALUE_TYPES.find((type) => type === value);
                    // A value typed for another type does not serve the new one.
                    if (valueType) edit((current) => ({ ...current, valueType, fixed: '', variableId: '' }));
                  }}
                />
                {form.valueType === 'decimal' ? (
                  <TextField
                    label="Casas decimais"
                    autoComplete="off"
                    inputMode="numeric"
                    maxLength={2}
                    value={form.scale}
                    error={errorOf('scale', form.scale !== '')}
                    onChange={(event) => {
                      const scale = event.target.value;
                      // The variable chosen for the value may have more places than the state now accepts: it goes.
                      edit((current) => withoutStaleValueVariable({ ...current, scale }, loadedVariables.current));
                    }}
                  />
                ) : null}
              </div>
              <SegmentedControl<StateShape>
                label="Chave"
                options={SHAPE_OPTIONS}
                value={form.shape}
                onChange={(shape) => edit((current) => ({ ...current, shape, parts: shape === 'keyed' && current.parts.length === 0 ? [newPart()] : current.parts }))}
              />
              {form.shape === 'keyed' ? (
                <KeyParts
                  parts={form.parts}
                  errorOf={errorOf}
                  onChange={(parts) => edit((current) => ({ ...current, parts }))}
                  onTypeChange={(partId, type) => edit((current) => withPartType(current, partId, type))}
                />
              ) : null}
            </>
          )}

          <div className="fc-state-form-section">
            <SegmentedControl<InitialKind>
              label="Valor inicial"
              options={KIND_OPTIONS}
              value={form.initialKind}
              onChange={(initialKind) => edit((current) => ({ ...current, initialKind }))}
            />
            <Text as="p" variant="label-12" emphasis="tertiary" className="fc-state-form-help">
              {INITIAL_VALUE_HELP}
            </Text>
            {form.initialKind === 'fixed' ? (
              <FixedValueField
                type={form.valueType}
                scale={form.scale}
                value={form.fixed}
                error={errorOf('fixed', form.fixed.trim() !== '')}
                onChange={(fixed) => edit((current) => ({ ...current, fixed }))}
              />
            ) : (
              <InitialDatasetFields form={form} errorOf={errorOf} onChange={edit} loadedVariables={loadedVariables} />
            )}
          </div>
        </fieldset>

        {apiMessage ? (
          <div ref={noteElement} tabIndex={-1} className="fc-state-form-note">
            <Notice type="error">{apiMessage}</Notice>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}

/** The type and the key of a state that exists: they never change (E9-22). */
function FixedShape({ state }: { state: WorkflowState }) {
  const label = textClasses({ variant: 'label-13', emphasis: 'secondary' });
  return (
    <div className="fc-state-form-fixed">
      <dl className="fc-state-pairs">
        <div>
          <dt className={label}>Tipo</dt>
          <dd className={textClasses({ variant: 'label-14' })}>{typeText(state.value_type, state.scale)}</dd>
        </div>
        <div>
          <dt className={label}>Chave</dt>
          <dd className={`${textClasses({ variant: 'label-14' })} fc-state-mono-parts`}>{keyShapeText(state.key)}</dd>
        </div>
      </dl>
      <Text as="p" variant="label-12" emphasis="secondary">
        {FIXED_SHAPE_NOTE}
      </Text>
    </div>
  );
}

interface KeyPartsProps {
  parts: readonly KeyPartForm[];
  errorOf: (field: string, typed?: boolean) => string | undefined;
  onChange: (parts: KeyPartForm[]) => void;
  /** A part got another type: the variable chosen for it, of the old type, goes. */
  onTypeChange: (partId: number, type: StateKeyType) => void;
}

/** The parts of the key, up to 3: the name (mono, the variable name rule) and the type (Texto, Inteiro or Data). */
function KeyParts({ parts, errorOf, onChange, onTypeChange }: KeyPartsProps) {
  const full = parts.length >= KEY_PARTS_MAX;
  return (
    <ol className="fc-state-parts" aria-label="Partes da chave">
      {parts.map((part, index) => {
        const scope = `parte ${index + 1}`;
        return (
          <li key={part.id} className="fc-state-part">
            <TextField
              label="Nome da parte"
              aria-label={scopedName('Nome da parte', scope)}
              className="fc-properties-mono"
              autoComplete="off"
              spellCheck={false}
              maxLength={63}
              value={part.name}
              error={errorOf(`part:${part.id}`, part.name !== '')}
              onChange={(event) => {
                const name = event.target.value;
                onChange(parts.map((item) => (item.id === part.id ? { ...item, name } : item)));
              }}
            />
            <Select
              label={
                <>
                  <span aria-hidden="true">Tipo da parte</span>
                  <span className="fc-properties-visually-hidden">{scopedName('Tipo da parte', scope)}</span>
                </>
              }
              value={part.type}
              options={KEY_TYPE_OPTIONS}
              onValueChange={(value) => {
                const type = KEY_TYPES.find((candidate) => candidate === value);
                if (type) onTypeChange(part.id, type);
              }}
            />
            <Button
              iconOnly
              variant="ghost"
              size="small"
              className="fc-state-part-remove"
              label={scopedName('Remover parte', scope)}
              icon={<TrashIcon size={14} />}
              disabledReason={parts.length === 1 ? LAST_PART : undefined}
              onClick={() => onChange(parts.filter((item) => item.id !== part.id))}
            />
          </li>
        );
      })}
      <li>
        <Button size="small" icon={<PlusIcon size={14} />} disabledReason={full ? KEY_PARTS_FULL : undefined} onClick={() => onChange([...parts, newPart()])}>
          Incluir parte
        </Button>
      </li>
    </ol>
  );
}

interface FixedValueFieldProps {
  type: DataType;
  scale: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}

/** "Número com 2 casas": the type in words, under the value. */
function valueHelp(type: DataType, scale: string): string {
  switch (type) {
    case 'integer':
      return 'Número inteiro, como 1.500.';
    case 'decimal':
      if (!/^\d{1,2}$/.test(scale)) return 'Número, como 1.500,00.';
      return scale === '1' ? 'Número com até 1 casa, como 1.500,5.' : `Número com até ${scale} casas, como 1.500,00.`;
    case 'datetime':
      return 'Data e hora, como 27/11/2026 14:05.';
    default:
      return '';
  }
}

/** The fixed initial value, by the type of the state: a number in the Brazilian pattern, a date, a text or a boolean. */
function FixedValueField({ type, scale, value, error, onChange }: FixedValueFieldProps) {
  if (type === 'boolean') {
    return <Select label="Valor" value={value} options={BOOLEAN_OPTIONS} error={error} onValueChange={onChange} />;
  }
  const numeric = type === 'integer' || type === 'decimal';
  return (
    <TextField
      label="Valor"
      type={type === 'date' ? 'date' : 'text'}
      autoComplete="off"
      inputMode={numeric ? 'decimal' : undefined}
      className={numeric ? 'fc-state-number' : undefined}
      tooltip={valueHelp(type, scale) || undefined}
      value={value}
      error={error}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
