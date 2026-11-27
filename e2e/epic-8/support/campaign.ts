// The "Campanha de referência — histórico" of the epic 8 flows (backend plan, Contratos, "Campanha de referência — histórico",
// E8-13): the reference campaign of epic 6 plus the table of earlier scores (`campanha.pontuacoes`, 12 rows) as a Fonte
// Múltiplo block inside the group "Pontuação", with the rules that read it ("Recorrência", "Pontos já ganhos", "Compras no
// histórico" and "Pontos com bônus"). The catalog of the simulation is the epic 7 one plus this dataset. Test support only.
import type { Schemas } from '../../support/contract';
import type { CatalogColumn, CatalogDataset, CellValue } from '../../epic-5/support/campaign';
import { BLOCKS as CAMPAIGN_BLOCKS } from '../../epic-5/support/campaign';
import { CAMPAIGN_DEFINITION_6 } from '../../epic-6/support/campaign';
import { epic7VariablesOf } from '../../epic-7/support/campaign';
import { EPIC7_CATALOG } from '../../epic-7/support/engine';

type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
type GroupNode = Extract<WorkflowNode, { type: 'group' }>;
type MultipleNode = Schemas['MultipleSourceNode'];

export { CAMPAIGN_WORKFLOW, DATA_MONTH } from '../../epic-7/support/campaign';

/** The workflow `prepare-local` creates for epic 8 (B206). */
export const HISTORY_WORKFLOW = 'Campanha de referência — histórico';

/** The names of the blocks of the history (the ones of the campaign are in epic-5/support/campaign.ts). */
export const HISTORY_BLOCKS = {
  ...CAMPAIGN_BLOCKS,
  scores: 'Pontuações anteriores',
  recurrence: 'Recorrência',
  earnedPoints: 'Pontos já ganhos',
  purchases: 'Compras no histórico',
  finalPoints: 'Pontos com bônus',
} as const;

/** The formulas of the history rules, with the `onde` (D-E8-1). */
export const RECURRENCE_CONDITION = 'EXISTE(pontuacoes[] onde campanha_id = 1)';
export const EARNED_POINTS_FORMULA = 'SOMA(valor_compra[] * taxa[] onde campanha_id = 1)';
export const PURCHASES_FORMULA = 'CONTAR(pontuacoes[])';
export const FINAL_POINTS_FORMULA = 'MÍN(pontos + bonus, teto_pontos_item)';

/** The outputs the history adds, after `pontos` and `elegivel`, in this order. */
export const HISTORY_OUTPUTS = ['ja_pontuou', 'pontos_historico', 'compras_historico', 'pontos_finais'] as const;

// --- The dataset `campanha.pontuacoes` -------------------------------------------------------------------------------

const column = (name: string, type: Schemas['DataType'], scale: number | null, sourceType: string): CatalogColumn => ({ name, type, scale, sourceType });

const SCORES_COLUMNS: readonly CatalogColumn[] = [
  column('id', 'integer', null, 'integer'),
  column('cliente_id', 'integer', null, 'integer'),
  column('data', 'date', null, 'date'),
  column('campanha_id', 'integer', null, 'integer'),
  column('valor', 'decimal', 2, 'numeric(12,2)'),
  column('taxa', 'decimal', 4, 'numeric(8,4)'),
];

/** The 12 rows of Contratos (the anchor 2026-02-01 gives the window from 2026-01-02 to 2026-01-31). */
const SCORES_ROWS: readonly (readonly CellValue[])[] = [
  ['1', '1', '2026-01-10', '1', '200.00', '0.0500'],
  ['2', '1', '2026-01-25', '1', '100.00', '0.1000'],
  ['3', '2', '2026-01-02', '1', '150.00', '0.0400'],
  ['4', '3', '2026-01-01', '1', '300.00', '0.0500'],
  ['5', '3', '2026-02-01', '1', '80.00', '0.0500'],
  ['6', '4', '2026-01-20', '2', '500.00', '0.0200'],
  ['7', '5', '2026-01-15', '1', '120.00', '0.0500'],
  ['8', '5', '2026-01-16', '2', '90.00', '0.1000'],
  ['9', '7', '2026-01-31', '1', '33.33', '0.0333'],
  ['10', '7', '2026-01-30', '1', null, '0.0500'],
  ['11', '8', '2025-12-20', '1', '400.00', '0.0500'],
  ['12', '9', '2026-01-20', '1', '1000.00', '0.1000'],
];

