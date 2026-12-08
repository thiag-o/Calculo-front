import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { ApiError } from '../../api';
import { Button, Dialog, DialogClose, FieldMessage, Label, Notice, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { decisionErrorMessage, REASON_MAX_LENGTH, REASON_REQUIRED, RETURNING_REASON, versionLabel } from './messages';
import { useReturnVersion, type WorkflowVersion } from './queries';

/** Why **Devolver** stays disabled once the API says the version was already decided. */
const DECIDED_REASON = 'Esta versão já foi decidida';

export interface ReturnVersionDialogProps {
  version: WorkflowVersion;
  /** Called on close without returning (Cancelar, Esc or "Fechar"). Never while the return is on its way. */
  onClose: () => void;
  /** Called with the returned version; it is already in the cache. */
  onReturned: (version: WorkflowVersion) => void;
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * **Devolver** (E10-30; estilos.md §7.7, "modal de confirmação com motivo"): the **Motivo**, required (no blank text), up to
 * 500 characters with the counter, sent as `{reason}`; it goes to whoever sent the version. The main button says why it is
 * disabled, beside it. While the return is on its way the dialog is locked (ADR 0064). A `409 version_not_in_review` shows the
 * API text, and the screen behind is read again. Mount it only while open.
 */
export function ReturnVersionDialog({ version, onClose, onReturned, focusOnClose }: ReturnVersionDialogProps) {
  const formId = useId();
  const fieldId = useId();
  const countId = useId();
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();
  const mutation = useReturnVersion(version.workflow_id, version.number);
  const pending = mutation.isPending;
  const trimmed = reason.trim();
  const decided = mutation.error instanceof ApiError && mutation.error.code === 'version_not_in_review';

  return (
    <Dialog
      open
      title="Devolver versão"
      description={`A ${versionLabel(version.number)} volta para quem enviou, com o motivo. O número dela não é usado de novo.`}
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the return is on its way: closing now would hide its answer.
        if (!open && !pending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={pending ? RETURNING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            loading={pending}
            disabledReason={decided ? DECIDED_REASON : trimmed === '' ? REASON_REQUIRED : undefined}
            showReason="beside"
          >
            Devolver
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="fc-version-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed === '' || pending || decided) return;
          mutation.mutate(trimmed, {
            // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
            onSuccess: (returned, _reason, mark) => {
              if (isSameSessionData(queryClient, mark)) onReturned(returned);
            },
          });
        }}
      >
        <div className="fc-field">
          <Label htmlFor={fieldId}>Motivo</Label>
          <textarea
            id={fieldId}
            className="fc-version-textarea"
            rows={3}
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            aria-required="true"
            aria-describedby={countId}
            onChange={(event) => setReason(event.target.value)}
          />
          <FieldMessage id={countId}>{`${reason.length}/${REASON_MAX_LENGTH} caracteres`}</FieldMessage>
        </div>
        {mutation.error ? (
          <Notice type="error" title="Não foi possível devolver a versão">
            {decisionErrorMessage(mutation.error)}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
