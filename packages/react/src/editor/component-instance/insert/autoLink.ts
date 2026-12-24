// What Inserir componente builds (E12-26): the instance pinned to the latest published version, with the inputs linked by the
// same name when a visible variable of a compatible type has it, and every output under its own name. Pure functions, over the
// interface of the version and the symbols of the analysis.
import type { Schemas } from '../../../api';
import { declaredVariableNames, type ComponentNode } from '../../definition';
import type { DraftSymbol, WorkflowDefinition } from '../../draft';
import { BLOCK_HEIGHT, BLOCK_WIDTH, freeNodeId } from '../../groups';
import { freePosition, type Position } from '../../placement';
import { freeOutputName } from '../properties/linking';
import type { ComponentInterface, ComponentInterfaceInput } from '../properties/queries';

type DataType = Schemas['DataType'];

export type { Position };

/**
 * Whether a variable of `type` (and `scale`) fits an input of `inputType` (E12-4): the same type; an `integer` fits a `decimal`;
 * a `decimal` fits only with as many places or fewer than the input has (it never rounds).
 */
export function typeFits(type: DataType, scale: number | null, inputType: DataType, inputScale: number | null): boolean {
  if (type === inputType) return type !== 'decimal' || inputScale === null || (scale ?? 0) <= inputScale;
  return type === 'integer' && inputType === 'decimal';
}

/** A linear variable of the root group that has the name and fits the input. */
function linearMatch(input: ComponentInterfaceInput, symbol: DraftSymbol): boolean {
  return symbol.cardinality === 'linear' && symbol.type !== null && input.type !== null && typeFits(symbol.type, symbol.scale, input.type, input.scale);
}

/** A list of the root group with the name whose fields have, by name, every field the input asks for, each of a type that fits. */
function listMatch(input: ComponentInterfaceInput, symbol: DraftSymbol, symbols: readonly DraftSymbol[]): boolean {
  if (symbol.cardinality !== 'multiple' || symbol.list !== null) return false;
  const fields = symbols.filter((candidate) => candidate.list === symbol.name);
  return input.fields.every((wanted) => {
    const field = fields.find((candidate) => candidate.name === wanted.name);
    return field !== undefined && field.type !== null && typeFits(field.type, field.scale, wanted.type, wanted.scale ?? null);
  });
}

/**
 * The links for the inputs of `inputs`: an input is linked to the variable of the same name visible in the root group (where a
 * new instance goes) when its type fits; the others get no link (the panel asks for one, and the analysis says
 * `component_input_missing` until then). In the order of the interface.
 */
export function autoLink(inputs: readonly ComponentInterfaceInput[], symbols: readonly DraftSymbol[]): ComponentNode['inputs'] {
  const links: ComponentNode['inputs'] = [];
  for (const input of inputs) {
    const symbol = symbols.find((candidate) => candidate.name === input.name && candidate.group_id === null && candidate.origin !== 'state_value');
    if (!symbol) continue;
    const fits = input.cardinality === 'multiple' ? listMatch(input, symbol, symbols) : linearMatch(input, symbol);
    if (fits) links.push({ name: input.name, variable: symbol.name });
  }
  return links;
}

/** Every output of the interface, under its own name, or the first free one (`pontos_2`) when the workflow already has it. */
export function allOutputs(outputs: ComponentInterface['outputs'], taken: ReadonlySet<string>): ComponentNode['outputs'] {
  const used = new Set(taken);
  return outputs.map((output) => {
    const name = freeOutputName(output.name, used);
    used.add(name);
    return { field: output.name, name };
  });
}

/** Where to put an instance when no place was asked for (the layers have no view): to the right of the last node of the root. */
export function defaultCenter(definition: WorkflowDefinition): Position {
  const last = definition.root.nodes[definition.root.nodes.length - 1];
  if (!last) return { x: 240, y: 120 };
  return { x: last.position.x + BLOCK_WIDTH * 1.5 + 80, y: last.position.y + BLOCK_HEIGHT / 2 };
}

export interface NewComponent {
  workflowId: string;
  /** The name of the function workflow: the name of the block. */
  name: string;
  /** The latest published version. */
  version: number;
  spec: ComponentInterface;
}

/**
 * The instance of a component, collapsed, with an id (`comp_1`…) free among every node of the workflow, the version fixed,
 * the inputs linked by name (`autoLink`) and every output under a free name.
 */
export function newComponentNode(definition: WorkflowDefinition, component: NewComponent, symbols: readonly DraftSymbol[], center: Position): ComponentNode {
  const node: ComponentNode = {
    id: freeNodeId(definition, 'comp').name,
    type: 'component',
    name: component.name,
    description: null,
    position: center,
    collapsed: true,
    ref: { workflow_id: component.workflowId, version: component.version },
    inputs: autoLink(component.spec.inputs, symbols),
    outputs: allOutputs(component.spec.outputs, new Set(declaredVariableNames(definition))),
  };
  // Placed last: its height depends on its ports.
  return { ...node, position: freePosition(definition, center, node) };
}

/** The definition with the instance at the end of the root group. */
export function appendNode(definition: WorkflowDefinition, node: ComponentNode): WorkflowDefinition {
  return { ...definition, root: { ...definition.root, nodes: [...definition.root.nodes, node] } };
}
