// Texts of the test runs: the summary line, "rodados há 1 min" and the values in the Brazilian format (estilos.md §3, §10 and
// §16, E4-24). Only text is handled: a calculation value never becomes a floating-point `number` (E4-4).
import { formatApiNumber, formatDate, formatDateTime } from '../../design-system';
import type { Schemas } from '../../api';

type Value = Schemas['Value'];
type TestRunSummary = Schemas['TestRunSummary'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * When the tests ran, as the interface writes it (estilos.md §3 and §10), in the browser time zone: "há instantes" (under a
 * minute, or a clock slightly ahead), "há 1 min", "há 2 h", "ontem 03:00", "em 02/10" (with the year when it is not this
 * year). The same rule as `relativeTime` of `workflows`, which this vertical cannot import: `workflows` shows the test panel
 * (E10-30), so the import would be a cycle (ADR 0076 asks for it to move to `design-system/format/`).
 */
export function ranAgo(iso: string, now: Date = new Date()): string {
  const moment = new Date(iso);
  const elapsed = now.getTime() - moment.getTime();
  if (elapsed < MINUTE) return 'há instantes';
  if (elapsed < HOUR) return `há ${Math.floor(elapsed / MINUTE)} min`;
  if (sameDay(moment, now)) return `há ${Math.floor(elapsed / HOUR)} h`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(moment, yesterday)) return `ontem ${twoDigits(moment.getHours())}:${twoDigits(moment.getMinutes())}`;
  const day = `${twoDigits(moment.getDate())}/${twoDigits(moment.getMonth() + 1)}`;
  return moment.getFullYear() === now.getFullYear() ? `em ${day}` : `em ${day}/${moment.getFullYear()}`;
}

/** Whether every test passed (and there is at least one): the summary dot is green; otherwise red, or gray with no tests. */
export function summaryTone(summary: TestRunSummary): 'green' | 'red' | 'gray' {
  if (summary.failed + summary.invalid > 0) return 'red';
  return summary.total === 0 ? 'gray' : 'green';
}

/**
 * "4 passando · 1 falhando · rodados há 1 min" (estilos.md §16): the zero counts of failing and invalid tests are left out.
 * Without tests: "Nenhum teste rodou · rodados há 1 min".
 */
export function summaryText(summary: TestRunSummary, ranAt: string, now: Date = new Date()): string {
  const parts: string[] = [];
  if (summary.total === 0) {
    parts.push('Nenhum teste rodou');
  } else {
    parts.push(`${summary.passed.toLocaleString('pt-BR')} passando`);
    if (summary.failed > 0) parts.push(`${summary.failed.toLocaleString('pt-BR')} falhando`);
    if (summary.invalid > 0) parts.push(`${summary.invalid.toLocaleString('pt-BR')} ${summary.invalid === 1 ? 'inválido' : 'inválidos'}`);
  }
  const ago = ranAgo(ranAt, now);
  parts.push(summary.total === 0 ? `rodou ${ago}` : `rodados ${ago}`);
  return parts.join(' · ');
}

const API_NUMBER = /^-?\d+(?:\.\d+)?$/;
const API_DATE = /^\d{4}-\d{2}-\d{2}$/;
const API_DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;

/**
 * A value of the API as the grid shows it (E4-24): a number in the Brazilian pattern (`16.50` → `16,50`), a date as
 * `dd/mm/aaaa`, a date and time in the browser time zone, `verdadeiro`, `falso`, `nulo`, the text as it came, and the list of
 * a Múltiplo as `[{campo: valor; …}, …]`. The API does not say the type of a value: a text that looks like a number (`"1500"`)
 * shows as the number; both sides of the grid come from the same type, so the comparison stays readable.
 */
export function formatValue(value: Value): string {
  if (value === null) return 'nulo';
  if (typeof value === 'boolean') return value ? 'verdadeiro' : 'falso';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => `{${Object.entries(item).map(([name, field]) => `${name}: ${formatValue(field)}`).join('; ')}}`);
    return `[${items.join(', ')}]`;
  }
  if (API_NUMBER.test(value)) return formatApiNumber(value);
  if (API_DATE.test(value)) return formatDate(value);
  if (API_DATE_TIME.test(value)) return formatDateTime(value);
  return value;
}
