// Texts of Componentizar (pt-BR; estilos §13, E12-27 and E12-33: one label per intention).

/** The label of the action, in the group's properties, in its menu and in the dialog. */
export const COMPONENTIZE_ACTION = 'Componentizar';

/** Why Componentizar is disabled: the server componentizes the saved draft, so whatever is pending has to be saved first. */
export const SAVE_FIRST_REASON = 'Salve o rascunho para componentizar.';

/** "Resolva 1 problema para componentizar." / "Resolva 3 problemas para componentizar." */
export function resolveProblemsReason(count: number): string {
  return `Resolva ${count === 1 ? '1 problema' : `${count.toLocaleString('pt-BR')} problemas`} para componentizar.`;
}

export function componentizeTitle(groupName: string): string {
  return `Componentizar o grupo ${groupName}`;
}

export const COMPONENTIZE_NOTE =
  'O grupo vira um workflow função novo. No lugar dele fica o componente, sem versão até você publicar a função.';

export const NAME_LABEL = 'Nome do workflow função';
export const OBJECTIVE_LABEL = 'Objetivo';
export const OBJECTIVE_TOOLTIP = 'Opcional. O que a função calcula, em uma frase.';
export const NAME_REQUIRED = 'Informe o nome do workflow função.';
export function nameTooLong(max: number): string {
  return `Use até ${max.toLocaleString('pt-BR')} caracteres no nome.`;
}
export function objectiveTooLong(max: number): string {
  return `Use até ${max.toLocaleString('pt-BR')} caracteres no objetivo.`;
}

/** The preview of the interface the function will have, taken from the Input derived by the analysis. */
export const INTERFACE_TITLE = 'Interface do componente';
export const INPUTS_LABEL = 'Entradas';
export const OUTPUTS_LABEL = 'Saídas';
export const NO_INPUTS_TEXT = 'nenhuma';
export const NO_OUTPUTS_TEXT = 'nenhuma';

/** The words of a variable's type in the preview ("categoria (texto)"): the catalog's names, in lower case. */
export const LIST_TYPE_TEXT = 'lista';

/** "Parâmetros usados: @periodo, @uf": the names the `409 group_uses_parameters` brings (without the `@`). */
export function usedParametersText(names: readonly string[]): string {
  return `Parâmetros usados pelo grupo: ${names.map((name) => `@${name}`).join(', ')}.`;
}

/** The `409 draft_conflict`: the text of the API stays and the person reloads the draft. */
export const RELOAD_DRAFT_ACTION = 'Recarregar rascunho';

/** The function was created but the draft of this workflow could not be read again. */
export const RELOAD_FAILED_TEXT =
  'O workflow função foi criado, mas não foi possível recarregar o rascunho. Recarregue o rascunho para ver o componente no lugar do grupo.';

/** The notice of the instance that has no version yet, right after Componentizar. */
export function publishFirstText(functionName: string): string {
  return `Publique ${functionName} e escolha a versão aqui.`;
}

/** Why Componentizar waits after the function was created but the draft could not be read again: running it twice would repeat the name. */
export const RELOAD_FIRST_REASON = 'Recarregue o rascunho antes de continuar.';

/** The group gives out nothing a block inside it produces: the API refuses (`422`, field `group_id`), so the dialog says it before. */
export const NO_OWN_OUTPUT_REASON = 'O grupo não tem nenhuma saída própria para o componente.';
