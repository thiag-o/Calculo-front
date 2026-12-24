// The canvas edits of the definition: include, move and remove a block (at any depth of the groups). Pure functions that
// keep the same objects for everything that did not change (ADR 0044): the problem marks of the other blocks stay on
// them while the analysis of the edit is on the way.
import type { SourceOrigin } from '../dependencies/origin';
import type { WorkflowDefinition } from '../draft';
import {
  clampInside,
  declaredNames,
  findEntry,
  firstFree,
  freeNodeId,
  removeNode,
  treeEntries,
  updateNodes,
  type DefinitionNode,
} from '../groups';
import { freePosition, type Position } from '../placement';
import { freeOutputs, toLinearMode } from '../sources';
import type { Block, NewBlockKind } from './graph';

export type { Position };

/** The id prefix and the name of a new block of each kind (`calc_1` "Cálculo 1", `td_1` "Tabela de Decisão 1"). */
const NEW_BLOCK: Readonly<Record<NewBlockKind, { prefix: string; name: string }>> = {
  calculation: { prefix: 'calc', name: 'Cálculo' },
  decision_table: { prefix: 'td', name: 'Tabela de Decisão' },
};

/** The block at the free position for it (see `freePosition`). */
export function placeBlock<T extends DefinitionNode>(definition: WorkflowDefinition, block: T, center: Position): T {
  return { ...block, position: freePosition(definition, center, block) };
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
