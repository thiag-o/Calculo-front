// The canvas edits of the definition: include, move and remove a block (at any depth of the groups). Pure functions that
// keep the same objects for everything that did not change (ADR 0044): the problem marks of the other blocks stay on
// them while the analysis of the edit is on the way.
import type { SourceOrigin } from '../dependencies/origin';
import type { WorkflowDefinition } from '../draft';
import {
  BLOCK_HEIGHT,
  clampInside,
  declaredNames,
  findEntry,
  firstFree,
  freeNodeId,
  removeNode,
  treeEntries,
  updateNodes,
  type DefinitionNode,
  type Size,
} from '../groups';
import { freeOutputs, toLinearMode } from '../sources';
import { BLOCK_WIDTH, type Block, type NewBlockKind } from './graph';

export interface Position {
  x: number;
  y: number;
}

/** The id prefix and the name of a new block of each kind (`calc_1` "Cálculo 1", `td_1` "Tabela de Decisão 1"). */
const NEW_BLOCK: Readonly<Record<NewBlockKind, { prefix: string; name: string }>> = {
  calculation: { prefix: 'calc', name: 'Cálculo' },
  decision_table: { prefix: 'td', name: 'Tabela de Decisão' },
};

/** Grid of the canvas dots (estilos §8): new blocks snap to it. */
export const GRID = 16;
/** A new block over another one goes this far down and right, until it lands on a free place. */
const CASCADE = 24;
/** The line with the origin under the head of a Fonte over a result (dependencies/version-notice). */
const ORIGIN_LINE_HEIGHT = 18;
/** Each port row after the first one, which BLOCK_HEIGHT already counts. */
const PORT_ROW_HEIGHT = 20;

/** The height of a block the canvas has not measured yet: its ports and, over a result, the origin line. */
function estimatedHeight(node: DefinitionNode): number {
  if (node.type !== 'source') return BLOCK_HEIGHT;
  const list = node.mode === 'multiple' ? 1 : 0;
  const ports = node.links.length + list + (node.mode === 'filter' ? 1 : node.outputs.length);
  return BLOCK_HEIGHT + (node.dependency ? ORIGIN_LINE_HEIGHT : 0) + Math.max(0, ports - 1) * PORT_ROW_HEIGHT;
}

/**
 * Where a new block goes: centered on `center`, on the grid, and moved down and right while it would cover another node of
 * the root group. `sizeOf` gives what the canvas measured (a group, its whole size); `block` is the one to place.
 */
export function freePosition(
  definition: WorkflowDefinition,
  center: Position,
  block?: DefinitionNode,
  sizeOf: (id: string) => Size | undefined = () => undefined,
): Position {
  const snap = (value: number) => Math.round(value / GRID) * GRID;
  const height = block ? estimatedHeight(block) : BLOCK_HEIGHT;
  const others = definition.root.nodes.map((node) => ({
    ...node.position,
    ...(sizeOf(node.id) ?? { width: BLOCK_WIDTH, height: estimatedHeight(node) }),
  }));
  let position = { x: snap(center.x - BLOCK_WIDTH / 2), y: snap(center.y - BLOCK_HEIGHT / 2) };
  const taken = ({ x, y }: Position) =>
    others.some((other) => x < other.x + other.width && other.x < x + BLOCK_WIDTH && y < other.y + other.height && other.y < y + height);
  while (taken(position)) position = { x: position.x + CASCADE, y: position.y + CASCADE };
  return position;
}

/** The block at the free position for it (see `freePosition`). */
export function placeBlock<T extends DefinitionNode>(
  definition: WorkflowDefinition,
  block: T,
  center: Position,
  sizeOf?: (id: string) => Size | undefined,
): T {
  return { ...block, position: freePosition(definition, center, block, sizeOf) };
}

/**
 * A new block at `position`, with an id (`calc_1`, `td_1`…) and an output name (`resultado_1`…) free among every node and
 * variable of the workflow, inside the groups too (the editor's one rule of free names). A Calculation
 * starts with an empty formula and a `decimal` output with the workflow's scale; a Decision Table starts with one result
 * column of that type and no condition nor rule (the grid includes them).
 */
export function newBlock(definition: WorkflowDefinition, kind: NewBlockKind, position: Position): Block {
  const id = freeNodeId(definition, NEW_BLOCK[kind].prefix);
  const output = firstFree('resultado', declaredNames(definition)).name;
  const scale = definition.settings.rounding.scale;
  const common = {
    id: id.name,
    name: `${NEW_BLOCK[kind].name} ${id.number}`,
    description: null,
    position: { x: position.x, y: position.y },
    rounding_mode: null,
    error_policy: null,
  };
  if (kind === 'calculation') {
    return { ...common, type: 'calculation', expression: '', output: { name: output, type: 'decimal', scale }, default_value: null };
  }
  return {
    ...common,
    type: 'decision_table',
    hit_policy: 'first',
    conditions: [],
    results: [{ name: output, type: 'decimal', scale, default_value: null }],
    rules: [],
  };
}

/**
 * A new Linear Fonte block over a catalog dataset or the result of a dependency, at `position`: it brings their columns (up to 100,
 * each with its name, or a free one when the name is already a variable of the workflow), orders by the first one,
 * has no link (a parameter table) and "Gerar erro" in both policies (the defaults of `sources`). The shape the contract
 * asks (an output and an ordering at least), so the draft is never saved with a shape error (ADR 0046). `null` when there
 * is no column.
 */
export function newSourceBlock(
  definition: WorkflowDefinition,
  origin: SourceOrigin,
  variables: readonly { id: string; name: string }[],
  position: Position,
): Block | null {
  const id = freeNodeId(definition, 'src');
  const linear = toLinearMode(
    {
      id: id.name,
      type: 'source',
      name: `Fonte ${id.number}`,
      description: null,
      position: { x: position.x, y: position.y },
      mode: 'filter',
      // A dataset source keeps no `dependency` (D343).
      ...(origin.dependency === null ? { dataset_id: origin.dataset_id } : origin),
      links: [],
      filters: [],
      exists: true,
    },
    variables,
  );
  if (!linear) return null;
  return { ...linear, outputs: freeOutputs(variables, declaredNames(definition)) };
}

/** The definition with the block at the end of `root.nodes`. */
export function addBlock(definition: WorkflowDefinition, block: Block): WorkflowDefinition {
  return { ...definition, root: { ...definition.root, nodes: [...definition.root.nodes, block] } };
}

/**
 * The definition with the nodes of `positions` moved (by id, at any depth; a node inside a group never goes above or left
 * of the group's content area); the same definition when nothing moved.
 */
export function moveBlocks(definition: WorkflowDefinition, positions: ReadonlyMap<string, Position>): WorkflowDefinition {
  const parents = new Map(treeEntries(definition).map((entry) => [entry.node.id, entry.parent]));
  return updateNodes(definition, (node) => {
    const wanted = positions.get(node.id);
    if (!wanted) return node;
    const position = parents.get(node.id) ? clampInside(wanted) : wanted;
    if (position.x === node.position.x && position.y === node.position.y) return node;
    return { ...node, position: { x: position.x, y: position.y } };
  });
}

/** The definition without the node (a group goes with everything inside it); the same definition when it is not there. */
export function removeBlock(definition: WorkflowDefinition, id: string): WorkflowDefinition {
  return findEntry(definition, id) ? removeNode(definition, id) : definition;
}
