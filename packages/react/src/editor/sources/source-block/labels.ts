// Fixed texts of the Source block (E5-18; design §6, "Bloco Fonte"; estilos §10 and §13).
import type { SelectOption } from '../../../design-system';
import type { CurrentRecordPolicy, Dataset, MultipleRowsPolicy, NoItemsPolicy, NoMatchPolicy, SortDirection, SourceMode } from './sourceNode';

export const SOURCE_TITLE = 'Fonte';

/**
 * The modes a Fonte block can be in a workflow of that type (E12-24): a workflow função has no Filtro, which filters the
 * records of the batch. A block already in the Filtro mode (a problem, `filter_in_function`) keeps it listed, to be changed.
 */
export function sourceModes(kind: 'batch' | 'function', current?: SourceMode): readonly SourceMode[] {
  const all: readonly SourceMode[] = ['linear', 'multiple', 'filter'];
  return kind === 'function' ? all.filter((mode) => mode !== 'filter' || mode === current) : all;
}

export const MODE_LABELS: Readonly<Record<SourceMode, string>> = { linear: 'Linear', filter: 'Filtro', multiple: 'Múltiplo' };

/** The Filtro checks whether the row exists: EXISTE (`exists: true`) or NÃO EXISTE (`false`). */
export const EXISTS_LABELS = { exists: 'EXISTE', missing: 'NÃO EXISTE' } as const;

/** "Sem correspondência" (design §6): Gerar erro (default), manter vazio or descartar o registro (`ignorado`). */
export const NO_MATCH_LABELS: Readonly<Record<NoMatchPolicy, string>> = {
  error: 'Gerar erro',
  keep_null: 'Manter vazio',
  discard: 'Descartar o registro',
};

export const MULTIPLE_ROWS_LABELS: Readonly<Record<MultipleRowsPolicy, string>> = {
  error: 'Gerar erro',
  accept_first: 'Aceitar a primeira linha',
};

/** "Sem itens" of the Múltiplo (design §7): Lista vazia (default), Gerar erro or Descartar o registro (`ignorado`). */
export const NO_ITEMS_LABELS: Readonly<Record<NoItemsPolicy, string>> = {
  empty_list: 'Lista vazia',
  error: 'Gerar erro',
  discard: 'Descartar o registro',
};

export const NO_ITEMS_POLICIES: readonly NoItemsPolicy[] = ['empty_list', 'error', 'discard'];

export const NO_ITEMS_OPTIONS: readonly SelectOption[] = NO_ITEMS_POLICIES.map((value) => ({ value, label: NO_ITEMS_LABELS[value] }));

/** "Registro atual" of the Múltiplo (design §7): Excluir (default) or Incluir. */
export const CURRENT_RECORD_LABELS: Readonly<Record<CurrentRecordPolicy, string>> = { exclude: 'Excluir', include: 'Incluir' };

/** The fields and the help of the Múltiplo (E8-18). */
export const LIST_NAME_LABEL = 'Nome da lista';
export const ORDER_HELP_MULTIPLE = 'Define a ordem dos itens da lista.';
export const ROW_LIMIT_LABEL = 'Limite de itens por registro';
export const ROW_LIMIT_HELP = 'Acima disso, o registro dá erro.';
export const ROW_LIMIT_MESSAGE = 'Use um número inteiro de 1 a 10.000.';
export const CURRENT_RECORD_HELP = 'Excluir evita contar o registro corrente duas vezes.';

/** The confirmation of a mode change when other blocks read the outputs (E8-18). */
export const MODE_CHANGE_TITLE = 'Trocar o modo';
export const MODE_CHANGE_MESSAGE = 'As fórmulas que usam as saídas deste bloco vão mostrar problemas até você ajustá-las.';

export const DIRECTION_LABELS: Readonly<Record<SortDirection, string>> = { asc: 'Crescente', desc: 'Decrescente' };

export const DATASET_TYPE_LABELS: Readonly<Record<Dataset['type'], string>> = { table: 'Tabela', sql: 'SQL', excel: 'Excel' };

