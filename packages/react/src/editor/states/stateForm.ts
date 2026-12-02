// The "Novo estado" and "Editar estado" form (E9-22): what is typed (always text, as on screen) and the body it becomes
// (`NewState` or `StateUpdate`), or why it cannot go yet. A value is never rounded: more places than the state has are
// refused here, like the API (E4-14).
import type { Variable } from '../../catalog';
import { formatApiNumber, formatDateTime, readBrazilianNumber } from '../../design-system';
import { NAME_PATTERN, NAME_RULE_MESSAGE, SCALE_RULE_MESSAGE, parseScale } from '../properties';
import {
  DATASET_REQUIRED,
  DATETIME_FORMAT,
  DATE_REQUIRED,
  FILTER_VALUE_REQUIRED,
  FIXED_VALUE_REQUIRED,
  PART_NAME_DUPLICATE,
  STATE_NAME_REQUIRED,
  VALUE_VARIABLE_REQUIRED,
  keyVariableRequired,
} from './labels';
import type { InitialValueFilter, NewState, StateInitialValue, StateKeyType, StateUpdate, WorkflowState } from './queries';
import type { DataType } from './stateNode';

export type StateShape = 'global' | 'keyed';
export type InitialKind = 'fixed' | 'dataset';

/** A part of the key being typed: `id` only keeps the row on screen. */
export interface KeyPartForm {
  id: number;
  name: string;
  type: StateKeyType;
}

export interface StateForm {
  name: string;
  valueType: DataType;
  /** The places of a `decimal`, as typed. */
  scale: string;
  shape: StateShape;
  parts: KeyPartForm[];
  initialKind: InitialKind;
  /** The fixed value as typed: a number in the Brazilian pattern, a date `AAAA-MM-DD`, `true` or `false`… */
  fixed: string;
  datasetId: string | null;
  /** The dataset variable of the value (`''` while not chosen). */
  variableId: string;
  /** The dataset variable of each part, by the part's `id`. */
  keyVariableIds: Record<number, string>;
  filters: InitialValueFilter[];
}

/** Where an error shows: a field of the form, a part (`part:<id>`) or the variable of a part (`keyVariable:<id>`). */
export type FormErrors = Record<string, string>;

export type FormReading<T> = { ok: true; body: T } | { ok: false; errors: FormErrors };

let lastPartId = 0;

/** A new part of the key (an empty name, `Texto`). */
export function newPart(): KeyPartForm {
  lastPartId += 1;
  return { id: lastPartId, name: '', type: 'text' };
}

/** The empty form of a new state: `Decimal` with the workflow's places, global, with a fixed value. */
export function emptyForm(defaultScale: number): StateForm {
  return {
    name: '',
    valueType: 'decimal',
    scale: String(defaultScale),
    shape: 'global',
    parts: [],
    initialKind: 'fixed',
    fixed: '',
    datasetId: null,
    variableId: '',
    keyVariableIds: {},
    filters: [],
  };
}

/** The fixed value of the state as it shows in the field: `200,00`, `2026-11-27`, `27/11/2026 14:05:00`, `true`. */
function fixedText(value: string | boolean, type: DataType): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (type === 'integer' || type === 'decimal') return formatApiNumber(value);
  if (type === 'datetime') return formatDateTime(value);
  return value;
}

/** The form of a state that already exists (the type and the key only show). */
export function formOf(state: WorkflowState): StateForm {
  const parts = state.key.map((part) => {
    lastPartId += 1;
    return { id: lastPartId, name: part.name, type: part.type };
  });
  const initial = state.initial_value;
  const keyVariableIds: Record<number, string> = {};
  if (initial.kind === 'dataset') parts.forEach((part, index) => (keyVariableIds[part.id] = initial.key_variable_ids[index] ?? ''));
  return {
    name: state.name,
    valueType: state.value_type,
    scale: state.scale === null ? '' : String(state.scale),
    shape: parts.length === 0 ? 'global' : 'keyed',
    parts,
    initialKind: initial.kind,
    fixed: initial.kind === 'fixed' ? fixedText(initial.value, state.value_type) : '',
    datasetId: initial.kind === 'dataset' ? initial.dataset_id : null,
    variableId: initial.kind === 'dataset' ? initial.variable_id : '',
    keyVariableIds,
    filters: initial.kind === 'dataset' ? initial.filters.map((filter) => ({ ...filter, values: [...filter.values] })) : [],
  };
}

/** The places of the state: `null` out of the `decimal`. */
function scaleOf(form: StateForm): number | null {
  return form.valueType === 'decimal' ? parseScale(form.scale) : null;
}

