import { ApiError } from '../api';
import type { TenantVersion } from './queries';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';
const NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver as versões deste tenant. Peça acesso a um Admin.';

/** The action of a row in review and of a row approved (estilos.md §13), each with its own permission. */
export const REVIEW_ACTION = 'Revisar versão';
export const PUBLISH_ACTION = 'Publicar versão';

/** How many of the decided versions the section shows: the 20 last (E10-33). */
export const DECIDED_LIMIT = 20;

export function isNoPermission(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'no_permission';
}

/** Error reading the versions (`GET /v1/versions`), by `code` (ADR 0008). */
export function readErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  if (error.code === 'no_permission') return NO_PERMISSION_MESSAGE;
  return error.message || UNKNOWN_MESSAGE;
}

/** The tests of a version in the row: "5 de 5 testes passando", "4 de 5 testes passando"; "sem testes" with none. */
export function testsText(version: Pick<TenantVersion, 'test_run'>): string {
  const { passed, total } = version.test_run;
  if (total === 0) return 'sem testes';
  return `${passed.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} testes passando`;
}
