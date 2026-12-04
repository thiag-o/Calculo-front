// Why **Enviar para revisão** waits (E10-26; estilos.md §14), in the order of the plan: what the draft and the last test run
// still have to fix, the version already open, and the save on its way.
import type { SaveStatus } from '../draft';

/** The version still open (`in_review` or `approved`) of the workflow, which blocks a new one. */
export interface OpenVersionInfo {
  number: number;
  status: string;
}

export interface SubmitReasonInput {
  /** The problems of the draft (all of them stop the submission: `409 draft_has_problems`). */
  problems: number;
  /** The tests that did not pass (`failed` and `invalid`) in the last run, of any revision. */
  failingTests: number;
  openVersion: OpenVersionInfo | null;
  saveStatus: SaveStatus;
}

/** "1 problema", "2 problemas", "1 teste", "3 testes". */
function count(value: number, one: string, many: string): string {
  return value === 1 ? `1 ${one}` : `${value.toLocaleString('pt-BR')} ${many}`;
}

/** "Resolva 1 problema e 1 teste para enviar", "Resolva 2 problemas para enviar", "Resolva 1 teste para enviar". */
export function resolveReason(problems: number, failingTests: number): string {
  const parts = [
    problems > 0 ? count(problems, 'problema', 'problemas') : null,
    failingTests > 0 ? count(failingTests, 'teste', 'testes') : null,
  ].filter(Boolean);
  return `Resolva ${parts.join(' e ')} para enviar`;
}

/** "A versão 2 ainda está em revisão."; approved and not published yet: "A versão 2 foi aprovada e ainda não foi publicada." */
export function openVersionReason(open: OpenVersionInfo): string {
  return open.status === 'approved'
    ? `A versão ${open.number} foi aprovada e ainda não foi publicada.`
    : `A versão ${open.number} ainda está em revisão.`;
}

export const SAVING_REASON = 'Salvando…';
/** The local edit did not reach the server (failed save or conflict): sending now would send an older revision. */
export const NOT_SAVED_REASON = 'Salve o rascunho para enviar.';

/** The reason **Enviar para revisão** is disabled, or `undefined` when it can be sent. */
export function submitReason({ problems, failingTests, openVersion, saveStatus }: SubmitReasonInput): string | undefined {
  if (problems > 0 || failingTests > 0) return resolveReason(problems, failingTests);
  if (openVersion) return openVersionReason(openVersion);
  if (saveStatus === 'pending' || saveStatus === 'saving') return SAVING_REASON;
  if (saveStatus === 'error' || saveStatus === 'conflict') return NOT_SAVED_REASON;
  return undefined;
}
