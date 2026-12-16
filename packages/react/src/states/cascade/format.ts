// How a cascade simulation reads on screen (E9-29; estilos.md §3 and §10): the executions of the chain, the steps, the counts
// of records, the result and the record values. The values come from the API as text and are never recalculated, except the
// difference of an adjustment step, which the contract gives only as before and after (Q10: it enters as a difference).
import type { Schemas } from '../../api';
import { formatApiNumber, formatDate } from '../../design-system';
import { scalarText, shortExecutionId, type CascadeRecord, type CascadeSimulation, type CascadeStep, type StateApplication } from '../api';

type DataType = Schemas['DataType'];
type ParameterValue = Schemas['ParameterValue'];
type Value = Schemas['Value'];

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;

/** The last day of a month (1 to 12) of a year. */
function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** "fev/2026" when the period is a whole month; "01/02/2026 a 15/02/2026" otherwise. */
export function periodText(period: { start: string; end: string }): string {
  const start = DATE.exec(period.start);
  const end = DATE.exec(period.end);
  if (start && end) {
    const [, year = '', month = '', day = ''] = start;
    const sameMonth = year === end[1] && month === end[2];
    if (sameMonth && day === '01' && Number(end[3]) === lastDay(Number(year), Number(month))) {
      return `${MONTHS[Number(month) - 1]}/${year}`;
    }
  }
  return `${formatDate(period.start)} a ${formatDate(period.end)}`;
}

function parameterScalar(value: string | boolean): string {
  if (typeof value === 'boolean') return value ? 'Verdadeiro' : 'Falso';
  if (DATE.test(value)) return formatDate(value);
  if (NUMBER.test(value)) return formatApiNumber(value);
  return value;
}

function parameterText(value: ParameterValue): string {
  if (Array.isArray(value)) return value.map(parameterScalar).join(', ');
  if (typeof value === 'object') return periodText(value);
  return parameterScalar(value);
}

/** The frozen parameters of an execution, only the values, as a period reads: "fev/2026"; empty without parameters. */
export function parametersText(parameters: Readonly<Record<string, ParameterValue>>): string {
  return Object.values(parameters).map(parameterText).join(' · ');
}

const dayMonthTime = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const fullDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

function formatted(format: Intl.DateTimeFormat, iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const parts = format.formatToParts(when);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  const date = [part('day'), part('month'), part('year')].filter(Boolean).join('/');
  return part('hour') ? `${date} ${part('hour')}:${part('minute')}` : date;
}

/** "27/11 14:05", in the user's time zone. */
export function dayMonthTimeText(iso: string): string {
  return formatted(dayMonthTime, iso);
}

/** "27/11", in the user's time zone. */
export function dayMonthText(iso: string): string {
  return formatted(dayMonth, iso);
}

/** "27/11/2026", in the user's time zone. */
export function fullDateText(iso: string): string {
  return formatted(fullDate, iso);
}

/** "1.000,00 → 0,00"; `null` on a side becomes "—". */
export function transitionText(before: Schemas['StateScalar'] | null, after: Schemas['StateScalar'] | null, type: DataType): string {
  const side = (value: Schemas['StateScalar'] | null) => (value === null ? '—' : scalarText(value, type));
  return `${side(before)} → ${side(after)}`;
}

/**
 * An execution that applied the state, as the "Execução de partida" offers it (E9-29): "27/11 14:05 · fev/2026 · 1.000,00 →
 * 0,00". In the per-key state (no global before and after), the count of keys it touched.
 */
export function applicationText(application: StateApplication, type: DataType): string {
  const parts = [dayMonthTimeText(application.created_at), parametersText(application.parameters)];
  if (application.before !== null || application.after !== null) {
    parts.push(transitionText(application.before, application.after, type));
  } else if (application.keys_touched !== null) {
    parts.push(application.keys_touched === 1 ? '1 chave' : `${application.keys_touched.toLocaleString('pt-BR')} chaves`);
  }
  return parts.filter(Boolean).join(' · ');
}

/** "Execução 3f2a1c · fev/2026": the title of an execution step. */
export function executionStepTitle(execution: NonNullable<CascadeStep['execution']>): string {
  return [`Execução ${shortExecutionId(execution.id)}`, parametersText(execution.parameters)].filter(Boolean).join(' · ');
}

