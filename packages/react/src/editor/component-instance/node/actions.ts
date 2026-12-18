// The edits of the component instance on the canvas. Pure functions over the definition, in the style of the groups': the
// canvas calls them through `useDraftEditor().change`, so each one is a step of the undo.
import type { WorkflowDefinition } from '../../draft';
import { updateNode } from '../../groups';

/** Expandir e Recolher: the `collapsed` of the instance, saved in the draft (the same definition when nothing changes). */
export function setComponentCollapsed(definition: WorkflowDefinition, id: string, collapsed: boolean): WorkflowDefinition {
  return updateNode(definition, id, (node) => (node.type === 'component' && node.collapsed !== collapsed ? { ...node, collapsed } : node));
}
