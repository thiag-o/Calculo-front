// The "Campanha de referência — histórico" of the epic 8 flows (backend/docs/campanha-de-referencia.md, "Épico 8"): the
// reference campaign plus the table of earlier scores as a Multiple Fonte block inside the group "Pontuação", with the rules
// that use it. The contract's examples are the source (DraftUpdateHistoryCampaign, PreviewHistoryCampaign and
// UnitRunHistoryCampaign): this file gives the simulated API the catalog those examples point to, the two workflows (the
// campaign without the history and with it) and an analysis of any definition the editor saves. Test support only.
import { EXAMPLES, type Schemas } from './contract';

type DataType = Schemas['DataType'];
type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
type Symbol = Schemas['Symbol'];

/** The names of the two workflows the tenant starts with. */
export const BASE_WORKFLOW = 'Campanha de referência';
export const HISTORY_WORKFLOW = 'Campanha de referência — histórico';

/** The names of the blocks of the history rules (the ones the examples carry). */
export const HISTORY_BLOCKS = {
  scores: 'Pontuações anteriores',
  recurrence: 'Recorrência',
  earnedPoints: 'Pontos já ganhos',
  group: 'Pontuação',
} as const;

/** `EXISTE(pontuacoes[] onde campanha_id = 1)`: the condition of "Recorrência" ("já pontuou"). */
export const RECURRENCE_CONDITION = 'EXISTE(pontuacoes[] onde campanha_id = 1)';

// --- Catalog ---------------------------------------------------------------------------------------------------------

interface CatalogColumn {
  id: string;
  name: string;
  type: DataType;
  scale: number | null;
  sourceType: string;
}

export interface CatalogDataset {
  id: string;
  name: string;
  type: Schemas['Dataset']['type'];
  connection: 'postgres' | 'sqlserver' | null;
  schema: string | null;
  object: string | null;
  sheet: string | null;
  columns: readonly CatalogColumn[];
}

// The ids are the ones the contract's examples use for these datasets and variables.
const datasetId = (index: number) => `3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e${String(index).padStart(2, '0')}`;
const variableId = (code: number) => `5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c${String(code)}`;

const int = (code: number, name: string): CatalogColumn => ({ id: variableId(code), name, type: 'integer', scale: null, sourceType: 'integer' });
const text = (code: number, name: string): CatalogColumn => ({ id: variableId(code), name, type: 'text', scale: null, sourceType: 'text' });
const bool = (code: number, name: string): CatalogColumn => ({ id: variableId(code), name, type: 'boolean', scale: null, sourceType: 'boolean' });
const date = (code: number, name: string): CatalogColumn => ({ id: variableId(code), name, type: 'date', scale: null, sourceType: 'date' });
const decimal = (code: number, name: string, scale: number): CatalogColumn => ({
  id: variableId(code),
  name,
  type: 'decimal',
  scale,
  sourceType: `numeric(12,${scale})`,
});

const table = (index: number, name: string, connection: 'postgres' | 'sqlserver', schema: string, object: string, columns: readonly CatalogColumn[]): CatalogDataset => ({
  id: datasetId(index),
  name,
  type: 'table',
  connection,
  schema,
  object,
  sheet: null,
  columns,
});

export const HISTORY_CATALOG: readonly CatalogDataset[] = [
  table(1, 'Campanha: itens', 'postgres', 'campanha', 'itens', [
    int(11, 'nota_id'),
    int(12, 'item_seq'),
    text(13, 'cod_produto'),
    int(14, 'quantidade'),
    decimal(15, 'valor_item', 2),
    bool(16, 'cancelado'),
    date(17, 'emissao'),
  ]),
  table(2, 'Campanha: notas', 'postgres', 'campanha', 'notas', [int(21, 'id'), int(22, 'loja_id'), int(23, 'cliente_id')]),
  table(3, 'Campanha: lojas', 'postgres', 'campanha', 'lojas', [int(31, 'id'), text(32, 'uf'), bool(33, 'participa')]),
  table(4, 'Campanha: produtos da campanha', 'postgres', 'campanha', 'produtos_campanha', [text(41, 'cod_produto')]),
  table(5, 'Campanha: produtos', 'sqlserver', 'dbo', 'produtos', [text(51, 'codigo'), text(52, 'categoria'), text(53, 'situacao'), date(54, 'vigencia_inicio')]),
  table(6, 'Campanha: parâmetros', 'postgres', 'campanha', 'parametros', [int(61, 'id'), decimal(62, 'teto_pontos_item', 2)]),
  {
    id: datasetId(7),
    name: 'Campanha: fatores',
    type: 'excel',
    connection: null,
    schema: null,
    object: null,
    sheet: 'Fatores',
    columns: [text(71, 'categoria'), decimal(72, 'fator', 4)],
  },
  table(8, 'Campanha: pontuações', 'postgres', 'campanha', 'pontuacoes', [
    int(81, 'cliente_id'),
    date(82, 'data_pontuacao'),
    int(83, 'campanha_id'),
    decimal(84, 'valor_compra', 2),
    decimal(85, 'taxa', 4),
  ]),
];

