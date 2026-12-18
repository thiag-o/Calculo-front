import { Button, Notice } from '../../../design-system';
import { useWorkflow } from '../../../workflows';
import type { ComponentNode } from '../../definition';
import { useDraftEditor } from '../../draft';
import { OPEN_COMPONENT_ACTION } from '../node/messages';
import { openComponent, useComponentNavigation } from '../node/navigation';
import { publishFirstText } from './messages';
import './componentize.css';

export interface ComponentizedNoticeProps {
  /** The instance whose properties are open. */
  node: ComponentNode;
}

/**
 * "Publique Pontuação da campanha e escolha a versão aqui." with **Abrir componente** (E12-27, D245): in the properties of any
 * instance without a version (just componentized, or inserted before the function was published). The name is the one of the
 * componentization when this node came from it, else the workflow's. **Abrir componente** leads to the editor of the function,
 * where it is published (without a navigation from the module, the action is not offered).
 */
export function ComponentizedNotice({ node }: ComponentizedNoticeProps) {
  const { componentized } = useDraftEditor();
  const navigation = useComponentNavigation();
  const workflow = useWorkflow(node.ref.workflow_id);
  if (node.ref.version !== null) return null;
  const name = componentized?.nodeId === node.id ? componentized.name : (workflow.data?.name ?? node.name);
  return (
    <Notice
      type="warning"
      actions={
        navigation ? (
          <Button size="small" onClick={() => openComponent(navigation, node.ref)}>
            {OPEN_COMPONENT_ACTION}
          </Button>
        ) : undefined
      }
    >
      {publishFirstText(name)}
    </Notice>
  );
}
