// The pure rules of the properties of a component instance (E12-26): which variables an input can be linked to, whether a
// variable is read or calculated, and the edits of the instance (the version, a link, the outputs). Each edit gives a new node
// and keeps what did not change (ADR 0044).
import type { Schemas } from '../../../api';
import type { ComponentNode } from '../../definition';
import type { DraftSymbol, WorkflowDefinition } from '../../draft';
import type { ComponentInterface, ComponentInterfaceInput } from './queries';

type Parameter = WorkflowDefinition['parameters'][number];

/** One thing an input can be linked to: a variable of the workflow, or an `@parameter`. */
export interface Variable {
  /** What goes to `ComponentInputLink.variable`: `valor_item`, `@limite`, `@periodo.inicio`. */
  value: string;
  /** "valor_item · decimal(2)". */
  label: string;
  /** A linear variable (or parameter), or a list. */
  cardinality: 'linear' | 'multiple';
  /** The symbol behind it, when it is a variable of the workflow (a parameter has none). */
  symbol: DraftSymbol | null;
}

/** Origins of a variable that is read: an input, the batch source or a Fonte block (E5-4). Any other is calculated. */
const READ_ORIGINS: ReadonlySet<DraftSymbol['origin']> = new Set(['input', 'batch_source', 'source']);

/** Whether the variable is calculated (`link_to_calculated` when an input that feeds a Fonte is linked to it). */
export function isCalculated(symbol: DraftSymbol): boolean {
  return !READ_ORIGINS.has(symbol.origin);
}

/** "decimal(2)", "integer", "lista". */
export function typeLabel(type: Schemas['DataType'] | null, scale: number | null): string {
  if (type === null) return 'lista';
  return type === 'decimal' && scale !== null ? `decimal(${scale})` : type;
}

/**
 * The variables visible where the instance is: those produced in the root group or in a group around it (never the
 * instance's own outputs nor the value of a state), the linear ones and, as lists, the Múltiplo names. In the order of `symbols`.
 */
export function visibleVariables(symbols: readonly DraftSymbol[], nodeId: string, groups: readonly string[]): Variable[] {
  const around = new Set(groups);
  const variables: Variable[] = [];
  for (const symbol of symbols) {
    if (symbol.node_id === nodeId || symbol.origin === 'state_value') continue;
    if (symbol.group_id !== null && !around.has(symbol.group_id)) continue;
    if (symbol.cardinality === 'linear' && symbol.type !== null) {
      variables.push({ value: symbol.name, label: `${symbol.name} · ${typeLabel(symbol.type, symbol.scale)}`, cardinality: 'linear', symbol });
    } else if (symbol.cardinality === 'multiple' && symbol.list === null) {
      variables.push({ value: symbol.name, label: `${symbol.name} · lista`, cardinality: 'multiple', symbol });
    }
  }
  return variables;
}

/**
 * The scalar `@parameters` an input can read (E12-26): every parameter that is not a list; a `period` gives `@nome.inicio` and
 * `@nome.fim`, both dates. A workflow function has no parameters, so none shows there.
 */
export function parameterVariables(parameters: readonly Parameter[]): Variable[] {
  const variables: Variable[] = [];
  for (const parameter of parameters) {
    if (parameter.list) continue;
    if (parameter.type === 'period') {
      for (const part of ['inicio', 'fim'] as const) {
        variables.push({ value: `@${parameter.name}.${part}`, label: `@${parameter.name}.${part} · date`, cardinality: 'linear', symbol: null });
      }
    } else {
      variables.push({
        value: `@${parameter.name}`,
        label: `@${parameter.name} · ${typeLabel(parameter.type, parameter.scale)}`,
        cardinality: 'linear',
        symbol: null,
      });
    }
  }
  return variables;
}

/** What the combobox of an input offers: the variables of its cardinality, then the `@parameters` (only for a linear input). */
export function variablesFor(input: ComponentInterfaceInput, visible: readonly Variable[], parameters: readonly Variable[]): Variable[] {
  const own = visible.filter((variable) => variable.cardinality === input.cardinality);
  return input.cardinality === 'linear' ? [...own, ...parameters] : own;
}

/** The note of an input that feeds a Fonte, linked to a calculated variable of the workflow. */
export function feedsFromCalculated(input: ComponentInterfaceInput, variable: Variable | undefined): boolean {
  return input.feeds_source && variable?.symbol != null && isCalculated(variable.symbol);
}

/** The variable of the instance's link for the input `name`, or `undefined` when it has none. */
export function linkedVariable(node: ComponentNode, name: string): string | undefined {
  return node.inputs.find((link) => link.name === name)?.variable;
}

/** The instance with the version pinned (`null` takes it off). The links and the outputs stay: the analysis says what no longer fits. */
export function withVersion(node: ComponentNode, version: number): ComponentNode {
  return node.ref.version === version ? node : { ...node, ref: { ...node.ref, version } };
}

/** The instance with the input `name` linked to `variable`, in the place of its link or at the end (the order of the interface). */
export function withLink(node: ComponentNode, name: string, variable: string, order: readonly string[]): ComponentNode {
  const existing = node.inputs.find((link) => link.name === name);
  if (existing?.variable === variable) return node;
  const inputs = existing
    ? node.inputs.map((link) => (link === existing ? { ...link, variable } : link))
    : [...node.inputs, { name, variable }].sort((a, b) => rank(order, a.name) - rank(order, b.name));
  return { ...node, inputs };
}

function rank(order: readonly string[], name: string): number {
  const index = order.indexOf(name);
  return index === -1 ? order.length : index;
}

/**
 * The instance giving the output `field` out (or not). A new output goes in the order of the interface, under `name`; an
 * output taken off is forgotten (its name comes back as the default when it is checked again).
 */
export function withOutput(node: ComponentNode, field: string, give: boolean, name: string, order: readonly string[]): ComponentNode {
  const present = node.outputs.some((output) => output.field === field);
  if (give === present) return node;
  const outputs = give
    ? [...node.outputs, { field, name }].sort((a, b) => rank(order, a.field) - rank(order, b.field))
    : node.outputs.filter((output) => output.field !== field);
  return { ...node, outputs };
}

/** The instance with the output `field` under another name in the workflow. */
export function withOutputName(node: ComponentNode, field: string, name: string): ComponentNode {
  return { ...node, outputs: node.outputs.map((output) => (output.field === field && output.name !== name ? { ...output, name } : output)) };
}

/** The names of the interface's inputs and outputs, in order. */
export function interfaceOrder(spec: ComponentInterface): { inputs: string[]; outputs: string[] } {
  return { inputs: spec.inputs.map((input) => input.name), outputs: spec.outputs.map((output) => output.name) };
}

/** The first free name for an output: its own name, then `name_2`, `name_3`… (the names of the variables are unique, E4-10). */
export function freeOutputName(field: string, taken: ReadonlySet<string>): string {
  if (!taken.has(field)) return field;
  for (let number = 2; ; number++) {
    const name = `${field}_${number}`;
    if (!taken.has(name)) return name;
  }
}
