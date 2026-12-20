// The engine of the epic 8 simulation (pnpm e2e), injected in the epic 7 simulation (D53): the Fonte Múltiplo block, the
// `onde` of the aggregations and the `last_days` filter, as the backend describes them (../backend/docs/plano.md, Contratos,
// "Fonte Múltipla e agregações"). Test support, not the product: the front never evaluates.
//
// How it works: the definition is split in two. The base (the definition without the Múltiplo blocks and the nodes that read
// what they bring, directly or not) runs in the epic 7 engine, which already knows the reference campaign; then the history
// nodes run over each record that the base calculated, with the values the base trace carries, and are appended to the trace
// of their group. So the batch, the preview and "Calcular" keep every number of epics 5 to 7.
//
// What the simulation decides where the contract does not say (only the simulated mode depends on it):
// - the history nodes run after the base nodes of their group (the campaign puts them there, after `calc_pontos`);
// - `items_hash` is the SHA-256 of the items as JSON, in their order (the backend's canonical form is its own);
// - in the preview, `item_rows` takes the items of the sample records, up to `sample_size`;
// - the messages of the problems of the `onde` are this simulation's, except `where_outside_aggregation` (the contract's).
import { createHash } from 'node:crypto';
import {
  EvaluationFailure,
  FormulaSyntaxError,
  cellMatches,
  checkExpression,
  evaluate,
  formatDecimal,
  isDecimal,
  parseCell,
  parseDecimal,
  parseFormula,
  roundTo,
  type RuntimeItem,
  type RuntimeValue,
  type Scope,
} from '../../epic-4/support/formula';
import type { CatalogDataset } from '../../epic-5/support/campaign';
import { EPIC7_ENGINE, type SimulationEngine } from '../../epic-7/support/simulation';
import type { BatchRecord, BatchRun, ParameterValues } from '../../epic-7/support/engine';
import type { Schemas } from '../../support/contract';
import { HISTORY_CATALOG, historyVariablesOf } from './campaign';
import { simulationNow } from '../../support/simulation-clock';

type Definition = Schemas['WorkflowDefinition'];
type WorkflowNode = Definition['root']['nodes'][number];
type GroupNode = Extract<WorkflowNode, { type: 'group' }>;
/** The simulation does not know the Estado block yet (F157 to F164), nor the component node (epic 12): they stay in the base and never read the history. */
type StateNode = Extract<WorkflowNode, { type: 'state' | 'component' }>;
type MultipleNode = Schemas['MultipleSourceNode'];
type FormulaNode = Extract<WorkflowNode, { type: 'calculation' | 'decision_table' }>;
type Analysis = Schemas['Analysis'];
type Problem = Schemas['WorkflowProblem'];
type Symbol = Schemas['Symbol'];
type Value = Schemas['Value'];
type UnitRunTrace = Schemas['UnitRunTrace'];
type TraceNode = UnitRunTrace['nodes'][number];
type TraceGroup = Extract<TraceNode, { type: 'group' }>;
type Message = Schemas['Message'];
type TraceMessage = Schemas['TraceMessage'];
type Cell = string | boolean | null;
type Item = Record<string, Cell>;
type FormulaTrace = Extract<TraceNode, { type: 'calculation' | 'decision_table' }>;

/** How many items a trace carries before `items_truncated` (contract, `TraceSourceNode`). */
const TRACE_ITEMS = 100;
const EXAMPLE_KEYS = 5;
const WHERE_OUTSIDE = 'onde só vale dentro de uma agregação, como SOMA(valor_compra[] onde campanha_id = 1).';
const AGGREGATIONS = new Set(['SOMA', 'CONTAR', 'MEDIA', 'EXISTE', 'MIN', 'MAX']);
const NAME = /[\p{L}_][\p{L}\p{N}_]*/u;

const functionKey = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const isMultiple = (node: WorkflowNode): node is MultipleNode => node.type === 'source' && node.mode === 'multiple';

// --- The split -----------------------------------------------------------------------------------------------------------

/** A node of the history, with the group it is in (null: the root) and its path in the whole definition. */
interface HistoryNode {
  node: Exclude<WorkflowNode, GroupNode | StateNode>;
  groupId: string | null;
  path: string;
}

interface Split {
  base: Definition;
  history: HistoryNode[];
  /** The names the history produces (list, fields and the outputs of its formulas). */
  names: Set<string>;
  /** The base path of each kept node → its path in the whole definition (to put the base problems back where they are). */
  paths: Map<string, string>;
}

/** The sources of the formulas of a node (the Decision Table's cells included). */
function formulasOf(node: WorkflowNode): string[] {
  if (node.type === 'calculation') return [node.expression, node.default_value ?? ''];
  if (node.type === 'decision_table') return [...node.conditions.map((condition) => condition.expression), ...node.rules.flatMap((rule) => [...rule.when, ...rule.then])];
  return [];
}

/** The names a formula writes: no strings, no functions, no parameters (`@x`), no words of the language. */
const WORDS = new Set(['onde', 'e', 'ou', 'nao', 'não', 'verdadeiro', 'falso', 'nulo', 'vazio', 'entre', 'em']);
function namesIn(source: string): string[] {
  const bare = source.replace(/"(?:[^"\\]|\\.)*"/g, ' ').replace(/@[\p{L}\p{N}_.]+/gu, ' ');
  const found: string[] = [];
  for (const match of bare.matchAll(/([\p{L}_][\p{L}\p{N}_]*)(\[\])?(\s*\()?/gu)) {
    const [, name, , call] = match;
    if (name !== undefined && call === undefined && !WORDS.has(name.toLocaleLowerCase('pt-BR'))) found.push(name);
  }
  return found;
}

