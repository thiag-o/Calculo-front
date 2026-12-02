import { ApiError } from '../../api';

export const NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver os estados neste tenant. Peça acesso a um Admin.';
export const NOT_FOUND_MESSAGE = 'O estado não existe mais neste tenant. Volte para a lista de estados.';
export const INVALID_CURSOR_MESSAGE = 'Não foi possível continuar de onde a lista parou. Recarregue a lista para ver desde o início.';
export const INVALID_FILTER_MESSAGE = 'A API recusou o filtro escolhido. Mude o filtro ou limpe-o para ver tudo.';
const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** Error of a read of the states, by `code` (ADR 0008). */
export function readErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'no_permission':
      return NO_PERMISSION_MESSAGE;
    case 'not_found':
      return NOT_FOUND_MESSAGE;
    case 'invalid_cursor':
      return INVALID_CURSOR_MESSAGE;
    case 'invalid_data':
      return INVALID_FILTER_MESSAGE;
    default:
      // no_connection, unexpected_response…: the error's own pt-BR message.
      return error.message;
  }
}

/**
 * Errors with no point in trying again: the permission, a state (or a cascade simulation, or a step of it) that is gone, a
 * filter the API refuses.
 */
export function isFinalError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    ['no_permission', 'not_found', 'invalid_data', 'cascade_simulation_not_found', 'cascade_step_not_found'].includes(error.code)
  );
}

/** The cursor of the next page is no longer valid: the list has to start over. */
export function isInvalidCursor(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'invalid_cursor';
}