/** `27/11/2026 14:05` (seconds optional), in the browser's time zone, as ISO 8601 in UTC. */
function readDateTime(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const [, day, month, year, hours, minutes, seconds = '00'] = match;
  const moment = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes), Number(seconds));
  const same =
    moment.getFullYear() === Number(year) &&
    moment.getMonth() === Number(month) - 1 &&
    moment.getDate() === Number(day) &&
    moment.getHours() === Number(hours) &&
    moment.getMinutes() === Number(minutes);
  return same ? moment.toISOString() : null;
}

/** The fixed value typed, in the type of the state, or why it is refused (more places are never rounded). */
export function readFixedValue(text: string, type: DataType, scale: number | null): { ok: true; value: string | boolean } | { ok: false; message: string } {
  if (text.trim() === '') return { ok: false, message: type === 'date' ? DATE_REQUIRED : FIXED_VALUE_REQUIRED };
  switch (type) {
    case 'integer':
    case 'decimal': {
      const reading = readBrazilianNumber(text, type === 'integer' ? 0 : scale);
      return reading.ok ? { ok: true, value: reading.value } : reading;
    }
    case 'boolean':
      return { ok: true, value: text === 'true' };
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? { ok: true, value: text } : { ok: false, message: DATE_REQUIRED };
    case 'datetime': {
      const value = readDateTime(text);
      return value === null ? { ok: false, message: DATETIME_FORMAT } : { ok: true, value };
    }
    default:
      return { ok: true, value: text };
  }
}

/** The errors of the type and the key (only in a new state: they never change afterwards). */
function shapeErrors(form: StateForm, errors: FormErrors) {
  if (form.valueType === 'decimal' && parseScale(form.scale) === null) errors.scale = SCALE_RULE_MESSAGE;
  if (form.shape === 'global') return;
  const counts = new Map<string, number>();
  for (const part of form.parts) counts.set(part.name, (counts.get(part.name) ?? 0) + 1);
  for (const part of form.parts) {
    if (!NAME_PATTERN.test(part.name)) errors[`part:${part.id}`] = NAME_RULE_MESSAGE;
    else if ((counts.get(part.name) ?? 0) > 1) errors[`part:${part.id}`] = PART_NAME_DUPLICATE;
  }
}

/** The parts of the key the form gives (none in the global). */
function partsOf(form: StateForm): KeyPartForm[] {
  return form.shape === 'global' ? [] : form.parts;
}

/** The initial value, or the errors of its fields. */
function readInitialValue(form: StateForm, errors: FormErrors): StateInitialValue | null {
  if (form.initialKind === 'fixed') {
    const reading = readFixedValue(form.fixed, form.valueType, scaleOf(form));
    if (!reading.ok) {
      errors.fixed = reading.message;
      return null;
    }
    return { kind: 'fixed', value: reading.value };
  }
  if (form.datasetId === null) {
    errors.dataset = DATASET_REQUIRED;
    return null;
  }
  if (form.variableId === '') errors.variable = VALUE_VARIABLE_REQUIRED;
  const keyVariableIds = partsOf(form).map((part) => {
    const id = form.keyVariableIds[part.id] ?? '';
    if (id === '') errors[`keyVariable:${part.id}`] = keyVariableRequired(part.name || 'cada parte');
    return id;
  });
  if (form.filters.some((filter) => filter.values.some((value) => value.trim() === ''))) errors.filters = FILTER_VALUE_REQUIRED;
  return {
    kind: 'dataset',
    dataset_id: form.datasetId,
    variable_id: form.variableId,
    key_variable_ids: keyVariableIds,
    filters: form.filters.map((filter) => ({ variable_id: filter.variable_id, operator: filter.operator, values: [...filter.values] })),
  };
}

function readName(form: StateForm, errors: FormErrors): string {
  const name = form.name.trim();
  if (name === '') errors.name = STATE_NAME_REQUIRED;
  return name;
}

/** The body of `POST /v1/workflows/{id}/states`, or the errors by field. */
export function readNewState(form: StateForm): FormReading<NewState> {
  const errors: FormErrors = {};
  const name = readName(form, errors);
  shapeErrors(form, errors);
  const initial = readInitialValue(form, errors);
  if (Object.keys(errors).length > 0 || initial === null) return { ok: false, errors };
  return {
    ok: true,
    body: {
      name,
      description: null,
      value_type: form.valueType,
      scale: scaleOf(form),
      key: partsOf(form).map((part) => ({ name: part.name, type: part.type, scale: null })),
      initial_value: initial,
    },
  };
}

