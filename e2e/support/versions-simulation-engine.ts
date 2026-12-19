// Epic 10/11 simulated API: what the epic 7 engine and the catalog answer, over the campaign and the "— falhas" (see versions-simulation.ts).
import type { CatalogDataset } from '../epic-5/support/campaign';
import type { ParameterValues } from '../epic-7/support/engine';
import type { Schemas } from './contract';
import { REPEATED_EXCEL_FILE_ID, REPEATED_FACTORS, asCampaignFactors } from './failures-campaign';
import type { Definition } from './versions-simulation-model';
import { componentizeTrace, expand, failedNode, instancesOf, projectAnalysis, sourceOutputs, usageOf, usesComponents, type ResolveFunction } from './components-simulation-expand';
import { analysisOf as engineAnalysis, previewOf as enginePreview, unitRunOf as engineUnitRun, runBatch as engineBatch } from '../epic-7/support/engine';

// The epic 7 engine reads only its own catalog: the "— falhas" is read over the sheet of the campaign (failures-campaign.ts).
// A definition with component instances (epic 12) is run as the group of the version each instance points to: with a `world`,
// the definition is expanded first and the answer written back as the API gives it (components-simulation-expand.ts).

/** What the simulation knows of the functions: where to find a version, the latest published one and the name, and the swapped versions of a simulation. */
export interface ComponentWorld {
  resolve: ResolveFunction;
  latest(workflowId: string): number | null;
  nameOf(workflowId: string): string | undefined;
  overrides?: ReadonlyMap<string, number>;
}

type Source = Schemas['WorkflowDefinition'];
// An instance without a version has no interface to read (the Q1 rule): it keeps the name of its function and nothing else, so it expands to nothing.
const pinned: (world: ComponentWorld) => ResolveFunction = (world) => (workflowId, version) => {
  const found = world.resolve(workflowId, version);
  if (!found || version !== null) return found;
  return { ...found, definition: { ...found.definition, root: { ...found.definition.root, inputs: [], nodes: [], output: { fields: [] } } } };
};
const expansionOf = (definition: Source, world: ComponentWorld | undefined) =>
  world && usesComponents(definition) ? { world, expansion: expand(definition, pinned(world), world.overrides) } : null;

/** What the back says of a function that has no output: `function_without_output`. */
const withoutOutput = (definition: Source): Schemas['WorkflowProblem'][] =>
  definition.kind === 'function' && definition.root.output.fields.length === 0
    ? [{ code: 'function_without_output', message: 'A função precisa de uma saída.', path: 'root.output', node_id: null, start: null, end: null, suggestion: null }]
    : [];

export const analysisOf = (definition: Source, world?: ComponentWorld): Schemas['Analysis'] => {
  const expanded = expansionOf(definition, world);
  const analysis = expanded
    ? projectAnalysis(engineAnalysis(asCampaignFactors(expanded.expansion.definition)), definition, expanded.expansion, usageOf(definition, expanded.world.latest, expanded.world.nameOf))
    : engineAnalysis(asCampaignFactors(definition));
  return { ...analysis, problems: [...analysis.problems, ...withoutOutput(definition)] };
};
/**
 * What a test line can name in a workflow that uses components (`TestLineInput`): what the instances read inside comes qualified
 * (`grp_pontuacao.fator`) with the path of the instance, and the plain name of that read is no longer there. The caller replaces
 * these in the names it already has. An instance without a version has no interface: what its function would read and give is
 * out of the names (`hidden`, the outputs it gave) and nothing qualified takes its place.
 */
export function qualifiedInputsOf(
  definition: Source,
  world: ComponentWorld,
): { plain: string[]; qualified: Schemas['TestLineInput'][]; hiddenOutputs: string[] } {
  const expanded = expansionOf(definition, world);
  if (!expanded) return { plain: [], qualified: [], hiddenOutputs: [] };
  const unpinned = instancesOf(definition).filter(({ node }) => node.ref.version === null);
  const hiddenReads = unpinned.flatMap(({ node }) => {
    const draft = world.resolve(node.ref.workflow_id, null);
    return draft ? sourceOutputs(draft.definition.root.nodes) : [];
  });
  const hiddenOutputs = unpinned.flatMap(({ node }) => node.outputs.map((output) => output.name));
  const symbols = engineAnalysis(asCampaignFactors(expanded.expansion.definition)).symbols;
  const reads = expanded.expansion.instances.flatMap((instance) =>
    instance.reads.map((read) => {
      const symbol = symbols.find((each) => each.name === read && each.group_id === instance.id);
      return { read, input: { name: `${instance.id}.${read}`, component_path: [instance.id], type: symbol?.type ?? 'text', scale: symbol?.scale ?? null, cardinality: 'linear' as const, fields: [] } };
    }),
  );
  return { plain: [...reads.map((each) => each.read), ...hiddenReads], qualified: reads.map((each) => each.input), hiddenOutputs };
}
export const previewOf = (definition: Source, values: ParameterValues, size: number, world?: ComponentWorld) =>
  enginePreview(asCampaignFactors(expansionOf(definition, world)?.expansion.definition ?? definition), values, size);

