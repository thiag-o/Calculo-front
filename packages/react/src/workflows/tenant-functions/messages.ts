import { ApiError } from '../../api';
import { versionLabel } from '../versions';

export const NO_VERSION_INTERFACE_TITLE = 'Publique a primeira versão para usar este componente.';
export const NO_VERSION_INTERFACE_DESCRIPTION = 'A interface vem da versão publicada: as entradas e as saídas que o componente declara.';
export const NO_USAGES_TITLE = 'Nenhum workflow usa este componente ainda.';
export const NO_USAGES_DESCRIPTION = 'Insira o componente num workflow para ele aparecer aqui.';
export const NO_COMPONENTS_TITLE = 'Nenhum componente publicado ainda';
export const NO_COMPONENTS_DESCRIPTION = 'Publique uma versão de um workflow função para usá-lo como componente.';

const UNKNOWN_MESSAGE = 'Não foi possível carregar agora. Tente de novo em instantes.';
const NO_PERMISSION_MESSAGE = 'Você não tem permissão para ver os workflows deste tenant. Peça acesso a um Admin.';

/** What the screen says for an error reading these queries, by `code` (ADR 0008); the API text when it has one. */
export function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'no_permission') return NO_PERMISSION_MESSAGE;
    return error.message || UNKNOWN_MESSAGE;
  }
  return UNKNOWN_MESSAGE;
}

export function isNoPermission(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'no_permission';
}

/** "Nenhum componente com “pont”." for a search without result. */
export function noMatchTitle(name: string): string {
  return `Nenhum componente com “${name}”`;
}

/** "decimal(2)", "text": the type as in the ports of the canvas. `scale` only counts for `decimal`. */
export function typeText(type: string, scale: number | null | undefined): string {
  return type === 'decimal' && scale !== null && scale !== undefined ? `decimal(${scale})` : type;
}

/** "5 entradas · 2 saídas". */
export function countsText(inputs: number, outputs: number): string {
  const inputsText = inputs === 1 ? '1 entrada' : `${inputs.toLocaleString('pt-BR')} entradas`;
  const outputsText = outputs === 1 ? '1 saída' : `${outputs.toLocaleString('pt-BR')} saídas`;
  return `${inputsText} · ${outputsText}`;
}

/** "v1 · há uma mais nova": a version below the latest published one. */
export function outdatedVersionText(number: number): string {
  return `${versionLabel(number)} · há uma mais nova`;
}
