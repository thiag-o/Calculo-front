// What the panel of the "Depurar" screen shows of a block (E11-22): its outputs, what it read and the values in the Brazilian
// pattern by the types of the execution (the frozen `variable_types`, E11-1, and the types the definition declares). Pure.
import type { Schemas } from '../../api';
import { formatApiNumber, formatDate, formatDateTime } from '../../design-system';
import type { ExecutionDefinition, ExecutionRecordTrace } from '../api';

type Value = Schemas['Value'];
type DataType = Schemas['DataType'];
type Definition = ExecutionDefinition['definition'];
type DefinitionNode = Definition['root']['nodes'][number];
export type TraceNode = ExecutionRecordTrace['nodes'][number] | Schemas['TraceGroupNode']['nodes'][number];

/** An empty value on screen. */
export const NO_VALUE = '—';

/**
 * A value of the API on screen, by its type, as the trace of "Calcular" shows it (E4-24, E11-23): numbers as `1.500,00`, dates
 * as `20/11/2026`, booleans as "verdadeiro" and "falso", null as "—", a list as its size. Without a type, a text goes as it is.
 */
export function valueText(value: Value | undefined, type: DataType | null | undefined): string {
  if (value === null || value === undefined) return NO_VALUE;
  if (typeof value === 'boolean') return value ? 'verdadeiro' : 'falso';
  if (Array.isArray(value)) return value.length === 1 ? 'lista com 1 item' : `lista com ${value.length.toLocaleString('pt-BR')} itens`;
  switch (type) {
    case 'integer':
    case 'decimal':
      return formatApiNumber(value);
    case 'date':
      return formatDate(value);
    case 'datetime':
      return formatDateTime(value);
    default:
      return value === '' ? NO_VALUE : value;
  }
}

/** Every node of the definition, inside the groups too, in the order of the tree. */
export function definitionNodes(nodes: readonly DefinitionNode[], found: DefinitionNode[] = []): DefinitionNode[] {
  for (const node of nodes) {
    found.push(node);
    if (node.type === 'group') definitionNodes(node.nodes, found);
  }
  return found;
}

/**
 * The type of each linear variable: the symbols of the record (the frozen types of the catalog), then what the definition
 * declares (inputs, Calculation outputs, Decision Table results), which wins, as in the editor.
 */
export function valueTypes(definition: Definition, symbols: readonly Schemas['Symbol'][]): Map<string, DataType> {
  const types = new Map<string, DataType>();
  for (const symbol of symbols) if (symbol.cardinality === 'linear' && symbol.type !== null && symbol.origin !== 'state_value') types.set(symbol.name, symbol.type);
  for (const input of definition.root.inputs) if (input.cardinality === 'linear') types.set(input.name, input.type);
  for (const node of definitionNodes(definition.root.nodes)) {
    if (node.type === 'calculation') types.set(node.output.name, node.output.type);
    else if (node.type === 'decision_table') for (const result of node.results) types.set(result.name, result.type);
  }
  return types;
}

/** Every node of the trace by id, the ones inside groups too. */
export function traceNodes(nodes: readonly TraceNode[], found = new Map<string, TraceNode>()): Map<string, TraceNode> {
  for (const node of nodes) {
    found.set(node.node_id, node);
    if (node.type === 'group') traceNodes(node.nodes, found);
  }
  return found;
}

/** Every value the record had, by name: what came in, then what each node gave (a group's Input and Output too). */
function knownValues(trace: ExecutionRecordTrace): Map<string, Value> {
  const values = new Map<string, Value>();
  for (const input of trace.inputs) values.set(input.variable, input.value);
  for (const node of traceNodes(trace.nodes).values()) {
    // A component's outputs go by the names of the function (the instance may rename them in the workflow): best effort.
    const given = node.type === 'group' ? { ...node.inputs, ...node.outputs } : node.type === 'component' ? node.outputs : node.values;
    for (const [name, value] of Object.entries(given)) values.set(name, value);
  }
  return values;
}

/** A value a block read or gave, by name; `undefined` when the record has no value for it. */
export interface NamedValue {
  name: string;
  value: Value | undefined;
}

/**
 * What a block read in this record, or `null` when it is not known:
 * - a component instance: what it took in, by the names of the function (a failure inside it is shown in its blocks);
 * - the block that failed: the values at the failure (`error.values` of the trace);
 * - a group: its Input;
 * - any other block: what it reads (`reads` of the analysis), with the value each name had; without the analysis, unknown.
 */
export function blockInputs(nodeId: string, trace: ExecutionRecordTrace, analysis: Schemas['Analysis'] | null): NamedValue[] | null {
  const node = traceNodes(trace.nodes).get(nodeId);
  if (node?.type === 'component') return Object.entries(node.inputs).map(([name, value]) => ({ name, value }));
  const failure = trace.error !== null && trace.error.node_id === nodeId ? trace.error : null;
  if (failure && Object.keys(failure.values).length > 0) return Object.entries(failure.values).map(([name, value]) => ({ name, value }));
  if (node?.type === 'group') return Object.entries(node.inputs).map(([name, value]) => ({ name, value }));
  const reads = analysis?.dependencies.find((dependency) => dependency.node_id === nodeId)?.reads;
  if (!reads) return null;
  const values = knownValues(trace);
  return reads.map((name) => ({ name, value: values.get(name) }));
}

/** What a block gave in this record: a group, its Output; a component, its outputs; any other node, its values. Nothing when it did not run. */
export function blockOutputs(node: TraceNode | undefined): NamedValue[] {
  if (!node) return [];
  const given = node.type === 'group' || node.type === 'component' ? node.outputs : node.values;
  return Object.entries(given).map(([name, value]) => ({ name, value }));
}

/** The version of a component the execution froze (`ExecutionDefinition.components`). */
export type FrozenComponent = ExecutionDefinition['components'][string];

/**
 * The type of each linear variable inside a component: the types frozen with the execution, then what the version declares
 * (inputs, Calculation outputs, Decision Table results), which wins.
 */
export function componentTypes(component: FrozenComponent): Map<string, DataType> {
  const types = new Map<string, DataType>();
  for (const [name, { type }] of Object.entries(component.variable_types)) if (!name.includes('.')) types.set(name, type);
  for (const [name, type] of valueTypes(component.definition, [])) types.set(name, type);
  return types;
}

/**
 * What a list shows in the Input of a group or of an instance when its value is null: the levels "minimal" and "standard" keep
 * no items there (D285). The same sentence the drawer of the record uses for the Multiple blocks (`records/MultipleItems.tsx`,
 * which the `records` index does not export): when one changes, change the other.
 */
export const LIST_NOT_KEPT_NOTE = 'Os itens só ficam guardados no nível de trace completo.';

/** The names that are lists in a definition: the list of each Multiple Fonte block, in any group, and the multiple inputs it declares. */
export function listNames(definition: Definition): ReadonlySet<string> {
  const names = new Set<string>();
  for (const input of definition.root.inputs) if (input.cardinality === 'multiple') names.add(input.name);
  for (const node of definitionNodes(definition.root.nodes)) if (node.type === 'source' && node.mode === 'multiple') names.add(node.list_name);
  return names;
}
