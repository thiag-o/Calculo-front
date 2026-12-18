import { Button, Notice } from '../../../design-system';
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
 * "Publique Pontuação da campanha e escolha a versão aqui." with **Abrir componente** (E12-27): in the properties of the
 * component that a group just became, until a version is chosen. Nothing for any other instance. **Abrir componente** leads to
 * the editor of the function, where it is published (without a navigation from the module, the action is not offered).
 */
export function ComponentizedNotice({ node }: ComponentizedNoticeProps) {
  const { componentized } = useDraftEditor();
  const navigation = useComponentNavigation();
  if (!componentized || componentized.nodeId !== node.id || node.ref.version !== null) return null;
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
      {publishFirstText(componentized.name)}
    </Notice>
  );
}