function produced(node: WorkflowNode): string[] {
  switch (node.type) {
    case 'calculation':
      return [node.output.name];
    case 'decision_table':
      return node.results.map((result) => result.name);
    case 'source':
      return node.mode === 'multiple' ? [node.list_name, ...node.outputs.map((output) => output.name)] : node.mode === 'linear' ? node.outputs.map((output) => output.name) : [];
    case 'group':
      return [...node.outputs];
    case 'state':
    case 'component':
      // The simulation does not know the Estado block yet (F157 to F164), nor the component node (epic 12).
      return [];
  }
}

/**
 * The definition without the history: the Múltiplo blocks and every node that reads what they bring (at any distance) leave,
 * and so do their names in the Output of the groups and in the output of the workflow.
 */
export function splitHistory(definition: Definition): Split {
  const names = new Set<string>();
  const history: HistoryNode[] = [];
  const paths = new Map<string, string>();
  // The history nodes, in the order of the definition, until no new one appears (a node may read a later one's name).
  const taint = (nodes: readonly WorkflowNode[]) => {
    for (const node of nodes) {
      if (node.type === 'group') taint(node.nodes);
      else if (isMultiple(node) || formulasOf(node).some((formula) => namesIn(formula).some((name) => names.has(name)))) produced(node).forEach((name) => names.add(name));
    }
  };
  for (let size = -1; size !== names.size; ) {
    size = names.size;
    taint(definition.root.nodes);
  }
  const isHistory = (node: WorkflowNode): node is Exclude<WorkflowNode, GroupNode | StateNode> => node.type !== 'group' && node.type !== 'state' && node.type !== 'component' && (isMultiple(node) || formulasOf(node).some((formula) => namesIn(formula).some((name) => names.has(name))));
  const strip = (nodes: readonly WorkflowNode[], groupId: string | null, fullBase: string, baseBase: string): WorkflowNode[] => {
    const kept: WorkflowNode[] = [];
    nodes.forEach((node, index) => {
      const full = `${fullBase}[${index}]`;
      if (isHistory(node)) {
        history.push({ node, groupId, path: full });
        return;
      }
      const base = `${baseBase}[${kept.length}]`;
      paths.set(base, full);
      kept.push(node.type === 'group' ? { ...node, nodes: strip(node.nodes, node.id, `${full}.nodes`, `${base}.nodes`), outputs: node.outputs.filter((name) => !names.has(name)) } : node);
    });
    return kept;
  };
  const nodes = strip(definition.root.nodes, null, 'root.nodes', 'root.nodes');
  const fields = definition.root.output.fields.filter((field) => !names.has(field.variable));
  const base: Definition = { ...definition, root: { ...definition.root, nodes, output: { fields } } };
  return { base, history, names, paths };
}

