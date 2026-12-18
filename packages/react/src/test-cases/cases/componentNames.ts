import type { TestLineEditorProps } from '../../formula';
import type { Schemas } from '../../api';
type ComponentNames = NonNullable<TestLineEditorProps['componentNames']>;

type Definition = Schemas['WorkflowDefinition'];
type Node = Definition['root']['nodes'][number];

/**
 * The name of each component instance of the draft by the instance id (`grp_pontuacao` → `Pontuação`), at any depth of
 * groups. The line editor shows it as the detail of the names read inside the component (E12-31); without a name it shows
 * the id.
 */
export function componentNamesOf(definition: Definition): ComponentNames {
  const names: Record<string, string> = {};
  const visit = (nodes: readonly Node[]) => {
    for (const node of nodes) {
      if (node.type === 'component') names[node.id] = node.name;
      else if (node.type === 'group') visit(node.nodes);
    }
  };
  visit(definition.root.nodes);
  return names;
}
