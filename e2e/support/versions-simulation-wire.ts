// Epic 12 simulated API: the definition as the real backend writes it on the wire. A function leaves out what is optional with a
// default in the contract (`parameters` when empty, `root.batch_source` when null) and no definition carries an `anchor` that is
// `null`. The simulation keeps the complete definition and answers with this one, so the screens meet the same missing fields
// they meet with the real backend (rehearsals 1 and 2 of the epic 12).
import type { Definition } from './versions-simulation-model';

type Node = Definition['root']['nodes'][number];

/** The filters of the Fonte blocks without the `anchor` they do not use: the backend leaves it out and the contract reads it as `null`. */
function withoutNullAnchors(nodes: readonly Node[]): Node[] {
  return nodes.map((node): Node => {
    if (node.type === 'group') return { ...node, nodes: withoutNullAnchors(node.nodes) };
    if (node.type !== 'source' || !('filters' in node)) return node;
    return { ...node, filters: node.filters.map(({ anchor, ...filter }) => (anchor === null || anchor === undefined ? filter : { ...filter, anchor })) };
  });
}

/**
 * The definition as the backend answers it: no `anchor` where a filter does not use one, and a function without the optional
 * `parameters` (when empty) and `batch_source` (when null). The `settings` go as they were saved: the backend keeps what it was
 * given (a function born in Componentizar has the five of the batch it came from; a new one has `error_policy` and `rounding`).
 */
export function onTheWire(definition: Definition): Definition {
  const root = { ...definition.root, nodes: withoutNullAnchors(definition.root.nodes) };
  if (definition.kind !== 'function') return { ...definition, root };
  const { parameters, ...rest } = definition;
  const { batch_source: batchSource, ...restOfRoot } = root;
  return {
    ...rest,
    ...(parameters === undefined || parameters.length === 0 ? {} : { parameters }),
    root: { ...restOfRoot, ...(batchSource ? { batch_source: batchSource } : {}) },
  };
}
