import { ApiError } from '../../api';
import { VERSION_NOT_FOUND_MESSAGE } from '../../test-cases';
import type { VersionStatus, WorkflowVersion } from './queries';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';
const VIEW_NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver os workflows deste tenant. Peça acesso a um Admin.';
/** `409 workflow_busy` (another operation holds the workflow for more than 5 s): the same words as the schedules. */
const WORKFLOW_BUSY_MESSAGE = 'O workflow está ocupado com outra mudança. Tente de novo em instantes.';
const WORKFLOW_NOT_FOUND_MESSAGE = 'Este workflow não existe neste tenant ou foi removido. Volte para a lista de workflows.';

/** The limits of the contract: the message of a version (1 to 200) and the reason of a return (1 to 500). */
export const MESSAGE_MAX_LENGTH = 200;
export const REASON_MAX_LENGTH = 500;

/** Why the main button of a dialog waits (estilos.md §14). */
export const MESSAGE_REQUIRED = 'Escreva a mensagem da versão';
export const REASON_REQUIRED = 'Escreva o motivo da devolução';
/** Why "Cancelar" waits while the request is on its way (ADR 0064). */
export const SENDING_REASON = 'Aguarde a resposta do envio';
export const RETURNING_REASON = 'Aguarde a resposta da devolução';
export const PUBLISHING_REASON = 'Aguarde a resposta da publicação';
/** Why **Devolver** waits while the approval is on its way, and the other way around. */
export const APPROVING_REASON = 'Aguarde a resposta da aprovação';

/** The label and the badge family of each state (estilos.md §7.4): blue in review, green approved and published, neutral the rest. */
export const STATUS_LABEL: Record<VersionStatus, string> = {
  in_review: 'Em revisão',
  approved: 'Aprovada',
  published: 'Publicada',
  superseded: 'Substituída',
  returned: 'Devolvida',
};

/** "v2", the number of a version as the interface writes it (mono, estilos.md §3). */
export function versionLabel(number: number): string {
  return `v${number}`;
}

/** How many tests of a version did not pass (`failed` and `invalid`: only `passed` counts to approve). */
export function failingCount(version: Pick<WorkflowVersion, 'test_run'>): number {
  return version.test_run.failed + version.test_run.invalid;
}

/** Why **Aprovar** is disabled: "1 teste falhando nesta versão." */
export function failingReason(count: number): string {
  return count === 1 ? '1 teste falhando nesta versão.' : `${count.toLocaleString('pt-BR')} testes falhando nesta versão.`;
}

/** The summary of the tests of a version in the list: "5 de 5" (passing out of the total); "sem testes" with none. */
export function testsSummary(version: Pick<WorkflowVersion, 'test_run'>): string {
  const { passed, total } = version.test_run;
  return total === 0 ? 'sem testes' : `${passed.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`;
}

/** Whether the version of the address does not exist: `version_not_found`, `not_found` or `invalid_data` (the path is not valid). */
export function isVersionNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'version_not_found' || error.code === 'not_found' || error.code === 'invalid_data');
}

export function isNoPermission(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'no_permission';
}

/** Error reading the versions of the workflow (`GET …/versions`), by `code` (ADR 0008). */
export function listErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  if (error.code === 'not_found' || error.code === 'invalid_data') return WORKFLOW_NOT_FOUND_MESSAGE;
  if (error.code === 'no_permission') return VIEW_NO_PERMISSION_MESSAGE;
  return error.message || UNKNOWN_MESSAGE;
}

/** Error reading a version (`GET …/versions/{number}`), by `code` (ADR 0008). */
export function versionErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  if (error.code === 'version_not_found' || error.code === 'invalid_data') return VERSION_NOT_FOUND_MESSAGE;
  if (error.code === 'not_found') return WORKFLOW_NOT_FOUND_MESSAGE;
  if (error.code === 'no_permission') return VIEW_NO_PERMISSION_MESSAGE;
  return error.message || UNKNOWN_MESSAGE;
}

/**
 * Error of **Aprovar**, **Devolver** or **Publicar versão**: the `409` (`version_not_in_review`, `version_not_approved`,
 * `test_cases_failing`) and the `404` with the API text, which says what happened; without the permission, what to do.
 */
export function decisionErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  if (error.code === 'no_permission') return 'Você não tem permissão para decidir esta versão. Peça acesso a um Admin.';
  if (error.code === 'workflow_busy') return WORKFLOW_BUSY_MESSAGE;
  return error.message || UNKNOWN_MESSAGE;
}

/** What the screen shows for an error of **Enviar para revisão**: the note, the problems of the draft and the message field. */
export interface SubmitError {
  title: string;
  message: string;
  problems: readonly string[];
  field?: string;
}

/**
 * Error of **Enviar para revisão**, by `code` (ADR 0008): `test_cases_failing`, `version_open`, `draft_conflict` and
 * `draft_has_problems` with the API text (the last one with the problems of the draft); `workflow_busy` with the text of a busy
 * workflow; `invalid_data` of the message at the field.
 */
export function submitErrorMessage(error: unknown): SubmitError {
  const title = 'Não foi possível enviar para revisão';
  if (!(error instanceof ApiError)) return { title, message: UNKNOWN_MESSAGE, problems: [] };
  switch (error.code) {
    case 'test_cases_failing':
      return { title: 'Há testes falhando', message: error.message, problems: [] };
    case 'version_open':
      return { title: 'Já há uma versão aberta', message: error.message, problems: [] };
    case 'draft_conflict':
      return { title: 'O rascunho mudou', message: error.message, problems: [] };
    case 'draft_has_problems': {
      const problems = Array.isArray(error.body?.problems) ? error.body.problems : [];
      const texts = problems.flatMap((problem: unknown) =>
        typeof problem === 'object' && problem !== null && 'message' in problem && typeof problem.message === 'string' ? [problem.message] : [],
      );
      return { title: 'O rascunho tem problemas', message: error.message, problems: texts };
    }
    case 'workflow_busy':
      return { title, message: WORKFLOW_BUSY_MESSAGE, problems: [] };
    case 'invalid_data':
      return error.fields.message !== undefined
        ? { title, message: 'Confira a mensagem e tente de novo.', problems: [], field: error.fields.message }
        : { title, message: error.message || UNKNOWN_MESSAGE, problems: [] };
    case 'no_permission':
      return { title, message: 'Você não tem permissão para enviar versões para revisão. Peça acesso a um Admin.', problems: [] };
    default:
      return { title, message: error.message || UNKNOWN_MESSAGE, problems: [] };
  }
}
