import { ApiError, type Schemas } from '../../api';
import type { Execution, ExecutionMode, ExecutionStatus } from '../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** The permission of the reprocessing and of the failure retry (epic 11, ADR 0046). */
export const REPROCESS_PERMISSION = 'executions.reprocess';

/** The most records a reprocessing takes by key (`result_keys`, 1 to 10.000 in the contract). */
export const RESULT_KEYS_LIMIT = 10_000;

/** The modes that a reprocessing starts from: a simulation never does (`409 execution_not_reprocessable`). */
const REPROCESSABLE_MODES: ReadonlySet<ExecutionMode> = new Set(['batch', 'reprocessing', 'failure_retry']);

/**
 * The final states a reprocessing starts from: any end (D180: a cancelled execution too, as an aborted one;
 * backend/src/fluxo/executions/application/reprocessing.py:122-133, `_check_origin`).
 */
const REPROCESSABLE_STATUSES: ReadonlySet<ExecutionStatus> = new Set(['completed', 'completed_with_errors', 'aborted', 'cancelled']);

/** Whether **Reprocessar** applies to the execution: a batch, reprocessing or failure retry that finished (E11-18). */
export function isReprocessable(execution: Pick<Execution, 'mode' | 'status'>): boolean {
  return REPROCESSABLE_MODES.has(execution.mode) && REPROCESSABLE_STATUSES.has(execution.status);
}

/** The note under the title of the dialog (E11-18). */
export const REPROCESS_NOTE = 'O Fluxo simula primeiro. Nada é entregue sem a sua confirmação.';

/** The note of the dialog opened again after a `409 reprocessing_outdated` (D64): the keys of before are not known. */
export const RESTART_NOTE = 'O reprocessamento começa com todos os registros do período. Para reprocessar só alguns, selecione-os de novo.';

/** The reason beside the disabled "Cancelar" while the reprocessing is sent (estilos.md §14). */
export const SENDING_REASON = 'Aguarde o envio do reprocessamento';

/** Why **Reprocessar** is disabled while the workflow has no published version (estilos.md §14). */
export const NO_PUBLISHED_REASON = 'Publique uma versão para reprocessar.';

/** "1.234" in the Brazilian pattern. */
function count(value: number): string {
  return value.toLocaleString('pt-BR');
}

/** "Versão 2 (publicada)": the version the reprocessing runs, fixed (only the published one delivers). */
export function versionTitle(number: number): string {
  return `Versão ${count(number)} (publicada)`;
}

/** "A execução de origem usou a v1.", when the origin ran another version than the one the reprocessing runs. */
export function originVersionNote(originVersion: number | null, version: number): string | null {
  if (originVersion === null || originVersion === version) return null;
  return `A execução de origem usou a v${count(originVersion)}.`;
}

/** "Todos os registros do período" or "Só os 312 selecionados" (E11-18). */
export function scopeText(resultKeys: readonly string[] | null): string {
  if (resultKeys === null) return 'Todos os registros do período';
  return resultKeys.length === 1 ? 'Só o registro selecionado' : `Só os ${count(resultKeys.length)} selecionados`;
}

/** "312 selecionados", "1 selecionado", "Nenhum selecionado". */
export function selectedText(total: number): string {
  if (total === 0) return 'Nenhum selecionado';
  return total === 1 ? '1 selecionado' : `${count(total)} selecionados`;
}

/** Why **Reprocessar selecionados** is disabled: nothing chosen or above the limit (estilos.md §14). */
export function selectionReason(total: number): string | undefined {
  if (total === 0) return 'Selecione ao menos um registro para reprocessar.';
  if (total > RESULT_KEYS_LIMIT) return `Selecione no máximo ${count(RESULT_KEYS_LIMIT)} registros para reprocessar.`;
  return undefined;
}

/** Why the origin or the workflow could not be read, by `code` (ADR 0008). */
export function readErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'no_permission':
      return 'Você não tem permissão para ver esta execução ou o workflow dela. Peça acesso a um Admin.';
    case 'not_found':
      return 'Esta execução ou o workflow dela não existe mais.';
    default:
      return error.message;
  }
}

/** The code of the `409` that says another reprocessing of the same scope still waits (E11-18). */
export const PENDING_CODE = 'reprocessing_pending';

/** The reprocessing that waits in the same scope, from a `409 reprocessing_pending`; `null` for any other error. */
export function pendingExecutionOf(error: unknown): Schemas['PendingExecution'] | null {
  if (!(error instanceof ApiError) || error.code !== PENDING_CODE) return null;
  const pending = (error.body as Partial<Schemas['ReprocessingConflictProblem']> | undefined)?.pending_execution;
  return pending && typeof pending.id === 'string' ? pending : null;
}

/**
 * Whether the storage of the files (S3) is down (`503 storage_unavailable`, D202): nothing was created and the reprocessing stays
 * as it was, so the same request can be sent again.
 */
export function isStorageUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'storage_unavailable';
}

/** The title of the refusals that only a reprocessing of the whole period gets past (D179, D183). */
const WHOLE_PERIOD_TITLE = 'Não dá para reprocessar só alguns registros';

/**
 * Whether the API refused the chosen records and asks for the whole period: the `409 previous_values_unavailable` (the old
 * values of the other records are gone) or the `422 invalid_data` of `fields.result_keys` (the calculation uses Estado). The
 * dialog then offers **Reprocessar todos os registros**.
 */
export function needsWholePeriod(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.code === 'previous_values_unavailable' || (error.code === 'invalid_data' && error.fields.result_keys !== undefined);
}

export interface ReprocessErrorMessage {
  title: string;
  message: string;
}

/**
 * What went wrong with the reprocessing, by `code` (ADR 0008); the text is the one of the API (E11-18). `onlySome` says the
 * request chose records: only then the refusal that asks for the whole period is titled "só alguns registros".
 */
export function reprocessErrorMessage(error: unknown, onlySome: boolean): ReprocessErrorMessage {
  const title = 'Não foi possível reprocessar';
  if (!(error instanceof ApiError)) return { title, message: UNKNOWN_MESSAGE };
  // The text of the `422` is the one of the field: the `detail` is the generic "Alguns dados enviados estão inválidos".
  if (error.code === 'invalid_data' && error.fields.result_keys !== undefined) {
    return { title: onlySome ? WHOLE_PERIOD_TITLE : title, message: error.fields.result_keys };
  }
  switch (error.code) {
    case 'previous_values_unavailable':
      return { title: onlySome ? WHOLE_PERIOD_TITLE : title, message: error.message };
    case PENDING_CODE:
      return { title: 'Já existe um reprocessamento pendente', message: error.message };
    case 'version_not_published':
      return { title: 'Esta versão não é mais a publicada', message: error.message };
    case 'no_published_version':
      return { title: 'Este workflow não tem versão publicada', message: error.message };
    case 'no_permission':
      return { title, message: 'Você não tem permissão para reprocessar execuções neste tenant. Peça acesso a um Admin.' };
    default:
      return { title, message: error.message };
  }
}

/** The `409` that say the published version is no longer the one on screen (another one, or none): the workflow is read again. */
export const VERSION_CHANGED_CODES: ReadonlySet<string> = new Set(['version_not_published', 'no_published_version']);