/** `campanha.pontuacoes`, in the Postgres of the campaign. */
export const SCORES: CatalogDataset = {
  id: 'c5a00000-0000-4000-8000-000000000010',
  name: 'Pontuações',
  type: 'table',
  connection: 'Postgres da campanha',
  schema: 'campanha',
  object: 'pontuacoes',
  sheet: null,
  columns: SCORES_COLUMNS,
  rows: SCORES_ROWS.map((tuple) => Object.fromEntries(SCORES_COLUMNS.map((each, index) => [each.name, tuple[index] ?? null]))),
};

/** The catalog variables of `campanha.pontuacoes`, one per column. */
export const SCORES_VARIABLES: readonly Schemas['Variable'][] = SCORES_COLUMNS.map((each, position) => ({
  id: `c5b00000-0000-4000-8000-000000010${String(position + 1).padStart(3, '0')}`,
  dataset_id: SCORES.id,
  column: each.name,
  name: each.name,
  type: each.type,
  scale: each.scale,
}));

export function scoresVariableId(name: string): string {
  const found = SCORES_VARIABLES.find((each) => each.name === name);
  if (!found) throw new Error(`Variável ${name} não existe em ${SCORES.name}.`);
  return found.id;
}

/** The catalog of the simulation: the epic 7 one and the scores. */
export const HISTORY_CATALOG: readonly CatalogDataset[] = [...EPIC7_CATALOG, SCORES];

export function historyVariablesOf(dataset: CatalogDataset): Schemas['Variable'][] {
  return dataset.id === SCORES.id ? [...SCORES_VARIABLES] : epic7VariablesOf(dataset);
}

// --- The workflow --------------------------------------------------------------------------------------------------------

const at = (x: number, y: number) => ({ x, y });

/** "Pontuações anteriores": the scores of the client in the 30 days before the start of the period. */
export const SCORES_NODE: MultipleNode = {
  id: 'pontuacoes',
  type: 'source',
  name: HISTORY_BLOCKS.scores,
  description: null,
  position: at(544, 24),
  mode: 'multiple',
  dataset_id: SCORES.id,
  list_name: 'pontuacoes',
  links: [{ variable: 'cliente_id', column_variable_id: scoresVariableId('cliente_id') }],
  filters: [{ variable_id: scoresVariableId('data'), operator: 'last_days', values: ['30'], anchor: '@periodo.inicio' }],
  order_by: [{ variable_id: scoresVariableId('data'), direction: 'asc' }],
  no_items: 'empty_list',
  row_limit: 10_000,
  current_record: 'exclude',
  outputs: [
    { variable_id: scoresVariableId('campanha_id'), name: 'campanha_id' },
    { variable_id: scoresVariableId('valor'), name: 'valor_compra' },
    { variable_id: scoresVariableId('taxa'), name: 'taxa' },
    { variable_id: scoresVariableId('data'), name: 'data_pontuacao' },
  ],
};

