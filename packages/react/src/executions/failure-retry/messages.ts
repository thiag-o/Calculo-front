import { ApiError } from '../../api';
import { isReprocessable, REPROCESS_PERMISSION } from '../reprocessing';
import { PENDING_CODE } from '../reprocessing/messages';
import { mixedRecordsText } from '../records/labels';
import type { Execution } from '../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** The permission of the failure retry: the same as the reprocessing (ADR 0046). */
export const FAILURE_RETRY_PERMISSION = REPROCESS_PERMISSION;

/** The most a corrected file weighs, the API default (`FLUXO_EXCEL_MAX_SIZE_MB`); the API still decides. */
export const MAX_FILE_MB = 20;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

/** The file input offers only `.xlsx`. */
export const XLSX_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Help of the file that only gives the initial value of a Estado (`initial_value_only`, D326). */
export const INITIAL_VALUE_ONLY_HELP = 'Vale só para as chaves que ainda não têm valor no Estado.';

/** What the dialogs say when the person cannot reprocess (the `403 no_permission` of the API, and the permission lost while the dialog is open). */
export const NO_PERMISSION_MESSAGE = 'Você não tem permissão para reprocessar execuções neste tenant. Peça acesso a um Admin.';

/** The reason beside the disabled "Cancelar" while the retry is sent (estilos.md §14). */
export const SENDING_REASON = 'Aguarde o envio do reprocessamento das falhas';

/** Whether **Reprocessar falhas** applies: a finished execution that is not a simulation and has records with error or blocked (E11-20, E13-20). */
export function canRetryFailures(execution: Pick<Execution, 'mode' | 'status' | 'totals'>): boolean {
  return isReprocessable(execution) && execution.totals.error + execution.totals.blocked > 0;
}

/** "Relê só os 12 registros com erro, na mesma versão e no mesmo período." */
export function retryNote(errors: number, blocked = 0): string {
  const all = errors + blocked;
  const kind = blocked === 0 ? 'com erro' : all === 1 ? 'bloqueado' : 'bloqueados';
  const what =
    errors > 0 && blocked > 0
      ? mixedRecordsText(errors, blocked)
      : all === 1
        ? `o registro ${kind}`
        : `os ${all.toLocaleString('pt-BR')} registros ${kind}`;
  return `Relê só ${what}, na mesma versão e no mesmo período.`;
}

/** The note of the dialog when some record is blocked (E13-20). */
export const BLOCKED_RETRY_NOTE = 'Os bloqueados só passam se o erro já foi resolvido na origem.';

/** The origins that may have blocked records: the ones that finished with errors, one per execution. */
export function originsWithErrors(dependencies: Execution['dependencies']): Execution['dependencies'] {
  const failed = dependencies.filter((item) => item.execution.status === 'completed_with_errors');
  return [...new Map(failed.map((item) => [item.execution.id, item])).values()];
}

/** The SHA-256 cut to its first 12 characters, with an ellipsis ("3f2a1c9d8e7b…"); the whole one goes in the `title`. */
export function shortHash(hash: string): string {
  return hash.length > 12 ? `${hash.slice(0, 12)}…` : hash;
}

/** "512 B", "20 KB", "1,2 MB" (base 1024). */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes.toLocaleString('pt-BR')} B`;
  const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  if (bytes < 1024 * 1024) return `${format.format(bytes / 1024)} KB`;
  return `${format.format(bytes / (1024 * 1024))} MB`;
}

/** What the screen reader hears when a corrected file is chosen: "Arquivo corrigido de Vendas escolhido: vendas.xlsx, 12 KB". */
export function chosenAnnouncement(datasetName: string, file: Pick<File, 'name' | 'size'>): string {
  return `Arquivo corrigido de ${datasetName} escolhido: ${file.name}, ${fileSize(file.size)}`;
}

/** Why a chosen file is refused in the browser; `undefined` when it can be sent. */
export function fileProblem(file: Pick<File, 'name' | 'size'>): string | undefined {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    return 'Só dá para enviar planilhas .xlsx. Abra o arquivo no Excel, salve como .xlsx e envie de novo.';
  }
  // An empty file is not a readable spreadsheet: the API would answer `422 excel_file_unreadable`, so it is refused before.
  if (file.size === 0) {
    return `O arquivo está vazio (${fileSize(0)}). Escolha a planilha .xlsx corrigida e envie de novo.`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `O arquivo tem ${fileSize(file.size)} e o limite é de ${MAX_FILE_MB} MB. Divida a planilha ou tire as abas que não são lidas e envie de novo.`;
  }
  return undefined;
}

/** The text of the API for the 21st file ("Envie até 20 arquivos."); the contract gives no code of its own for it. */
const TOO_MANY_FILES = /^Envie até \d+ arquivos\.$/;

export interface FailureRetryErrorMessage {
  title: string;
  message: string;
}

/** What went wrong with the retry, by `code` (ADR 0008); the text is the one of the API (E11-20). */
export function retryErrorMessage(error: unknown): FailureRetryErrorMessage {
  const title = 'Não foi possível reprocessar as falhas';
  if (!(error instanceof ApiError)) return { title, message: UNKNOWN_MESSAGE };
  // A proxy in front of the API may refuse the size with a 413 that is not problem+json.
  if (error.status === 413 && error.code !== 'file_too_large') {
    return { title: 'Arquivo grande demais', message: `O arquivo passa do tamanho máximo aceito (${MAX_FILE_MB} MB).` };
  }
  // The text of the `422` of `files` is the one of the field: the `detail` is the generic "Alguns dados enviados estão inválidos".
  // The field also carries the unreadable form, so only the count refusal ("Envie até 20 arquivos.") is titled "Arquivos demais".
  if (error.code === 'invalid_data' && error.fields.files !== undefined) {
    return { title: TOO_MANY_FILES.test(error.fields.files) ? 'Arquivos demais' : title, message: error.fields.files };
  }
  switch (error.code) {
    case 'previous_values_unavailable':
      return { title: 'Os dados da execução de origem não estão mais disponíveis', message: error.message };
    case PENDING_CODE:
      return { title: 'Já existe um reprocessamento pendente', message: error.message };
    case 'no_failed_records':
      return { title: 'Não há falhas para reprocessar', message: error.message };
    case 'file_too_large':
      return { title: 'Arquivo grande demais', message: error.message };
    case 'excel_file_unreadable':
      return { title: 'Não foi possível ler o arquivo corrigido', message: error.message };
    case 'dataset_not_excel':
      return { title: 'Este dataset não é de Excel', message: error.message };
    case 'no_permission':
      return { title, message: NO_PERMISSION_MESSAGE };
    default:
      return { title, message: error.message };
  }
}
