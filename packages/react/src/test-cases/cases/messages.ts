// What the tests section says, by the `code` of each error (ADR 0008), never by the server text, except where the plan asks
// for the API message (the `409` and `422` of the tests, E10-27) or the API says the limit it applies.
import { ApiError } from '../../api';
import { MAX_IMPORT_BYTES, isTxt } from './format';
import type { TestCase, TestFileError } from './queries';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';
export const LIST_NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver os testes deste workflow. Peça acesso a um Admin.';
export const WORKFLOW_NOT_FOUND_MESSAGE = 'Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.';

/** Why "Editar" and "Apagar" are disabled for a test of the client without `client_test_cases.edit` (E10-27). */
export const CLIENT_TEST_REASON = 'Só quem pode alterar testes do cliente muda este teste.';
/** Why "Editar" and "Apagar" are disabled for a test of the configurator without `test_cases.edit` (E10-27). */
export const CONFIGURATOR_TEST_REASON = 'Você não pode alterar testes.';

/** Why "Salvar teste" is disabled while the name or the line is blank (the line editor does not flag a blank line). */
export const NAME_AND_LINE_REQUIRED = 'Escreva o nome e a linha do teste para salvar';
export const NAME_REQUIRED = 'Escreva o nome do teste para salvar';
export const LINE_REQUIRED = 'Escreva a linha do teste para salvar';
/** The one notice of the tests when a component of the draft has no version (D324). */
export function publishToTestText(name: string): string {
  return `Publique ${name} e escolha a versão para usar os testes.`;
}
export const OPEN_COMPONENT_ACTION = 'Abrir componente';

/** Why the actions of a dialog wait (ADR 0064). */
export const SAVING_REASON = 'Aguarde o salvamento do teste';
export const DELETING_REASON = 'Aguarde a exclusão do teste';
export const IMPORTING_REASON = 'Aguarde a importação';
/** Why the confirmation with the justification is disabled while it is blank. */
export const JUSTIFICATION_REQUIRED = 'Escreva a justificativa';
/** Why "Importar testes" of the dialog is disabled before a file is chosen. */
export const FILE_REQUIRED = 'Escolha um arquivo .txt';

/** The limit of the justification in the contract. */
export const JUSTIFICATION_MAX_LENGTH = 500;
/** The limit of the name in the contract. */
export const NAME_MAX_LENGTH = 200;

export const NOT_TXT_MESSAGE = 'Só dá para importar arquivos .txt, com um teste por linha. Salve o arquivo como texto (UTF-8) e escolha de novo.';
const TOO_LARGE_MESSAGE = 'O arquivo passa de 1 MB. Divida os testes em mais de um arquivo e importe cada um.';

/** Error of the list (`GET …/test-cases`), by `code`. */
export function listErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  if (error.code === 'no_permission') return LIST_NO_PERMISSION_MESSAGE;
  if (error.code === 'not_found') return WORKFLOW_NOT_FOUND_MESSAGE;
  return error.message;
}

/** Whether the list error is final (nothing to try again): no permission or the workflow is gone. */
export function isFinalListError(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'no_permission' || error.code === 'not_found');
}

/** What a failed save says: the message under the name, or a note (the API text, with the problems of the line). */
export interface SaveError {
  /** Under the "Nome" field: the name is taken or invalid. */
  name?: string;
  /** The note of the dialog. */
  note?: string;
  /** The problems of the line (`422 invalid_test_line`), listed in the note; the editor underlines them. */
  problems: string[];
}

/**
 * The error of saving a test (create or change), by `code`; the API text where the contract gives it (E10-27). `hidden` leaves
 * out of the list the problems of the line that the screen already explains.
 */
export function saveError(error: unknown, hidden?: (problem: unknown) => boolean): SaveError {
  if (!(error instanceof ApiError)) return { note: UNKNOWN_MESSAGE, problems: [] };
  switch (error.code) {
    case 'test_case_name_taken':
      return { name: error.message, problems: [] };
    case 'invalid_test_line': {
      const problems = Array.isArray(error.body?.problems) ? error.body.problems : [];
      return {
        note: error.message,
        problems: problems.flatMap((problem: unknown) =>
          !hidden?.(problem) && typeof problem === 'object' && problem !== null && 'message' in problem && typeof problem.message === 'string'
            ? [problem.message]
            : [],
        ),
      };
    }
    case 'invalid_data':
      if (error.fields.name) return { name: error.fields.name, problems: [] };
      return { note: error.fields.line ?? error.message, problems: [] };
    default:
      return { note: error.message, problems: [] };
  }
}

/** The test as it is now, sent by the API in the `409 test_case_conflict` (`current`); `null` for any other error. */
export function conflictCurrent(error: unknown): TestCase | null {
  if (!(error instanceof ApiError) || error.code !== 'test_case_conflict') return null;
  const current = error.body?.current;
  return isTestCase(current) ? current : null;
}

/** The `current` of the contract (`TestCaseConflictProblem`): a whole test, read only by what the dialog uses. */
function isTestCase(value: unknown): value is TestCase {
  return (
    typeof value === 'object' &&
    value !== null &&
    'revision' in value &&
    typeof value.revision === 'number' &&
    'line' in value &&
    typeof value.line === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'updated_by' in value &&
    typeof value.updated_by === 'object' &&
    value.updated_by !== null &&
    'updated_at' in value &&
    typeof value.updated_at === 'string'
  );
}

/** The file chosen in the browser, checked before going to the API: `undefined` when it can be sent. */
export function clientImportError(file: Pick<File, 'name' | 'size'>): string | undefined {
  if (!isTxt(file)) return NOT_TXT_MESSAGE;
  if (file.size > MAX_IMPORT_BYTES) return TOO_LARGE_MESSAGE;
  return undefined;
}

/** What a failed import says: the note and, for `422 invalid_test_file`, the refused lines. */
export interface ImportError {
  message: string;
  /** "Linha 3: uf é texto; o valor é um número.", in the order of the API (up to 100). */
  lines: string[];
}

/** One refused line of the file as the list says it: one item per problem, or the message (E10-27). */
function fileErrorTexts(error: TestFileError): string[] {
  const problems = error.problems ?? [];
  if (problems.length > 0) return problems.map((problem) => `Linha ${error.line}: ${problem.message}`);
  return [`Linha ${error.line}: ${error.message ?? 'a linha não pôde ser lida.'}`];
}

function isFileError(value: unknown): value is TestFileError {
  return typeof value === 'object' && value !== null && 'line' in value && typeof value.line === 'number';
}

/** Error of `POST …/test-cases/imports`, by `code` (the API text where it says the limit or the lines). */
export function importError(error: unknown): ImportError {
  if (!(error instanceof ApiError)) return { message: UNKNOWN_MESSAGE, lines: [] };
  // A proxy in front of the API may refuse the size with a 413 that is not problem+json: same message.
  if (error.status === 413 && error.code !== 'file_too_large') return { message: TOO_LARGE_MESSAGE, lines: [] };
  switch (error.code) {
    case 'invalid_test_file': {
      const errors = Array.isArray(error.body?.errors) ? error.body.errors.filter(isFileError) : [];
      return { message: error.message, lines: errors.flatMap(fileErrorTexts) };
    }
    case 'invalid_data':
      return { message: error.fields.file ?? error.message, lines: [] };
    default:
      return { message: error.message, lines: [] };
  }
}