/** The catalog variables of a dataset, one per column. */
export function variablesOf(dataset: CatalogDataset): Schemas['Variable'][] {
  return dataset.columns.map((column) => ({
    id: column.id,
    dataset_id: dataset.id,
    column: column.name,
    name: column.name,
    type: column.type,
    scale: column.scale,
  }));
}

/** The catalog dataset as the API gives it. */
export function datasetBody(dataset: CatalogDataset): Schemas['Dataset'] {
  return {
    id: dataset.id,
    name: dataset.name,
    type: dataset.type,
    connection_id: dataset.connection ? `7c5c0000-0000-4000-8000-00000000c0${dataset.connection === 'sqlserver' ? '02' : '01'}` : null,
    schema_name: dataset.schema,
    object_name: dataset.object,
    sql: null,
    excel_file_id: dataset.type === 'excel' ? '7c5e0000-0000-4000-8000-0000000000e1' : null,
    sheet: dataset.sheet,
    columns: dataset.columns.map((column) => ({ name: column.name, source_type: column.sourceType, type: column.type, scale: column.scale, nullable: false })),
    columns_refreshed_at: '2026-11-20T12:00:00Z',
  };
}

const VARIABLES = new Map(HISTORY_CATALOG.flatMap((dataset) => dataset.columns.map((column) => [column.id, column] as const)));

// --- The two workflows -----------------------------------------------------------------------------------------------

/**
 * The definition of the contract's example as the generated type. The example is a literal (its strings are `string`, not
 * the schema's unions), so the cast goes through `unknown`; `contract-examples.spec.ts` keeps the example equal to the
 * contract and the draft routes' answers are checked against the schema.
 */
export const HISTORY_DEFINITION = EXAMPLES.DraftUpdateHistoryCampaign.definition as unknown as Definition;

/** The ids of the nodes that exist only with the history: the Multiple block and what reads it. */
const HISTORY_ONLY = new Set(['pontuacoes', 'td_recorrencia', 'calc_historico', 'calc_compras', 'calc_pontos_finais']);
const HISTORY_OUTPUTS = new Set(['ja_pontuou', 'pontos_historico', 'compras_historico', 'pontos_finais']);

/** The reference campaign before the history: the definition of the example without the Multiple block and its rules. */
export function baseDefinition(): Definition {
  const definition = structuredClone(HISTORY_DEFINITION);
  const strip = (nodes: WorkflowNode[]): WorkflowNode[] =>
    nodes
      .filter((node) => !HISTORY_ONLY.has(node.id))
      .map((node) => (node.type === 'group' ? { ...node, nodes: strip(node.nodes), outputs: node.outputs.filter((name) => !HISTORY_OUTPUTS.has(name)) } : node));
  definition.root.nodes = strip(definition.root.nodes);
  definition.root.output = { fields: definition.root.output.fields.filter((field) => !HISTORY_OUTPUTS.has(field.name)) };
  return definition;
}

export function historyDefinition(): Definition {
  return structuredClone(HISTORY_DEFINITION);
}

// --- Analysis --------------------------------------------------------------------------------------------------------

/** The words of the formula language that are not a name. */
const WORDS = new Set(['onde', 'e', 'ou', 'nao', 'não', 'verdadeiro', 'falso', 'vazio', 'entre', 'em', 'se', 'senao', 'senão']);

/** The names a formula (or a Decision Table cell) writes: no strings, no functions, no parameters (`@x`). */
function namesIn(source: string): string[] {
  const bare = source.replace(/"(?:[^"\\]|\\.)*"/g, ' ').replace(/@[\p{L}\p{N}_.]+/gu, ' ');
  const found: string[] = [];
  for (const match of bare.matchAll(/([\p{L}_][\p{L}\p{N}_]*)(\[\])?(\s*\()?/gu)) {
    const [, name, , call] = match;
    if (name !== undefined && call === undefined && !WORDS.has(name.toLocaleLowerCase('pt-BR'))) found.push(name);
  }
  return found;
}

