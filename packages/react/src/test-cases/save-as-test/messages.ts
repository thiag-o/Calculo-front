// What "Salvar como teste" says, by the `code` of each error (ADR 0008); the API text where the plan asks for it (the `409`
// of the proposal, E10-29).
import { ApiError } from '../../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';
const NO_PERMISSION_MESSAGE = 'Você não tem permissão para salvar testes deste workflow. Peça acesso a um Admin.';

/** The action, as the plan names it (estilos §13). */
export const ACTION_LABEL = 'Salvar como teste';

/** Why a record that was not calculated without error cannot become a test: the drawer of an execution and "Calcular". */
export const NOT_OK_TEST_REASON = 'Só um registro calculado sem erro vira teste.';

/** The note of the dialog: the expected outputs are today's result, not a truth the person knew. */
export const CHECK_NOTE = 'Confira as saídas esperadas: elas vieram do resultado de hoje.';

/** The texts of the dialog. */
export const DIALOG_TITLE = 'Salvar como teste';
export const DIALOG_DESCRIPTION = 'Um teste do configurador, criado a partir do resultado deste registro.';
export const NAME_LABEL = 'Nome';
export const LINE_LABEL = 'Linha do teste';
export const WARNINGS_TITLE = 'Avisos do registro';
export const PROBLEMS_LABEL = 'Problemas da linha';
export const LOADING_DRAFT_LABEL = 'Carregando o rascunho salvo';
export const DRAFT_ERROR_TITLE = 'Não foi possível carregar o rascunho salvo';
export const DRAFT_ERROR_FALLBACK = 'A linha do teste é conferida contra o rascunho salvo. Tente de novo em instantes.';
export const SAVE_LABEL = 'Salvar teste';

/** What the answer of the proposal says, without the dialog: the text of the API (`409`, `404`, `422`), a fixed one for `403`. */
export function proposalErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  if (error.code === 'no_permission') return NO_PERMISSION_MESSAGE;
  return error.message;
}

/** The note after the test is saved. */
export function createdText(name: string): string {
  return `Teste ${name} criado.`;
}
