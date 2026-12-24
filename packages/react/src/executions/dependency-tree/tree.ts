import type { Schemas } from '../../api';

export type TreeNode = Schemas['ExecutionTreeNode'];

/** How many dependency steps go down from the execution: 0 without origins, 1 with only direct ones. */
export function treeDepth(id: string, nodes: ReadonlyMap<string, TreeNode>, above: ReadonlySet<string> = new Set()): number {
  const node = nodes.get(id);
  if (!node) return 0;
  const path = new Set(above).add(id);
  const below = node.depends_on.filter((origin) => !path.has(origin) && nodes.has(origin));
  return below.reduce((depth, origin) => Math.max(depth, 1 + treeDepth(origin, nodes, path)), 0);
}
