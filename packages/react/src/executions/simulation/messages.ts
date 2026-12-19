import { ApiError, type Schemas } from '../../api';

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** The note on what a simulation does (E11-16). */
export const SIMULATION_NOTE = 'Nada é entregue e o estado não muda.';

/** The reason beside the disabled "Cancelar" while the simulation is sent (estilos.md §14). */
export const SENDING_REASON = 'Aguarde o envio da simulação';

/** "Rascunho · revisão 31", at the top of the dialog: what is simulated. */
export function draftTitle(revision: number): string {
  return `Rascunho · revisão ${revision.toLocaleString('pt-BR')}`;
}

/** "Versão 2", at the top of the dialog. */
export function versionTitle(number: number): string {
  return `Versão ${number.toLocaleString('pt-BR')}`;
}

/** "Pontuação: v1 → v2 só nesta simulação" (E12-28): a component version swapped for this simulation only. */
export function swapText({ name, from, to }: { name: string; from: number | null; to: number }): string {
  return `${name}: ${from === null ? 'sem versão' : `v${from}`} → v${to} só nesta simulação`;
}

/** "1 problema", "2 problemas". */
export function problemCount(count: number): string {
  return count === 1 ? '1 problema' : `${count.toLocaleString('pt-BR')} problemas`;
}

/** The reason beside the disabled "Simular" while the saved draft has problems (estilos.md §14). */
export function problemsReason(count: number): string {
  return `Resolva ${problemCount(count)} do rascunho para simular`;
}

/** The `409` that say the saved draft is no longer the one on screen (new revision or problems): it is read again. */
export const DRAFT_CHANGED_CODES: ReadonlySet<string> = new Set(['draft_conflict', 'draft_has_problems']);

/** Why the saved draft or the version could not be read, by `code` (ADR 0008). */
export function readErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'no_permission':
      return 'Você não tem permissão para ver este workflow. Peça acesso a um Admin.';
    case 'not_found':
      return 'Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.';
    case 'version_not_found':
      return 'Este workflow não tem essa versão. Volte para a lista de versões.';
    default:
      return error.message;
  }
}

export interface SimulationErrorMessage {
  title: string;
  message: string;
}

/** The number of problems the `409 draft_has_problems` sent, `0` without them. */
function sentProblems(error: ApiError): number {
  const problems = (error.body as Partial<Schemas['DraftRunConflictProblem']> | undefined)?.problems;
  return Array.isArray(problems) ? problems.length : 0;
}

/**
 * What went wrong with the simulation, by `code` (ADR 0008); the text is the one of the API. `missing_parameter` and
 * `invalid_parameter` go to the parameter field, not here.
 */
export function simulationErrorMessage(error: unknown): SimulationErrorMessage {
  const title = 'Não foi possível simular';
  if (!(error instanceof ApiError)) return { title, message: UNKNOWN_MESSAGE };
  switch (error.code) {
    case 'draft_conflict':
      return { title: 'O rascunho foi salvo de novo', message: error.message };
    case 'draft_has_problems': {
      const count = sentProblems(error);
      return { title: count > 0 ? `O rascunho salvo tem ${problemCount(count)}` : 'O rascunho salvo tem problemas', message: error.message };
    }
    case 'version_returned':
      return { title: 'A versão foi devolvida', message: error.message };
    case 'no_batch_source':
      return { title: 'Este workflow não tem fonte do lote', message: error.message };
    case 'no_permission':
      return { title, message: 'Você não tem permissão para simular este workflow. Peça acesso a um Admin.' };
    default:
      return { title, message: error.message };
  }
}
