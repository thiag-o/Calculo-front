// The "Campanha de referência — orçamento" and the "Campanha de referência — teto por cliente" of the epic 9 flows
// (backend/docs/campanha-de-referencia.md, "Épico 9"): the reference campaign plus an Estado block at the end of the root. The
// contract's examples are the source (DraftUpdateBudgetCampaign, DraftUpdateCapCampaign, StateBudget, StateCap, PreviewBudgetCampaign,
// UnitRunBudgetCampaign, ExecutionBudgetCampaign and the examples of the statement, the adjustment and the cascade): this file
// gives the simulated API (states-simulation.ts) the catalog those examples point to, the three workflows, the analysis of
// any definition the editor saves (with the Estado block) and the preview and "Calcular" of a definition with Estado blocks.
// Test support only: the front never evaluates.
import {
  EvaluationFailure,
  evaluate,
  formatDecimal,
  parseDecimal,
  parseFormula,
  readNames,
  roundTo,
  type RuntimeValue,
  type Scope,
} from '../epic-4/support/formula';
import { EXAMPLES, type Schemas } from './contract';
import { analyze, BASE_WORKFLOW, baseDefinition, HISTORY_CATALOG, variablesOf, type CatalogDataset } from './history-campaign';

export { BASE_WORKFLOW, baseDefinition };

type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
type StateNode = Extract<WorkflowNode, { type: 'state' }>;
type Symbol = Schemas['Symbol'];
type Problem = Schemas['WorkflowProblem'];

/** The names of the two workflows of the epic (and the one it starts from, `BASE_WORKFLOW`). */
export const BUDGET_WORKFLOW = 'Campanha de referência — orçamento';
export const CAP_WORKFLOW = 'Campanha de referência — teto por cliente';

/** The ids of the two states of the contract's examples. */
export const BUDGET_STATE_ID = EXAMPLES.StateBudget.id;
export const CAP_STATE_ID = EXAMPLES.StateCap.id;

// --- Catalog ---------------------------------------------------------------------------------------------------------

type Column = CatalogDataset['columns'][number];

const column = (code: number, name: string, type: Column['type'], scale: number | null, sourceType: string): Column => ({
  id: `5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c${String(code)}`,
  name,
  type,
  scale,
  sourceType,
});

/** `campanha.campanhas`: where the initial value of the budget comes from (ids of the contract's `StateBudget` example). */
export const CAMPAIGNS: CatalogDataset = {
  id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e09',
  name: 'Campanha: campanhas',
  type: 'table',
  connection: 'postgres',
  schema: 'campanha',
  object: 'campanhas',
  sheet: null,
  columns: [column(91, 'id', 'integer', null, 'integer'), column(92, 'nome', 'text', null, 'text'), column(93, 'orcamento_total', 'decimal', 2, 'numeric(12,2)')],
};

export const STATES_CATALOG: readonly CatalogDataset[] = [...HISTORY_CATALOG, CAMPAIGNS];

export function statesVariablesOf(dataset: CatalogDataset): Schemas['Variable'][] {
  return variablesOf(dataset);
}

// --- The workflows ---------------------------------------------------------------------------------------------------

/** The definition of an example as the generated type (the example is a literal; `contract-examples.spec.ts` keeps it equal to the contract). */
const asDefinition = (example: unknown) => (example as { definition: Definition }).definition;

export function budgetDefinition(): Definition {
  return structuredClone(asDefinition(EXAMPLES.DraftUpdateBudgetCampaign));
}

export function capDefinition(): Definition {
  return structuredClone(asDefinition(EXAMPLES.DraftUpdateCapCampaign));
}

// --- The states ------------------------------------------------------------------------------------------------------

/** A state as the workflow route (`StateDefinition`) and the state routes (`State`) give it. */
export type StateBody = Schemas['State'];
export type StateDefinition = Schemas['StateDefinition'];

export const stateBudget = (): StateBody => structuredClone(EXAMPLES.StateBudget) as unknown as StateBody;
export const stateCap = (): StateBody => structuredClone(EXAMPLES.StateCap) as unknown as StateBody;

/** What a new state (`NewState`) starts the block at: the fixed value, or the value of the dataset's contract example. */
export function initialValueOf(state: Pick<StateBody, 'initial_value' | 'value_type' | 'scale'>): string | null {
  const initial = state.initial_value;
  if (initial.kind === 'fixed') return String(initial.value);
  // The dataset of the example: the campaign's total budget.
  return initial.variable_id === CAMPAIGNS.columns[2]?.id ? '1000.00' : null;
}