export const NO_MATCH_POLICIES: readonly NoMatchPolicy[] = ['error', 'keep_null', 'discard'];

export const NO_MATCH_OPTIONS: readonly SelectOption[] = NO_MATCH_POLICIES.map((value) => ({
  value,
  label: NO_MATCH_LABELS[value],
}));

export const MULTIPLE_ROWS_OPTIONS: readonly SelectOption[] = (['error', 'accept_first'] as const).map((value) => ({
  value,
  label: MULTIPLE_ROWS_LABELS[value],
}));

export const DIRECTION_OPTIONS: readonly SelectOption[] = (['asc', 'desc'] as const).map((value) => ({ value, label: DIRECTION_LABELS[value] }));

/** The confirmation of "Aceitar a primeira linha" (E5-18): the acceptance goes to the configuration audit. */
export const ACCEPT_FIRST_TITLE = 'Aceitar a primeira linha';
export const ACCEPT_FIRST_MESSAGE = 'Você assume que vale a primeira linha pela ordenação. Isso fica registrado na auditoria.';

/** A Linear without links (design §6, "Tabela de parâmetros"). */
export const PARAMETER_TABLE_TITLE = 'Tabela de parâmetros';
export const PARAMETER_TABLE_NOTE = 'O dataset precisa ter exatamente uma linha depois dos filtros';

export const NAME_TOOLTIP = 'Letras minúsculas sem acento, números e _, começando por uma letra. Ex.: valor_item';
export const NAME_RULE_MESSAGE = 'Use de 1 a 63 caracteres: letras minúsculas sem acento, números e _, começando por uma letra.';
export const DUPLICATE_VARIABLE_MESSAGE = 'Já existe uma variável com este nome. Escolha outro.';

export const FILTER_NEEDS_LINK = 'Inclua uma ligação antes de usar o modo Filtro: ele confere a linha pelas ligações.';
export const LINEAR_NEEDS_VARIABLES = 'O dataset não tem variáveis. Crie as variáveis no catálogo para usar o modo Linear.';
export const MULTIPLE_NEEDS_LINK = 'Inclua uma ligação antes de usar o modo Múltiplo: ele traz os itens de cada registro pelas ligações.';
export const MULTIPLE_NEEDS_VARIABLES = 'O dataset não tem variáveis. Crie as variáveis no catálogo para usar o modo Múltiplo.';
export const ONE_LINK_IN_FILTER = 'O modo Filtro precisa de pelo menos uma ligação';
export const ONE_LINK_IN_MULTIPLE = 'O modo Múltiplo precisa de pelo menos uma ligação';
export const ONE_ORDER = 'A fonte linear precisa de pelo menos um critério de ordenação';
export const ONE_ORDER_MULTIPLE = 'A fonte múltipla precisa de pelo menos um critério de ordenação';
export const ONE_OUTPUT = 'A fonte linear precisa de pelo menos uma variável de saída';
export const ONE_OUTPUT_MULTIPLE = 'A fonte múltipla precisa de pelo menos um campo na lista';
export const OUTSIDE_DATASET = 'Variável fora do dataset';

/** "1 filtro", "2 filtros". */
export function counted(count: number, one: string, many: string): string {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

/** "a, b e c". */
export function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

/** Changing the origin (dataset ↔ result of a workflow, or another dependency; E13-44). */
export const ORIGIN_CHANGE_TITLE = 'Trocar origem';
export const ORIGIN_CHANGE_MESSAGE = 'As ligações, os filtros, a ordem e as saídas desta fonte serão apagados.';

/** The help texts that name a row: of the dataset or of the result (E13-44). */
export function rowTexts(fromResult: boolean) {
  const row = fromResult ? 'linha do resultado' : 'linha do dataset';
  return {
    noRow: `O que fazer quando nenhuma ${row} casa com o registro`,
    manyRows: `O que fazer quando mais de uma ${row} casa com o registro`,
    noFilters: `Nenhum filtro: todas as linhas do ${fromResult ? 'resultado' : 'dataset'} entram.`,
  };
}
