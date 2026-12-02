// The values of a state in an execution (E9-26). The contract sends them as text (`"1000.00"`, `"2026-02-01"`) or as a
// boolean, without the type of the state, and executions never imports `states` (ADR 0081): the type is read from the shape.
import type { Schemas } from '../../api';
import { formatApiNumber, formatDate, formatDateTime } from '../../design-system';

/** A count in the Brazilian pattern ("1.180"). */
export function countText(value: number): string {
  return value.toLocaleString('pt-BR');
}

/** A value of a state, as the API writes it. */
export type StateScalar = Schemas['StateScalar'];
type DataType = Schemas['DataType'];

// A number has no leading zero (`007` is a text) and a date or date and time is the full ISO form.
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** The type a value looks like: a number, a date, a date and time, a boolean or, otherwise, a text. */
export function stateScalarType(value: StateScalar): DataType {
  if (typeof value === 'boolean') return 'boolean';
  if (NUMBER.test(value)) return value.includes('.') ? 'decimal' : 'integer';
  if (DATE.test(value)) return 'date';
  if (DATE_TIME.test(value)) return 'datetime';
  return 'text';
}

/**
 * A value of a state in the Brazilian pattern: "1.000,00", "01/02/2026", "Verdadeiro"; every decimal the API sent stays. With
 * the `type` of the state (when it is known) that decides; without it, the shape of the value does.
 */
export function stateScalarText(value: StateScalar, type?: DataType): string {
  switch (type ?? stateScalarType(value)) {
    case 'boolean':
      return value ? 'Verdadeiro' : 'Falso';
    case 'integer':
    case 'decimal':
      return formatApiNumber(value as string);
    case 'date':
      return formatDate(value as string);
    case 'datetime':
      return formatDateTime(value as string);
    default:
      return value as string;
  }
}
