import { ApiError, type Schemas } from '../../api';

export const NO_EXECUTION_MESSAGE = 'Escolha a execução de partida.';
export const NO_KEY_MESSAGE = 'Informe a chave.';
export const NO_BEFORE_VALUE_MESSAGE = 'Informe o valor antes desta execução.';
export const NO_SIMULATE_PERMISSION_MESSAGE = 'Você não tem permissão para simular a cascata deste estado. Peça acesso a um Admin.';
const UNKNOWN_MESSAGE = 'Não foi possível simular agora. Tente de novo em instantes.';

type TraceExecution = Schemas['CascadeTraceExecution'];

/** The executions of the chain without the trace values, which the `409 cascade_needs_trace` lists in `executions`. */
export function readTraceExecutions(error: unknown): TraceExecution[] {
  if (!(error instanceof ApiError) || error.code !== 'cascade_needs_trace') return [];
  const executions = (error.body as { executions?: unknown } | undefined)?.executions;
  if (!Array.isArray(executions)) return [];
  return executions.filter(
    (item): item is TraceExecution =>
      typeof item === 'object' && item !== null && typeof (item as TraceExecution).id === 'string',
  );
}

/**
 * What the error of a simulation says (ADR 0008: by `code`): `cascade_needs_trace`, `execution_not_applied`,
 * `cascade_list_unavailable`, `cascade_too_long` and the others with the text of the API; no permission has its own text.
 */
export function simulateErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'no_permission') return NO_SIMULATE_PERMISSION_MESSAGE;
  // An error that is not of the API (the browser's own, like "Failed to fetch") never shows its English text.
  return error instanceof ApiError ? error.message : UNKNOWN_MESSAGE;
}

const FINAL_SIMULATE_CODES: ReadonlySet<string> = new Set(['execution_not_applied', 'cascade_needs_trace', 'cascade_list_unavailable']);

/** The refusals that trying again does not change: the text of the API stays and **Simular de novo** goes away. */
export function isFinalSimulateError(error: unknown): boolean {
  return error instanceof ApiError && FINAL_SIMULATE_CODES.has(error.code);
}

type KeptRecords = NonNullable<Schemas['CascadeSimulation']['kept_records']>;

/**
 * D188: the records delivered before that failed or left the origin in the reprocessing stay delivered but do not consume the
 * State in this account, and the adjustment is made on it. One sentence per count above zero; empty for a manual cascade (null).
 */
// Same words as `keptRecordsNotes` of `executions/detail/StateSection.tsx` (ADR 0081: neither vertical imports the other); the tests of both
// spell the four sentences out, so change one and the other together.
export function keptRecordsNotes(kept: KeptRecords | null | undefined): string[] {
  if (!kept) return [];
  const count = (value: number) => value.toLocaleString('pt-BR');
  const stay = (value: number) =>
    value === 1
      ? '1 registro continua entregue, mas não consome do Estado nesta conta.'
      : `${count(value)} registros continuam entregues, mas não consomem do Estado nesta conta.`;
  const notes: string[] = [];
  if (kept.failed > 0) {
    notes.push(`${stay(kept.failed)} ${kept.failed === 1 ? 'Reprocesse a falha para consumir de novo.' : 'Reprocesse as falhas para consumirem de novo.'}`);
  }
  if (kept.not_in_result > 0) {
    notes.push(`${stay(kept.not_in_result)} ${kept.not_in_result === 1 ? 'Ele não aparece mais na origem.' : 'Eles não aparecem mais na origem.'} Confira antes de ajustar.`);
  }
  return notes;
}

/** The fields of the body the API refused (`422 invalid_data`), for the message under each field. */
export function simulateFieldErrors(error: unknown): { key?: string; beforeValue?: string; others: boolean } {
  if (!(error instanceof ApiError) || error.code !== 'invalid_data') return { others: false };
  const { key, before_value: beforeValue, ...rest } = error.fields;
  return { key, beforeValue, others: Object.keys(rest).length > 0 || (key === undefined && beforeValue === undefined) };
}
