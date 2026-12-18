// The "Campanha de referência — falhas" of the epic 11 flows (backend/docs/campanha-de-referencia.md, "Épico 11"): a copy of the
// campaign whose Fonte block `fator` reads "Campanha: fatores (com linha repetida)", a copy of `fatores.xlsx` with the first
// category that has a factor (`CIM`) in two rows, and whose error limit is 50%. Every item of a product of that category finds
// two rows and fails (`multiple_rows` in `fator`, rule 7.1); the others follow the campaign. The corrected file is
// `fatores.xlsx` itself: read again with it, the items that failed find one row.
//
// What the simulation decides where the backend data cannot be read here (only the simulated mode depends on it): the epic 5
// engine reads only its own catalog, so the batch is calculated over `fatores.xlsx` (the dataset of the campaign) and each
// record of the repeated category is turned, afterwards, into the error the backend gives (the trace stops in `fator`).
// Test support only: the front never evaluates.
import { FACTORS, type CatalogDataset } from '../epic-5/support/campaign';
import { CAMPAIGN_DEFINITION_6, DATA_MONTH } from '../epic-6/support/campaign';
import { runBatch, type BatchRecord } from '../epic-7/support/engine';
import type { Schemas } from './contract';

type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
type TraceNode = Schemas['UnitRunTrace']['nodes'][number];

/** The workflow `prepare-local` creates for the failure retry (B277). */
export const FAILURES_WORKFLOW = 'Campanha de referência — falhas';
export const FAILURES_WORKFLOW_ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9e11';

/** The category in two rows of the repeated sheet (the first one with a factor). */
export const REPEATED_CATEGORY = 'CIM';

/** The node that fails and the code of its error group. */
export const FACTOR_NODE_ID = 'fator';
export const FACTOR_BLOCK = 'Fator da categoria';

/** The name of the file `prepare-local` uploads for the dataset with the repeated row, and the corrected one. */
export const REPEATED_FILE_NAME = 'campanha-fatores-repetido.xlsx';
export const CORRECTED_FILE_NAME = 'fatores.xlsx';

/** The columns the Fonte block `fator` asks of the corrected sheet: the key it links by and the value it reads. */
export const CORRECTED_FACTORS_COLUMNS = ['categoria', 'fator'] as const;

/** The corrected `fatores.xlsx` of the simulated mode, as the text the simulation reads: the sheet of the campaign, one row per category. */
export function correctedFactorsSheet(): string {
  const columns = FACTORS.columns.map((column) => column.name);
  return [columns.join(','), ...FACTORS.rows.map((row) => columns.map((name) => String(row[name] ?? '')).join(','))].join('\n');
}

/** "Campanha: fatores (com linha repetida)": the sheet `Fatores` of `fatores_repetido.xlsx`. */
export const REPEATED_FACTORS: CatalogDataset = {
  ...FACTORS,
  id: 'c5a00000-0000-4000-8000-000000000011',
  name: 'Campanha: fatores (com linha repetida)',
  rows: FACTORS.rows.flatMap((row) => (row.categoria === REPEATED_CATEGORY ? [row, { ...row, fator: '0.06' }] : [row])),
};

/** The Excel file id of the repeated sheet in the catalog. */
export const REPEATED_EXCEL_FILE_ID = '7c5e0000-0000-4000-8000-0000000000e2';

/** The campaign of the epic 6 (with `periodo`) with `fator` over the repeated sheet and the error limit of 50%. */
export function failuresDefinition(): Definition {
  const definition = structuredClone(CAMPAIGN_DEFINITION_6);
  return { ...definition, settings: { ...definition.settings, error_limit_percent: '50' }, root: { ...definition.root, nodes: withFactorDataset(definition.root.nodes, REPEATED_FACTORS.id) } };
}

function withFactorDataset(nodes: readonly WorkflowNode[], datasetId: string): WorkflowNode[] {
  return nodes.map((node) => {
    if (node.type === 'group') return { ...node, nodes: withFactorDataset(node.nodes, datasetId) };
    if (node.type === 'source' && node.id === FACTOR_NODE_ID && node.mode === 'linear') return { ...node, dataset_id: datasetId };
    return node;
  });
}

