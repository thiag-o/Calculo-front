// The menu of a block or group on the canvas (E5-19): Agrupar, Desagrupar, "Mover para o grupo…", "Tirar do grupo" and
// recolher e expandir. One menu open at a time; the canvas keeps which one and builds its items when it opens. The mouse
// opens it by the "Mais ações" button or the right click; the keyboard, by Shift + F10 on the focused node.
import { createContext, useContext } from 'react';
import { Button, Menu, type MenuItem } from '../../design-system';
import { MoreIcon, UNGROUP_ACTION } from '../groups';
// The sub-folder, not the sub-vertical's index: its `node/` imports `groups`, which would close a cycle.
import { useComponentizeMenu } from '../component-instance/componentize';

export interface NodeMenuState {
  /** The node whose menu is open. */
  openId: string | null;
  setOpenId: (id: string | null) => void;
  /** The items of a node's menu, from the latest definition. */
  itemsFor: (id: string) => MenuItem[];
}

export const NodeMenuContext = createContext<NodeMenuState | null>(null);

/** The "Mais ações" button and the menu of a node. Nothing in read-only (the canvas gives no state). */
export function NodeMenu({ id, name }: { id: string; name: string }) {
  const state = useContext(NodeMenuContext);
  const componentize = useComponentizeMenu(id);
  if (!state) return null;
  const open = state.openId === id;
  return (
    <span className="fc-canvas-node-menu nodrag">
      <Menu
        open={open}
        onOpenChange={(next) => state.setOpenId(next ? id : null)}
        items={open ? withComponentize(state.itemsFor(id), componentize.item) : []}
        trigger={
          <Button
            variant="ghost"
            size="small"
            iconOnly
            label={`Mais ações de ${name}`}
            icon={<MoreIcon size={14} />}
            // The keyboard reaches the node itself (Tab passes through the nodes) and opens this menu with Shift + F10.
            tabIndex={-1}
          />
        }
      />
      {componentize.dialog}
    </span>
  );
}

/** Componentizar (only on a group's menu) goes right after Desagrupar, or last when the canvas gave no Desagrupar. */
function withComponentize(items: MenuItem[], componentize: MenuItem | null): MenuItem[] {
  if (!componentize) return items;
  const after = items.findIndex((item) => 'label' in item && item.label === UNGROUP_ACTION);
  return after < 0 ? [...items, componentize] : [...items.slice(0, after + 1), componentize, ...items.slice(after + 1)];
}
