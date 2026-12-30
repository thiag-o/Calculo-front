// The detail of an event as label/value pairs: the `before` and the `after` as the API recorded them, side by side,
// with what changed marked. The justification and the reason go out of the pairs, to be shown highlighted.
import { countsSummary } from '../../executions';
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
  count: 'Registros',
  error_group: 'Grupo de erro',
  origin_execution_id: 'Execução de origem',
  workflow_version: 'Versão do workflow',
  counts: 'Diferenças',
  kind: 'Tipo',
  componentized_from: 'Componentizado de',
  group_id: 'Id do grupo',
  node_id: 'Id do bloco',
  dependency: 'Dependência',
  function_workflow_id: 'Id da função',
  function_name: 'Função',
  test_cases_renamed: 'Testes atualizados',
  origin_workflow_id: 'Id do workflow de origem',
  origin_workflow_name: 'Workflow de origem',
  origin_version: 'Versão da origem',
  base_execution_id: 'Execução refeita',
  workflow_name: 'Workflow',
  version: 'Versão',
};

/** The type of a workflow (`kind`) in words; a value the front does not know shows as it came. */
const KIND_LABELS: Record<string, string> = { batch: 'Lote', function: 'Função' };

/** Fields that only say something when filled: a Fonte over a result has a `dependency` in the place of the dataset (D340). */
const HIDDEN_WHEN_EMPTY: ReadonlySet<string> = new Set(['dataset_id']);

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
  return Object.hasOwn(KEY_LABELS, key) ? KEY_LABELS[key]! : key;
}

export function isKnownKey(key: string): boolean {
  return Object.hasOwn(KEY_LABELS, key);
}

/** The text of a scalar value; `undefined` for what must be drawn as nested JSON. */
export function scalarText(key: string, value: unknown): string | undefined {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number') return value.toLocaleString('pt-BR');
  if (typeof value === 'string') {
    if (key === 'status' && Object.hasOwn(STATUS_LABELS, value)) return STATUS_LABELS[value];
    if (key === 'kind' && Object.hasOwn(KIND_LABELS, value)) return KIND_LABELS[value];
    return value;
  }
  return undefined;
}

/** The error group of an event of the Execution (`{ node_id, code }`); `undefined` for any other shape (it shows as JSON). */
export function errorGroupOf(value: unknown): { nodeId: string | null; code: string } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { node_id: nodeId, code } = value as Record<string, unknown>;
  if (typeof code !== 'string' || (nodeId !== null && nodeId !== undefined && typeof nodeId !== 'string')) return undefined;
  return { nodeId: nodeId ?? null, code };
}

const COUNT_KEYS = ['changed', 'equal', 'new', 'failed', 'not_in_result'] as const;

/** The diff counts of a confirmation event in the words of the diff summary; `undefined` for any other shape. */
export function countsText(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const counts = value as Record<string, unknown>;
  if (!COUNT_KEYS.every((key) => typeof counts[key] === 'number' && Number.isFinite(counts[key]))) return undefined;
  return countsSummary(counts as Record<(typeof COUNT_KEYS)[number], number>);
}

export function nestedJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** Equal by content: the order of the keys of an object does not matter (the API may write them in another order). */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => same(item, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && same(left[key], right[key]));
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
  const keys = [...new Set([...Object.keys(after ?? {}), ...Object.keys(before ?? {})])].filter(
    (key) => !hidden.has(key) && !(HIDDEN_WHEN_EMPTY.has(key) && (before?.[key] ?? null) === null && (after?.[key] ?? null) === null),
  );
  const compare = before !== null && after !== null;
  return keys.map((key) => {
    const hasBefore = before !== null && Object.hasOwn(before, key);
    const hasAfter = after !== null && Object.hasOwn(after, key);
    let change: Change = null;
    if (compare) {
      if (hasBefore && !hasAfter) change = 'removed';
      else if (!hasBefore && hasAfter) change = 'added';
      else if (!same(before[key], after[key])) change = 'changed';
    }
    return { key, label: keyLabel(key), before: hasBefore ? before[key] : undefined, after: hasAfter ? after[key] : undefined, change };
  });
}
