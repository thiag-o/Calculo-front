import { ApiError, type Schemas } from '../../api';
import { scalarText, shortExecutionId, versionText, type StateScalar } from '../api';

type DataType = Schemas['DataType'];

export const REASON_REQUIRED_MESSAGE = 'Escreva o motivo.';
export const SAME_VALUE_MESSAGE = 'O novo valor é igual ao atual.';
export const NO_ADJUST_PERMISSION_MESSAGE = 'Você não tem permissão para ajustar o valor deste estado. Peça acesso a um Admin.';

/** The most characters the reason takes (contract). */
export const REASON_MAX_LENGTH = 500;

/** The value and the version the state has now, which the `409 state_version_conflict` carries in `current`. */
export function readConflictCurrent(error: unknown): { value: StateScalar; version: number } | null {
  if (!(error instanceof ApiError) || error.code !== 'state_version_conflict') return null;
  const current = (error.body as { current?: { value?: unknown; version?: unknown } } | undefined)?.current;
  if (!current || typeof current.version !== 'number') return null;
  if (typeof current.value !== 'string' && typeof current.value !== 'boolean') return null;
  return { value: current.value, version: current.version };
}

/**
 * Why the adjustment cannot be tried again after a `409 state_locked`: "A execução 3f2a1c está aplicando este estado." (the
 * text of the lock on the screen, E9-28), or the text of the API when the answer does not say which execution. `undefined`
 * for any other error.
 */
export function lockedAdjustMessage(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || error.code !== 'state_locked') return undefined;
  const executionId = (error.body as { execution?: { id?: unknown } } | undefined)?.execution?.id;
  return typeof executionId === 'string' ? `A execução ${shortExecutionId(executionId)} está aplicando este estado.` : error.message;
}

/**
 * Why the adjustment of a cascade simulation of a reprocessing cannot be tried again after a `409 execution_not_applied`
 * (the reprocessing was redone or the execution does not apply the state): the text of the API. Nothing typed changes it, so
 * the button stays disabled until the modal closes. `undefined` for any other error.
 */
export function notAppliedAdjustMessage(error: unknown): string | undefined {
  return error instanceof ApiError && error.code === 'execution_not_applied' ? error.message : undefined;
}

/**
 * What the adjustment error says (ADR 0008: by `code`): the conflict tells the value and the version it has now (E9-28);
 * `state_locked` and the others use the text of the API; no permission has its own text.
 */
export function adjustErrorMessage(error: unknown, type: DataType): string {
  const current = readConflictCurrent(error);
  if (current) {
    return `O valor mudou desde que você abriu (agora ${scalarText(current.value, type)}, ${versionText(current.version)}). Confira e ajuste de novo.`;
  }
  if (error instanceof ApiError && error.code === 'no_permission') return NO_ADJUST_PERMISSION_MESSAGE;
  return error instanceof Error ? error.message : 'Não foi possível ajustar agora. Tente de novo em instantes.';
}

/** The fields of the body the API refused (`422 invalid_data`), for the message under each field. */
export function adjustFieldErrors(error: unknown): { value?: string; reason?: string; others: boolean } {
  if (!(error instanceof ApiError) || error.code !== 'invalid_data') return { others: false };
  const { value, reason, ...rest } = error.fields;
  return { value, reason, others: Object.keys(rest).length > 0 || (value === undefined && reason === undefined) };
}
