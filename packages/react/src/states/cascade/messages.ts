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
 * `cascade_too_long` and the others with the text of the API; no permission has its own text.
 */
export function simulateErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'no_permission') return NO_SIMULATE_PERMISSION_MESSAGE;
  return error instanceof Error ? error.message : UNKNOWN_MESSAGE;
}

/** The fields of the body the API refused (`422 invalid_data`), for the message under each field. */
export function simulateFieldErrors(error: unknown): { key?: string; beforeValue?: string; others: boolean } {
  if (!(error instanceof ApiError) || error.code !== 'invalid_data') return { others: false };
  const { key, before_value: beforeValue, ...rest } = error.fields;
  return { key, beforeValue, others: Object.keys(rest).length > 0 || (key === undefined && beforeValue === undefined) };
}
