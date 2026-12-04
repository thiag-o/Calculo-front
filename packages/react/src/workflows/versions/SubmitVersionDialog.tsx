import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, DialogClose, FieldMessage, Notice, Text, TextField, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { RunSummary, useTestRun } from '../../test-cases';
import { WorkflowDiff } from '../description';
import { MESSAGE_MAX_LENGTH, MESSAGE_REQUIRED, SENDING_REASON, submitErrorMessage } from './messages';
import { useSubmitVersion, type WorkflowVersion } from './queries';

export interface SubmitVersionDialogProps {
  workflowId: string;
  /** The revision of the saved draft that becomes the version (the editor knows it). */
  revision: number;
  /** Called on close without sending (Cancelar, Esc or "Fechar"). Never while the version is sent. */
  onClose: () => void;
  /** Called with the new version (`in_review`), already in the cache: the caller closes the dialog and says it was sent. */
  onSubmitted: (version: WorkflowVersion) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * **Enviar para revisão** (E10-26): the **Mensagem** of the version (1 to 200 characters, with the counter and the example
 * "Ajusta fator da categoria A para 0,20"), what changes (the diff of the draft against the published version) and the last run
 * of the tests of that revision, when the editor ran them. Sends `{revision, message}`; the `409` (`test_cases_failing`,
 * `version_open`, `draft_conflict`, `draft_has_problems`) show the API text and the dialog stays. While the version is sent the
 * dialog is locked (ADR 0064). Mount it only while open; needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function SubmitVersionDialog({ workflowId, revision, onClose, onSubmitted, focusOnClose }: SubmitVersionDialogProps) {
  const formId = useId();
  const countId = useId();
  const changesId = useId();
  const testsId = useId();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const submit = useSubmitVersion(workflowId);
  // The run of this revision, if the editor already ran it (shared by the cache key); this dialog never runs the tests.
  const { run } = useTestRun(workflowId, { kind: 'draft', revision });
  const sending = submit.isPending;
  const trimmed = message.trim();
  const error = submit.error ? submitErrorMessage(submit.error) : null;

  return (
    <Dialog
      open
      title="Enviar para revisão"
      description="A versão nova vai para quem aprova, com a mensagem, o que muda e o resultado dos testes."
      focusOnClose={focusOnClose}
      className="fc-version-submit"
      onOpenChange={(open) => {
        // Locked while the version is sent: closing now would hide the answer and invite a second one (ADR 0064).
        if (!open && !sending) onClose();
      }}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={sending ? SENDING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            variant="primary"
            type="submit"
            form={formId}
            loading={sending}
            disabledReason={trimmed === '' ? MESSAGE_REQUIRED : undefined}
            showReason="beside"
          >
            Enviar para revisão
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
          if (trimmed === '' || sending) return;
          submit.mutate(
            { revision, message: trimmed },
            {
              // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
              onSuccess: (version, _body, mark) => {
                if (isSameSessionData(queryClient, mark)) onSubmitted(version);
              },
            },
          );
        }}
      >
        <div className="fc-version-message">
          <TextField
            label="Mensagem"
            autoComplete="off"
            maxLength={MESSAGE_MAX_LENGTH}
            placeholder="Ajusta fator da categoria A para 0,20"
            value={message}
            aria-required="true"
            aria-describedby={countId}
            tooltip="Uma frase curta, como um commit: o que a versão muda."
            error={error?.field}
            onChange={(event) => {
              setMessage(event.target.value);
              // The error of the field is about what was sent: it goes away once the message changes.
              if (error?.field !== undefined) submit.reset();
            }}
          />
          <FieldMessage id={countId}>{`${message.length}/${MESSAGE_MAX_LENGTH} caracteres`}</FieldMessage>
        </div>
        <section className="fc-version-submit-part" aria-labelledby={changesId}>
          <Text as="h3" variant="heading-14" id={changesId} className="fc-versions-heading">
            O que muda
          </Text>
          <div className="fc-version-submit-diff">
            <WorkflowDiff workflowId={workflowId} target={{ kind: 'draft' }} />
          </div>
        </section>
        <section className="fc-version-submit-part" aria-labelledby={testsId}>
          <Text as="h3" variant="heading-14" id={testsId} className="fc-versions-heading">
            Testes
          </Text>
          {run ? (
            <RunSummary run={run} />
          ) : (
            <Text as="p" variant="label-14" emphasis="secondary" className="fc-versions-heading">
              Os testes rodam de novo no envio; com algum falhando, a versão não é enviada.
            </Text>
          )}
        </section>
        {error && error.field === undefined ? (
          <Notice type="error" title={error.title}>
            <p className="fc-versions-heading">{error.message}</p>
            {error.problems.length > 0 ? (
              <ul className="fc-version-problems">
                {error.problems.map((problem, index) => (
                  <li key={index}>{problem}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