// --- Analysis --------------------------------------------------------------------------------------------------------

/** The Estado blocks of the root (the block lives only there, E9-3). */
export function stateNodes(definition: Definition): StateNode[] {
  return definition.root.nodes.filter((node): node is StateNode => node.type === 'state');
}

const stateName = (states: readonly StateDefinition[], id: string) => states.find((state) => state.id === id);

const problem = (code: Problem['code'], message: string, path: string, nodeId: string, start: number | null = null, end: number | null = null): Problem => ({
  code,
  message,
  path,
  node_id: nodeId,
  start,
  end,
  suggestion: null,
});

/** The names a formula reads (no strings, no functions). */
function namesRead(source: string): string[] {
  try {
    const found = new Set<string>();
    readNames(parseFormula(source), found);
    return [...found];
  } catch {
    return [];
  }
}

const STATE_VALUES = new Set(['estado', 'estado_antes', 'estado_depois']);

/** The definition without the Estado blocks and without the output fields that read what they produce: what the base analysis understands. */
function withoutStates(definition: Definition): Definition {
  const blocks = stateNodes(definition);
  const produced = new Set(blocks.flatMap((block) => block.outputs.map((output) => output.name)));
  const copy = structuredClone(definition);
  copy.root.nodes = copy.root.nodes.filter((node) => node.type !== 'state');
  copy.root.output = { fields: copy.root.output.fields.filter((field) => !produced.has(field.variable)) };
  return copy;
}

/**
 * `POST …/draft/analysis` of a definition with Estado blocks: the base analysis (the blocks of the epics before) and, for each
 * block, the symbols the contract gives it (`estado` in the rule, `estado_antes` and `estado_depois` in the outputs, one `state`
 * symbol per output), what it reads and the problems of the state (unknown, of another workflow, outside the root).
 */
export function analyzeWithStates(definition: Definition, states: readonly StateDefinition[]): Schemas['Analysis'] {
  const base = analyze(withoutStates(definition));
  const symbols: Symbol[] = [...base.symbols];
  const problems: Problem[] = [...base.problems];
  const dependencies = [...base.dependencies];
  const order = [...base.order];
  const known = new Set(symbols.map((symbol) => symbol.name));
  definition.root.nodes.forEach((node, index) => {
    if (node.type !== 'state') return;
    const at = `root.nodes[${index}]`;
    const state = stateName(states, node.state_id);
    if (!state) {
      problems.push(problem('unknown_state', 'O estado deste bloco não existe neste workflow.', `${at}.state_id`, node.id));
    }
    const type = state?.value_type ?? 'decimal';
    const scale = state?.scale ?? 2;
    const value = (name: string, scope: 'update' | 'outputs'): Symbol => ({
      name,
      type,
      scale,
      cardinality: 'linear',
      list: null,
      origin: 'state_value',
      node_id: node.id,
      group_id: null,
      scope,
    });
    symbols.push(value('estado', 'update'), value('estado_antes', 'outputs'), value('estado_depois', 'outputs'));
    for (const output of node.outputs) {
      symbols.push({
        name: output.name,
        type: output.type,
        scale: output.scale ?? null,
        cardinality: 'linear',
        list: null,
        origin: 'state',
        node_id: node.id,
        group_id: null,
        scope: null,
      });
    }
    const reads = new Set<string>(node.key.map((link) => link.variable));
    for (const formula of [node.update, ...node.outputs.map((output) => output.expression)]) {
      for (const name of namesRead(formula)) if (!STATE_VALUES.has(name)) reads.add(name);
    }
    for (const output of node.outputs) reads.delete(output.name);
    dependencies.push({ node_id: node.id, reads: [...reads].filter((name) => known.has(name)).sort() });
    order.push(node.id);
  });
  return { problems, symbols, dependencies, order, groups: base.groups, components: [], workflow_dependencies: [] };
}

// --- The preview and "Calcular" --------------------------------------------------------------------------------------

const decimalOf = (text: string) => {
  const found = parseDecimal(text);
  if (found === null) throw new Error(`Decimal inválido na simulação: ${text}`);
  return found;
};

/** The simulation's answer for a record the examples do not carry. */
export const EXAMPLE_RECORD_KEY = { nota_id: '1', item_seq: '1' } as const;

/** The block of the state as the preview shows it: the global one runs the 48 records, the keyed one counts its keys. */
function previewBlock(node: StateNode, state: StateDefinition | undefined): Schemas['PreviewStateBlock'] {
  const keyed = (state?.key.length ?? 0) > 0;
  const start = state ? initialValueOf(state) : null;
  return {
    node_id: node.id,
    state_id: node.state_id,
    state_name: state?.name ?? node.name,
    keyed,
    start: keyed ? null : start,
    end: keyed ? null : '0.00',
    initial_used: true,
    keys: keyed ? 8 : null,
    records_applied: 48,
  };
}

