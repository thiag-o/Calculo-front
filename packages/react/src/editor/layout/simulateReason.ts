// Why **Simular** waits in the editor bar (E11-16; estilos.md §14): the saved draft has problems, or the save is on its way.
import type { SaveStatus } from '../draft';
import { SAVING_REASON } from './submitReason';

const NOT_SAVED_REASON = 'Salve o rascunho para simular.';

export interface SimulateReasonInput {
  /** The problems of the draft: the simulation of a draft with problems is refused (`409 draft_has_problems`). */
  problems: number;
  saveStatus: SaveStatus;
}

/** "Resolva 1 problema para simular.", "Resolva 2 problemas para simular." */
export function resolveToSimulateReason(problems: number): string {
  const count = problems === 1 ? '1 problema' : `${problems.toLocaleString('pt-BR')} problemas`;
  return `Resolva ${count} para simular.`;
}

/** The reason **Simular** is disabled, or `undefined` when it can run: the problems first, then the save. */
export function simulateReason({ problems, saveStatus }: SimulateReasonInput): string | undefined {
  if (problems > 0) return resolveToSimulateReason(problems);
  if (saveStatus === 'pending' || saveStatus === 'saving') return SAVING_REASON;
  if (saveStatus === 'error' || saveStatus === 'conflict') return NOT_SAVED_REASON;
  return undefined;
}
