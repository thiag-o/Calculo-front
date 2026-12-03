import { ApiError } from '../../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';
const NOT_FOUND_MESSAGE = 'Este workflow, ou a versão escolhida, não existe neste tenant. Volte para a visão geral.';
const NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver os workflows deste tenant. Peça acesso a um Admin.';

/** Whether the workflow or the version does not exist: `not_found`, or `invalid_data` (an id that is not even a UUID). */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'not_found' || error.code === 'version_not_found' || error.code === 'invalid_data');
}

export function isNoPermission(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'no_permission';
}

/** Error reading a description or a diff, by `code` (ADR 0008). */
export function loadErrorMessage(error: unknown): string {
  if (isNotFound(error)) return NOT_FOUND_MESSAGE;
  if (isNoPermission(error)) return NO_PERMISSION_MESSAGE;
  if (error instanceof ApiError) return error.message || UNKNOWN_MESSAGE;
  return UNKNOWN_MESSAGE;
}

/** Error downloading the Markdown: the API text when there is one. */
export function downloadErrorMessage(error: unknown): string {
  if (isNoPermission(error)) return NO_PERMISSION_MESSAGE;
  return error instanceof ApiError ? error.message || UNKNOWN_MESSAGE : UNKNOWN_MESSAGE;
}
