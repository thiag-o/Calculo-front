// The texts of the Estado block and of its dialogs (E9-22; estilos §10 and §13). The ones the E9-22 fixes are written as
// it says; the others follow the forms of the other blocks ("Incluir saída" as "Incluir entrada").
import type { Schemas } from '../../api';
import type { StateKeyType } from './queries';

type DataType = Schemas['DataType'];

export const STATE_TITLE = 'Estado';
export const NEW_BLOCK_TITLE = 'Novo bloco de Estado';
export const NEW_BLOCK_CONFIRM = 'Criar bloco';
export const CHOOSE_STATE_REASON = 'Escolha o estado do bloco.';
export const NEW_STATE_OPTION = 'Novo estado…';
export const NEW_STATE_TITLE = 'Novo estado';
export const EDIT_STATE_TITLE = 'Editar estado';
export const EDIT_STATE = 'Editar estado';
export const OPEN_STATE = 'Abrir estado';
export const SAVE = 'Salvar';
export const SAVING_REASON = 'Aguarde: o estado está sendo salvo.';

export const INITIAL_VALUE_HELP = 'O valor inicial só vale enquanto o estado (ou a chave) ainda não tem valor.';
export const FIXED_SHAPE_NOTE = 'Para mudar o tipo ou a chave, crie outro estado.';
export const UPDATE_HELP = 'Use estado para o valor antes deste registro.';
export const OUTPUTS_HELP = 'Use estado_antes e estado_depois.';

export const STATES_LOADING = 'Carregando os estados do workflow';
export const STATES_ERROR = 'Não foi possível carregar os estados do workflow.';
export const UNKNOWN_STATE_OPTION = 'Estado fora do workflow';
export const UNKNOWN_STATE_NOTE = 'O estado deste bloco não está entre os estados do workflow.';

/** The type names of the state (E9-22). */
export const VALUE_TYPE_LABELS: Readonly<Record<DataType, string>> = {
  text: 'Texto',
  integer: 'Inteiro',
  decimal: 'Decimal',
  date: 'Data',
  datetime: 'Data e hora',
  boolean: 'Verdadeiro ou falso',
};

export const VALUE_TYPES: readonly DataType[] = ['text', 'integer', 'decimal', 'date', 'datetime', 'boolean'];
/** The types of a key part: only the ones with an exact canonical form (E9-22). */
export const KEY_TYPES: readonly StateKeyType[] = ['text', 'integer', 'date'];
/** The most parts of a key (Contratos, `State.key`). */
export const KEY_PARTS_MAX = 3;
/** The most outputs of the block (Contratos, `StateNode.outputs`). */
export const OUTPUTS_MAX = 20;
/** The longest name of a state (Contratos, `NewState.name`). */
export const STATE_NAME_MAX = 100;

export const SHAPE_LABELS = { global: 'Global', keyed: 'Por chave' } as const;
export const INITIAL_KIND_LABELS = { fixed: 'Valor fixo', dataset: 'De um dataset' } as const;

/** "Decimal, 2 casas", "Decimal, 1 casa", "Inteiro". */
export function typeText(type: DataType, scale: number | null | undefined): string {
  const label = VALUE_TYPE_LABELS[type];
  if (type !== 'decimal' || scale === null || scale === undefined) return label;
  return `${label}, ${scale.toLocaleString('pt-BR')} ${scale === 1 ? 'casa' : 'casas'}`;
}

/** "Global" or "Por chave: cliente_id" (the parts in order, E9-22). */
export function keyShapeText(key: readonly { name: string }[]): string {
  return key.length === 0 ? SHAPE_LABELS.global : `${SHAPE_LABELS.keyed}: ${key.map((part) => part.name).join(', ')}`;
}

/** "Orçamento da campanha · Global": a state in the list of the dialog and of the properties. */
export function stateOptionLabel(state: { name: string; key: readonly { name: string }[] }): string {
  return `${state.name} · ${keyShapeText(state.key)}`;
}

export const STATE_NAME_REQUIRED = 'Informe o nome do estado.';
export const PART_NAME_DUPLICATE = 'Já existe uma parte com este nome. Escolha outro.';
export const FIXED_VALUE_REQUIRED = 'Informe o valor inicial.';
export const DATASET_REQUIRED = 'Escolha o dataset do valor inicial.';
export const VALUE_VARIABLE_REQUIRED = 'Escolha a variável do valor.';
export const FILTER_VALUE_REQUIRED = 'Preencha o valor de cada filtro.';
export const DATETIME_FORMAT = 'Digite a data e a hora como 27/11/2026 14:05.';
export const DATE_REQUIRED = 'Digite a data completa.';
export const INITIAL_PARAMETER_REFUSAL = 'O valor inicial não aceita parâmetros. Use um valor fixo.';

export function keyVariableRequired(part: string): string {
  return `Escolha a variável de ${part}.`;
}

export const OUTPUTS_FULL = `O bloco aceita até ${OUTPUTS_MAX} saídas.`;
export const LAST_OUTPUT = 'O bloco precisa de pelo menos uma saída.';
export const KEY_PARTS_FULL = `A chave aceita até ${KEY_PARTS_MAX} partes.`;
export const LAST_PART = 'A chave precisa de pelo menos uma parte. Para um valor só, escolha Global.';
