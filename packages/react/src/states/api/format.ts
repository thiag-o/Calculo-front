// How a state reads on screen (estilos.md §3 and §10; E9-22 and E9-27): the shape, the type, the values in the Brazilian
// pattern and the keys. The values come from the API as text and are never recalculated (E4-24).
import type { Schemas } from '../../api';
import { formatApiNumber, formatDate, formatDateTime } from '../../design-system';
import type { State, StateKey, StateKeyPart, StateScalar } from './queries';

type DataType = Schemas['DataType'];

/** The type names of the state, as the "Novo estado" dialog writes them (E9-22). */
export const VALUE_TYPE_LABELS: Readonly<Record<DataType, string>> = {
  text: 'Texto',
  integer: 'Inteiro',
  decimal: 'Decimal',
  date: 'Data',
  datetime: 'Data e hora',
  boolean: 'Verdadeiro ou falso',
};

/** "Decimal, 2 casas", "Decimal, 1 casa", "Inteiro". */
export function typeText(type: DataType, scale: number | null): string {
  const label = VALUE_TYPE_LABELS[type];
  if (type !== 'decimal' || scale === null) return label;
  return `${label}, ${scale.toLocaleString('pt-BR')} ${scale === 1 ? 'casa' : 'casas'}`;
}

/** "Global" or "Por chave: cliente_id" (the parts in order, E9-22). */
export function keyShapeText(key: readonly StateKeyPart[]): string {
  return key.length === 0 ? 'Global' : `Por chave: ${key.map((part) => part.name).join(', ')}`;
}

/** "Global · Decimal, 2 casas": the shape and the type of the state. */
export function shapeAndTypeText(state: Pick<State, 'key' | 'value_type' | 'scale'>): string {
  return `${keyShapeText(state.key)} · ${typeText(state.value_type, state.scale)}`;
}

/** A value of the state in its type: "1.000,00", "27/11/2026", "Verdadeiro". */
export function scalarText(value: StateScalar, type: DataType): string {
  if (typeof value === 'boolean') return value ? 'Verdadeiro' : 'Falso';
  switch (type) {
    case 'integer':
    case 'decimal':
      return formatApiNumber(value);
    case 'date':
      return formatDate(value);
    case 'datetime':
      return formatDateTime(value);
    default:
      return value;
  }
}

/** One value of a key in its type (a date part as dd/mm/aaaa). */
function keyPartText(value: string, type: StateKeyPart['type'] | undefined): string {
  return type === 'date' ? formatDate(value) : value;
}

/** "2" for one part, "(10, 2)" for more: the values of a key, in the order given. */
export function keyValuesText(values: readonly string[]): string {
  return values.length === 1 ? values[0]! : `(${values.join(', ')})`;
}

/**
 * The key of a value or of a statement line, in the order of the parts of the state; a part the state does not declare
 * goes at the end, as the API sent it.
 */
export function stateKeyText(key: StateKey, parts: readonly StateKeyPart[]): string {
  const declared = parts.filter((part) => part.name in key).map((part) => keyPartText(key[part.name]!, part.type));
  const others = Object.keys(key)
    .filter((name) => !parts.some((part) => part.name === name))
    .map((name) => key[name]!);
  return keyValuesText([...declared, ...others]);
}

/** The key of a record ("(10, 2)"), in the order the API sent it. */
export function recordKeyText(recordKey: Readonly<Record<string, string>>): string {
  return keyValuesText(Object.values(recordKey));
}

/** The first 6 characters of the id, as an execution is told apart in the texts of the state ("Execução 3f2a1c", E9-26). */
export function shortExecutionId(id: string): string {
  return id.slice(0, 6);
}

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** "27/11 às 14:05" (estilos.md §10: absolute dates in dd/mm), in the user's time zone; empty for an invalid date. */
export function shortDateTime(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const parts = dateTimeFormat.formatToParts(when);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('day')}/${value('month')} às ${value('hour')}:${value('minute')}`;
}

/** "1 chave", "8 chaves". */
export function keysCountText(count: number): string {
  return count === 1 ? '1 chave' : `${count.toLocaleString('pt-BR')} chaves`;
}

/** "versão 49". */
export function versionText(version: number): string {
  return `versão ${version.toLocaleString('pt-BR')}`;
}

/** Whether the state has some value: the global one has `current`; the per-key one, at least one key. */
export function hasValue(state: Pick<State, 'key' | 'current' | 'keys_count'>): boolean {
  return state.key.length === 0 ? state.current !== null : (state.keys_count ?? 0) > 0;
}
