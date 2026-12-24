import type { Schemas } from '../../../api';
import { formatValue } from '../../values';

type ParameterValue = Schemas['ParameterValue'];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The error body carries no types: only what leaves no doubt is formatted (a date, a boolean). A string of digits may be a
 * text ("2026"), so it shows as it came.
 */
function scalar(value: string | boolean): string {
  if (typeof value === 'boolean') return formatValue(value, 'boolean');
  return formatValue(value, DATE.test(value) ? 'date' : 'text');
}

/** A resolved parameter of the origin: "01/02/2026 a 28/02/2026", "A, B", "100.00". */
export function parameterText(value: ParameterValue): string {
  if (Array.isArray(value)) return value.length > 0 ? value.map(scalar).join(', ') : 'Nenhum valor';
  if (typeof value === 'object') return `${scalar(value.start)} a ${scalar(value.end)}`;
  return scalar(value);
}
