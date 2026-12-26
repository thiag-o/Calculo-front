import { Button, Notice } from '../../design-system';
import { OPEN_COMPONENT_ACTION, publishToTestText } from './messages';
import type { MissingVersion } from './missingVersion';

export interface MissingVersionNoticeProps {
  missing: MissingVersion;
  /** Opens the editor of the function, where it is published; without it there is no **Abrir componente**. */
  onOpenComponent?: (workflowId: string) => void;
}

/** "Publique X e escolha a versão para usar os testes." (D324): one notice instead of the errors the lack causes. */
export function MissingVersionNotice({ missing, onOpenComponent }: MissingVersionNoticeProps) {
  return (
    <Notice
      type="warning"
      actions={
        onOpenComponent ? (
          <Button size="small" onClick={() => onOpenComponent(missing.workflowId)}>
            {OPEN_COMPONENT_ACTION}
          </Button>
        ) : undefined
      }
    >
      {publishToTestText(missing.name)}
    </Notice>
  );
}
