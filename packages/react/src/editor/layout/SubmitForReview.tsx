import { useRef, useState } from 'react';
import { Button } from '../../design-system';
import { SubmitVersionDialog, type WorkflowVersion } from '../../workflows';

export interface SubmitForReviewProps {
  workflowId: string;
  /** The revision of the saved draft that becomes the version. */
  revision: number;
  /** Why it cannot be sent now (estilos.md §14), shown beside the button; `undefined` when it can. */
  disabledReason?: string;
  /** Called with the new version after the dialog closes. */
  onSubmitted: (version: WorkflowVersion) => void;
}

/**
 * **Enviar para revisão** (E10-26): the main action of the editor bar. Disabled with the reason beside it; otherwise it opens
 * the dialog of the version (`SubmitVersionDialog`, F175), which sends the saved revision with the message. The focus goes
 * back to the button when the dialog closes.
 */
export function SubmitForReview({ workflowId, revision, disabledReason, onSubmitted }: SubmitForReviewProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button ref={button} variant="primary" disabledReason={disabledReason} showReason="beside" onClick={() => setOpen(true)}>
        Enviar para revisão
      </Button>
      {open ? (
        <SubmitVersionDialog
          workflowId={workflowId}
          revision={revision}
          focusOnClose={button}
          onClose={() => setOpen(false)}
          onSubmitted={(version) => {
            setOpen(false);
            onSubmitted(version);
          }}
        />
      ) : null}
    </>
  );
}