/** The body of `PUT /v1/states/{id}` (the description stays as it was), or the errors by field. */
export function readStateUpdate(form: StateForm, state: WorkflowState): FormReading<StateUpdate> {
  const errors: FormErrors = {};
  const name = readName(form, errors);
  const initial = readInitialValue(form, errors);
  if (Object.keys(errors).length > 0 || initial === null) return { ok: false, errors };
  return { ok: true, body: { name, description: state.description, initial_value: initial } };
}

/**
 * Where an error of the API (`fields` of a `422 invalid_data`) shows in the form: `name`, `scale`, `initial_value.value`,
 * `initial_value.dataset_id`, `initial_value.variable_id`, `initial_value.key_variable_ids[i]`, `key[i]…` and the filters.
 * `null` for a field the form does not have (it shows above the actions).
 */
export function formField(apiField: string, form: StateForm): string | null {
  if (apiField === 'name' || apiField === 'scale') return apiField;
  if (apiField === 'value_type') return 'scale';
  if (apiField === 'initial_value.value' || apiField === 'initial_value') return form.initialKind === 'fixed' ? 'fixed' : 'dataset';
  if (apiField === 'initial_value.dataset_id') return 'dataset';
  if (apiField === 'initial_value.variable_id') return 'variable';
  if (apiField.startsWith('initial_value.filters')) return 'filters';
  const keyVariable = /^initial_value\.key_variable_ids\[(\d+)\]/.exec(apiField);
  if (keyVariable) {
    const part = partsOf(form)[Number(keyVariable[1])];
    return part ? `keyVariable:${part.id}` : 'dataset';
  }
  const part = /^key\[(\d+)\]/.exec(apiField);
  if (part) {
    const found = partsOf(form)[Number(part[1])];
    return found ? `part:${found.id}` : null;
  }
  return null;
}

/**
 * Whether the form shows `field` now (the targets of `formField`): the places only in a new `decimal`, the parts only in a
 * new per-key state (editing, the key only shows as text), the fixed value or the dataset fields by the kind of the initial
 * value. The variable of the value, of each part and the filters only show once the variables of the dataset loaded (before
 * that, or when loading failed, they are not on screen). An API error for a field that is not on screen goes to the note
 * above the actions, never to a hidden field.
 */
export function isShownField(field: string, form: StateForm, editing: boolean, variablesLoaded: boolean): boolean {
  if (field === 'name') return true;
  if (field === 'scale') return !editing && form.valueType === 'decimal';
  if (field.startsWith('part:')) return !editing && form.shape === 'keyed' && form.parts.some((part) => `part:${part.id}` === field);
  if (field === 'fixed') return form.initialKind === 'fixed';
  if (form.initialKind !== 'dataset') return false;
  if (field === 'dataset') return true;
  if (form.datasetId === null || !variablesLoaded) return false;
  if (field === 'variable' || field === 'filters') return true;
  if (field.startsWith('keyVariable:')) return partsOf(form).some((part) => `keyVariable:${part.id}` === field);
  return false;
}

/**
 * Whether a dataset variable can give the value of the state (Contratos, `DatasetStateInitialValue`): the same type, or an
 * `integer` in a `decimal`; a `decimal` with no more places than the state.
 */
export function servesValue(variable: Variable, form: StateForm): boolean {
  if (form.valueType !== 'decimal') return variable.type === form.valueType;
  if (variable.type === 'integer') return true;
  if (variable.type !== 'decimal') return false;
  const scale = parseScale(form.scale);
  return scale === null || variable.scale === null || variable.scale <= scale;
}

/** The form without the variable of the value when it no longer serves (the places of the state changed). */
export function withoutStaleValueVariable(form: StateForm, variables: readonly Variable[] | null): StateForm {
  if (variables === null || form.variableId === '') return form;
  const chosen = variables.find((variable) => variable.id === form.variableId);
  return chosen && servesValue(chosen, form) ? form : { ...form, variableId: '' };
}

/** The form with another type for a part of the key: the variable chosen for it was of the old type, so it goes. */
export function withPartType(form: StateForm, partId: number, type: StateKeyType): StateForm {
  const part = form.parts.find((item) => item.id === partId);
  if (!part || part.type === type) return form;
  const keyVariableIds = { ...form.keyVariableIds };
  delete keyVariableIds[partId];
  return { ...form, parts: form.parts.map((item) => (item.id === partId ? { ...item, type } : item)), keyVariableIds };
}
