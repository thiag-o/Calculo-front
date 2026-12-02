// The "Campanha de referência — orçamento" and the "Campanha de referência — teto por cliente" of the epic 9 flows (backend
// plan, Contratos, "Campanha de referência — orçamento e teto por cliente", E9-17): the reference campaign of epic 6 with one
// Estado block at the end of the root, the dataset `campanha.campanhas` the budget starts from, and the states the tests
// create on their copies (`POST /v1/workflows/{id}/states`). The same names serve both modes; the ids of the catalog are the
// simulation's (the real backend gives its own, read through the API). Test support only.
import type { CatalogColumn, CatalogDataset, CellValue } from '../../epic-5/support/campaign';
import { CAMPAIGN_DEFINITION_6 } from '../../epic-6/support/campaign';
import { HISTORY_CATALOG, historyVariablesOf } from '../../epic-8/support/campaign';
import { EXAMPLES, type Schemas } from '../../support/contract';

export { CAMPAIGN_WORKFLOW, DATA_MONTH } from '../../epic-7/support/campaign';

type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
export type StateNode = Extract<WorkflowNode, { type: 'state' }>;
export type NewState = Schemas['NewState'];

/** The two workflows `prepare-local` creates in this epic. */
export const BUDGET_WORKFLOW = 'Campanha de referência — orçamento';
export const CAP_WORKFLOW = 'Campanha de referência — teto por cliente';

/** The states of the two workflows and the names of their blocks. */
export const BUDGET_STATE = 'Orçamento da campanha';
export const CAP_STATE = 'Teto por cliente';
export const BUDGET_BLOCK = 'Orçamento';
export const CAP_BLOCK = 'Teto por cliente';

/** The rule of both blocks: the state goes down by the points of the record, never below zero. */
export const RULE = 'estado - MÍN(pontos, estado)';

/** The outputs of each block: what the record got and what is left. */
export const BUDGET_OUTPUTS = ['pontos_concedidos', 'orcamento_restante'] as const;
export const CAP_OUTPUTS = ['pontos_cliente', 'teto_restante'] as const;

/** The ids of the two states of the simulation: the ones the contract's examples give. */
export const BUDGET_STATE_ID = EXAMPLES.StateBudget.id;
export const CAP_STATE_ID = EXAMPLES.StateCap.id;

// --- The dataset `campanha.campanhas` ------------------------------------------------------------------------------------

const column = (name: string, type: Schemas['DataType'], scale: number | null, sourceType: string): CatalogColumn => ({ name, type, scale, sourceType });

const CAMPAIGNS_COLUMNS: readonly CatalogColumn[] = [
  column('id', 'integer', null, 'integer'),
  column('nome', 'text', null, 'text'),
  column('orcamento_total', 'decimal', 2, 'numeric(12,2)'),
];

/** The two rows of Contratos: the campaign of February, and one without a budget (null). */
const CAMPAIGNS_ROWS: readonly (readonly CellValue[])[] = [
  ['1', 'Campanha de fevereiro', '1000.00'],
  ['2', 'Campanha sem orçamento', null],
];

/** `campanha.campanhas`, in the Postgres of the campaign. */
export const CAMPAIGNS: CatalogDataset = {
  id: 'c5a00000-0000-4000-8000-000000000011',
  name: 'campanha.campanhas',
  type: 'table',
  connection: 'Postgres da campanha',
  schema: 'campanha',
  object: 'campanhas',
  sheet: null,
  columns: CAMPAIGNS_COLUMNS,
  rows: CAMPAIGNS_ROWS.map((tuple) => Object.fromEntries(CAMPAIGNS_COLUMNS.map((each, index) => [each.name, tuple[index] ?? null]))),
};

/** The catalog variables of `campanha.campanhas`, one per column. */
export const CAMPAIGNS_VARIABLES: readonly Schemas['Variable'][] = CAMPAIGNS_COLUMNS.map((each, position) => ({
  id: `c5b00000-0000-4000-8000-000000011${String(position + 1).padStart(3, '0')}`,
  dataset_id: CAMPAIGNS.id,
  column: each.name,
  name: each.name,
  type: each.type,
  scale: each.scale,
}));

export function campaignsVariableId(name: string): string {
  const found = CAMPAIGNS_VARIABLES.find((each) => each.name === name);
  if (!found) throw new Error(`Variável ${name} não existe em ${CAMPAIGNS.name}.`);
  return found.id;
}

/** The catalog of the simulation: the epic 8 one and `campanha.campanhas`. */
export const EPIC9_CATALOG: readonly CatalogDataset[] = [...HISTORY_CATALOG, CAMPAIGNS];

