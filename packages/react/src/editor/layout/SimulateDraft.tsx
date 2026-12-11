import { useRef, useState } from 'react';
import { Button } from '../../design-system';
import { SimulationDialog, type SimulationDialogProps } from '../../executions';

export interface SimulateDraftProps {
  workflowId: string;
  /** Why it cannot run now (estilos.md §14); `undefined` when it can. */
  disabledReason?: string;
  /** Called with the new simulation (`pending`) after the dialog closes: the caller opens its panel. */
  onSimulated: SimulationDialogProps['onSimulated'];
}

/**
 * **Simular** (E11-16): a secondary button of the editor bar, between **Rodar testes** and **Enviar para revisão**. It opens
 * the dialog of the saved draft; disabled with the reason ("Salvando…", "Resolva 1 problema para simular."). The focus goes
 * back to the button when the dialog closes.
 */
export function SimulateDraft({ workflowId, disabledReason, onSimulated }: SimulateDraftProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button ref={button} className="fc-editor-bar-action" disabledReason={disabledReason} onClick={() => setOpen(true)}>
        Simular
      </Button>
      {open ? (
        <SimulationDialog
          workflowId={workflowId}
          target={{ kind: 'draft' }}
          focusOnClose={button}
          onClose={() => setOpen(false)}
          onSimulated={(execution) => {
            setOpen(false);
            onSimulated(execution);
          }}
        />
      ) : null}
    </>
  );
}