/** A base problem's path in the whole definition (the longest known prefix is moved). */
function wholePath(path: string | null, paths: ReadonlyMap<string, string>): string | null {
  if (path === null) return null;
  let best = '';
  for (const prefix of paths.keys()) if ((path === prefix || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[`)) && prefix.length > best.length) best = prefix;
  return best ? `${paths.get(best)}${path.slice(best.length)}` : path;
}

// --- Analysis ------------------------------------------------------------------------------------------------------------

const scoresColumn = (variableId: string) => {
  for (const dataset of HISTORY_CATALOG) {
    const found = historyVariablesOf(dataset).find((variable) => variable.id === variableId);
    if (found) return found;
  }
  return undefined;
};

function historySymbols(history: readonly HistoryNode[]): Symbol[] {
  const symbols: Symbol[] = [];
  const linear = { cardinality: 'linear' as const, list: null };
  for (const { node, groupId } of history) {
    if (isMultiple(node)) {
      symbols.push({ name: node.list_name, type: null, scale: null, cardinality: 'multiple', list: null, origin: 'source', node_id: node.id, group_id: groupId, scope: null });
      for (const output of node.outputs) {
        const variable = scoresColumn(output.variable_id);
        symbols.push({ name: output.name, type: variable?.type ?? null, scale: variable?.scale ?? null, cardinality: 'multiple', list: node.list_name, origin: 'source', node_id: node.id, group_id: groupId, scope: null });
      }
    } else if (node.type === 'calculation') {
      symbols.push({ ...linear, name: node.output.name, type: node.output.type, scale: node.output.scale ?? null, origin: 'calculation', node_id: node.id, group_id: groupId, scope: null });
    } else if (node.type === 'decision_table') {
      for (const result of node.results) symbols.push({ ...linear, name: result.name, type: result.type, scale: result.scale ?? null, origin: 'decision_table', node_id: node.id, group_id: groupId, scope: null });
    }
  }
  return symbols;
}

/** Code points of `text` before the UTF-16 index (the positions of the problems count code points). */
const codePoints = (text: string, index: number) => Array.from(text.slice(0, index)).length;

/** The function call that holds the position `at` (the nearest open parenthesis not yet closed), or null. */
function enclosingCall(source: string, at: number): string | null {
  let depth = 0;
  for (let index = at - 1; index >= 0; index -= 1) {
    const char = source[index];
    if (char === ')') depth += 1;
    else if (char === '(') {
      if (depth === 0) return /([\p{L}_][\p{L}\p{N}_]*)\s*$/u.exec(source.slice(0, index))?.[1] ?? null;
      depth -= 1;
    }
  }
  return null;
}

/** The `onde` of a formula: its position, the call that holds it and the condition up to the closing parenthesis. */
interface Where {
  start: number;
  end: number;
  call: string | null;
  condition: string;
  conditionStart: number;
}

function wheresOf(source: string): Where[] {
  const found: Where[] = [];
  for (const match of source.matchAll(/(?<![\p{L}\p{N}_])onde(?![\p{L}\p{N}_])/gu)) {
    const start = match.index;
    let depth = 0;
    let end = start + 4;
    for (; end < source.length; end += 1) {
      if (source[end] === '(') depth += 1;
      else if (source[end] === ')') {
        if (depth === 0) break;
        depth -= 1;
      }
    }
    found.push({ start, end: start + 4, call: enclosingCall(source, start), condition: source.slice(start + 4, end), conditionStart: start + 4 });
  }
  return found;
}

/** The formula without its `onde` (spaces keep the positions), for the epic 4 checker. */
function withoutWheres(source: string): string {
  let result = source;
  for (const where of wheresOf(source)) {
    const length = 4 + where.condition.length;
    result = result.slice(0, where.start) + ' '.repeat(length) + result.slice(where.start + length);
  }
  return result;
}

const problem = (code: Problem['code'], message: string, path: string, nodeId: string, source: string, start: number | null, end: number | null): Problem => ({
  code,
  message,
  path,
  node_id: nodeId,
  start: start === null ? null : codePoints(source, start),
  end: end === null ? null : codePoints(source, end),
  suggestion: null,
});

/** The problems of one formula of a history node: the epic 4 checks, the `onde` outside an aggregation and its unknown field. */
function formulaProblems(source: string, path: string, nodeId: string, symbols: readonly Symbol[]): Problem[] {
  const problems: Problem[] = [];
  const wheres = wheresOf(source);
  for (const where of wheres) {
    if (where.call === null || !AGGREGATIONS.has(functionKey(where.call))) {
      problems.push(problem('where_outside_aggregation', WHERE_OUTSIDE, path, nodeId, source, where.start, where.end));
      continue;
    }
    const field = NAME.exec(where.condition);
    if (!field) {
      problems.push(problem('syntax_error', 'Falta a condição depois de onde.', path, nodeId, source, where.start, where.end));
      continue;
    }
    const at = where.conditionStart + field.index;
    if (!symbols.some((symbol) => symbol.name === field[0])) {
      problems.push(problem('unknown_variable', `${field[0]} não existe neste ponto do fluxo.`, path, nodeId, source, at, at + field[0].length));
    }
  }
  try {
    for (const found of checkExpression(parseFormula(withoutWheres(source)), symbols).problems) {
      problems.push(problem(found.code, found.message, path, nodeId, source, found.start, found.end));
    }
  } catch (error) {
    if (!(error instanceof FormulaSyntaxError)) throw error;
    problems.push(problem('syntax_error', error.message, path, nodeId, source, error.start, error.end));
  }
  return problems;
}

function historyProblems(history: readonly HistoryNode[], symbols: readonly Symbol[]): Problem[] {
  const problems: Problem[] = [];
  for (const { node, path } of history) {
    if (node.type === 'calculation') problems.push(...formulaProblems(node.expression, `${path}.expression`, node.id, symbols));
    else if (node.type === 'decision_table') {
      node.conditions.forEach((condition, index) => problems.push(...formulaProblems(condition.expression, `${path}.conditions[${index}].expression`, node.id, symbols)));
    }
  }
  return problems;
}

/** What a history node reads (names known to the analysis). */
function readsOf(node: WorkflowNode, known: ReadonlySet<string>): string[] {
  const names = new Set<string>();
  if (node.type === 'source') for (const link of node.links) names.add(link.variable);
  for (const formula of formulasOf(node)) for (const name of namesIn(formula)) names.add(name);
  for (const own of produced(node)) names.delete(own);
  return [...names].filter((name) => known.has(name)).sort();
}

/** `POST …/draft/analysis`: the epic 7 analysis of the base, plus the history's symbols, dependencies, order and problems. */
export function historyAnalysis(definition: Definition): Analysis {
  const split = splitHistory(definition);
  const base = EPIC7_ENGINE.analysisOf(split.base);
  if (split.history.length === 0) return base;
  const added = historySymbols(split.history);
  const symbols = [...base.symbols, ...added.filter((symbol) => !base.symbols.some((known) => known.name === symbol.name))];
  const known = new Set(symbols.map((symbol) => symbol.name));
  const reads = new Map(split.history.map(({ node }) => [node.id, readsOf(node, known)]));
  const producedIn = (groupId: string) => new Set([...symbols.filter((symbol) => symbol.group_id === groupId).map((symbol) => symbol.name)]);
  const groups = base.groups.map((group) => {
    const inside = split.history.filter((each) => each.groupId === group.node_id);
    if (inside.length === 0) return group;
    const own = producedIn(group.node_id);
    const external = inside.flatMap(({ node }) => reads.get(node.id) ?? []).filter((name) => !own.has(name));
    const node = findGroup(definition.root.nodes, group.node_id);
    return {
      ...group,
      inputs: [...new Set([...group.inputs, ...external])].sort(),
      outputs: node ? [...node.outputs] : group.outputs,
      order: [...group.order, ...inside.map(({ node: each }) => each.id)],
    };
  });
  const dependencies = [
    ...base.dependencies.map((dependency) => {
      const group = groups.find((each) => each.node_id === dependency.node_id);
      return group ? { ...dependency, reads: group.inputs } : dependency;
    }),
    ...split.history.map(({ node }) => ({ node_id: node.id, reads: reads.get(node.id) ?? [] })),
  ];
  return {
    problems: [...base.problems.map((each) => ({ ...each, path: wholePath(each.path, split.paths) })), ...historyProblems(split.history, symbols)],
    symbols,
    dependencies,
    order: [...base.order, ...split.history.filter((each) => each.groupId === null).map(({ node }) => node.id)],
    groups,
    components: [],
    workflow_dependencies: [],
  };
}

function findGroup(nodes: readonly WorkflowNode[], id: string): GroupNode | undefined {
  for (const node of nodes) {
    if (node.type !== 'group') continue;
    if (node.id === id) return node;
    const inner = findGroup(node.nodes, id);
    if (inner) return inner;
  }
  return undefined;
}

// --- Running the history over a record ---------------------------------------------------------------------------------

/** What the Múltiplo found for a record (the counts of the preview and of the panel). */
export interface MultipleOutcome {
  outcome: 'found' | 'no_items' | 'item_limit_exceeded';
  items: Item[];
}

/** Where the items go in the trace: all (Calcular, `full`) or only the count and the hash (`standard`, `minimal`). */
type ItemsInTrace = 'all' | 'count';

interface HistoryRun {
  trace: UnitRunTrace;
  multiples: Map<string, MultipleOutcome>;
}

/** A value of the API as the formulas read it: numbers become exact decimals. */
function runtimeOf(value: Value): RuntimeValue {
  if (typeof value === 'string') return parseDecimal(value) ?? value;
  if (typeof value === 'boolean' || value === null) return value;
  return null;
}

/** The text of a cell of the dataset as the API sends it (a decimal with its places). */
function apiOf(cell: string | boolean | null | undefined, scale: number | null): Cell {
  if (cell === null || cell === undefined) return null;
  if (typeof cell === 'boolean') return cell;
  if (scale === null) return cell;
  const decimal = parseDecimal(cell);
  return decimal ? formatDecimal(decimal, scale) : cell;
}

/** Two values of a link or filter, compared: numbers by value, the rest as text. */
function compareValues(a: Value, b: Value): number | null {
  if (a === null || b === null) return null;
  const left = typeof a === 'string' ? parseDecimal(a) : null;
  const right = typeof b === 'string' ? parseDecimal(b) : null;
  if (left && right) return left.units === right.units ? 0 : left.units < right.units ? -1 : 1;
  const x = String(a);
  const y = String(b);
  return x === y ? 0 : x < y ? -1 : 1;
}

const DAY = 24 * 60 * 60 * 1000;
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The date of an anchor of `last_days`: `now` (today) or a parameter (`@periodo.inicio`, `@periodo.fim`, `@data`). */
function anchorDate(anchor: string | null, values: ParameterValues, today: string): string | null {
  if (anchor === null) return null;
  if (anchor === 'now') return today;
  const match = /^@([\p{L}\p{N}_]+)(?:\.(inicio|fim))?$/u.exec(anchor);
  const value = match ? values[match[1]!] : undefined;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value && typeof value === 'object' && !Array.isArray(value)) return match?.[2] === 'fim' ? value.end : value.start;
  return null;
}

/** A value of a filter: a literal of the language (`1`, `"A"`, `verdadeiro`) or the name of a variable of the record. */
function filterValue(text: string, linear: ReadonlyMap<string, Value>): Value {
  const trimmed = text.trim();
  if (/^"/.test(trimmed)) return trimmed.slice(1, -1).replace(/""/g, '"');
  if (trimmed === 'verdadeiro' || trimmed === 'falso') return trimmed === 'verdadeiro';
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return trimmed;
  return linear.get(trimmed) ?? null;
}

function passesFilter(cell: Value, filter: Schemas['SourceFilter'], linear: ReadonlyMap<string, Value>, values: ParameterValues, today: string): boolean {
  if (filter.operator === 'last_days') {
    const anchor = anchorDate(filter.anchor ?? null, values, today);
    const days = Number(filter.values[0] ?? '0');
    return typeof cell === 'string' && anchor !== null && cell.slice(0, 10) >= addDays(anchor, -days) && cell.slice(0, 10) < anchor;
  }
  if (filter.operator === 'is_null') return cell === null;
  if (filter.operator === 'is_not_null') return cell !== null;
  const wanted = filter.values.map((each) => filterValue(each, linear));
  if (filter.operator === 'in') return wanted.some((each) => compareValues(cell, each) === 0);
  const first = compareValues(cell, wanted[0] ?? null);
  switch (filter.operator) {
    case '=':
      return first === 0;
    case '<>':
      return first !== null && first !== 0;
    case '>':
      return first === 1;
    case '>=':
      return first === 1 || first === 0;
    case '<':
      return first === -1;
    case '<=':
      return first === -1 || first === 0;
    case 'between': {
      const second = compareValues(cell, wanted[1] ?? null);
      return (first === 0 || first === 1) && (second === 0 || second === -1);
    }
    default:
      return false;
  }
}

const hashOf = (value: unknown) => `sha256:${createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex')}`;

function canonicalHash(values: Readonly<Record<string, Value>>): string {
  return hashOf(Object.fromEntries(Object.keys(values).sort().map((name) => [name, values[name]])));
}

/** The items of a Múltiplo for a record, in the order of the block. */
function itemsOf(node: MultipleNode, linear: ReadonlyMap<string, Value>, values: ParameterValues, today: string): Item[] {
  const dataset: CatalogDataset | undefined = HISTORY_CATALOG.find((each) => each.id === node.dataset_id);
  if (!dataset) return [];
  const variables = historyVariablesOf(dataset);
  const columnOf = (variableId: string) => variables.find((variable) => variable.id === variableId);
  const cell = (row: Readonly<Record<string, string | boolean | null>>, variableId: string): Cell => {
    const variable = columnOf(variableId);
    return variable ? apiOf(row[variable.column], variable.scale) : null;
  };
  const rows = dataset.rows.filter(
    (row) =>
      node.links.every((link) => compareValues(cell(row, link.column_variable_id), linear.get(link.variable) ?? null) === 0) &&
      node.filters.every((filter) => passesFilter(cell(row, filter.variable_id), filter, linear, values, today)),
  );
  const order = [...node.order_by, ...node.outputs.map((output) => ({ variable_id: output.variable_id, direction: 'asc' as const }))];
  const sorted = [...rows].sort((a, b) => {
    for (const { variable_id: id, direction } of order) {
      const compared = compareValues(cell(a, id), cell(b, id)) ?? 0;
      if (compared !== 0) return direction === 'asc' ? compared : -compared;
    }
    return 0;
  });
  return sorted.map((row) => Object.fromEntries(node.outputs.map((output) => [output.name, cell(row, output.variable_id)])));
}

/** `FUNC(arg onde field op literal)` becomes its result: the aggregation over the items that pass the condition. */
function resolveWheres(source: string, scope: Scope): string {
  let text = source;
  for (let guard = 0; guard < 20; guard += 1) {
    const match = /([\p{L}_][\p{L}\p{N}_]*)\s*\(([^()]*?)\s+onde\s+([\p{L}_][\p{L}\p{N}_]*)\s*(=|<>|>=|<=|>|<)\s*([^()]*?)\s*\)/u.exec(text);
    if (!match) return text;
    const [whole, call = '', argument = '', field = '', operator = '=', literal = ''] = match;
    const listName = [...argument.matchAll(/([\p{L}_][\p{L}\p{N}_]*)\[\]/gu)]
      .map(([, name = '']) => (scope.lists.has(name) ? name : (scope.fieldList.get(name) ?? '')))
      .find((name) => name !== '');
    const wanted = evaluate(parseFormula(literal), scope);
    const keep = (item: RuntimeItem) => {
      const value = item[field] ?? null;
      if (value === null || wanted === null || Array.isArray(value) || Array.isArray(wanted)) return false;
      const compared = isDecimal(value) && isDecimal(wanted) ? (value.units === wanted.units ? 0 : value.units < wanted.units ? -1 : 1) : value === wanted ? 0 : null;
      if (compared === null) return operator === '<>';
      return { '=': compared === 0, '<>': compared !== 0, '>': compared === 1, '>=': compared >= 0, '<': compared === -1, '<=': compared <= 0 }[operator] ?? false;
    };
    const lists = new Map(scope.lists);
    if (listName) lists.set(listName, (scope.lists.get(listName) ?? []).filter(keep));
    const result = evaluate(parseFormula(`${call}(${argument})`), { ...scope, lists });
    const replacement = result === null ? 'nulo' : typeof result === 'boolean' ? (result ? 'verdadeiro' : 'falso') : isDecimal(result) ? `(${formatDecimal(result, 18)})` : `"${String(result)}"`;
    text = text.replace(whole, replacement);
  }
  return text;
}

const evaluateWithWheres = (source: string, scope: Scope) => evaluate(parseFormula(resolveWheres(source, scope)), scope);

function outputValue(value: RuntimeValue, type: Schemas['DataType'], scale: number | null | undefined, mode: Schemas['RoundingMode']): Value {
  if (value === null || Array.isArray(value)) return null;
  if (isDecimal(value)) {
    const places = type === 'integer' ? 0 : (scale ?? 0);
    return formatDecimal(roundTo(value, places, mode), places);
  }
  return value;
}

function notRun(node: Exclude<WorkflowNode, GroupNode | StateNode>): TraceNode {
  if (node.type === 'source') {
    return { type: 'source', node_id: node.id, status: 'not_run', values: {}, rows_found: 0, mode: node.mode, items_count: null, items_hash: null, items_truncated: null, items: null, warnings: [], error: null };
  }
  return { type: node.type, node_id: node.id, status: 'not_run', values: {}, matched_rule: null, warnings: [], error: null };
}

function findTraceGroup(nodes: readonly TraceNode[], id: string): TraceGroup | undefined {
  for (const node of nodes) {
    if (node.type !== 'group') continue;
    if (node.node_id === id) return node;
    const inner = findTraceGroup(node.nodes, id);
    if (inner) return inner;
  }
  return undefined;
}

/** Every value the base trace knows: the inputs and the values of every block. */
function knownValues(trace: UnitRunTrace): Map<string, Value> {
  const values = new Map<string, Value>(trace.inputs.map((input) => [input.variable, input.value]));
  const walk = (nodes: readonly TraceNode[]) => {
    for (const node of nodes) {
      if (node.type === 'group') {
        for (const [name, value] of Object.entries(node.outputs)) values.set(name, value);
        walk(node.nodes);
      } else if (node.type !== 'component') for (const [name, value] of Object.entries(node.values)) values.set(name, value);
    }
  };
  walk(trace.nodes);
  return values;
}

/** Runs the history nodes over a record the base calculated, and puts them in the trace (a copy). */
function runHistory(definition: Definition, split: Split, analysis: Analysis, base: UnitRunTrace, values: ParameterValues, items: ItemsInTrace, today: string): HistoryRun {
  const trace = structuredClone(base);
  const multiples = new Map<string, MultipleOutcome>();
  const placeOf = (groupId: string | null): TraceNode[] => (groupId === null ? trace.nodes : (findTraceGroup(trace.nodes, groupId)?.nodes ?? []));
  const calculated = base.status === 'ok' || base.status === 'ok_with_warnings';
  if (!calculated) {
    for (const { node, groupId } of split.history) {
      const group = groupId === null ? null : findTraceGroup(trace.nodes, groupId);
      if (groupId === null || (group && group.status !== 'not_run')) placeOf(groupId).push(notRun(node));
    }
    return { trace, multiples };
  }

  const api = knownValues(base);
  const linear = new Map<string, RuntimeValue>([...api].map(([name, value]) => [name, runtimeOf(value)]));
  const lists = new Map<string, RuntimeItem[]>();
  const fieldList = new Map<string, string>();
  const scope: Scope = { linear, lists, fieldList };
  const set = (name: string, value: Value) => {
    api.set(name, value);
    linear.set(name, runtimeOf(value));
  };
  const mode = definition.settings.rounding.mode;
  const warnings: TraceMessage[] = [...base.warnings];
  let end: { status: 'error' | 'ignored'; error: TraceMessage | null } | null = null;
  const listHashes: Record<string, string> = {};

  for (const { node, groupId } of split.history) {
    const place = placeOf(groupId);
    if (end) {
      place.push(notRun(node));
      continue;
    }
    if (isMultiple(node)) {
      const found = itemsOf(node, api, values, today);
      const limited = found.length > node.row_limit ? found.slice(0, node.row_limit + 1) : found;
      const hash = hashOf(limited);
      listHashes[node.list_name] = hash;
      const linked = Object.fromEntries(node.links.map((link) => [link.variable, api.get(link.variable) ?? null]));
      const shown = items === 'all' ? limited.slice(0, TRACE_ITEMS) : null;
      const nodeWarnings: Message[] = [];
      let status: 'ok' | 'warning' | 'error' = 'ok';
      let error: Message | null = null;
      if (found.length > node.row_limit) {
        error = { code: 'item_limit_exceeded', message: `${node.name} trouxe mais de ${node.row_limit} itens para este registro. Aumente o limite do bloco ou filtre mais.` };
        status = 'error';
        end = { status: 'error', error: { node_id: node.id, path: null, ...error, values: { items_count: String(limited.length) } } };
        multiples.set(node.id, { outcome: 'item_limit_exceeded', items: limited });
      } else if (found.length === 0 && node.no_items === 'error') {
        error = { code: 'no_items', message: `${node.name} não trouxe nenhum item para este registro.` };
        status = 'error';
        end = { status: 'error', error: { node_id: node.id, path: null, ...error, values: linked } };
        multiples.set(node.id, { outcome: 'no_items', items: [] });
      } else if (found.length === 0 && node.no_items === 'discard') {
        const message = { code: 'no_items' as const, message: `${node.name} não trouxe nenhum item, e o bloco descarta o registro.` };
        nodeWarnings.push(message);
        warnings.push({ node_id: node.id, path: null, ...message, values: linked });
        status = 'warning';
        end = { status: 'ignored', error: null };
        multiples.set(node.id, { outcome: 'no_items', items: [] });
      } else {
        multiples.set(node.id, { outcome: found.length === 0 ? 'no_items' : 'found', items: found });
      }
      lists.set(node.list_name, found.map((item) => Object.fromEntries(Object.entries(item).map(([name, value]) => [name, runtimeOf(value)]))));
      for (const output of node.outputs) fieldList.set(output.name, node.list_name);
      place.push({
        type: 'source',
        node_id: node.id,
        status,
        mode: 'multiple',
        values: {},
        rows_found: limited.length,
        items_count: limited.length,
        items_hash: hash,
        items_truncated: shown === null ? null : limited.length > TRACE_ITEMS,
        items: shown,
        warnings: nodeWarnings,
        error,
      });
      continue;
    }
    if (node.type === 'source') continue;
    const result = runFormula(node as FormulaNode, scope, mode, definition.settings.error_policy);
    for (const [name, value] of Object.entries(result.trace.values)) set(name, value);
    for (const warning of result.trace.warnings) warnings.push({ node_id: node.id, path: null, ...warning, values: {} });
    if (result.trace.status === 'error' && result.trace.error) end = { status: 'error', error: { node_id: node.id, path: null, ...result.trace.error, values: {} } };
    place.push(result.trace);
  }

  // The Output of each group with the history and its status.
  const refresh = (nodes: TraceNode[]) => {
    for (const node of nodes) {
      if (node.type !== 'group') continue;
      refresh(node.nodes);
      const group = findGroup(definition.root.nodes, node.node_id);
      const face = analysis.groups.find((each) => each.node_id === node.node_id);
      if (face) node.inputs = Object.fromEntries(face.inputs.map((name) => [name, api.get(name) ?? null]));
      node.outputs = end || !group ? {} : Object.fromEntries(group.outputs.map((name) => [name, api.get(name) ?? null]));
      if (node.nodes.some((each) => each.status === 'error')) node.status = 'error';
      else if (node.nodes.some((each) => each.status === 'warning') && node.status === 'ok') node.status = 'warning';
    }
  };
  refresh(trace.nodes);
  trace.warnings = warnings;
  trace.input_hash = canonicalHash({ ...Object.fromEntries(base.inputs.map((input) => [input.variable, input.value])), ...listHashes });
  if (end) {
    trace.status = end.status;
    trace.error = end.error;
    trace.outputs = {};
    trace.output_hash = null;
    return { trace, multiples };
  }
  trace.outputs = Object.fromEntries(definition.root.output.fields.map((field) => [field.name, api.get(field.variable) ?? null]));
  trace.output_hash = canonicalHash(trace.outputs);
  trace.status = warnings.length > 0 ? 'ok_with_warnings' : 'ok';
  return { trace, multiples };
}

/** A Cálculo or a Tabela de Decisão of the history, with the `onde` resolved. */
function runFormula(node: FormulaNode, scope: Scope, workflowMode: Schemas['RoundingMode'], workflowPolicy: Schemas['ErrorPolicy']): { trace: FormulaTrace } {
  const mode = node.rounding_mode ?? workflowMode;
  const warnings: Message[] = [];
  const base = { node_id: node.id, warnings, error: null };
  try {
    if (node.type === 'calculation') {
      let value = outputValue(evaluateWithWheres(node.expression, scope), node.output.type, node.output.scale, mode);
      if (value === null) {
        const message = { code: 'null_result' as const, message: `O resultado de ${node.name} ficou nulo.` };
        const policy = node.error_policy ?? workflowPolicy;
        if (policy === 'error') throw new EvaluationFailure(message.code, message.message);
        if (policy === 'default_value' && node.default_value !== null) value = outputValue(evaluateWithWheres(node.default_value, scope), node.output.type, node.output.scale, mode);
        warnings.push(message);
      }
      return { trace: { ...base, type: 'calculation', status: warnings.length > 0 ? 'warning' : 'ok', values: { [node.output.name]: value }, matched_rule: null } };
    }
    const conditions = node.conditions.map((condition) => evaluateWithWheres(condition.expression, scope));
    const matched = node.rules
      .map((rule, index) => ({ rule, number: index + 1 }))
      .filter(({ rule }) => rule.when.every((cell, column) => cellMatches(parseCell(cell), conditions[column] ?? null, scope)));
    if (matched.length === 0) throw new EvaluationFailure('no_rule_matched', `Nenhuma regra de ${node.name} casou.`);
    if (node.hit_policy === 'unique' && matched.length > 1) throw new EvaluationFailure('multiple_rules_matched', `As regras ${matched.map(({ number }) => number).join(' e ')} casaram.`);
    const chosen = matched[0]!;
    const values: Record<string, Value> = {};
    node.results.forEach((result, column) => {
      const cell = chosen.rule.then[column] ?? '';
      values[result.name] = outputValue(cell.trim() === '' ? null : evaluateWithWheres(cell, scope), result.type, result.scale, mode);
    });
    return { trace: { ...base, type: 'decision_table', status: 'ok', values, matched_rule: chosen.number } };
  } catch (error) {
    if (!(error instanceof EvaluationFailure)) throw error;
    const message = { code: error.code, message: error.message };
    const names = node.type === 'calculation' ? [node.output.name] : node.results.map((result) => result.name);
    return { trace: { ...base, type: node.type, status: 'error', values: Object.fromEntries(names.map((name) => [name, null])), matched_rule: null, error: message } };
  }
}

// --- The engine --------------------------------------------------------------------------------------------------------

/** What each Múltiplo found for each record of a batch (the panel counts it). */
const outcomes = new WeakMap<BatchRecord, Map<string, MultipleOutcome>>();

/** The day of `now`, for the anchor `now` (the business day is close enough for the simulation's data, all in the past). */
const today = () => new Date(simulationNow()).toISOString().slice(0, 10);

function itemsLevel(definition: Definition): ItemsInTrace {
  return definition.settings.trace_level === 'full' ? 'all' : 'count';
}

function runBatch(definition: Definition, values: ParameterValues, tenantId: string, workflowId: string): BatchRun {
  const split = splitHistory(definition);
  const run = EPIC7_ENGINE.runBatch(split.base, values, tenantId, workflowId);
  if (split.history.length === 0) return run;
  const analysis = historyAnalysis(definition);
  const level = itemsLevel(definition);
  const records = run.records.map((record) => {
    if (!record.trace) return record;
    const result = runHistory(definition, split, analysis, record.trace, values, level, today());
    const next: BatchRecord = {
      ...record,
      status: result.trace.status,
      errorNodeId: result.trace.error?.node_id ?? null,
      errorCode: (result.trace.error?.code as Schemas['RecordFailureCode'] | undefined) ?? null,
      trace: result.trace,
    };
    outcomes.set(next, result.multiples);
    return next;
  });
  return { ...run, records };
}

const average = (items: number, records: number) => (records === 0 ? null : (Math.round((items * 100) / records) / 100).toFixed(2));

/** The counts of a Múltiplo over the records that reached it. */
function multipleCounts(found: readonly MultipleOutcome[]) {
  const count = (outcome: MultipleOutcome['outcome']) => found.filter((each) => each.outcome === outcome).length;
  const reached = found.filter((each) => each.outcome !== 'item_limit_exceeded');
  const items = reached.reduce((total, each) => total + each.items.length, 0);
  return {
    found: count('found'),
    no_items: count('no_items'),
    item_limit_exceeded: count('item_limit_exceeded'),
    items,
    max_items: found.length === 0 ? null : Math.max(...found.map((each) => each.items.length)),
    avg_items: average(items, reached.length),
  };
}

function multiplesOf(definition: Definition): MultipleNode[] {
  return splitHistory(definition).history.flatMap(({ node }) => (isMultiple(node) ? [node] : []));
}

function sourceCounts(definition: Definition, records: readonly BatchRecord[]): Schemas['SourceCount'][] {
  const split = splitHistory(definition);
  const base = EPIC7_ENGINE.sourceCounts(split.base, records);
  return [
    ...base,
    ...multiplesOf(definition).map((node) => {
      const found = records.flatMap((record) => {
        const outcome = outcomes.get(record)?.get(node.id);
        return outcome ? [outcome] : [];
      });
      // `found` of a Múltiplo: the records with at least one item.
      return { node_id: node.id, node_name: node.name, mode: 'multiple' as const, no_match: null, multiple_rows: null, kept: null, filtered: null, ...multipleCounts(found) };
    }),
  ];
}

function previewOf(definition: Definition, values: ParameterValues, size: number): Schemas['Preview'] {
  const split = splitHistory(definition);
  const base = EPIC7_ENGINE.previewOf(split.base, values, size);
  if (split.history.length === 0) return base;
  const analysis = historyAnalysis(definition);
  const runs = EPIC7_ENGINE.runBatch(split.base, values, 'preview', 'preview').records.flatMap((record) =>
    record.trace ? [runHistory(definition, split, analysis, record.trace, values, 'all', today())] : [],
  );
  const sample = runs.slice(0, size).map((each) => each.trace);
  const batchNames = definition.root.batch_source?.outputs.map((output) => output.name) ?? [];
  const groups = base.groups.map((group) => ({
    node_id: group.node_id,
    records: sample.flatMap((trace) => {
      if (group.node_id === null) {
        const inputs = Object.fromEntries(trace.inputs.filter((input) => batchNames.includes(input.variable)).map((input) => [input.variable, input.value]));
        return [{ record_key: trace.record_key ?? {}, status: trace.status, inputs, outputs: trace.outputs }];
      }
      const node = findTraceGroup(trace.nodes, group.node_id);
      if (!node || node.status === 'not_run') return [];
      return [{ record_key: trace.record_key ?? {}, status: trace.status, inputs: node.inputs, outputs: node.outputs }];
    }),
  }));
  const multiples = multiplesOf(definition).map((node): Schemas['PreviewSource'] => {
    const reached = runs.flatMap((run) => {
      const outcome = run.multiples.get(node.id);
      return outcome ? [{ key: run.trace.record_key ?? {}, outcome }] : [];
    });
    const counts = multipleCounts(reached.map((each) => each.outcome));
    const itemRows = sample
      .flatMap((trace) => (runs.find((run) => run.trace === trace)?.multiples.get(node.id)?.items ?? []).map((item) => ({ record_key: trace.record_key ?? {}, values: item })))
      .slice(0, size);
    return {
      node_id: node.id,
      mode: 'multiple',
      found: counts.found,
      no_match: null,
      multiple_rows: null,
      max_rows: null,
      no_match_keys: [],
      multiple_rows_keys: [],
      kept: null,
      filtered: null,
      rows: [],
      no_items: counts.no_items,
      item_limit_exceeded: counts.item_limit_exceeded,
      items: counts.items,
      max_items: counts.max_items,
      max_items_keys: reached.filter((each) => each.outcome.items.length === counts.max_items).slice(0, EXAMPLE_KEYS).map((each) => each.key),
      avg_items: counts.avg_items,
      item_rows: itemRows,
    };
  });
  return { ...base, sources: [...base.sources, ...multiples], groups };
}

function unitRunOf(definition: Definition, values: ParameterValues, key: Readonly<Record<string, unknown>>): UnitRunTrace | null {
  const split = splitHistory(definition);
  const base = EPIC7_ENGINE.unitRunOf(split.base, values, key);
  if (!base || split.history.length === 0) return base;
  return runHistory(definition, split, historyAnalysis(definition), base, values, 'all', today()).trace;
}

/** The engine of the epic 8 simulation: the epic 7 one with the Múltiplo, the `onde` and the `last_days`. */
export const HISTORY_ENGINE: SimulationEngine = {
  ...EPIC7_ENGINE,
  analysisOf: historyAnalysis,
  previewOf,
  unitRunOf,
  runBatch,
  sourceCounts,
};