type Trace = Schemas['UnitRunTrace'];
type Node = Source['root']['nodes'][number];

const nodeNamed = (nodes: readonly Node[], id: string): Node | undefined => {
  for (const node of nodes) {
    if (node.id === id) return node;
    const inner = node.type === 'group' ? nodeNamed(node.nodes, id) : undefined;
    if (inner) return inner;
  }
  return undefined;
};

/** The values a trace knows by name: what entered the record and what each block gave. */
function knownValues(trace: Trace): Map<string, Schemas['Value']> {
  const known = new Map(trace.inputs.map((input) => [input.variable, input.value]));
  const walk = (nodes: readonly Trace['nodes'][number][]) => {
    for (const node of nodes) {
      if ('values' in node) Object.entries(node.values).forEach(([name, value]) => known.set(name, value));
      if (node.type === 'group' || node.type === 'component') walk(node.nodes as Trace['nodes']);
    }
  };
  walk(trace.nodes);
  return known;
}

/**
 * The failure as the back words it: the division by zero names the block ("Divisão por zero em Pontos.") and carries the values
 * the block reads at the moment it failed (the epic 5 engine gives the short text and no values).
 */
function explainedFailure(trace: Trace, definition: Source): Trace {
  const { error } = trace;
  if (!error || error.code !== 'division_by_zero' || error.node_id === null) return trace;
  const node = nodeNamed(definition.root.nodes, error.node_id);
  if (node?.type !== 'calculation') return trace;
  const known = knownValues(trace);
  const reads = [...new Set(node.expression.replace(/"[^"]*"/g, '').match(/[A-Za-z_][A-Za-z0-9_.]*/g) ?? [])];
  const values = Object.fromEntries(reads.flatMap((name) => {
      const value = known.get(name);
      return value === undefined ? [] : [[name, value]];
    }));
  return { ...trace, error: { ...error, message: `Divisão por zero em ${node.name}.`, values } };
}

export const unitRunOf = (definition: Source, values: ParameterValues, key: Readonly<Record<string, unknown>>, world?: ComponentWorld) => {
  const expanded = expansionOf(definition, world);
  const expandedDefinition = expanded?.expansion.definition ?? definition;
  const raw = engineUnitRun(asCampaignFactors(expandedDefinition), values, key);
  const trace = raw && explainedFailure(raw, expandedDefinition);
  return trace && expanded ? componentizeTrace(trace, expanded.expansion.instances) : trace;
};
export const runBatch = (definition: Source, values: ParameterValues, tenantId: string, workflowId: string, world?: ComponentWorld) => {
  const expanded = expansionOf(definition, world);
  const expandedDefinition = expanded?.expansion.definition ?? definition;
  const raw = engineBatch(asCampaignFactors(expandedDefinition), values, tenantId, workflowId);
  const batch = { ...raw, records: raw.records.map((record) => (record.trace ? { ...record, trace: explainedFailure(record.trace, expandedDefinition) } : record)) };
  if (!expanded) return batch;
  const { instances } = expanded.expansion;
  return {
    ...batch,
    records: batch.records.map((record) => ({
      ...record,
      errorNodeId: failedNode(record.errorNodeId, instances),
      trace: record.trace ? componentizeTrace(record.trace, instances) : record.trace,
    })),
  };
};

/**
 * The types of the catalog variables frozen with the execution (E11-1): every variable the batch source and the Fonte blocks
 * read, with its type and places, as the analysis of the definition gives them.
 */
export function variableTypesOf(definition: Definition): Schemas['ExecutionDefinition']['variable_types'] {
  const read = analysisOf(definition).symbols.filter((symbol) => symbol.origin === 'batch_source' || symbol.origin === 'source');
  return Object.fromEntries(read.flatMap((symbol) => (symbol.type === null ? [] : [[symbol.name, { type: symbol.type, scale: symbol.scale }]])));
}

export function datasetBody(dataset: CatalogDataset): Schemas['Dataset'] {
  return {
    id: dataset.id,
    name: dataset.name,
    type: dataset.type,
    connection_id: dataset.connection ? '7c5c0000-0000-4000-8000-00000000c0' + (dataset.connection.startsWith('SQL') ? '02' : '01') : null,
    schema_name: dataset.schema,
    object_name: dataset.object,
    sql: null,
    excel_file_id: dataset.type === 'excel' ? (dataset.id === REPEATED_FACTORS.id ? REPEATED_EXCEL_FILE_ID : '7c5e0000-0000-4000-8000-0000000000e1') : null,
    sheet: dataset.sheet,
    columns: dataset.columns.map((column) => ({ name: column.name, source_type: column.sourceType, type: column.type, scale: column.scale, nullable: false })),
    columns_refreshed_at: '2026-11-20T12:00:00Z',
  };
}
