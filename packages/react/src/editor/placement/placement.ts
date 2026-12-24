import type { DefinitionNode } from '../definition';
import type { WorkflowDefinition } from '../draft';
// By file, not by the index of `groups`: that one reaches `component-instance`, which imports this folder (ADR 0114).
import { BLOCK_HEIGHT, BLOCK_WIDTH, groupSizes, type Size } from '../groups/layout';

export interface Position {
  x: number;
  y: number;
}

/** Width of the inputs and output bars. */
const BAR_WIDTH = 200;
/** Space between a bar and the nearest block. */
const BAR_GAP = 80;
/** Grid of the canvas dots (estilos §8): new blocks snap to it. */
const GRID = 16;
/** A new block over another one goes this far down and right, until it lands on a free place. */
const CASCADE = 24;
/** The line with the origin under the head of a Fonte over a result (dependencies/version-notice). */
const ORIGIN_LINE_HEIGHT = 18;
/** Each port row after the first one, which BLOCK_HEIGHT already counts. */
const PORT_ROW_HEIGHT = 20;

// What the canvas measured, by the object of the definition it drew (an edited node is a new object, ADR 0044; two
// modules on the same page never share one). It gives the real heights to who places a block without seeing the canvas.
const measuredSizes = new WeakMap<object, Size>();

/** The keys of the two bars in the measured sizes: what each one shows. */
function barKeys(definition: WorkflowDefinition): { inputs: object; output: object } {
  return { inputs: definition.root.batch_source ?? definition.root.inputs, output: definition.root.output };
}

/** Keeps what the canvas measured: a node of the definition, or one of its bars. */
export function rememberSize(definition: WorkflowDefinition, target: DefinitionNode | 'inputs' | 'output', size: Size | undefined): void {
  if (!size) return;
  measuredSizes.set(typeof target === 'string' ? barKeys(definition)[target] : target, size);
}

/** The height of a block the canvas has not measured yet: its ports and, over a result, the origin line. */
function estimatedHeight(node: DefinitionNode): number {
  const extra = (ports: number) => Math.max(0, ports - 1) * PORT_ROW_HEIGHT;
  // The head and the reference of a component take about one row more than the head of a block.
  if (node.type === 'component') return BLOCK_HEIGHT + (node.inputs.length + node.outputs.length) * PORT_ROW_HEIGHT;
  if (node.type !== 'source') return BLOCK_HEIGHT;
  const list = node.mode === 'multiple' ? 1 : 0;
  const ports = node.links.length + list + (node.mode === 'filter' ? 1 : node.outputs.length);
  return BLOCK_HEIGHT + (node.dependency ? ORIGIN_LINE_HEIGHT : 0) + extra(ports);
}

/** What a node takes on the canvas: as measured or, before that, estimated (a group, with everything inside it). */
export function nodeSize(node: DefinitionNode): Size {
  const own = (child: DefinitionNode) => measuredSizes.get(child) ?? { width: BLOCK_WIDTH, height: estimatedHeight(child) };
  if (node.type !== 'group') return own(node);
  const inside = new Map<string, DefinitionNode>();
  const collect = (child: DefinitionNode) => {
    inside.set(child.id, child);
    if (child.type === 'group') child.nodes.forEach(collect);
  };
  collect(node);
  const sizes = groupSizes(
    [node],
    (group) => ({ inputs: 0, outputs: group.outputs.length }),
    (id) => own(inside.get(id)!),
  );
  return measuredSizes.get(node) ?? sizes.get(node.id)!;
}

/** Where the workflow bars stand, from the nodes of the root group (a group by its whole width). */
export function barPositions(
  nodes: readonly DefinitionNode[],
  widthOf: (node: DefinitionNode) => number,
): { inputsPosition: Position; outputPosition: Position } {
  if (nodes.length === 0) return { inputsPosition: { x: 0, y: 0 }, outputPosition: { x: BAR_WIDTH + 2 * BAR_GAP + BLOCK_WIDTH, y: 0 } };
  const top = Math.min(...nodes.map((node) => node.position.y));
  return {
    inputsPosition: { x: Math.min(...nodes.map((node) => node.position.x)) - BAR_GAP - BAR_WIDTH, y: top },
    outputPosition: { x: Math.max(...nodes.map((node) => node.position.x + widthOf(node))) + BAR_GAP, y: top },
  };
}

/** The rectangles a new block must not cover: the nodes of the root group and the Entradas and Saída bars. */
function occupied(definition: WorkflowDefinition): (Position & Size)[] {
  const { root } = definition;
  const keys = barKeys(definition);
  const bars = barPositions(root.nodes, (node) => nodeSize(node).width);
  const barSize = (key: object, rows: number) => measuredSizes.get(key) ?? { width: BAR_WIDTH, height: BLOCK_HEIGHT + Math.max(0, rows - 1) * PORT_ROW_HEIGHT };
  const inputRows = root.batch_source
    ? root.batch_source.outputs.length
    : root.inputs.reduce((rows, input) => rows + 1 + (input.cardinality === 'multiple' ? input.fields.length : 0), 0);
  return [
    ...root.nodes.map((node) => ({ ...node.position, ...nodeSize(node) })),
    { ...bars.inputsPosition, ...barSize(keys.inputs, inputRows) },
    { ...bars.outputPosition, ...barSize(keys.output, root.output.fields.length) },
  ];
}

/**
 * Where a new block goes: centered on `center`, on the grid, and moved down and right while it would cover another node of
 * the root group or one of the bars. `block` is the one to place.
 */
export function freePosition(definition: WorkflowDefinition, center: Position, block?: DefinitionNode): Position {
  const snap = (value: number) => Math.round(value / GRID) * GRID;
  const height = block ? nodeSize(block).height : BLOCK_HEIGHT;
  const others = occupied(definition);
  let position = { x: snap(center.x - BLOCK_WIDTH / 2), y: snap(center.y - BLOCK_HEIGHT / 2) };
  const taken = ({ x, y }: Position) =>
    others.some((other) => x < other.x + other.width && other.x < x + BLOCK_WIDTH && y < other.y + other.height && other.y < y + height);
  while (taken(position)) position = { x: position.x + CASCADE, y: position.y + CASCADE };
  return position;
}
