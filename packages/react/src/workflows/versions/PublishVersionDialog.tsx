import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api';
import { Button, Dialog, DialogClose, Notice, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { useWorkflow } from '../queries';
import { decisionErrorMessage, PUBLISHING_REASON, versionLabel } from './messages';
import { usePublishVersion, type WorkflowVersion } from './queries';

/** Why **Publicar versão** stays disabled once the API says the version is not approved. */
const NOT_APPROVED_REASON = 'Esta versão não está aprovada';

export interface PublishVersionDialogProps {
  version: WorkflowVersion;
  /** Called on close without publishing (Cancelar, Esc or "Fechar"). Never while the publication is on its way. */
  onClose: () => void;
  /** Called with the published version; it is already in the cache, and the one it replaced is read again. */
  onPublished: (version: WorkflowVersion) => void;
  focusOnClose?: DialogProps['focusOnClose'];
}

/** What the publication changes: "A v1 deixa de rodar. A v2 passa a ser a versão dos lotes e dos agendamentos." */
export function publishText(number: number, current: number | null): string {
  const next = `A ${versionLabel(number)} passa a ser a versão dos lotes e dos agendamentos.`;
  return current === null || current === number ? next : `A ${versionLabel(current)} deixa de rodar. ${next}`;
}

/**
 * The confirmation of **Publicar versão** (E10-30): what stops running and what starts (the version published now, read from
 * the workflow; while it loads or fails, only what starts). While the publication is on its way the dialog is locked (ADR 0064).
 * A `409 version_not_approved` shows the API text, and the screen behind is read again. Mount it only while open.
 */
export function PublishVersionDialog({ version, onClose, onPublished, focusOnClose }: PublishVersionDialogProps) {
  const workflow = useWorkflow(version.workflow_id);
  const queryClient = useQueryClient();
  const mutation = usePublishVersion(version.workflow_id, version.number);
  const pending = mutation.isPending;
  // The version that stops running comes from the workflow as it is now: while it is read again, or when it could not be read, the
  // text does not name one (the one cached, or the base of this version, may no longer be the published one).
  const current = workflow.data && !workflow.isFetching && !workflow.isError ? (workflow.data.published_version?.number ?? null) : null;
  const notApproved = mutation.error instanceof ApiError && mutation.error.code === 'version_not_approved';

  return (
    <Dialog
      open
      title="Publicar versão"
      description={publishText(version.number, current)}
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the publication is on its way: closing now would hide its answer.
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={pending ? PUBLISHING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            loading={pending}
            disabledReason={notApproved ? NOT_APPROVED_REASON : undefined}
            showReason="beside"
            onClick={() => {
              if (pending) return;
              mutation.mutate(undefined, {
                // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
                onSuccess: (published, _none, mark) => {
                  if (isSameSessionData(queryClient, mark)) onPublished(published);
                },
              });
            }}
          >
            Publicar versão
          </Button>
        </>
      }
    >
      {mutation.error ? (
        <Notice type="error" title="Não foi possível publicar a versão">
          {decisionErrorMessage(mutation.error)}
        </Notice>
      ) : null}
    </Dialog>
  );
}
