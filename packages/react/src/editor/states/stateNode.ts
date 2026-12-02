// The Estado block in the definition (E9-22; Contratos, `StateNode`): the edits of the block, the variables its key can
// use and a new block over a state. Pure functions that keep the same objects for what did not change (ADR 0044).
import type { Schemas } from '../../api';
import type { DraftSymbol, WorkflowDefinition } from '../draft';
import { declaredNames, freeNodeId, updateNode } from '../groups';
import { allNodes } from '../definition';
import type { StateBlockNode } from '../properties';
import type { StateKeyPart, WorkflowState } from './queries';

export type StateNode = StateBlockNode;
export type StateOutput = Schemas['StateOutput'];
export type StateKeyLink = Schemas['StateKeyLink'];
export type DataType = Schemas['DataType'];

/** The longest id of a node (Contratos, `StateNode.id`). */
const ID_MAX = 63;
const OUTPUT_SUFFIX = '_depois';

/**
 * The definition with the Estado block `id` changed, wherever it is (the contract only accepts it in the root, but a block
 * moved into a group is still edited, with the problem `state_outside_root`). Nothing changes if it is gone.
 */
export function updateStateNode(definition: WorkflowDefinition, id: string, update: (node: StateNode) => StateNode): WorkflowDefinition {
  return updateNode(definition, id, (node) => (node.type === 'state' ? update(node) : node));
}

/** The Estado block `id` of the definition, or `null`. */
export function findStateNode(definition: WorkflowDefinition, id: string): StateNode | null {
  const node = allNodes(definition).find((candidate) => candidate.id === id);
  return node?.type === 'state' ? node : null;
}

/**
 * The variables a part of the key can use (E9-22): linear, of the part's type, visible in the root group (where the block
 * lives) and not produced by the block itself. The names of the state value (`state_value`) are not variables.
 */
export function keyCandidates(symbols: readonly DraftSymbol[], nodeId: string, type: DataType): DraftSymbol[] {
  return symbols.filter(
    (symbol) =>
      symbol.cardinality === 'linear' &&
      symbol.type === type &&
      symbol.origin !== 'state_value' &&
      symbol.node_id !== nodeId &&
      symbol.group_id === null,
  );
}

/**
 * The key of the block for the parts of the state, in their order: each part keeps the variable it already had and, when
 * it had none, links to the variable of the same name (linked by itself when that variable is visible and of the part's
 * type; otherwise the analysis says so beside the part). `change` sets the variable of one part.
 */
export function keyFor(parts: readonly StateKeyPart[], current: readonly StateKeyLink[], change?: { part: string; variable: string }): StateKeyLink[] {
  return parts.map((part) => {
    if (change && change.part === part.name) return { part: part.name, variable: change.variable };
    const existing = current.find((link) => link.part === part.name);
    return existing ?? { part: part.name, variable: part.name };
  });
}

/** The node id suggested by a name: "Orçamento da campanha" gives `orcamento_da_campanha`. */
export function idFromName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const id = /^[a-z]/.test(base) ? base : `estado${base === '' ? '' : `_${base}`}`;
  // Room for the output `{id}_depois`, which follows the same name rule.
  return id.slice(0, ID_MAX - OUTPUT_SUFFIX.length - 3).replace(/_+$/, '');
}

/** `name`, or `name_2`, `name_3`… : the first one not in `taken`. */
function freeFrom(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let number = 2; ; number++) {
    const candidate = `${name}_${number}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** The names the Estado blocks give the workflow (their outputs), once per use. */
export function stateOutputNames(definition: WorkflowDefinition): string[] {
  return allNodes(definition).flatMap((node) => (node.type === 'state' ? node.outputs.map((output) => output.name) : []));
}

/** An output of the type of the state: `scale` only in the `decimal` (E4-12). */
export function outputOfType(name: string, type: DataType, scale: number | null | undefined, expression: string): StateOutput {
  return type === 'decimal' ? { name, type, scale: scale ?? 2, expression } : { name, type, expression };
}

/**
 * A new Estado block over `state`, at `position` (E9-22): named as the state, with the id suggested by the name (free
 * among the nodes), the key linked part by part to the variables of the same name, the empty rule (the analysis says "A
 * fórmula está vazia") and one output `{id}_depois` = `estado_depois`, of the type of the state.
 */
export function newStateBlock(definition: WorkflowDefinition, state: WorkflowState, position: { x: number; y: number }): StateNode {
  const ids = new Set(allNodes(definition).map((node) => node.id));
  const suggested = idFromName(state.name);
  const id = suggested === '' ? freeNodeId(definition, 'estado').name : freeFrom(suggested, ids);
  const names = new Set([...declaredNames(definition), ...stateOutputNames(definition)]);
  const output = freeFrom(`${id}${OUTPUT_SUFFIX}`, names);
  return {
    id,
    type: 'state',
    name: state.name,
    description: null,
    position: { x: position.x, y: position.y },
    state_id: state.id,
    key: keyFor(state.key, []),
    update: '',
    outputs: [outputOfType(output, state.value_type, state.scale, 'estado_depois')],
    rounding_mode: null,
  };
}
