// Texts of the "Depurar" screen (E11-22, pt-BR).
import { ApiError } from '../../api';

export const BACK_LABEL = 'Voltar para a execução';
export const PREVIOUS_LABEL = 'Anterior';
export const NEXT_LABEL = 'Próximo';

/** The trace level `minimal` keeps no values (E11-22). */
export const MINIMAL_DEBUG_NOTE = 'Esta execução guardou o trace mínimo. Não há valores para depurar.';

/** The note of the failed analysis offers to read it again. */
export const RETRY_LABEL = 'Tentar de novo';

/** The analysis of the definition failed (403 or another error): the canvas goes on without the links. */
export const NO_ANALYSIS_NOTE = 'Não foi possível ler as ligações da definição: os blocos aparecem sem elas, e as entradas só no bloco que falhou e nos grupos.';

/** The inputs of a block that are not known without the analysis. */
export const NO_INPUTS_KNOWN = 'Sem as ligações da definição, as entradas deste bloco não aparecem.';

export const NO_BLOCK_TITLE = 'Nenhum bloco selecionado';
export const NO_BLOCK_TEXT = 'Escolha um bloco no canvas para ver as entradas e as saídas dele neste registro.';

export const FIRST_OF_GROUP_REASON = 'Este é o primeiro registro do grupo.';
export const LAST_OF_GROUP_REASON = 'Este é o último registro do grupo.';
export const GROUP_FAILED_REASON = 'Não foi possível carregar os registros do grupo.';
export const UNKNOWN_POSITION_REASON = 'Este registro não foi achado na lista do grupo.';
export const UNKNOWN_POSITION_TEXT = 'posição desconhecida';
export const KEYS_HELP = 'As setas ← e → também passam para o registro anterior e o próximo.';

/** The version the execution ran: "v2", or the draft revision of a simulation of the draft. */
export function versionText(version: number | null, draftRevision: number): string {
  return version === null ? `rascunho · revisão ${draftRevision.toLocaleString('pt-BR')}` : `v${version}`;
}

/** "3 de 12": where the record is in its error group. */
export function positionText(position: number, total: number): string {
  return `${position.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`;
}

/** "Registro 3 de 12 do erro numeric_overflow em calc_bonus", for the screen reader. */
export function positionLabel(position: number, total: number, code: string, where: string): string {
  return `Registro ${positionText(position, total)} do erro ${code} em ${where}`;
}

const UNKNOWN_MESSAGE = 'Não foi possível concluir agora. Tente de novo em instantes.';

/** The error of the execution, of the record or of the definition, by `code` (ADR 0008). */
export function debugErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_MESSAGE;
  switch (error.code) {
    case 'record_not_found':
      return 'Esta execução não tem o trace deste registro. Volte para a execução e escolha outro registro.';
    case 'not_found':
      return 'Esta execução não existe mais. Volte para a lista de execuções.';
    case 'no_permission':
      return 'Você não tem permissão para ver o trace neste tenant. Peça acesso a um Admin.';
    default:
      return error.message;
  }
}

/** The "Depurar o primeiro" of a group with no record to debug (the key errors are never calculated). */
export const NO_RECORD_TO_DEBUG = 'Nenhum registro deste grupo tem trace para depurar.';

/**
 * Why "Depurar o primeiro" could not open a record, by `code` (ADR 0008): a refusal for lack of permission does not ask to
 * try again, since trying again changes nothing.
 */
export function firstRecordErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'no_permission') {
    return 'Você não tem permissão para ver os registros desta execução neste tenant. Peça acesso a um Admin.';
  }
  return 'Não foi possível abrir o primeiro registro deste grupo. Tente de novo em instantes.';
}

/** **Expandir** and **Recolher** of a component or a group inside the panel (estilos §13). */
export const EXPAND_LABEL = 'Expandir';
export const COLLAPSE_LABEL = 'Recolher';

/** The label of the list of blocks inside a component: "Blocos de Pontuação". */
export function componentBlocksLabel(name: string): string {
  return `Blocos de ${name}`;
}
