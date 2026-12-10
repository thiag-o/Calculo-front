// The types frozen with the execution (`variable_types`, E11-1/E11-23) as symbols, for the trace component to show each value
// of the drawer by its type: decimals with their places, dates as `dd/mm/aaaa`, booleans as "verdadeiro"/"falso".
// An old execution has no types (`null`): no symbol, and the values are shown as before.
import type { Schemas } from '../../api';
import type { ExecutionDefinition } from '../api';

type Definition = ExecutionDefinition['definition'];
type DefinitionNode = Definition['root']['nodes'][number];
type MultipleNode = Extract<DefinitionNode, { type: 'source'; mode: 'multiple' }>;

/** The Multiple blocks of the frozen definition, by the name of their list, in any group. */
function multipleLists(nodes: readonly DefinitionNode[], found = new Map<string, MultipleNode>()): Map<string, MultipleNode> {
  for (const node of nodes) {
    if (node.type === 'source' && node.mode === 'multiple') found.set(node.list_name, node);
    else if (node.type === 'group') multipleLists(node.nodes, found);
  }
  return found;
}

/**
 * One symbol per frozen type: a linear variable by its name; a field of a Multiple, named `"<list>.<field>"`, as a field of
 * the list of its block. A field whose list is not in the definition is left out (its value goes as the API wrote it).
 */
export function frozenTypeSymbols(variableTypes: ExecutionDefinition['variable_types'], definition: Definition): Schemas['Symbol'][] {
  if (variableTypes === null) return [];
  const lists = multipleLists(definition.root.nodes);
  const symbols: Schemas['Symbol'][] = [];
  for (const [name, { type, scale }] of Object.entries(variableTypes)) {
    const dot = name.indexOf('.');
    if (dot === -1) {
      symbols.push({ name, type, scale, cardinality: 'linear', list: null, origin: 'source', node_id: null, group_id: null, scope: null });
      continue;
    }
    const list = name.slice(0, dot);
    const block = lists.get(list);
    if (block === undefined) continue;
    symbols.push({ name: name.slice(dot + 1), type, scale, cardinality: 'multiple', list, origin: 'source', node_id: block.id, group_id: null, scope: null });
  }
  return symbols;
}
