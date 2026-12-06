import { ApiError, type Schemas } from '../../api';

/** Fields of the rename form (name and objective). */
export type WorkflowField = 'name' | 'objective';

/** What the screen shows for an error: a general note (optional) and the error of each field. */
export interface ScreenError {
  message?: string;
  fields: Partial<Record<WorkflowField, string>>;
}

export const NOT_FOUND_MESSAGE = 'Este workflow não existe neste tenant ou foi removido. Volte para a lista de workflows.';
export const VIEW_NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver os workflows deste tenant. Peça acesso a um Admin.';
export const EDIT_NO_PERMISSION_MESSAGE = 'Você não tem permissão para editar workflows neste tenant. Peça acesso a um Admin.';
export const WORKFLOW_EXISTS_MESSAGE = 'Já existe um workflow com esse nome neste tenant. Escolha outro nome.';
export const GONE_MESSAGE = 'Este workflow não existe mais. Volte para a lista de workflows.';
/** Why "Salvar" and "Remover workflow" stay disabled once the API says the workflow is gone. */
export const GONE_REASON = 'O workflow não existe mais';
const INVALID_DATA_MESSAGE = 'Confira os campos destacados e tente de novo.';
const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/**
 * Whether the workflow of the address does not exist: `not_found`, or `invalid_data` (`422`), which in a query by id
 * means the id is not even a UUID (same rule as the dataset detail, F44).
 */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'not_found' || error.code === 'invalid_data');
}

export function isNoPermission(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'no_permission';
}

/** Error reading the workflow (`GET /v1/workflows/{id}`), by `code` (ADR 0008). */
export function loadErrorMessage(error: unknown): string {
  if (isNotFound(error)) return NOT_FOUND_MESSAGE;
  if (isNoPermission(error)) return VIEW_NO_PERMISSION_MESSAGE;
  if (error instanceof ApiError) return error.message || UNKNOWN_MESSAGE;
  return UNKNOWN_MESSAGE;
}

/** Error renaming (`PUT /v1/workflows/{id}`), by `code` (ADR 0008). */
export function renameError(error: unknown): ScreenError {
  if (!(error instanceof ApiError)) return { message: UNKNOWN_MESSAGE, fields: {} };
  switch (error.code) {
    case 'workflow_exists':
      return { fields: { name: WORKFLOW_EXISTS_MESSAGE } };
    case 'no_permission':
      return { message: EDIT_NO_PERMISSION_MESSAGE, fields: {} };
    case 'not_found':
      return { message: GONE_MESSAGE, fields: {} };
    case 'invalid_data': {
      const fields: ScreenError['fields'] = {};
      if (error.fields.name !== undefined) fields.name = error.fields.name;
      if (error.fields.objective !== undefined) fields.objective = error.fields.objective;
      return Object.keys(fields).length > 0
        ? { message: INVALID_DATA_MESSAGE, fields }
        : { message: error.message || UNKNOWN_MESSAGE, fields: {} };
    }
    default:
      // invalid_csrf, no_connection, unexpected_response…: the error's own pt-BR message.
      return { message: error.message || UNKNOWN_MESSAGE, fields: {} };
  }
}

/** Error removing (`DELETE /v1/workflows/{id}`), by `code` (ADR 0008). */
export function deleteErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'not_found':
      return GONE_MESSAGE;
    case 'no_permission':
      return EDIT_NO_PERMISSION_MESSAGE;
    default:
      return error.message || UNKNOWN_MESSAGE;
  }
}

/** The empty state of "Versão em produção" while nothing was published (E10-32). */
export const NO_PUBLISHED_TITLE = 'Nenhuma versão publicada';
export const NO_PUBLISHED_DESCRIPTION = 'Envie o rascunho para revisão e publique.';

function problemCount(count: number): string {
  return count === 1 ? '1 problema' : `${count.toLocaleString('pt-BR')} problemas`;
}

function testCount(count: number): string {
  return count === 1 ? '1 teste' : `${count.toLocaleString('pt-BR')} testes`;
}

/** "5 testes", "1 teste" or "Nenhum teste": the tests the workflow has. */
export function testCountText(count: number): string {
  return count === 0 ? 'Nenhum teste' : testCount(count);
}

/** The badge of the draft row: "2 problemas", "1 teste falhando" or "1 problema · 1 teste falhando". */
export function draftIssues(problems: number, failing: number): string {
  const parts: string[] = [];
  if (problems > 0) parts.push(problemCount(problems));
  if (failing > 0) parts.push(`${failing.toLocaleString('pt-BR')} ${failing === 1 ? 'teste falhando' : 'testes falhando'}`);
  return parts.join(' · ');
}

/** "v3 em revisão" or "v3 aprovada": the open version beside the draft. */
export function openVersionText(version: NonNullable<Schemas['Workflow']['open_version']>): string {
  return `v${version.number} ${version.status === 'approved' ? 'aprovada' : 'em revisão'}`;
}

/**
 * Why the draft cannot be submitted (estilos.md §14), or `null` when it can: "Resolva 1 problema e 1 teste para enviar", "A
 * versão 3 ainda está em revisão." (one open version at a time).
 */
export function submitBlockReason(
  problems: number,
  failingTests: number,
  openVersion: Schemas['Workflow']['open_version'],
): string | null {
  if (openVersion) {
    return openVersion.status === 'approved'
      ? `A versão ${openVersion.number} foi aprovada e ainda não foi publicada.`
      : `A versão ${openVersion.number} ainda está em revisão.`;
  }
  if (problems > 0 && failingTests > 0) return `Resolva ${problemCount(problems)} e ${testCount(failingTests)} para enviar`;
  if (problems > 0) return `Resolva ${problemCount(problems)} para enviar`;
  if (failingTests > 0) return `Resolva ${testCount(failingTests)} para enviar`;
  return null;
}
