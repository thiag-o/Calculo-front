// Epic 10/11 simulated API: what the epic 7 engine and the catalog answer, over the campaign and the "— falhas" (see versions-simulation.ts).
import type { CatalogDataset } from '../epic-5/support/campaign';
import type { ParameterValues } from '../epic-7/support/engine';
import type { Schemas } from './contract';
import { REPEATED_EXCEL_FILE_ID, REPEATED_FACTORS, asCampaignFactors } from './failures-campaign';
import type { Definition } from './versions-simulation-model';
import { analysisOf as engineAnalysis, previewOf as enginePreview, unitRunOf as engineUnitRun, runBatch as engineBatch } from '../epic-7/support/engine';

// The epic 7 engine reads only its own catalog: the "— falhas" is read over the sheet of the campaign (failures-campaign.ts).
export const analysisOf = (definition: Schemas['WorkflowDefinition']) => engineAnalysis(asCampaignFactors(definition));
export const previewOf = (definition: Schemas['WorkflowDefinition'], values: ParameterValues, size: number) => enginePreview(asCampaignFactors(definition), values, size);
export const unitRunOf = (definition: Schemas['WorkflowDefinition'], values: ParameterValues, key: Readonly<Record<string, unknown>>) =>
  engineUnitRun(asCampaignFactors(definition), values, key);
export const runBatch = (definition: Schemas['WorkflowDefinition'], values: ParameterValues, tenantId: string, workflowId: string) =>
  engineBatch(asCampaignFactors(definition), values, tenantId, workflowId);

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
