import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api';
import { Notice, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { JustificationDialog } from './JustificationDialog';
import { DELETING_REASON } from './messages';
import { useDeleteTestCase, type TestCase } from './queries';

export interface DeleteTestCaseDialogProps {
  workflowId: string;
  test: TestCase;
  /** Called on close without deleting (Cancelar, Esc or "Fechar"). */
  onClose: () => void;
  /** Called after deleting; the caller closes the dialog. */
  onDeleted: () => void;
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * **Apagar** a test (E10-27): always with the justification (Q16). The dangerous action is red (estilos.md §7.7). The
 * history of the test stays, and the versions already sent keep their copy. Locked while the request is in flight (ADR
 * 0064). Errors with the API text; a test someone else already deleted leaves the list.
 */
export function DeleteTestCaseDialog({ workflowId, test, onClose, onDeleted, focusOnClose }: DeleteTestCaseDialogProps) {
  const queryClient = useQueryClient();
  const deletion = useDeleteTestCase(workflowId);
  const [justification, setJustification] = useState('');
  const error = deletion.error;

  return (
    <JustificationDialog
      title="Apagar teste"
      description={`${test.name} sai dos testes deste workflow. O histórico dele continua, e as versões já enviadas guardam a cópia delas.`}
      confirmLabel="Apagar teste"
      danger
      value={justification}
      onChange={setJustification}
      onClose={onClose}
      pending={deletion.isPending}
      pendingReason={DELETING_REASON}
      focusOnClose={focusOnClose}
      error={error ? <Notice type="error">{error instanceof ApiError ? error.message : 'Não foi possível apagar o teste. Tente de novo em instantes.'}</Notice> : null}
      onConfirm={(text) =>
        deletion.mutate(
          { testId: test.id, justification: text },
          {
            // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) changes nothing (ADR 0015).
            onSuccess: (_data, _variables, mark) => {
              if (isSameSessionData(queryClient, mark)) onDeleted();
            },
          },
        )
      }
    />
  );
}
