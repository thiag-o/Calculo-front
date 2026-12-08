// The new value of an adjustment as it is typed and as it goes to the API (E9-28, E4-14). A number is typed in the Brazilian
// pattern and sent as text with a dot, with the places of the state (never rounded); the other types go in their own format.
import type { Schemas } from '../../api';
import { formatApiNumber, readBrazilianNumber } from '../../design-system';

type DataType = Schemas['DataType'];
type StateScalar = Schemas['StateScalar'];

/** The typed value, as the API takes it, or why it is refused (the text goes beside the button, E9-28). */
export type NewValueReading = { ok: true; value: StateScalar } | { ok: false; message: string };

/** ISO 8601 with the time zone, the only datetime the field accepts (as the filters, D22). */
const DATETIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](\d{2}):(\d{2}))$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether year, month and day make a day of the calendar (`2026-13-45` and `2026-02-30` do not). */
function isCalendarDate(year: number, month: number, day: number): boolean {
  // `Date.UTC` takes the years 0 to 99 as 1900 to 1999; `setUTCFullYear` does not.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isDate(text: string): boolean {
  const match = DATE.exec(text);
  return match !== null && isCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

function isDatetime(text: string): boolean {
  const match = DATETIME.exec(text);
  if (!match) return false;
  const [, date = '', hour = '', minute = '', second = '0', offsetHour = '0', offsetMinute = '0'] = match;
  return (
    isDate(date) &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59 &&
    Number(offsetHour) <= 23 &&
    Number(offsetMinute) <= 59
  );
}

export const DATETIME_HELP = 'Use data, hora e fuso, como 2026-11-27T14:05:00-03:00.';

/** "Use no máximo 2 casas.", "Use um número inteiro, sem casas." */
function placesMessage(places: number): string {
  if (places === 0) return 'Use um número inteiro, sem casas.';
  return `Use no máximo ${places} ${places === 1 ? 'casa' : 'casas'}.`;
}

/** The places the field takes: none in an integer, those of the state in a decimal (`null`: any). */
function placesOf(type: DataType, scale: number | null): number | null {
  return type === 'integer' ? 0 : scale;
}

/** The value the field starts with: the current one, as the screen shows it (a number in the Brazilian pattern). */
export function initialValueText(type: DataType, current: StateScalar): string {
  if (typeof current === 'boolean') return String(current);
  return type === 'integer' || type === 'decimal' ? formatApiNumber(current) : current;
}

/** Reads what was typed in the field of a state of this type and scale. */
export function readNewValue(type: DataType, scale: number | null, text: string): NewValueReading {
  switch (type) {
    case 'integer':
    case 'decimal': {
      const places = placesOf(type, scale);
      const parsed = readBrazilianNumber(text, null);
      if (!parsed.ok) return parsed;
      const [whole = '', decimals = ''] = parsed.value.split('.');
      if (places !== null && decimals.length > places) return { ok: false, message: placesMessage(places) };
      // The places of the state are filled in ("500" in a 2-place decimal goes as "500.00"), never cut.
      const filled = places !== null && places > 0 ? `${whole}.${decimals.padEnd(places, '0')}` : parsed.value;
      return { ok: true, value: filled };
    }
    case 'date':
      return isDate(text.trim()) ? { ok: true, value: text.trim() } : { ok: false, message: 'Escolha uma data.' };
    case 'datetime': {
      const typed = text.trim();
      const when = new Date(typed);
      if (!isDatetime(typed) || Number.isNaN(when.getTime())) return { ok: false, message: DATETIME_HELP };
      // The API takes UTC.
      return { ok: true, value: when.toISOString().replace(/\.000Z$/, 'Z') };
    }
    case 'boolean':
      return text === 'true' || text === 'false'
        ? { ok: true, value: text === 'true' }
        : { ok: false, message: 'Escolha Verdadeiro ou Falso.' };
    default:
      return text.trim() === '' ? { ok: false, message: 'Digite o novo valor.' } : { ok: true, value: text };
  }
}

/** A number without the zeros that do not change it ("500.50" and "500.5" are the same value). */
function plainNumber(value: string): string {
  return value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;
}

/** Whether the new value is the one the state already has: the API refuses it (`422`), so the screen says so before. */
export function isSameValue(type: DataType, next: StateScalar, current: StateScalar): boolean {
  if (typeof next === 'boolean' || typeof current === 'boolean') return next === current;
  if (type === 'integer' || type === 'decimal') return plainNumber(next) === plainNumber(current);
  if (type === 'datetime') return new Date(next).getTime() === new Date(current).getTime();
  return next === current;
}
