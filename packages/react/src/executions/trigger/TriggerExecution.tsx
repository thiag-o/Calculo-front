import { useRef, useState } from 'react';
import { Button, type ButtonSize, type ButtonVariant } from '../../design-system';
import { useSession } from '../../session';
import type { Execution } from '../api';
import { NO_PUBLISHED_REASON } from './messages';
import { useWorkflowForTrigger } from './queries';
import { TriggerExecutionDialog } from './TriggerExecutionDialog';

/** Permission to trigger batch executions. */
export const TRIGGER_PERMISSION = 'executions.trigger';

/** Permission to read the workflow: the published version it runs comes from it, for the button and for the dialog. */
const WORKFLOW_VIEW_PERMISSION = 'workflows.view';

export interface TriggerExecutionProps {
  workflowId: string;
  /** Called with the new execution, after the dialog closes: the caller opens the execution panel (E6-19). */
  onTriggered: (execution: Execution) => void;
  /**
   * The number of the published version, for a host that already read the workflow (the Overview): `null` without one. The
   * button then does not read the workflow again; the dialog still reads it when it opens.
   */
  publishedVersion?: number | null;
  /** Opens the panel of an execution of the same scope listed in the note of a scope already delivered (E7-22). */
  onOpenExecution?: (id: string) => void;
  /** Default: `secondary` (the main action of the area is usually another one, like "Abrir editor"). */
  variant?: ButtonVariant;
  /** Default: `default` (32px). */
  size?: ButtonSize;
}

/**
 * The "Executar lote" button and its dialog (E6-19, E10-32), for the editor header, the workflow Overview and the workflow
 * execution list. It runs the published version: without one, the button is disabled with "Publique uma versão para
 * executar o lote.". Without `executions.trigger` or without `workflows.view` (the version comes from the workflow), nothing is
 * shown. Needs `ApiProvider`, `QueryClientProvider` and
 * `FluxoRoot`.
 */
export function TriggerExecution({
  workflowId,
  onTriggered,
  onOpenExecution,
  publishedVersion,
  variant = 'secondary',
  size = 'default',
}: TriggerExecutionProps) {
  const session = useSession();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const allowed = session.hasPermission(TRIGGER_PERMISSION) && session.hasPermission(WORKFLOW_VIEW_PERMISSION);
  // Only a workflow read without a published version disables the button; while it loads (or fails to) the dialog tells.
  const workflow = useWorkflowForTrigger(workflowId, { enabled: allowed && publishedVersion === undefined });
  const noVersion = publishedVersion === undefined ? workflow.data?.published_version === null : publishedVersion === null;

  if (!allowed) return null;

  return (
    <>
      <Button
        ref={button}
        variant={variant}
        size={size}
        disabledReason={noVersion ? NO_PUBLISHED_REASON : undefined}
        onClick={() => setOpen(true)}
      >
        Executar lote
      </Button>
      {open ? (
        <TriggerExecutionDialog
          workflowId={workflowId}
          focusOnClose={button}
          onClose={() => setOpen(false)}
          onOpenExecution={onOpenExecution}
          onTriggered={(execution) => {
            setOpen(false);
            onTriggered(execution);
          }}
        />
      ) : null}
    </>
  );
}