/** The preview of the reference campaign (the contract's example) with the state block of each Estado node of the saved definition. */
export function previewWithStates(definition: Definition, states: readonly StateDefinition[]): Schemas['Preview'] {
  const example = structuredClone(EXAMPLES.PreviewBudgetCampaign) as unknown as Schemas['Preview'];
  return {
    ...example,
    state_blocks: stateNodes(definition).map((node) => previewBlock(node, stateName(states, node.state_id))),
  };
}

/** Evaluates a formula of the Estado block over named values; `null` when it cannot (the node reports the failure). */
function calculate(source: string, values: ReadonlyMap<string, RuntimeValue>): RuntimeValue {
  return evaluate(parseFormula(source), { linear: values, lists: new Map(), fieldList: new Map() } satisfies Scope);
}

/**
 * "Calcular" of a record with Estado blocks: the contract's example trace of the reference campaign and, for each block, the
 * state node that the rule and the outputs written in the saved definition give (the rule over the points of the record, the
 * outputs over the value before and after). The state starts at its initial value, as in a run that has no value yet.
 */
export function unitRunWithStates(definition: Definition, states: readonly StateDefinition[], key: Readonly<Record<string, unknown>>): Schemas['UnitRunTrace'] | null {
  const same = Object.entries(EXAMPLE_RECORD_KEY).every(([name, value]) => String(key[name]) === value) && Object.keys(key).length === 2;
  if (!same) return null;
  const example = structuredClone(EXAMPLES.UnitRunBudgetCampaign) as unknown as Schemas['UnitRunTrace'];
  const stateNodesOfExample = example.nodes.filter((node) => node.type === 'state');
  const nodes: Schemas['UnitRunTrace']['nodes'] = example.nodes.filter((node) => node.type !== 'state');
  const outputs: Record<string, Schemas['Value']> = { ...example.outputs };
  for (const name of stateNodesOfExample.flatMap((node) => Object.keys(node.values))) delete outputs[name];
  const record = new Map<string, RuntimeValue>(Object.entries(example.outputs).map(([name, value]) => [name, typeof value === 'string' && parseDecimal(value) ? decimalOf(value) : (value as RuntimeValue)]));

  for (const node of stateNodes(definition)) {
    const state = stateName(states, node.state_id);
    const scale = state?.scale ?? 2;
    const before = state ? initialValueOf(state) : null;
    const traced: Schemas['TraceState'] = {
      state_id: node.state_id,
      state_name: state?.name ?? node.name,
      key: null,
      before,
      after: null,
      version: null,
      initial: true,
      applied: false,
    };
    const traceNode: Schemas['TraceStateNode'] = { type: 'state', node_id: node.id, status: 'ok', state: traced, values: {}, warnings: [], error: null };
    if (state && state.key.length > 0) {
      traced.key = Object.fromEntries(node.key.map((link) => [link.part, String(key[link.variable] ?? example.inputs.find((input) => input.variable === link.variable)?.value ?? '')]));
    }
    try {
      if (before === null) throw new EvaluationFailure('state_no_initial_value', 'O estado ainda não tem valor inicial.');
      const rule = new Map(record).set('estado', decimalOf(before));
      const updated = calculate(node.update, rule);
      const after = updated !== null && typeof updated === 'object' && 'units' in updated ? formatDecimal(roundTo(updated, scale, node.rounding_mode ?? definition.settings.rounding.mode), scale) : before;
      traced.after = after;
      const named = new Map(record).set('estado_antes', decimalOf(before)).set('estado_depois', decimalOf(after));
      for (const output of node.outputs) {
        const value = calculate(output.expression, named);
        const text = value !== null && typeof value === 'object' && 'units' in value ? formatDecimal(roundTo(value, output.scale ?? scale, 'half_up'), output.scale ?? scale) : (value as Schemas['Value']);
        traceNode.values[output.name] = text as Schemas['Value'];
        outputs[output.name] = text as Schemas['Value'];
      }
    } catch (error) {
      traceNode.status = 'error';
      traceNode.error = {
        code: error instanceof EvaluationFailure ? error.code : 'state_no_initial_value',
        message: error instanceof Error ? error.message : String(error),
      };
    }
    nodes.push(traceNode);
  }
  return { ...example, nodes, outputs };
}
