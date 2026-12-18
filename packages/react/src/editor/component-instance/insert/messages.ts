// Texts of the Inserir componente dialog (pt-BR; E12-26, E12-33, estilos §13 and §14).

/** The one label of the intention (estilos §13): the toolbar button, the item of "Adicionar" and the title of the dialog. */
export const INSERT_COMPONENT_ACTION = 'Inserir componente';
export const INSERT_COMPONENT_DESCRIPTION = 'Escolha o componente. Ele entra na última versão publicada, com as entradas ligadas pelo mesmo nome.';
export const SEARCH_LABEL = 'Buscar componente';
export const SEARCH_PLACEHOLDER = 'Nome do componente';
export const LIST_LABEL = 'Componentes';
export const CANCEL_LABEL = 'Cancelar';
export const LOAD_MORE_LABEL = 'Mostrar mais componentes';

export const LOADING_LABEL = 'Carregando componentes';
export const LOAD_ERROR_TITLE = 'Não foi possível ler os componentes';
export const RETRY_LABEL = 'Tentar de novo';
export const EMPTY_TITLE = 'Nenhum componente publicado';
export const EMPTY_DESCRIPTION = 'Publique uma versão de um workflow função para usá-lo aqui.';
export const NO_MATCH_TITLE = 'Nenhum componente encontrado';

export const CREATING_TEXT = 'Inserindo o componente…';
export const INTERFACE_ERROR_TITLE = 'Não foi possível inserir o componente';

/** "Nenhum componente publicado tem “pontuacao” no nome." */
export function noMatchDescription(search: string): string {
  return `Nenhum componente publicado tem “${search}” no nome.`;
}

/** "5 entradas · 2 saídas". */
export function interfaceCounts(inputs: number, outputs: number): string {
  const entradas = inputs === 1 ? '1 entrada' : `${inputs.toLocaleString('pt-BR')} entradas`;
  const saidas = outputs === 1 ? '1 saída' : `${outputs.toLocaleString('pt-BR')} saídas`;
  return `${entradas} · ${saidas}`;
}

/** "v1 · publicada em 09/12". */
export function publishedText(version: number, day: string | null): string {
  return day ? `v${version} · publicada em ${day}` : `v${version} · publicada`;
}