interface Placed {
  node: WorkflowNode;
  groupId: string | null;
}

function placed(nodes: readonly WorkflowNode[], groupId: string | null = null): Placed[] {
  return nodes.flatMap((node) => (node.type === 'group' ? [{ node, groupId }, ...placed(node.nodes, node.id)] : [{ node, groupId }]));
}

/** The names a node gives to its scope. */
function producedNames(node: WorkflowNode): string[] {
  switch (node.type) {
    case 'calculation':
      return [node.output.name];
    case 'decision_table':
      return node.results.map((result) => result.name);
    case 'source':
      if (node.mode === 'linear') return node.outputs.map((output) => output.name);
      if (node.mode === 'multiple') return [node.list_name, ...node.outputs.map((output) => output.name)];
      return [];
    case 'group':
      return [...node.outputs];
    case 'state':
    case 'component':
      // The simulation does not know the Estado block yet (F157 to F164), nor the component node (epic 12).
      return [];
  }
}

function symbolsOf(definition: Definition): Symbol[] {
  const symbols: Symbol[] = [];
  const add = (symbol: Symbol) => {
    if (!symbols.some((known) => known.name === symbol.name)) symbols.push(symbol);
  };
  const linear = { cardinality: 'linear' as const, list: null };
  const typed = (variable: string) => ({ type: VARIABLES.get(variable)?.type ?? null, scale: VARIABLES.get(variable)?.scale ?? null });
  for (const output of definition.root.batch_source?.outputs ?? []) {
    add({ ...linear, name: output.name, ...typed(output.variable_id), origin: 'batch_source', node_id: null, group_id: null, scope: null });
  }
  for (const { node, groupId } of placed(definition.root.nodes)) {
    if (node.type === 'source' && node.mode === 'linear') {
      for (const output of node.outputs) add({ ...linear, name: output.name, ...typed(output.variable_id), origin: 'source', node_id: node.id, group_id: groupId, scope: null });
    } else if (node.type === 'source' && node.mode === 'multiple') {
      add({ name: node.list_name, type: null, scale: null, cardinality: 'multiple', list: null, origin: 'source', node_id: node.id, group_id: groupId, scope: null });
      for (const output of node.outputs) {
        add({ name: output.name, ...typed(output.variable_id), cardinality: 'multiple', list: node.list_name, origin: 'source', node_id: node.id, group_id: groupId, scope: null });
      }
    } else if (node.type === 'calculation') {
      add({ ...linear, name: node.output.name, type: node.output.type, scale: node.output.scale ?? null, origin: 'calculation', node_id: node.id, group_id: groupId, scope: null });
    } else if (node.type === 'decision_table') {
      for (const result of node.results) {
        add({ ...linear, name: result.name, type: result.type, scale: result.scale ?? null, origin: 'decision_table', node_id: node.id, group_id: groupId, scope: null });
      }
    }
  }
  return symbols;
}

/** The sources of the formulas of a node (the Decision Table's cells included). */
function formulasOf(node: WorkflowNode): string[] {
  if (node.type === 'calculation') return [node.expression, node.default_value ?? ''];
  if (node.type === 'decision_table') {
    return [...node.conditions.map((condition) => condition.expression), ...node.rules.flatMap((rule) => [...rule.when, ...rule.then])];
  }
  return [];
}

/** The order of the nodes of one scope: topological by the names read, the tie broken by the order of the list. */
function scopeOrder(nodes: readonly WorkflowNode[], reads: ReadonlyMap<string, ReadonlySet<string>>): string[] {
  const producer = new Map<string, string>();
  for (const node of nodes) for (const name of producedNames(node)) if (!producer.has(name)) producer.set(name, node.id);
  const done: string[] = [];
  while (done.length < nodes.length) {
    const next = nodes.find((node) => {
      if (done.includes(node.id)) return false;
      return [...(reads.get(node.id) ?? [])].every((name) => {
        const from = producer.get(name);
        return from === undefined || from === node.id || done.includes(from);
      });
    });
    if (!next) return [];
    done.push(next.id);
  }
  return done;
}

/**
 * The symbols, the dependencies, the order and the groups of a definition, as `POST …/draft/analysis` gives them, and no
 * problems: the simulation does not judge the formulas (the real engine does), it only reads which names each one writes.
 */
