// The detail of an event as label/value pairs: the `before` and the `after` as the API recorded them, side by side,
// with what changed marked. The justification and the reason go out of the pairs, to be shown highlighted.
import type { ConfigurationEvent } from './queries';

type Snapshot = Record<string, unknown> | null;

export type Change = 'changed' | 'added' | 'removed' | null;

export interface DetailPair {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
  /** `null`: nothing to mark (equal, or one of the sides was not recorded at all). */
  change: Change;
}

export interface Highlight {
  key: 'justification' | 'reason';
  label: string;
  text: string;
}

const KEY_LABELS: Record<string, string> = {
  name: 'Nome',
  number: 'Versão',
  status: 'Situação',
  message: 'Mensagem',
  published: 'Versão publicada',
  draft_revision: 'Revisão do rascunho',
  base_version: 'Versão base',
  changes: 'Alterações',
  tests: 'Testes',
  total: 'Total',
  passed: 'Aprovados',
  test_case_id: 'Id do teste',
  origin: 'Origem',
  line: 'Linha do teste',
  expected_changed: 'Saída esperada mudou',
  description: 'Descrição',
  enabled: 'Ativo',
};

const HIGHLIGHTS: readonly { key: Highlight['key']; label: string }[] = [
  { key: 'justification', label: 'Justificativa' },
  { key: 'reason', label: 'Motivo' },
];

const STATUS_LABELS: Record<string, string> = {
  draft: 'Rascunho',
  in_review: 'Em revisão',
  approved: 'Aprovada',
  returned: 'Devolvida',
  published: 'Publicada',
};

/** The label of a key; a key the front does not know yet shows as the API wrote it. */
export function keyLabel(key: string): string {
  return KEY_LABELS[key] ?? key;
}

export function isKnownKey(key: string): boolean {
  return key in KEY_LABELS;
}

/** The text of a scalar value; `undefined` for what must be drawn as nested JSON. */
export function scalarText(key: string, value: unknown): string | undefined {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number') return value.toLocaleString('pt-BR');
  if (typeof value === 'string') return (key === 'status' ? STATUS_LABELS[value] : undefined) ?? value;
  return undefined;
}

export function nestedJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** The justification and the reason, from the `after` (or from the `before` when the `after` does not have them). */
export function highlights(event: ConfigurationEvent): Highlight[] {
  const before: Snapshot = event.detail.before;
  const after: Snapshot = event.detail.after;
  return HIGHLIGHTS.flatMap(({ key, label }) => {
    const text = textOf(after?.[key]) ?? textOf(before?.[key]);
    return text ? [{ key, label, text }] : [];
  });
}

/** The pairs of the detail, in the order the keys were recorded (the `after` first, then what only the `before` had). */
export function detailPairs(event: ConfigurationEvent): DetailPair[] {
  const before: Snapshot = event.detail.before;
  const after: Snapshot = event.detail.after;
  const hidden = new Set<string>(HIGHLIGHTS.map((item) => item.key));
  const keys = [...new Set([...Object.keys(after ?? {}), ...Object.keys(before ?? {})])].filter((key) => !hidden.has(key));
  const compare = before !== null && after !== null;
  return keys.map((key) => {
    const hasBefore = before !== null && key in before;
    const hasAfter = after !== null && key in after;
    let change: Change = null;
    if (compare) {
      if (hasBefore && !hasAfter) change = 'removed';
      else if (!hasBefore && hasAfter) change = 'added';
      else if (!same(before[key], after[key])) change = 'changed';
    }
    return { key, label: keyLabel(key), before: before?.[key], after: after?.[key], change };
  });
}
