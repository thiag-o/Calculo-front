// How a record reads in the panel (estilos.md §7.5): the status as dot + word, the key and where the error happened.
import type { Schemas } from '../../api';
import type { StatusTone } from '../../design-system';
import type { RecordFailureCode, RecordStatus } from '../api';

type ExecutionRecordKey = Schemas['ExecutionRecordKey'];

/** The record status (estilos.md §7.5): dot + word. */
export const RECORD_STATUS: Readonly<Record<RecordStatus, { tone: StatusTone; word: string }>> = {
  ok: { tone: 'green', word: 'ok' },
  ok_with_warnings: { tone: 'amber', word: 'com avisos' },
  error: { tone: 'red', word: 'erro' },
  ignored: { tone: 'gray', word: 'ignorado' },
  filtered: { tone: 'multi', word: 'filtrado' },
  // Epic 11 (E11-7): an error record ignored with a justification.
  dismissed: { tone: 'gray', word: 'ignorado com justificativa' },
  // Epic 13 (E13-48): counts in the error limit, with the "decision" dot (estilos.md §7.5).
  blocked: { tone: 'decision', word: 'bloqueado' },
};

/** The status filter of the records, in the order of estilos.md §7.5. */
export const RECORD_STATUS_CHOICES: readonly { value: RecordStatus; label: string }[] = [
  { value: 'ok', label: 'ok' },
  { value: 'ok_with_warnings', label: 'com avisos' },
  { value: 'error', label: 'erro' },
  { value: 'ignored', label: 'ignorado' },
  { value: 'filtered', label: 'filtrado' },
  // Epic 11 (E11-21): the errors ignored with a justification.
  { value: 'dismissed', label: 'ignorado com justificativa' },
  // Epic 13 (E13-48): only offered by the list of an execution that has one.
  { value: 'blocked', label: 'bloqueado' },
];

/** The two key errors of the batch (D75): the record was not calculated and has no trace of its own. */
const KEY_ERRORS: ReadonlySet<string> = new Set(['null_record_key', 'duplicate_record_key']);

export const BATCH_SOURCE_NAME = 'Fonte do lote';
export const BATCH_KEY_NAME = 'Chave do lote';

/** Where an error without a node happened: the batch key (the key errors) or the batch source (the others). */
export function nodelessName(code: RecordFailureCode | null): string {
  return code !== null && KEY_ERRORS.has(code) ? BATCH_KEY_NAME : BATCH_SOURCE_NAME;
}

/** `nf_id 10 · item_seq 1`; a null part (the `null_record_key` error) is "—". */
export function recordKeyText(key: ExecutionRecordKey): string {
  const parts = Object.entries(key).map(([name, value]) => `${name} ${value === null || value === '' ? '—' : value}`);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/** Why a blocked record has no **Depurar** (E13-18): the source stopped before the calculation. */
export const STOPPED_BEFORE_CALCULATION = 'O registro parou antes do cálculo.';

/** "1 com erro e 1 bloqueado", "2 bloqueados"; without blocked, "1 com erro". */
export function failedAndBlockedText(errors: number, blocked: number): string {
  const failed = `${errors.toLocaleString('pt-BR')} com erro`;
  if (blocked === 0) return failed;
  const stopped = `${blocked.toLocaleString('pt-BR')} ${blocked === 1 ? 'bloqueado' : 'bloqueados'}`;
  return errors === 0 ? stopped : `${failed} e ${stopped}`;
}

/** "2 registros: 1 com erro e 1 bloqueado" (E13-48), for a set with both. */
export function mixedRecordsText(errors: number, blocked: number): string {
  return `${(errors + blocked).toLocaleString('pt-BR')} registros: ${failedAndBlockedText(errors, blocked)}`;
}

/** What a row shows when the readable key is gone (the trace of who delivered left the retention, D190). */
export const KEY_UNAVAILABLE_TEXT = 'Chave indisponível';

/**
 * The key of a row whose `record_key` may be null: when it is, "Chave indisponível · 9f2c4e6a" with the first 8 characters of
 * the `result_key`, so that the rows are not all the same.
 */
export function recordKeyOrUnavailable(key: ExecutionRecordKey | null, resultKey: string): string {
  return key === null ? `${KEY_UNAVAILABLE_TEXT} · ${resultKey.slice(0, 8)}` : recordKeyText(key);
}

/**
 * The label of an error group (E12-30, D217). The group is by `(node_id, code)` of the node of the workflow, which inside a
 * component is the instance: with one internal path, "Pontuação › calc_pontos" (the instance and the ids of the blocks down to
 * the one that failed); with several, "Pontuação · 2 caminhos", and each record's drawer shows its own exact path. Outside a
 * component (`paths` empty), the name of the node, or where a node-less error happened.
 */
export function errorGroupLabel(group: Pick<Schemas['ErrorGroup'], 'node_id' | 'node_name' | 'code' | 'paths'>): string {
  const name = group.node_name ?? group.node_id ?? nodelessName(group.code);
  if (group.paths.length > 1) return `${name} · ${group.paths.length.toLocaleString('pt-BR')} caminhos`;
  return errorPathLabel(name, group.paths[0] ?? []);
}

/**
 * "Pontuação › calc_pontos": the name of the instance in the workflow and the ids of the blocks down to the one that failed (the
 * `path` of the error starts with the instance's own id, which `name` stands for). Without a path, the name alone.
 */
export function errorPathLabel(name: string, path: readonly string[]): string {
  return [name, ...path.slice(1)].join(' › ');
}
