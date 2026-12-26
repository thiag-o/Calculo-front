import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogClose, FieldMessage, Label, Notice, Text, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import {
  DISMISS_NOTE,
  EMPTY_BLOCKED_GROUP_REASON,
  EMPTY_GROUP_REASON,
  JUSTIFICATION_MAX_LENGTH,
  JUSTIFICATION_MIN_LENGTH,
  LONG_JUSTIFICATION_REASON,
  SENDING_REASON,
  SHORT_JUSTIFICATION_REASON,
  dismissErrorMessage,
  dismissTitle,
  dismissalBody,
  justificationLength,
  refusedKeys,
  refusedText,
  scopeText,
  selectionDismissReason,
  targetBlocked,
  targetCount,
  type DismissTarget,
} from './messages';
import { isStorageUnavailable } from '../reprocessing/messages';
import { useDismissRecords, type DismissalResult } from './queries';
import './dismissals.css';

export interface DismissDialogProps {
  executionId: string;
  /** What is ignored: one error group or the chosen records with error. */
  target: DismissTarget;
  /** Called on close without ignoring (Cancelar, Esc or "Fechar"). Never while the request is sent. */
  onClose: () => void;
  /** Called with the answer once the records were ignored: the caller closes the dialog. */
  onDismissed: (result: DismissalResult) => void;
  /**
   * Called with the keys a `409 record_not_failed` refused (a choice by keys): the caller takes them out of the choice and out
   * of `target`, so the next try does not repeat the refusal. Without it, the modal only tells how many were refused.
   */
  onRefused?: (resultKeys: readonly string[]) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
  /**
   * Whether the person may still ignore (the permission or the state of the execution can change while the modal is open).
   * When it turns `false` the modal closes through `onClose`, unless a request is on its way: its answer still lands.
   */
  allowed?: boolean;
}

/**
 * The modal **Ignorar com justificativa** (E11-21; estilos §7.7, "Modal de confirmação com motivo"): "Ignorar 12 registros com
 * erro?", the scope (the error group or the chosen records), the **Justificativa** (required, 10 to 500 code points of the trimmed text, with the
 * counter) and the note "Não dá para desfazer. Fica registrado quem, quando e por quê.". The main button, in red, says why it
 * is disabled, beside it. Sends `{error_group, justification}` or `{result_keys, justification}`; the `409 record_not_failed`
 * shows the text of the API. Locked while the request is sent (ADR 0064). Mount it only while open; needs `ApiProvider`,
 * `QueryClientProvider` and `FluxoRoot`.
 */
export function DismissDialog({ executionId, target, onClose, onDismissed, onRefused, focusOnClose, allowed = true }: DismissDialogProps) {
  const formId = useId();
  const reasonId = useId();
  const countId = useId();
  const errorId = useId();
  const queryClient = useQueryClient();
  const dismiss = useDismissRecords(executionId);
  const sending = dismiss.isPending;
  const [justification, setJustification] = useState('');
  const trimmed = justification.trim();
  const length = justificationLength(justification);
  const [retryOf, setRetryOf] = useState<{ error: Error } | null>(null);

  useEffect(() => {
    if (!allowed && !sending) onClose();
  }, [allowed, sending, onClose]);

  const total = targetCount(target);
  // What was chosen at the opening: once every key is refused, the target no longer says whether they were blocked (E13-48).
  const [onlyBlocked] = useState(() => targetCount(target) > 0 && targetBlocked(target) === targetCount(target));
  const blocked = total === 0 ? Number(onlyBlocked) : targetBlocked(target);
  const keysReason = target.kind === 'keys' ? selectionDismissReason(target.resultKeys.length, blocked) : undefined;
  const emptyReason =
    target.kind === 'group' && total === 0
      ? target.code === 'dependency_blocked'
        ? EMPTY_BLOCKED_GROUP_REASON
        : EMPTY_GROUP_REASON
      : undefined;
  const lengthReason =
    length < JUSTIFICATION_MIN_LENGTH ? SHORT_JUSTIFICATION_REASON : length > JUSTIFICATION_MAX_LENGTH ? LONG_JUSTIFICATION_REASON : undefined;
  const reason = keysReason ?? emptyReason ?? lengthReason;

  // While **Tentar de novo** sends again the mutation drops its error: the one it answers stays on screen, so the button stays
  // where the focus is (busy), and the note goes away with the answer.
  const shownError = sending && retryOf ? retryOf.error : dismiss.error;
  const failure = shownError ? dismissErrorMessage(shownError) : null;
  const fieldError = failure?.justification;
  const refused = refusedKeys(shownError).length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  function send(retried: Error | null = null) {
    if (sending || reason) return;
    setRetryOf(retried ? { error: retried } : null);
    dismiss.mutate(dismissalBody(target, trimmed), {
      onSettled: () => setRetryOf(null),
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) closes nothing (ADR 0015).
      onSuccess: (result, _body, mark) => {
        if (isSameSessionData(queryClient, mark)) onDismissed(result);
      },
      onError: (error, _body, mark) => {
        const refusedNow = refusedKeys(error);
        if (refusedNow.length > 0 && target.kind === 'keys' && isSameSessionData(queryClient, mark)) onRefused?.(refusedNow);
      },
    });
  }

  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the request is sent: closing now would lose the answer and invite a second one (ADR 0064).
        if (!open && !sending) onClose();
      }}
      title={dismissTitle(total, total === 0 && target.kind === 'group' ? Number(target.code === 'dependency_blocked') : blocked)}
      description={DISMISS_NOTE}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={sending ? SENDING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button type="submit" form={formId} variant="danger" loading={sending} disabledReason={reason} showReason="beside">
            Ignorar com justificativa
          </Button>
        </>
      }
    >
      <form id={formId} className="fc-dismiss-form" onSubmit={submit} noValidate>
        <Text as="p" variant="label-14">
          {scopeText(target, onlyBlocked)}
        </Text>
        <div className="fc-field">
          <Label htmlFor={reasonId}>Justificativa</Label>
          <textarea
            id={reasonId}
            className="fc-dismiss-reason"
            rows={3}
            value={justification}
            aria-required="true"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? `${errorId} ${countId}` : countId}
            onChange={(event) => {
              setJustification(event.target.value);
              // What was typed again answers the message under the field.
              if (fieldError) dismiss.reset();
            }}
          />
          {fieldError ? (
            <FieldMessage id={errorId} type="error">
              {fieldError}
            </FieldMessage>
          ) : null}
          <FieldMessage id={countId}>{`${length}/${JUSTIFICATION_MAX_LENGTH} caracteres`}</FieldMessage>
        </div>
        {failure && !fieldError ? (
          <Notice
            type="error"
            title={failure.title}
            actions={
              // The storage was down (D202): nothing was dismissed, so the same request (same justification) goes again.
              isStorageUnavailable(shownError) ? (
                <Button size="small" loading={sending} onClick={() => send(dismiss.error)}>
                  Tentar de novo
                </Button>
              ) : undefined
            }
          >
            {failure.message}
            {refused > 0 ? ` ${refusedText(refused, target.kind === 'keys' && onRefused !== undefined)}` : ''}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
