// A new Fonte block in the mode chosen in the "Incluir bloco Fonte" dialog (E8-18, D49): the Linear needs only the
// dataset; the Filtro and the Múltiplo need the first link (the contract refuses them without one), and the Múltiplo also
// the ordering. A link pairs a workflow variable with a dataset variable of the same type.
import type { SourceColumn } from '../../dependencies/origin';
import type { DraftSymbol, WorkflowDefinition } from '../../draft';
import {
  linkCandidates,
  sourceNameCounts,
  sourceProducedNames,
  toFilterMode,
  toMultipleMode,
  type CatalogVariable,
  type SortDirection,
  type SourceLink,
  type SourceMode,
  type SourceNode,
  type SourceOrder,
} from './sourceNode';

/** What the dialog decided besides the dataset. */
export type NewSourceSetup =
  | { mode: 'linear' }
  | { mode: 'filter'; link: SourceLink }
  | { mode: 'multiple'; link: SourceLink; order: SourceOrder };

/** The choices on screen, while they are being made (`''` is "not chosen"). */
export interface NewSourceChoices {
  mode: SourceMode;
  /** The workflow variable of the link (its name). */
  variable: string;
  /** The dataset variable of the link (its id). */
  column: string;
  /** The dataset variable of the ordering (its id). */
  orderBy: string;
  direction: SortDirection;
}

export const EMPTY_CHOICES: Omit<NewSourceChoices, 'mode'> = { variable: '', column: '', orderBy: '', direction: 'asc' };

export const NO_PAIR_MESSAGE = 'Nenhuma variável do registro combina com as colunas deste dataset.';
export const NO_PAIR_RESULT_MESSAGE = 'Nenhuma variável do registro combina com as colunas deste resultado.';
export const CHOOSE_LINK_MESSAGE = 'Escolha a ligação: a variável do workflow e a variável do dataset.';
export const CHOOSE_ORDER_MESSAGE = 'Escolha a ordenação dos itens da lista.';

/** A workflow variable that can link the new block, with the dataset variables of its type. */
export interface LinkPair {
  symbol: DraftSymbol;
  columns: SourceColumn[];
}

/**
 * The workflow variables a block can link by, each with the columns of the same type: read, linear and visible where the
 * block is (a new one goes in the root group), and only the ones with at least one such column.
 */
export function linkPairs(
  symbols: readonly DraftSymbol[],
  variables: readonly SourceColumn[],
  nodeId = '',
  groups: readonly string[] = [],
): LinkPair[] {
  return linkCandidates(symbols, nodeId, groups)
    .map((symbol) => ({ symbol, columns: variables.filter((variable) => variable.type === symbol.type) }))
    .filter((pair) => pair.columns.length > 0);
}

/** The setup the choices make, or why the block cannot be included yet. */
export function newSourceSetup(
  choices: NewSourceChoices,
  pairs: readonly LinkPair[],
  variables: readonly SourceColumn[],
  noPair: string = NO_PAIR_MESSAGE,
): NewSourceSetup | string {
  if (choices.mode === 'linear') return { mode: 'linear' };
  if (pairs.length === 0) return noPair;
  const pair = pairs.find((candidate) => candidate.symbol.name === choices.variable);
  if (!pair || !pair.columns.some((column) => column.id === choices.column)) return CHOOSE_LINK_MESSAGE;
  const link: SourceLink = { variable: pair.symbol.name, column_variable_id: choices.column };
  if (choices.mode === 'filter') return { mode: 'filter', link };
  if (!variables.some((variable) => variable.id === choices.orderBy)) return CHOOSE_ORDER_MESSAGE;
  return { mode: 'multiple', link, order: { variable_id: choices.orderBy, direction: choices.direction } };
}

/**
 * The new block (a Linear, as the canvas makes it) in the mode of the setup: the Filtro with its link; the Múltiplo with
 * its link and ordering, the list named by the block id (free among the names of the workflow and of the block's own
 * fields) and the defaults of the contract ("Lista vazia", 10.000 and "Excluir"). `null` when it cannot be.
 */
export function withNewSourceSetup(
  block: SourceNode,
  setup: NewSourceSetup,
  variables: readonly Pick<CatalogVariable, 'id' | 'name'>[],
  definition: WorkflowDefinition,
): SourceNode | null {
  if (setup.mode === 'linear') return block;
  if (setup.mode === 'filter') return toFilterMode({ ...block, links: [setup.link] });
  const taken = sourceNameCounts(definition);
  for (const name of sourceProducedNames(block)) taken.set(name, (taken.get(name) ?? 0) + 1);
  let listName = block.id;
  for (let number = 2; taken.has(listName); number++) listName = `${block.id}_${number}`;
  const multiple = toMultipleMode({ ...block, links: [setup.link] }, variables, listName);
  return multiple && { ...multiple, order_by: [setup.order] };
}