const HISTORY_NODES: WorkflowNode[] = [
  SCORES_NODE,
  {
    id: 'td_recorrencia',
    type: 'decision_table',
    name: HISTORY_BLOCKS.recurrence,
    description: null,
    position: at(784, 24),
    hit_policy: 'first',
    rounding_mode: null,
    error_policy: null,
    conditions: [{ expression: RECURRENCE_CONDITION }, { expression: 'elegivel' }],
    results: [
      { name: 'ja_pontuou', type: 'boolean', default_value: null },
      { name: 'bonus', type: 'decimal', scale: 2, default_value: null },
    ],
    rules: [
      { when: ['verdadeiro', 'verdadeiro'], then: ['verdadeiro', '5.00'] },
      { when: ['verdadeiro', '-'], then: ['verdadeiro', '0.00'] },
      { when: ['-', '-'], then: ['falso', '0.00'] },
    ],
  },
  {
    id: 'calc_historico',
    type: 'calculation',
    name: HISTORY_BLOCKS.earnedPoints,
    description: null,
    position: at(784, 184),
    expression: EARNED_POINTS_FORMULA,
    output: { name: 'pontos_historico', type: 'decimal', scale: 2 },
    rounding_mode: null,
    error_policy: null,
    default_value: null,
  },
  {
    id: 'calc_compras',
    type: 'calculation',
    name: HISTORY_BLOCKS.purchases,
    description: null,
    position: at(1024, 24),
    expression: PURCHASES_FORMULA,
    output: { name: 'compras_historico', type: 'integer', scale: null },
    rounding_mode: null,
    error_policy: null,
    default_value: null,
  },
  {
    id: 'calc_pontos_finais',
    type: 'calculation',
    name: HISTORY_BLOCKS.finalPoints,
    description: null,
    position: at(1024, 184),
    expression: FINAL_POINTS_FORMULA,
    output: { name: 'pontos_finais', type: 'decimal', scale: 2 },
    rounding_mode: null,
    error_policy: null,
    default_value: null,
  },
];

/** The history workflow: the campaign of epic 6 with the history nodes at the end of "Pontuação" and the four outputs. */
export const HISTORY_DEFINITION: Definition = {
  ...CAMPAIGN_DEFINITION_6,
  root: {
    ...CAMPAIGN_DEFINITION_6.root,
    nodes: CAMPAIGN_DEFINITION_6.root.nodes.map((node) =>
      node.type === 'group' && node.id === 'grp_pontuacao'
        ? ({ ...node, nodes: [...node.nodes, ...structuredClone(HISTORY_NODES)], outputs: [...node.outputs, ...HISTORY_OUTPUTS] } satisfies GroupNode)
        : node,
    ),
    output: { fields: [...CAMPAIGN_DEFINITION_6.root.output.fields, ...HISTORY_OUTPUTS.map((name) => ({ name, variable: name }))] },
  },
};

// --- Changes of the copies (roteiro 8 and 9) -----------------------------------------------------------------------------

/** The definition with the Fonte Múltiplo "Pontuações anteriores" changed by `change` (in any group). */
export function withScores(definition: Definition, change: (node: MultipleNode) => MultipleNode): Definition {
  const walk = (nodes: readonly WorkflowNode[]): WorkflowNode[] =>
    nodes.map((node) => {
      if (node.type === 'group') return { ...node, nodes: walk(node.nodes) };
      return node.type === 'source' && node.mode === 'multiple' && node.name === HISTORY_BLOCKS.scores ? change(node) : node;
    });
  return { ...definition, root: { ...definition.root, nodes: walk(definition.root.nodes) } };
}

/** The limit of items per record (roteiro 8: 1, so the 2 items of client 1 pass it). */
export const withRowLimit = (limit: number) => (definition: Definition) => withScores(definition, (node) => ({ ...node, row_limit: limit }));

/** "Sem itens: Descartar o registro" (roteiro 8). */
export const discardingNoItems = (definition: Definition) => withScores(definition, (node) => ({ ...node, no_items: 'discard' }));

/** The trace level of the workflow (roteiro 9). */
export const withTraceLevel = (level: Schemas['TraceLevel']) => (definition: Definition): Definition => ({
  ...definition,
  settings: { ...definition.settings, trace_level: level },
});
