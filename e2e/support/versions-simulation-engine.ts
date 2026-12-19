// Epic 10/11 simulated API: what the epic 7 engine and the catalog answer, over the campaign and the "— falhas" (see versions-simulation.ts).
import type { CatalogDataset } from '../epic-5/support/campaign';
import type { ParameterValues } from '../epic-7/support/engine';
import type { Schemas } from './contract';
import { REPEATED_EXCEL_FILE_ID, REPEATED_FACTORS, asCampaignFactors } from './failures-campaign';
import type { Definition } from './versions-simulation-model';
import { componentizeTrace, expand, failedNode, projectAnalysis, usageOf, usesComponents, type ResolveFunction } from './components-simulation-expand';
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
const expansionOf = (definition: Source, world: ComponentWorld | undefined) =>
  world && usesComponents(definition) ? { world, expansion: expand(definition, world.resolve, world.overrides) } : null;

export const analysisOf = (definition: Source, world?: ComponentWorld) => {
  const expanded = expansionOf(definition, world);
  if (!expanded) return engineAnalysis(asCampaignFactors(definition));
  const usages = usageOf(definition, expanded.world.latest, expanded.world.nameOf);
  return projectAnalysis(engineAnalysis(asCampaignFactors(expanded.expansion.definition)), definition, expanded.expansion, usages);
};
/**
 * What a test line can name in a workflow that uses components (`TestLineInput`): what the instances read inside comes qualified
 * (`grp_pontuacao.fator`) with the path of the instance, and the plain name of that read is no longer there. The caller replaces
 * these in the names it already has.
 */
export function qualifiedInputsOf(definition: Source, world: ComponentWorld): { plain: string[]; qualified: Schemas['TestLineInput'][] } {
  const expanded = expansionOf(definition, world);
  if (!expanded) return { plain: [], qualified: [] };
  const symbols = engineAnalysis(asCampaignFactors(expanded.expansion.definition)).symbols;
  const reads = expanded.expansion.instances.flatMap((instance) =>
    instance.reads.map((read) => {
      const symbol = symbols.find((each) => each.name === read && each.group_id === instance.id);
      return { read, input: { name: `${instance.id}.${read}`, component_path: [instance.id], type: symbol?.type ?? 'text', scale: symbol?.scale ?? null, cardinality: 'linear' as const, fields: [] } };
    }),
  );
  return { plain: reads.map((each) => each.read), qualified: reads.map((each) => each.input) };
}
export const previewOf = (definition: Source, values: ParameterValues, size: number, world?: ComponentWorld) =>
  enginePreview(asCampaignFactors(expansionOf(definition, world)?.expansion.definition ?? definition), values, size);
export const unitRunOf = (definition: Source, values: ParameterValues, key: Readonly<Record<string, unknown>>, world?: ComponentWorld) => {
  const expanded = expansionOf(definition, world);
  const trace = engineUnitRun(asCampaignFactors(expanded?.expansion.definition ?? definition), values, key);
  return trace && expanded ? componentizeTrace(trace, expanded.expansion.instances) : trace;
};
export const runBatch = (definition: Source, values: ParameterValues, tenantId: string, workflowId: string, world?: ComponentWorld) => {
  const expanded = expansionOf(definition, world);
  const batch = engineBatch(asCampaignFactors(expanded?.expansion.definition ?? definition), values, tenantId, workflowId);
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