/** Whether the definition reads the repeated sheet (the "— falhas" and its copies). */
export function readsRepeatedFactors(definition: Definition): boolean {
  const walk = (nodes: readonly WorkflowNode[]): boolean =>
    nodes.some((node) => (node.type === 'group' ? walk(node.nodes) : node.type === 'source' && node.dataset_id === REPEATED_FACTORS.id));
  return walk(definition.root.nodes);
}

/** The definition the epic 5 engine reads: the repeated sheet replaced by the dataset of the campaign (same columns and ids). */
export function asCampaignFactors(definition: Definition): Definition {
  if (!readsRepeatedFactors(definition)) return definition;
  return { ...definition, root: { ...definition.root, nodes: withFactorDataset(definition.root.nodes, FACTORS.id) } };
}

/**
 * The record as the backend gives it when `fator` finds two rows: the error of the node, the trace up to it (the nodes after
 * it never ran), no output. A record of another category (or one that did not reach `fator`) stays as it is.
 */
export function withRepeatedFactor(record: BatchRecord): BatchRecord {
  const trace = record.trace;
  if (!trace || (record.status !== 'ok' && record.status !== 'ok_with_warnings')) return record;
  const category = trace.inputs.find((input) => input.variable === 'categoria')?.value;
  if (category !== REPEATED_CATEGORY) return record;
  const message = `${FACTOR_BLOCK} achou 2 linhas para categoria "${REPEATED_CATEGORY}".`;
  const error: Schemas['TraceMessage'] = { node_id: FACTOR_NODE_ID, path: null, code: 'multiple_rows', message, values: { categoria: REPEATED_CATEGORY } };
  let reached = false;
  const cut = (nodes: readonly TraceNode[]): TraceNode[] => {
    const kept: TraceNode[] = [];
    for (const node of nodes) {
      if (reached) break;
      if (node.type === 'group') {
        kept.push({ ...node, status: 'error', nodes: cut(node.nodes) } as TraceNode);
        continue;
      }
      if (node.node_id === FACTOR_NODE_ID && node.type === 'source') {
        kept.push({ ...node, status: 'error', values: { fator: null }, rows_found: 2, warnings: [], error });
        reached = true;
        continue;
      }
      kept.push(node);
    }
    return kept;
  };
  const nodes = cut(trace.nodes);
  const warnings = trace.warnings.filter((warning) => warning.node_id !== FACTOR_NODE_ID && kept(nodes, warning.node_id));
  return {
    ...record,
    status: 'error',
    errorNodeId: FACTOR_NODE_ID,
    errorCode: 'multiple_rows',
    sources: { ...record.sources, [FACTOR_NODE_ID]: 'multiple_rows' },
    trace: { ...trace, status: 'error', inputs: trace.inputs.filter((input) => input.variable !== 'fator'), nodes, outputs: {}, output_hash: null, error, warnings },
  };
}

/** Whether the node `id` is in the cut trace (its warnings stay). */
function kept(nodes: readonly TraceNode[], id: string | null): boolean {
  if (id === null) return true;
  return nodes.some((node) => node.node_id === id || (node.type === 'group' && kept(node.nodes, id)));
}

/**
 * The keys of the records of February 2026 that fail in `fator` (the items of the repeated category that reach the block), in
 * the order of the batch: calculated by the epic 7 engine over the campaign, the same in both modes (the backend's data are the
 * ones of the campaign, B98). The failure retry with `fatores.xlsx` delivers these.
 */
export function repeatedFactorKeys(): { nota_id: string; item_seq: string }[] {
  return failuresBatch()
    .filter((record) => record.errorCode === 'multiple_rows' && record.errorNodeId === FACTOR_NODE_ID)
    .map((record) => ({ nota_id: record.recordKey.nota_id ?? '', item_seq: record.recordKey.item_seq ?? '' }));
}

/** The records of the batch of February 2026 of the "— falhas", in the order of the batch (the epic 7 engine, as above). */
export function failuresBatch(): BatchRecord[] {
  const values = { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } };
  return runBatch(CAMPAIGN_DEFINITION_6, values, 'tenant', 'workflow').records.map(withRepeatedFactor);
}

/** The first record of the batch of the "— falhas" calculated without error, with its trace: the one the flows open. */
export function firstCalculated(): BatchRecord & { trace: NonNullable<BatchRecord['trace']> } {
  const found = failuresBatch().find((record) => record.status === 'ok' && record.trace !== null);
  if (!found?.trace) throw new Error('O lote do "— falhas" não tem registro calculado sem erro.');
  return { ...found, trace: found.trace };
}
