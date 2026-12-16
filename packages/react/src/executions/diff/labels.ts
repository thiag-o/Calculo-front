// How the diff against the deliveries reads (E11-17; estilos.md §3, §7.4 and §10): the class of each key as a badge with
// icon + word, the summary line by class, the delivered revision and the old → new values in the Brazilian pattern.
import type { Schemas } from '../../api';
import { formatApiNumber, formatDate, formatDateTime, type BadgeTone } from '../../design-system';
import type { DiffClass, DiffCounts, OldUnavailableReason } from './queries';

/**
 * The class of a key (estilos.md §7.4): "Muda" amber (something to look at), "Igual" neutral, "Novo" blue (informative),
 * "Falhou" red and "Fora do resultado" neutral. The badge always carries the icon and the word, never only the color.
 */
export const CLASS_PRESENTATION: Readonly<Record<DiffClass, { tone: BadgeTone; word: string }>> = {
  changed: { tone: 'amber', word: 'Muda' },
  equal: { tone: 'gray', word: 'Igual' },
  new: { tone: 'blue', word: 'Novo' },
  failed: { tone: 'red', word: 'Falhou' },
  not_in_result: { tone: 'gray', word: 'Fora do resultado' },
};

/** The classes in the order of the summary line ("312 mudam · 9.688 iguais · 0 novos · 0 falharam · 0 fora do resultado"). */
export const CLASS_ORDER: readonly DiffClass[] = ['changed', 'equal', 'new', 'failed', 'not_in_result'];

/** Every class that is not "igual": the default filter of the list (what the confirmation would change or keep apart). */
export const DIFFERENT_CLASSES: readonly DiffClass[] = ['changed', 'new', 'failed', 'not_in_result'];

/** The words of the summary line, singular and plural. */
const SUMMARY_WORDS: Readonly<Record<DiffClass, { one: string; many: string }>> = {
  changed: { one: 'muda', many: 'mudam' },
  equal: { one: 'igual', many: 'iguais' },
  new: { one: 'novo', many: 'novos' },
  failed: { one: 'falhou', many: 'falharam' },
  not_in_result: { one: 'fora do resultado', many: 'fora do resultado' },
};

export function countText(value: number): string {
  return value.toLocaleString('pt-BR');
}

/** One part of the summary line: "312 mudam", "1 igual", "0 fora do resultado". */
export function summaryPart(diffClass: DiffClass, counts: DiffCounts): string {
  const count = counts[diffClass];
  const words = SUMMARY_WORDS[diffClass];
  return `${countText(count)} ${count === 1 ? words.one : words.many}`;
}

/** The counts in one line, in the words of the summary and without the classes at zero: "6 mudam · 42 iguais · 2 falharam"; none: "Nenhuma diferença". */
export function countsSummary(counts: DiffCounts): string {
  const parts = CLASS_ORDER.filter((diffClass) => counts[diffClass] > 0).map((diffClass) => summaryPart(diffClass, counts));
  return parts.length > 0 ? parts.join(' · ') : 'Nenhuma diferença';
}

/** The records the confirmation delivers: the changed and the new ones. */
export function deliveredCount(counts: DiffCounts): number {
  return counts.changed + counts.new;
}

/** "Entregar 312 registros com a revisão nova?" (E11-19). */
export function confirmTitle(counts: DiffCounts): string {
  const count = deliveredCount(counts);
  return count === 1 ? 'Entregar 1 registro com a revisão nova?' : `Entregar ${countText(count)} registros com a revisão nova?`;
}

/** "Os 9.688 iguais não mudam." (E11-19). */
export function confirmDescription(counts: DiffCounts): string {
  if (counts.equal === 0) return 'Nenhum registro igual ao que foi entregue.';
  return counts.equal === 1 ? 'O 1 igual não muda.' : `Os ${countText(counts.equal)} iguais não mudam.`;
}

/** "rev. 1": the delivered revision the diff saw; empty for a new key (the table shows "—"). */
export function revisionText(revision: number | null): string {
  return revision === null ? '' : `rev. ${countText(revision)}`;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T/;
// No zeros on the left: a code like "007" stays text (the API writes numbers without them).
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

type Scalar = string | boolean | null;

function scalarText(value: Scalar): string {
  if (value === null) return 'vazio';
  if (typeof value === 'boolean') return value ? 'Verdadeiro' : 'Falso';
  if (value === '') return '""';
  if (DATE.test(value)) return formatDate(value);
  if (DATE_TIME.test(value)) return formatDateTime(value);
  if (NUMBER.test(value)) return formatApiNumber(value);
  return value;
}

/** An output value: numbers in the Brazilian pattern ("16,50"), dates in dd/mm/aaaa and null as "vazio". */
export function valueText(value: Schemas['Value']): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return 'nenhuma linha';
    return value
      .map((row) =>
        Object.entries(row)
          .map(([name, part]) => `${name} ${scalarText(part)}`)
          .join(' · '),
      )
      .join('; ');
  }
  return scalarText(value);
}

/**
 * What the old side says in place of "—" when the delivered values are gone (D174). One phrase for each reason of the contract:
 * the record is exhaustive, so a reason the API adds fails the typecheck here.
 */
export const OLD_UNAVAILABLE_TEXT: Readonly<Record<OldUnavailableReason, string>> = {
  trace_minimal: 'Valor antigo indisponível: a execução anterior guardou só o trace mínimo.',
  trace_expired: 'Valor antigo indisponível: o trace da execução anterior expirou.',
  trace_inconsistent: 'Valor antigo indisponível: o trace da entrega está inconsistente.',
};

/** The value of a field on one side, or "—" when that side has no value (the old one unavailable, or no such field). */
export function sideText(outputs: Readonly<Record<string, Schemas['Value']>> | null | undefined, field: string): string {
  if (!outputs || !(field in outputs)) return '—';
  return valueText(outputs[field] ?? null);
}
