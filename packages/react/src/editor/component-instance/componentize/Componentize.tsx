import { useState, type ReactNode } from 'react';
import { Button, type MenuItem } from '../../../design-system';
import { allNodes, type GroupNode } from '../../definition';
import { useDraftEditor } from '../../draft';
import { useProblemCounts } from '../../problems';
import { ComponentizeDialog } from './ComponentizeDialog';
import { COMPONENTIZE_ACTION, SAVE_FIRST_REASON, resolveProblemsReason } from './messages';

/** Why Componentizar is disabled, or `null` when it can run: first the saving, then the problems of the draft. */
export function componentizeReason(saveStatus: string, problems: number): string | null {
  if (saveStatus !== 'saved') return SAVE_FIRST_REASON;
  return problems > 0 ? resolveProblemsReason(problems) : null;
}

interface ComponentizeState {
  /** The group, or `null` when Componentizar is not for this node or this person (no `workflows.edit`, read only). */
  group: GroupNode | null;
  reason: string | null;
}

/**
 * Whether **Componentizar** is offered for a node and why it would be disabled. It exists only for a group, in an editor
 * that can edit (`workflows.edit`); the server componentizes the saved draft, so it waits for the saving and for the problems.
 */
function useComponentizeState(nodeId: string): ComponentizeState {
  const { definition, readOnly, save } = useDraftEditor();
  const counts = useProblemCounts();
  const node = allNodes(definition).find((candidate) => candidate.id === nodeId);
  if (readOnly || !node || node.type !== 'group') return { group: null, reason: null };
  return { group: node, reason: componentizeReason(save.status, counts.total) };
}

export interface ComponentizeButtonProps {
  /** The group the properties are of. */
  node: GroupNode;
}

/** **Componentizar** (secondary) in the properties of a group, with its dialog. Nothing without `workflows.edit`. */
export function ComponentizeButton({ node }: ComponentizeButtonProps) {
  const { group, reason } = useComponentizeState(node.id);
  const [open, setOpen] = useState(false);
  if (!group) return null;
  return (
    <div className="fc-componentize-action">
      <Button variant="secondary" disabledReason={reason ?? undefined} showReason="beside" onClick={() => setOpen(true)}>
        {COMPONENTIZE_ACTION}
      </Button>
      {open ? <ComponentizeDialog group={group} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

export interface ComponentizeMenu {
  /** The item of the node's menu, or `null` when Componentizar is not offered for it. */
  item: MenuItem | null;
  /** The dialog, to render beside the menu while it is open. */
  dialog: ReactNode;
}

/** **Componentizar** in the menu of a group's node, with the dialog it opens. */
export function useComponentizeMenu(nodeId: string): ComponentizeMenu {
  const { group, reason } = useComponentizeState(nodeId);
  const [open, setOpen] = useState(false);
  if (!group) return { item: null, dialog: null };
  return {
    item: { label: COMPONENTIZE_ACTION, onSelect: () => setOpen(true), disabledReason: reason ?? undefined },
    dialog: open ? <ComponentizeDialog group={group} onClose={() => setOpen(false)} /> : null,
  };
}