export function analyze(definition: Definition): Schemas['Analysis'] {
  const symbols = symbolsOf(definition);
  const known = new Set(symbols.map((symbol) => symbol.name));
  const reads = new Map<string, Set<string>>();
  for (const { node } of placed(definition.root.nodes)) {
    if (node.type === 'group') continue;
    const names = new Set<string>();
    if (node.type === 'source') for (const link of node.links) names.add(link.variable);
    for (const formula of formulasOf(node)) for (const name of namesIn(formula)) names.add(name);
    for (const own of producedNames(node)) names.delete(own);
    reads.set(node.id, new Set([...names].filter((name) => known.has(name))));
  }
  // The derived Input of a group: what its blocks, at any depth, read and do not produce inside it.
  const groups = placed(definition.root.nodes).filter((each): each is Placed & { node: Extract<WorkflowNode, { type: 'group' }> } => each.node.type === 'group');
  for (const { node } of [...groups].reverse()) {
    const inside = placed(node.nodes).map((each) => each.node);
    const produced = new Set(inside.flatMap((each) => (each.type === 'group' ? [] : producedNames(each))));
    const derived = new Set<string>();
    for (const each of node.nodes) for (const name of reads.get(each.id) ?? []) if (!produced.has(name)) derived.add(name);
    reads.set(node.id, derived);
  }
  return {
    problems: [],
    symbols,
    dependencies: placed(definition.root.nodes).map(({ node }) => ({ node_id: node.id, reads: [...(reads.get(node.id) ?? [])].sort() })),
    order: scopeOrder(definition.root.nodes, reads),
    components: [],
    workflow_dependencies: [],
    groups: groups.map(({ node }) => ({
      node_id: node.id,
      inputs: [...(reads.get(node.id) ?? [])].sort(),
      outputs: [...node.outputs],
      order: scopeOrder(node.nodes, reads),
    })),
  };
}

// --- The preview and "Calcular" --------------------------------------------------------------------------------------

/** The key of the record the contract's "Calcular" example is about. */
export const EXAMPLE_RECORD_KEY = { nota_id: '1', item_seq: '1' } as const;

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The id of every node of the definition by its name, at any depth. */
function idsByName(definition: Definition): Map<string, string> {
  return new Map(placed(definition.root.nodes).map(({ node }) => [node.name, node.id]));
}

/**
 * The example (written for the definition of the contract) in the node ids of the definition the editor saved: each block is
 * found by its name. A block the saved definition lacks is left out of the answer, and a group it lacks gives its blocks to the
 * level above. With the example's own definition, nothing changes.
 */
export function inDefinition<T>(example: T, definition: Definition): T {
  const target = idsByName(definition);
  const ids = new Map<string, string>();
  for (const { node } of placed(HISTORY_DEFINITION.root.nodes)) {
    const mapped = target.get(node.name);
    if (mapped !== undefined) ids.set(node.id, mapped);
  }
  return rekey(structuredClone(example), ids) as T;
}

function rekey(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(value)) return value.flatMap((entry) => keepEntry(entry, ids));
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, inner]) => [name, name === 'node_id' && typeof inner === 'string' ? (ids.get(inner) ?? inner) : rekey(inner, ids)]),
  );
}

function keepEntry(entry: unknown, ids: ReadonlyMap<string, string>): unknown[] {
  if (!isObject(entry) || typeof entry.node_id !== 'string') return [rekey(entry, ids)];
  const mapped = ids.get(entry.node_id);
  if (mapped !== undefined) return [rekey(entry, ids)];
  return entry.type === 'group' && Array.isArray(entry.nodes) ? (rekey(entry.nodes, ids) as unknown[]) : [];
}

/** The preview of the history campaign (the contract's example), in the saved definition's node ids. */
export function historyPreview(definition: Definition): Schemas['Preview'] {
  return inDefinition(EXAMPLES.PreviewHistoryCampaign as unknown as Schemas['Preview'], definition);
}

/** "Calcular" of a record of the history campaign: the contract's example for its record, in the saved definition's node ids. */
export function historyUnitRun(definition: Definition, key: Readonly<Record<string, unknown>>): Schemas['UnitRunTrace'] | null {
  const same = Object.entries(EXAMPLE_RECORD_KEY).every(([name, value]) => String(key[name]) === value) && Object.keys(key).length === 2;
  return same ? inDefinition(EXAMPLES.UnitRunHistoryCampaign as unknown as Schemas['UnitRunTrace'], definition) : null;
}
