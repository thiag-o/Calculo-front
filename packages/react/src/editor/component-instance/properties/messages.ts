// Texts of the properties of a component instance (pt-BR; E12-26, E12-27, estilos §13 and §14).
import type { Schemas } from '../../../api';

export const COMPONENT_TITLE = 'Componente';
export const COMPONENT_SECTION = 'Componente';
export const INPUTS_SECTION = 'Entradas';
export const OUTPUTS_SECTION = 'Saídas';

export const VERSION_LABEL = 'Versão';
export const VERSION_PLACEHOLDER = 'Escolha a versão';
export const NAME_LABEL = 'Nome do bloco';
export const NAME_REQUIRED = 'Informe o nome do bloco.';
export const DESCRIPTION_LABEL = 'Descrição curta';

export const VARIABLE_PLACEHOLDER = 'Escolha a variável';
/** The note under an input that feeds a Fonte of the component but is linked to a calculated variable (`link_to_calculated`). */
export const FEEDS_SOURCE_NOTE = 'Esta entrada busca dados numa fonte: use uma variável lida.';
/** Why the last output stays checked. */
export const LAST_OUTPUT_REASON = 'O componente precisa entregar ao menos uma saída.';

export const NO_INPUTS_TEXT = 'Esta versão não tem entradas.';
export const NO_OUTPUTS_TEXT = 'Esta versão não tem saídas.';
export const CHOOSE_VERSION_FIRST = 'Escolha uma versão para ligar as entradas e as saídas.';
export const NO_PUBLISHED_VERSION = 'Este componente ainda não tem versão publicada.';

export const LOAD_INTERFACE_TITLE = 'Não foi possível ler a interface';
export const LOAD_VERSIONS_TITLE = 'Não foi possível ler as versões';
export const RETRY_LABEL = 'Tentar de novo';

/** "08/12": the day and month a version was published, in the browser's time zone (estilos §10). */
export function dayMonth(iso: string | null): string | null {
  if (iso === null) return null;
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) return null;
  return `${String(moment.getDate()).padStart(2, '0')}/${String(moment.getMonth() + 1).padStart(2, '0')}`;
}

/** "v2 · publicada em 09/12" (a replaced version adds "· substituída"); a number that is not in the list: "v3 · indisponível". */
export function versionOptionLabel(number: number, version: Pick<Schemas['WorkflowVersion'], 'status' | 'published_at'> | null): string {
  if (version === null) return `v${number} · indisponível`;
  const day = dayMonth(version.published_at);
  const published = day ? `v${number} · publicada em ${day}` : `v${number} · publicada`;
  return version.status === 'superseded' ? `${published} · substituída` : published;
}

/** The accessible name of the variable field of an input. */
export function variableFieldLabel(input: string): string {
  return `Variável da entrada ${input}`;
}

