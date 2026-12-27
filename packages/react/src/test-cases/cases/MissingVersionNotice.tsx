import { useRef, useState, type ReactNode, type Ref } from 'react';
import { Button, Dialog, DialogClose, Notice } from '../../design-system';
import { OPEN_COMPONENT_ACTION, SAVING_REASON, publishToTestText } from './messages';
import type { MissingVersion } from './missingVersion';

export interface MissingVersionNoticeProps {
  missing: MissingVersion;
  /** Opens the editor of the function, where it is published; without it there is no **Abrir componente**. */
  onOpenComponent?: (workflowId: string) => void;
  /** The **Abrir componente** button, to give it the focus back. */
  buttonRef?: Ref<HTMLButtonElement>;
  /** The test of the dialog is being saved: **Abrir componente** waits (ADR 0064). */
  saving?: boolean;
}

/** "Publique X e escolha a versão para usar os testes." (D324): one notice instead of the errors the lack causes. */
export function MissingVersionNotice({ missing, onOpenComponent, buttonRef, saving = false }: MissingVersionNoticeProps) {
  return (
    <Notice
      type="warning"
      actions={
        onOpenComponent ? (
          <Button
            ref={buttonRef}
            size="small"
            disabledReason={saving ? SAVING_REASON : undefined}
            onClick={() => onOpenComponent(missing.workflowId)}
          >
            {OPEN_COMPONENT_ACTION}
          </Button>
        ) : undefined
      }
    >
      {publishToTestText(missing.name)}
    </Notice>
  );
}

export interface LeaveToComponentOptions {
  onOpenComponent: ((workflowId: string) => void) | undefined;
  /** The dialog has a name or a line that leaving would drop. */
  changed: boolean;
}

/**
 * **Abrir componente** of the notice inside a dialog of a test: with changes to lose it asks "Descartar as mudanças?" first.
 * The focus goes back to the button by its ref, not to `document.activeElement`: Safari does not focus a clicked button.
 * `notice` goes to the notice and `confirmation` is rendered inside the dialog of the test.
 */
export function useLeaveToComponent({ onOpenComponent, changed }: LeaveToComponentOptions): {
  notice: Pick<MissingVersionNoticeProps, 'onOpenComponent' | 'buttonRef'>;
  confirmation: ReactNode;
} {
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  if (!onOpenComponent) return { notice: {}, confirmation: null };

  return {
    notice: {
      buttonRef: openButton,
      onOpenComponent: (workflowId) => (changed ? setLeavingTo(workflowId) : onOpenComponent(workflowId)),
    },
    confirmation:
      leavingTo === null ? null : (
        <Dialog
          open
          title="Descartar as mudanças?"
          description="Abrir o componente fecha este teste, e o que você preencheu se perde."
          focusOnClose={openButton}
          onOpenChange={(open) => {
            if (!open) setLeavingTo(null);
          }}
          actions={
            <>
              <DialogClose>
                <Button>Continuar editando</Button>
              </DialogClose>
              <Button variant="danger" onClick={() => onOpenComponent(leavingTo)}>
                Descartar e abrir
              </Button>
            </>
          }
        />
      ),
  };
}