export function epic9VariablesOf(dataset: CatalogDataset): Schemas['Variable'][] {
  return dataset.id === CAMPAIGNS.id ? [...CAMPAIGNS_VARIABLES] : historyVariablesOf(dataset);
}

// --- The states ----------------------------------------------------------------------------------------------------------

/** The variables of the initial value of the budget, by name (the simulation's ids, or the ones the real catalog gives). */
export interface CampaignsVariables {
  datasetId: string;
  id: string;
  total: string;
}

export const SIMULATED_CAMPAIGNS: CampaignsVariables = { datasetId: CAMPAIGNS.id, id: campaignsVariableId('id'), total: campaignsVariableId('orcamento_total') };

/** A global budget state like "Orçamento da campanha": `decimal(2)`, from `orcamento_total` where `id = 1`. */
export function budgetState(name: string, campaigns: CampaignsVariables): NewState {
  return {
    name,
    description: 'Pontos que a campanha ainda pode conceder.',
    value_type: 'decimal',
    scale: 2,
    key: [],
    initial_value: { kind: 'dataset', dataset_id: campaigns.datasetId, variable_id: campaigns.total, key_variable_ids: [], filters: [{ variable_id: campaigns.id, operator: '=', values: ['1'] }] },
  };
}

/** A global budget state with a fixed initial value (the parallel flow starts at 2.500,00). */
export function fixedBudgetState(name: string, value: string): NewState {
  return { name, description: null, value_type: 'decimal', scale: 2, key: [], initial_value: { kind: 'fixed', value } };
}

/** A cap per client like "Teto por cliente": `decimal(2)` by `cliente_id` (integer), fixed at 200.00. */
export function capState(name: string): NewState {
  return {
    name,
    description: 'Pontos que cada cliente ainda pode ganhar na campanha.',
    value_type: 'decimal',
    scale: 2,
    key: [{ name: 'cliente_id', type: 'integer', scale: null }],
    initial_value: { kind: 'fixed', value: '200.00' },
  };
}

// --- The workflows -------------------------------------------------------------------------------------------------------

const decimalOutput = (name: string, expression: string) => ({ name, type: 'decimal' as const, scale: 2, expression });

/** The block "Orçamento" over the state `stateId`. */
export function budgetNode(stateId: string): StateNode {
  return {
    id: 'orcamento',
    type: 'state',
    name: BUDGET_BLOCK,
    description: null,
    position: { x: 1680, y: 0 },
    state_id: stateId,
    key: [],
    update: RULE,
    outputs: [decimalOutput('pontos_concedidos', 'estado_antes - estado_depois'), decimalOutput('orcamento_restante', 'estado_depois')],
    rounding_mode: null,
  };
}

/** The block "Teto por cliente" over the state `stateId`, by `cliente_id`. */
export function capNode(stateId: string): StateNode {
  return {
    id: 'teto_cliente',
    type: 'state',
    name: CAP_BLOCK,
    description: null,
    position: { x: 1680, y: 0 },
    state_id: stateId,
    key: [{ part: 'cliente_id', variable: 'cliente_id' }],
    update: RULE,
    outputs: [decimalOutput('pontos_cliente', 'estado_antes - estado_depois'), decimalOutput('teto_restante', 'estado_depois')],
    rounding_mode: null,
  };
}

/** The campaign of epic 6 with the block at the end of the root and its outputs in the output of the workflow. */
function withBlock(definition: Definition, node: StateNode): Definition {
  const copy = structuredClone(definition);
  return {
    ...copy,
    root: {
      ...copy.root,
      nodes: [...copy.root.nodes.filter((each) => each.type !== 'state'), node],
      output: {
        fields: [
          ...copy.root.output.fields.filter((field) => !node.outputs.some((output) => output.name === field.variable)),
          ...node.outputs.map((output) => ({ name: output.name, variable: output.name })),
        ],
      },
    },
  };
}

export function budgetDefinition(stateId: string = BUDGET_STATE_ID): Definition {
  return withBlock(CAMPAIGN_DEFINITION_6, budgetNode(stateId));
}

export function capDefinition(stateId: string = CAP_STATE_ID): Definition {
  return withBlock(CAMPAIGN_DEFINITION_6, capNode(stateId));
}

/** The definition with the block of Estado pointing to `stateId` (the copies of a test, each with its new state). */
export function pointingTo(stateId: string) {
  return (definition: Definition): Definition => ({
    ...definition,
    root: { ...definition.root, nodes: definition.root.nodes.map((node) => (node.type === 'state' ? { ...node, state_id: stateId } : node)) },
  });
}

/** The error limit of the workflow (the abort flow: 0%, so the 2 errors of the campaign stop it). */
export const withErrorLimit = (percent: string) => (definition: Definition): Definition => ({
  ...definition,
  settings: { ...definition.settings, error_limit_percent: percent },
});
