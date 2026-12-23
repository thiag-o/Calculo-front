// Texts of the Dependências section and of the Adicionar dependência dialog (pt-BR; E13-41, E13-42, estilos §13 and §14). The texts
// of the errors and of the problems come from the API (E13-50); these are only the screen's own, and the two rules of the alias the
// field checks before the text goes to the draft (the API refuses the same two with these words, C1, D340).
import type { Schemas } from '../../api';
import { DEPENDENCIES_MAX } from '../definition';

export const SECTION_TITLE = 'Dependências';
export const SECTION_NOTE = 'Nenhuma dependência. Adicione uma para usar o resultado de outro workflow.';
export const LIST_LABEL = 'Dependências declaradas';

/** The one label of the intention (estilos §13): the button, the title of the dialog. */
export const ADD_LABEL = 'Adicionar dependência';
export const REMOVE_LABEL = 'Remover dependência';
export const CANCEL_LABEL = 'Cancelar';
export const RETRY_LABEL = 'Tentar de novo';
export const FULL_REASON = `O máximo é ${DEPENDENCIES_MAX} dependências.`;

export const ALIAS_LABEL = 'Apelido';
export const ALIAS_TOOLTIP = 'O nome com que os blocos Fonte usam o resultado. Letras minúsculas sem acento, números e _, começando por letra.';
export const ALIAS_RULE_MESSAGE = 'Use de 1 a 59 caracteres: letras minúsculas sem acento, números e _, começando por letra.';
export const ALIAS_TAKEN_MESSAGE = 'Este apelido já foi usado.';
/** The same note the other fields of the panel add to a text they do not write. */
export const NOT_SAVED_NOTE = 'Enquanto o campo tiver erro, a mudança não é salva.';

export const VERSION_LABEL = 'Versão';
export const VERSION_PLACEHOLDER = 'Escolha a versão';
export const LOAD_VERSIONS_TITLE = 'Não foi possível ler as versões';
export const NO_PUBLISHED_VERSION = 'Este workflow ainda não tem versão publicada.';
export const WORKFLOW_UNKNOWN = 'Workflow não encontrado';

export const LOAD_INTERFACE_TITLE = 'Não foi possível ler o resultado';

/** "2 parâmetros · 4 colunas". */
export function interfaceCounts(parameters: number, columns: number): string {
  const parameterText = parameters === 1 ? '1 parâmetro' : `${parameters.toLocaleString('pt-BR')} parâmetros`;
  const columnText = columns === 1 ? '1 coluna' : `${columns.toLocaleString('pt-BR')} colunas`;
  return `${parameterText} · ${columnText}`;
}

/** "08/12": the day and month a version was published, in the browser's time zone (estilos §10). */
function dayMonth(iso: string | null): string | null {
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

// The dialog.
export const DIALOG_DESCRIPTION = 'Escolha o workflow cujo resultado este vai usar. Entra a versão publicada, que você pode trocar depois.';
export const SEARCH_LABEL = 'Buscar workflow';
export const SEARCH_PLACEHOLDER = 'Nome do workflow';
export const ORIGINS_LABEL = 'Workflows de lote';
export const LOAD_MORE_LABEL = 'Mostrar mais workflows';
export const LOADING_LABEL = 'Carregando workflows';
export const LOAD_ERROR_TITLE = 'Não foi possível ler os workflows';
export const EMPTY_TITLE = 'Nenhum workflow publicado';
export const EMPTY_DESCRIPTION = 'Só um workflow de lote com uma versão publicada pode ser origem.';
export const NO_MATCH_TITLE = 'Nenhum workflow encontrado';
export const SELF_REASON = 'Um workflow não pode depender dele mesmo.';
export const FALLBACK_ERROR = 'Tente de novo em instantes.';

/** "Nenhum workflow de lote publicado tem “campanha” no nome." */
export function noMatchDescription(search: string): string {
  return `Nenhum workflow de lote publicado tem “${search}” no nome.`;
}

/** "v1 · publicada em 09/12" in the item of the dialog. */
export function publishedText(version: number, publishedAt: string | null): string {
  const day = dayMonth(publishedAt);
  return day ? `v${version} · publicada em ${day}` : `v${version} · publicada`;
}

// The confirmation of the removal of a dependency in use.
export const REMOVE_TITLE = 'Remover dependência';

/** "campanha é usada por Itens da campanha e Fonte do lote…" */
export function removeDescription(alias: string, users: readonly string[]): string {
  const names = users.length <= 1 ? (users[0] ?? '') : `${users.slice(0, -1).join(', ')} e ${users[users.length - 1]}`;
  return `A dependência ${alias} é usada por ${names}. Ao remover, esses blocos ficam com o apelido ${alias} e a análise acusa um problema neles. Você pode desfazer com Ctrl Z.`;
}