/** "48 mudam · 0 iguais", with " · 2 falham" when some record failed in the recalculation. */
export function recordCountsText(records: NonNullable<CascadeStep['records']>): string {
  const count = (value: number) => value.toLocaleString('pt-BR');
  const text = `${count(records.changed)} ${records.changed === 1 ? 'muda' : 'mudam'} · ${count(records.equal)} ${records.equal === 1 ? 'igual' : 'iguais'}`;
  return records.failed > 0 ? `${text} · ${count(records.failed)} ${records.failed === 1 ? 'falha' : 'falham'}` : text;
}

/** A number of the API with its sign, in the Brazilian pattern: "+585,60", "-12,40", "0,00". */
export function signedNumberText(value: string): string {
  const text = formatApiNumber(value);
  return /^-/.test(value) || /^0*(?:\.0*)?$/.test(value) ? text : `+${text}`;
}

/** `after - before` of two numbers of the API (text with a dot), exact: never a floating-point number (E4-4). */
export function numberDifference(after: string, before: string): string {
  const places = Math.max(after.split('.')[1]?.length ?? 0, before.split('.')[1]?.length ?? 0);
  const scaled = (value: string) => {
    const negative = value.startsWith('-');
    const [whole = '0', decimals = ''] = value.replace(/^[-+]/, '').split('.');
    const digits = BigInt(`${whole}${decimals.padEnd(places, '0')}`);
    return negative ? -digits : digits;
  };
  const difference = scaled(after) - scaled(before);
  const negative = difference < 0n;
  const digits = (negative ? -difference : difference).toString().padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  const decimals = places > 0 ? `.${digits.slice(digits.length - places)}` : '';
  return `${negative ? '-' : ''}${whole}${decimals}`;
}

/**
 * The adjustment of a step, as the cascade applies it (Q10): in the numeric types, the difference ("+500,00"); in the others,
 * the value of the adjustment.
 */
export function adjustmentAmountText(step: CascadeStep, type: DataType): string {
  const { before, after } = step.original;
  if ((type === 'integer' || type === 'decimal') && typeof before === 'string' && typeof after === 'string') {
    return signedNumberText(numberDifference(after, before));
  }
  return scalarText(after, type);
}

/** "Ajuste de 27/11 por Ana Souza: +500,00". */
export function adjustmentStepTitle(step: CascadeStep, type: DataType): string {
  const adjustment = step.adjustment;
  const when = adjustment ? dayMonthText(adjustment.at) : '';
  const who = adjustment?.by ? ` por ${adjustment.by.name}` : '';
  return `Ajuste${when ? ` de ${when}` : ''}${who}: ${adjustmentAmountText(step, type)}`;
}

/** "Simulando o passo 2 de 3": the step the worker is redoing now (E9-29). */
export function progressText(progress: CascadeSimulation['progress']): string {
  const total = progress.steps_total;
  const current = Math.min(progress.steps_done + 1, Math.max(total, 1));
  return `Simulando o passo ${current.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`;
}

/** The reason the adjustment from the simulation proposes, editable: "Correção pela simulação de cascata de 27/11/2026." */
export function proposedReason(simulation: Pick<CascadeSimulation, 'created_at'>): string {
  return `Correção pela simulação de cascata de ${fullDateText(simulation.created_at)}.`;
}

/** An output of a record: numbers in the Brazilian pattern, true or false in words, a list by its size, empty as "vazio". */
export function outputText(value: Value | undefined): string {
  if (value === null || value === undefined) return 'vazio';
  if (typeof value === 'boolean') return value ? 'Verdadeiro' : 'Falso';
  if (Array.isArray(value)) return value.length === 1 ? '1 item' : `${value.length.toLocaleString('pt-BR')} itens`;
  return parameterScalar(value);
}

/** One output that changes between the original and the simulated run of a record. */
export interface ChangedField {
  name: string;
  original: string;
  simulated: string;
}

/**
 * The outputs whose value is not the same in the original and in the simulated run, in the order of the original. A record
 * that only exists in the reprocessing has no original (`original` null): every output it has is new, with "—" on the original side.
 */
export function changedFields(record: Pick<CascadeRecord, 'original' | 'simulated'>): ChangedField[] {
  const simulated = record.simulated.outputs;
  if (record.original === null) {
    return Object.keys(simulated).map((name) => ({ name, original: '—', simulated: outputText(simulated[name]) }));
  }
  const original = record.original.outputs;
  const names = [...new Set([...Object.keys(original), ...Object.keys(simulated)])];
  return names
    .filter((name) => JSON.stringify(original[name] ?? null) !== JSON.stringify(simulated[name] ?? null))
    .map((name) => ({ name, original: outputText(original[name]), simulated: outputText(simulated[name]) }));
}
