// The rules of a filter (Contratos do back, "Filtros"; E5-1): the operators each type takes and how many values each operator
// takes. How a typed value becomes a literal of the formula language and back is in `editor/literals` (ADR 0114).
import type { Schemas } from '../../../api';
import { formatApiNumber, readBrazilianNumber } from '../../../design-system';
import type { LiteralReading } from '../../literals';

export type DataType = Schemas['DataType'];
export type FilterOperator = Schemas['FilterOperator'];
/** The operators of a Source block filter: the ones above and the relative date `last_days` (epic 8). */
export type SourceFilterOperator = Schemas['SourceFilterOperator'];

/** The most values an `in` takes (the contract's `maxItems`). */
export const IN_VALUES_MAX = 100;
/** The most filters a source takes (Contratos, "Limites"). */
export const FILTERS_MAX = 20;

/** Every operator, in the order the select lists them. */
export const FILTER_OPERATORS: readonly FilterOperator[] = ['=', '<>', '>', '>=', '<', '<=', 'between', 'in', 'is_null', 'is_not_null'];
/** A text only compares by `=`, `<>` and `in`, besides the null ones (the rule of E4-8). */
const TEXT_OPERATORS: readonly FilterOperator[] = ['=', '<>', 'in', 'is_null', 'is_not_null'];
/** A boolean only by `=` and `<>`, besides the null ones (the rule of E4-8). */
const BOOLEAN_OPERATORS: readonly FilterOperator[] = ['=', '<>', 'is_null', 'is_not_null'];

/** The operators as the design writes them (design §6, "Fonte do lote"). */
export const OPERATOR_LABELS: Readonly<Record<FilterOperator, string>> = {
  '=': '=',
  '<>': '≠',
  '>': '>',
  '>=': '>=',
  '<': '<',
  '<=': '<=',
  between: 'ENTRE',
  in: 'EM (lista)',
  is_null: 'É NULO',
  is_not_null: 'NÃO É NULO',
};

/** The operators a variable of `type` takes. */
export function operatorsFor(type: DataType): readonly FilterOperator[] {
  if (type === 'text') return TEXT_OPERATORS;
  if (type === 'boolean') return BOOLEAN_OPERATORS;
  return FILTER_OPERATORS;
}

export function isNullOperator(operator: FilterOperator): boolean {
  return operator === 'is_null' || operator === 'is_not_null';
}

/**
 * The values for `operator`, kept from `previous` where they fit: none in the null ones, two in `between`, a list of 1 to
 * 100 in `in` and one in the others. A missing value is empty (the analysis points it out).
 */
export function valuesFor(operator: FilterOperator, previous: readonly string[]): string[] {
  if (isNullOperator(operator)) return [];
  if (operator === 'between') return [previous[0] ?? '', previous[1] ?? ''];
  if (operator === 'in') return previous.length > 0 ? previous.slice(0, IN_VALUES_MAX) : [''];
  return [previous[0] ?? ''];
}

/** Types whose literals are written the same way: `integer` and `decimal` keep the values between them. */
function literalFamily(type: DataType): string {
  return type === 'integer' || type === 'decimal' ? 'number' : type;
}

/**
 * The filter after its variable changed from `from` to `to`: an operator the new type does not take goes back to `=`, and
 * the values written for another kind of literal are emptied (their number stays).
 */
export function withVariableType(
  filter: { operator: FilterOperator; values: readonly string[] },
  from: DataType | undefined,
  to: DataType,
): { operator: FilterOperator; values: string[] } {
  const operator = operatorsFor(to).includes(filter.operator) ? filter.operator : '=';
  const same = from !== undefined && literalFamily(from) === literalFamily(to);
  const kept = same ? filter.values : filter.values.map(() => '');
  return { operator, values: valuesFor(operator, kept) };
}

export const BOOLEAN_LITERALS = { true: 'verdadeiro', false: 'falso' } as const;

// The value of a Source block filter (E8-20; Contratos do back, "Filtros com variável do registro e data relativa"): a fixed
// value (a literal or a parameter), a variable of the record (its name, without quotes) or the relative date `last_days`.

/** What the value of a Source block filter is: "Valor", "Variável" or "Data relativa". */
export type FilterValueKind = 'value' | 'variable' | 'relative';

/** The anchor "Hoje": the injected now (the frozen one of the run, or the one of the request in the preview and Calcular). */
export const NOW_ANCHOR = 'now';
/** The days of a relative date (the contract's `last_days`): from 1 to 3.650. */
export const LAST_DAYS_MIN = 1;
export const LAST_DAYS_MAX = 3650;
/** The days a new relative date starts with ("Nos últimos 30 dias", E8-20). */
export const LAST_DAYS_DEFAULT = '30';
export const LAST_DAYS_RULE_MESSAGE = 'Use um número inteiro de dias de 1 a 3.650.';

