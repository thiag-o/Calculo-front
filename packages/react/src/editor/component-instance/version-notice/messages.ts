// Texts of the notice of a new version of a component (pt-BR; E12-28, E12-33, estilos §13 and §14).
import type { SaveStatus } from '../../draft';
import { dayMonth } from '../properties/messages';

/** "v2 disponível": the badge on the instance (and the name of the dot in Camadas). */
export function newerBadgeText(version: number): string {
  return `v${version} disponível`;
}

/** **Simular com a v2** (secondary): the number of the version is in the label (E12-33). */
export function simulateWithText(version: number): string {
  return `Simular com a v${version}`;
}

/** **Atualizar para a v2** (primary). */
export function updateToText(version: number): string {
  return `Atualizar para a v${version}`;
}

/** The accessible name of the region of the notice. */
export const NOTICE_LABEL = 'Versão nova do componente';

/** What the list of versions tells about the new one; `null` while it loads, if it failed or if it does not have the number. */
export interface NewerVersionDetails {
  message: string;
  published_at: string | null;
  published_by: { name: string } | null;
}

/**
 * "Há uma versão nova de Pontuação da campanha: v2, publicada em 09/12 por Ana." With the details (the list of versions) the date
 * and the author come in; without them (loading, failed) it stays "Há uma versão nova de Pontuação da campanha: v2.".
 */
export function newerVersionText(name: string, version: number, details: NewerVersionDetails | null): string {
  if (details === null) return `Há uma versão nova de ${name}: v${version}.`;
  const day = dayMonth(details.published_at);
  const published = [day ? `publicada em ${day}` : 'publicada', details.published_by ? `por ${details.published_by.name}` : null].filter(Boolean).join(' ');
  return `Há uma versão nova de ${name}: v${version}, ${published}.`;
}

/** "Mensagem: Teto por categoria". */
export function versionMessageText(message: string): string {
  return `Mensagem: ${message}`;
}

/** What the notice tells when the simulation was created and the person cannot follow it (the same words as the editor bar). */
export const SIMULATION_CREATED_TEXT = 'Simulação criada. Você não tem permissão para acompanhar as execuções.';

/** The confirmation that takes the place of the notice after **Atualizar para a v2** (the focus lands on it). */
export function updatedText(version: number): string {
  return `Atualizado para a v${version}.`;
}

const SAVING_REASON = 'Salvando…';
const NOT_SAVED_REASON = 'Salve o rascunho para simular.';

/** "Resolva 1 problema para simular.", "Resolva 2 problemas para simular." */
function resolveReason(problems: number): string {
  const count = problems === 1 ? '1 problema' : `${problems.toLocaleString('pt-BR')} problemas`;
  return `Resolva ${count} para simular.`;
}

/**
 * Why **Simular com a v2** waits (estilos §14), the same ones as **Simular** in the bar: the draft has problems (the simulation
 * of a draft with problems is refused), or the save is on its way. `undefined` when it can run.
 */
export function simulateReason(problems: number, saveStatus: SaveStatus): string | undefined {
  if (problems > 0) return resolveReason(problems);
  if (saveStatus === 'pending' || saveStatus === 'saving') return SAVING_REASON;
  if (saveStatus === 'error' || saveStatus === 'conflict') return NOT_SAVED_REASON;
  return undefined;
}