// The rule of a variable name (E4-10), the same as `NAME_PATTERN` of the properties: lower case, digits and `_`.
const VARIABLE_NAME = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Whether a value of the definition names a variable of the record: a bare name is a reference, a text comes between quotes
 * (the language's syntax). `verdadeiro` and `falso` are the boolean literals, never a name.
 */
export function isRecordVariable(literal: string): boolean {
  return VARIABLE_NAME.test(literal) && literal !== BOOLEAN_LITERALS.true && literal !== BOOLEAN_LITERALS.false;
}

/** A variable of the record only goes in the comparisons and in both values of `between` (not in `in` nor the null ones). */
export function takesVariable(operator: SourceFilterOperator): boolean {
  return operator !== 'in' && operator !== 'last_days' && !isNullOperator(operator);
}

/** The relative date is only for a `date` or a `datetime` (otherwise, `filter_type_mismatch`). */
export function takesRelativeDate(type: DataType | undefined): boolean {
  return type === 'date' || type === 'datetime';
}

/** The variable the record has: an `integer` and a `decimal` serve each other, as in the links (`SourceLink`). */
export function sameTypeFamily(a: DataType, b: DataType): boolean {
  return literalFamily(a) === literalFamily(b);
}

/** A Source block filter, as the list edits it. */
export interface SourceFilterValue {
  operator: SourceFilterOperator;
  values: readonly string[];
  /** Missing (as the API leaves it out) is the same as `null`: no anchor. */
  anchor?: string | null;
}

/** What the value of the filter is, read from the definition (an empty value is a fixed one, unless `chosen` says otherwise). */
export function valueKindOf(filter: SourceFilterValue, chosen: FilterValueKind | null = null): FilterValueKind {
  if (filter.operator === 'last_days') return 'relative';
  if (!takesVariable(filter.operator)) return 'value';
  if (filter.values.some(isRecordVariable)) return 'variable';
  // Fields still empty keep the kind chosen on screen ("Variável" without a name yet).
  return chosen === 'variable' && filter.values.every((value) => value === '') ? 'variable' : 'value';
}

/**
 * The filter after choosing what its value is:
 * - "Valor": the operator stays (the relative date goes back to `=`) and the values are emptied;
 * - "Variável": an operator that does not take a variable goes back to `=`, and the values are emptied, to be picked;
 * - "Data relativa": "Nos últimos 30 dias antes de Hoje".
 * Only the relative date has an `anchor` (null in the others, the contract's shape).
 */
export function withValueKind(filter: SourceFilterValue, kind: FilterValueKind): SourceFilterValue {
  if (kind === 'relative') return { operator: 'last_days', values: [LAST_DAYS_DEFAULT], anchor: NOW_ANCHOR };
  const { operator } = filter;
  const kept: FilterOperator = operator === 'last_days' || (kind === 'variable' && !takesVariable(operator)) ? '=' : operator;
  return { operator: kept, values: valuesFor(kept, []), anchor: null };
}

/**
 * The Source block filter after its variable changed from `from` to `to`: the relative date stays in another date (and
 * goes back to `=` in other types); the rest follows `withVariableType` (a variable of the record is kept in the same
 * family of types, like the literals).
 */
export function withSourceVariableType(filter: SourceFilterValue, from: DataType | undefined, to: DataType): SourceFilterValue {
  const { operator } = filter;
  if (operator === 'last_days') {
    return takesRelativeDate(to) ? { operator, values: [...filter.values], anchor: filter.anchor } : { operator: '=', values: [''], anchor: null };
  }
  return { ...withVariableType({ operator, values: filter.values }, from, to), anchor: null };
}

/**
 * The days of "Nos últimos N dias", typed as people write them (`30`, `3.650`): a literal integer from 1 to 3.650, or why
 * it cannot be written. Empty goes empty (the analysis says it is missing).
 */
export function readLastDays(text: string): LiteralReading {
  if (text.trim() === '') return { ok: true, value: '' };
  const reading = readBrazilianNumber(text, 0);
  if (!reading.ok) return { ok: false, message: LAST_DAYS_RULE_MESSAGE };
  const days = Number(reading.value);
  if (!Number.isInteger(days) || days < LAST_DAYS_MIN || days > LAST_DAYS_MAX) return { ok: false, message: LAST_DAYS_RULE_MESSAGE };
  return { ok: true, value: String(days) };
}

/** What the days field shows for the days of the definition (`3650` as `3.650`; anything else as it is). */
export function formatDays(days: string): string {
  return /^\d+$/.test(days) ? formatApiNumber(days) : days;
}

/** The explanation of the window (D-E8-5): from the anchor's date minus N days to the day before it. */
export function relativeWindowText(days: string): string | null {
  if (!/^\d+$/.test(days)) return null;
  const count = Number(days);
  return `Da data − ${formatApiNumber(days)} ${count === 1 ? 'dia' : 'dias'} até a véspera.`;
}
