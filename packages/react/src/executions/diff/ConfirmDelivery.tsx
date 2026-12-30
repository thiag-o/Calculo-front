import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ApiError, type Schemas } from '../../api';
import { Button, Dialog, DialogClose, Notice } from '../../design-system';
import { isSameSessionData, sessionDataMark } from '../../session';
import { useCancelExecution, type Execution } from '../api';
import { shortDateTime } from '../list/format';
import { confirmDescription, confirmTitle } from './labels';
import { isStorageUnavailable, pendingExecutionOf } from '../reprocessing/messages';
import {
  CANCELLING_PENDING_REASON,
  CONFIRMING_REASON,
  PREVIOUS_VALUES_CODE,
  confirmErrorMessage,
  isOutdated,
  outdatedOriginExecutionId,
  reprocessCancelErrorMessage,
} from './messages';
import { useConfirmDelivery, useExecutionDiff, type DiffCounts } from './queries';
import './diff.css';

/**
 * What **Reprocessar** hands over once the outdated reprocessing is cancelled (D63): the execution it came from and the
 * version it ran, so that whoever mounts the band opens the reprocessing dialog filled in (nothing is triggered by itself).
 */
export interface ReprocessAgain {
  /** The execution the cancelled reprocessing came from: a new reprocessing starts from it, never from a cancelled one. */
  origin: Schemas['ExecutionOrigin'];
  /** The version the cancelled reprocessing ran (the published one when it was triggered). */
  version: number | null;
}

/**
 * The refusals of the confirmation that leave the execution waiting and show in the band, not in the dialog:
 * - `outdated` (`409 reprocessing_outdated`) and `unavailable` (`409 previous_values_unavailable`): confirming again would
 *   fail the same way, so **Confirmar entrega** goes and the band offers what is left (**Reprocessar**, **Cancelar**). When
 *   an origin delivered again (`outdated_origin`, E14-12), also **Abrir execução** with the execution of that origin;
 * - `pending` (`409 reprocessing_pending`): another reprocessing of the period is going; **Confirmar entrega** stays for later
 *   and the note offers **Abrir execução** with it (`pending_execution`).
 */
interface Refusal {
  kind: 'outdated' | 'unavailable' | 'pending';
  message: string;
  /** What **Abrir execução** opens: the reprocessing that waits (`pending`) or the execution of the origin (`outdated`). */
  executionId: string | null;
}

function refusalOf(error: unknown): Refusal | null {
  if (isOutdated(error)) return { kind: 'outdated', message: error.message, executionId: outdatedOriginExecutionId(error) };
  if (error instanceof ApiError && error.code === PREVIOUS_VALUES_CODE) return { kind: 'unavailable', message: error.message, executionId: null };
  const pending = pendingExecutionOf(error);
  return pending && error instanceof ApiError ? { kind: 'pending', message: error.message, executionId: pending.id } : null;
}

const CONFIRM_FAILED_TITLE ='Não foi possível confirmar a entrega';
const CANCEL_FAILED_TITLE = 'Não foi possível cancelar';

const STATE_NOTICE_UNKNOWN =
  'Não foi possível ler se esta entrega mexe no Estado. Se a execução de origem aplicou Estado, ele não muda; depois de confirmar, o Fluxo propõe um ajuste.';

const NO_COUNTS: DiffCounts = { changed: 0, equal: 0, new: 0, not_in_result: 0, failed: 0 };

export interface AwaitingConfirmationProps {
  /**
   * A reprocessing. The band shows only in `awaiting_confirmation`; the dialog stays open after the execution leaves it
   * (another person confirmed or cancelled, the deadline passed), with the error that says so.
   */
  execution: Execution;
  /** With `executions.reprocess`: **Confirmar entrega** and the cancel. Without it, the band says who may confirm. */
  canConfirm: boolean;
  /**
   * The cancel of the execution ("Cancelar", secondary): the panel's own button, which opens its cancel dialog (the one of
   * E6-21). Shown beside **Confirmar entrega** and, after a `409 reprocessing_outdated`, in the note of the error. The
   * button calls `beforeRequest` when pressed: the error of a failed **Reprocessar** goes away, since the person now cancels
   * through the dialog, which shows its own errors.
   */
  cancelAction?: (beforeRequest: () => void) => ReactNode;
  /**
   * **Reprocessar** again, after a `409 reprocessing_outdated` (E11-19, D63): the button cancels this reprocessing (one
   * pending per period) and, once the cancel succeeds, calls this with the origin and the version. The reprocessing dialog
   * is not part of the diff (E11-18), so whoever mounts the band opens it; without this, the note offers only the cancel.
   * A failed cancel does not call it: the error shows, even when the execution left `awaiting_confirmation` meanwhile.
   */
  onReprocessAgain?: (request: ReprocessAgain) => void;
  /**
   * Opens the panel of an execution: with it, **Abrir execução** shows after a `409 reprocessing_pending` (the reprocessing
   * that waits) and after a `409 reprocessing_outdated` with `outdated_origin` (the execution of the origin, E14-12).
   */
  onOpenExecution?: (id: string) => void;
  /** Who gets the focus when the dialog closes and neither the note of the error nor the button is on screen (the panel title). */
  fallbackFocus?: () => HTMLElement | null;
}

/**
 * The band at the top of the panel of a reprocessing in `awaiting_confirmation` (E11-19): "Aguardando confirmação ·
 * confirme até 17/12 às 14:00", with **Confirmar entrega** (primary) and "Cancelar" (secondary). **Confirmar entrega**
 * opens the dialog "Entregar 312 registros com a revisão nova? Os 9.688 iguais não mudam."; once confirmed, the execution
 * that the API returns (`delivering`) goes to the cache and the panel follows it as a batch. A `409 reprocessing_outdated`
 * closes the dialog and shows the message of the API with "Cancelar" and **Reprocessar**.
 */
export function AwaitingConfirmation({ execution, canConfirm, cancelAction, onReprocessAgain, onOpenExecution, fallbackFocus }: AwaitingConfirmationProps) {
  const queryClient = useQueryClient();
  const confirm = useConfirmDelivery(execution.id);
  const cancel = useCancelExecution(execution.id);
  const [open, setOpen] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const outdatedNote = useRef<HTMLDivElement>(null);
  const cancelFailedNote = useRef<HTMLDivElement>(null);
  const sending = confirm.isPending;
  // While **Tentar de novo** sends again the mutation drops its error: the one it answers stays on screen, so the button stays
  // where the focus is (busy), and the note goes away with the answer.
  const [retryOf, setRetryOf] = useState<{ error: Error } | null>(null);
  const shownError = sending && retryOf ? retryOf.error : confirm.error;
  const counts = execution.diff_summary ?? NO_COUNTS;
  const deadline = execution.confirmation ? shortDateTime(execution.confirmation.expires_at) : '';
  const title = deadline ? `Aguardando confirmação · confirme até ${deadline}` : 'Aguardando confirmação';
  const awaiting = execution.status === 'awaiting_confirmation';
  // The summary is the one the section "Diferenças" reads (same key, never stale): only the note of the Estado is taken from it.
  const diff = useExecutionDiff(execution.id, awaiting);
  // Without the summary the note cannot be told apart: the band says it generally, before an action that cannot be undone.
  const stateNotice = diff.isError ? STATE_NOTICE_UNKNOWN : (diff.data?.state_notice ?? null);
  const cancelError = cancel.isError ? reprocessCancelErrorMessage(cancel.error) : null;

  // A failed cancel of **Reprocessar** usually means the execution left the wait (`409 execution_finished`, which fetches it
  // again): the band goes and the error stays on its own. The note answers to what happened when the person pressed
  // **Reprocessar**: it is shown while the execution has the status it had when the note first appeared; once the execution
  // moves on to another status (the delivery ended, say) it no longer says anything about it and goes away. Worked out in the
  // render (the status is kept the first time), so the note is never on screen for a commit it should not be in.
  const cancelFailedAlone = !awaiting && cancelError !== null;
  const [noteStatus, setNoteStatus] = useState<Execution['status'] | null>(null);
  const keptStatus = cancelFailedAlone ? (noteStatus ?? execution.status) : null;
  if (noteStatus !== keptStatus) setNoteStatus(keptStatus);
  const aloneError = cancelFailedAlone && keptStatus === execution.status ? cancelError : null;

  // The focus, which was on **Reprocessar** (it went away with the band), goes to the note, not to the body.
  const noteShown = aloneError !== null;
  useEffect(() => {
    const note = cancelFailedNote.current;
    if (!noteShown || !note) return;
    const active = note.ownerDocument.activeElement;
    if (active === null || active === note.ownerDocument.body) note.focus();
  }, [noteShown]);

  function close() {
    if (sending) return;
    setOpen(false);
    confirm.reset();
  }

  function send(retried: Error | null = null) {
    if (sending) return;
    const mark = sessionDataMark(queryClient);
    setRefusal(null);
    setRetryOf(retried ? { error: retried } : null);
    confirm.mutate(undefined, {
      onSettled: () => setRetryOf(null),
      onSuccess: () => {
        if (isSameSessionData(queryClient, mark)) setOpen(false);
      },
      onError: (error) => {
        if (!isSameSessionData(queryClient, mark)) return;
        const found = refusalOf(error);
        if (found === null) return;
        // The execution stays waiting: the dialog closes and the band offers what is left to do.
        setRefusal(found);
        setOpen(false);
        confirm.reset();
      },
    });
  }

  function reprocessAgain() {
    const origin = execution.origin_execution;
    if (cancel.isPending || !onReprocessAgain || !origin) return;
    const mark = sessionDataMark(queryClient);
    const version = execution.workflow_version;
    // Cancels by itself (one pending per period); the new reprocessing only goes after the person checks the dialog.
    cancel.mutate(undefined, {
      onSuccess: () => {
        if (isSameSessionData(queryClient, mark)) onReprocessAgain({ origin, version });
      },
    });
  }

  const reprocessButton =
    onReprocessAgain && execution.origin_execution ? (
      <Button variant="primary" loading={cancel.isPending} onClick={reprocessAgain}>
        Reprocessar
      </Button>
    ) : null;

  if (!awaiting && !open && aloneError === null) return null;
  const panelCancel = cancelAction?.(() => cancel.reset());
  return (
    <>
      {awaiting ? (
        <Band
          title={title}
          stateNotice={stateNotice}
          canConfirm={canConfirm}
          refusal={refusal}
          onOpenExecution={onOpenExecution}
          confirmButton={confirmButton}
          outdatedNote={outdatedNote}
          onConfirm={() => setOpen(true)}
          cancelAction={panelCancel}
          reprocessAction={reprocessButton}
          cancelling={cancel.isPending}
          cancelError={cancelError}
        />
      ) : aloneError !== null ? (
        <div ref={cancelFailedNote} tabIndex={-1} role="group" aria-label={CANCEL_FAILED_TITLE} className="fc-diff-outdated">
          <Notice type="error" title={CANCEL_FAILED_TITLE}>
            {aloneError}
          </Notice>
        </div>
      ) : null}

      {open ? (
        <Dialog
          open
          focusOnClose={() => [outdatedNote.current, confirmButton.current].find((element) => element?.isConnected) ?? fallbackFocus?.() ?? null}
          onOpenChange={(next) => (next ? undefined : close())}
          title={confirmTitle(counts)}
          description={confirmDescription(counts)}
          actions={
            <>
              <DialogClose>
                <Button disabledReason={sending ? CONFIRMING_REASON : undefined}>Voltar</Button>
              </DialogClose>
              <Button variant="primary" loading={sending} onClick={() => send()}>
                Confirmar entrega
              </Button>
            </>
          }
        >
          {shownError ? (
            <Notice
              type="error"
              title={CONFIRM_FAILED_TITLE}
              actions={
                // The storage was down (D202): nothing changed, so the same confirmation can be sent again.
                isStorageUnavailable(shownError) ? (
                  <Button size="small" loading={sending} onClick={() => send(confirm.error)}>
                    Tentar de novo
                  </Button>
                ) : undefined
              }
            >
              {confirmErrorMessage(shownError)}
            </Notice>
          ) : null}
        </Dialog>
      ) : null}
    </>
  );
}

interface BandProps {
  title: string;
  /** The note of the back when the origin applied Estado ("O estado não muda. Depois de confirmar, o Fluxo propõe um ajuste."). */
  stateNotice: string | null;
  canConfirm: boolean;
  /** What the API refused the last confirmation with, once it did (the execution stays waiting). */
  refusal: Refusal | null;
  onOpenExecution?: (id: string) => void;
  confirmButton: RefObject<HTMLButtonElement | null>;
  outdatedNote: RefObject<HTMLDivElement | null>;
  onConfirm: () => void;
  cancelAction?: ReactNode;
  reprocessAction?: ReactNode;
  /** **Reprocessar** is cancelling: the other cancel waits. */
  cancelling: boolean;
  /** Why the cancel of **Reprocessar** failed, if it did. */
  cancelError: string | null;
}

function Band({
  title,
  stateNotice,
  canConfirm,
  refusal,
  onOpenExecution,
  confirmButton,
  outdatedNote,
  onConfirm,
  cancelAction,
  reprocessAction,
  cancelling,
  cancelError,
}: BandProps) {
  const linkedId = refusal?.executionId ?? null;
  const openButton =
    linkedId !== null && onOpenExecution ? (
      <Button size={refusal?.kind === 'pending' ? 'small' : undefined} onClick={() => onOpenExecution(linkedId)}>
        Abrir execução
      </Button>
    ) : null;
  return (
    <div className="fc-diff-band">
      {/* Above **Confirmar entrega**: what the confirmation does to the Estado is read before it (E11-24). */}
      {stateNotice !== null ? <Notice type="warning">{stateNotice}</Notice> : null}
      <Notice
        type="warning"
        title={title}
        actions={
          canConfirm && (refusal === null || refusal.kind === 'pending') ? (
            <>
              <Button ref={confirmButton} variant="primary" onClick={onConfirm}>
                Confirmar entrega
              </Button>
              {cancelAction}
            </>
          ) : undefined
        }
      >
        {canConfirm
          ? 'Nada foi entregue ainda. Confira as diferenças abaixo e confirme a entrega do que mudou.'
          : 'Nada foi entregue ainda. Só quem reprocessa execuções pode confirmar a entrega.'}
      </Notice>

      {refusal !== null ? (
        // Takes the focus when the dialog closes: a group named after the error, so the screen reader says where it landed.
        <div ref={outdatedNote} tabIndex={-1} role="group" aria-label={CONFIRM_FAILED_TITLE} className="fc-diff-outdated">
          <Notice
            type="error"
            title={CONFIRM_FAILED_TITLE}
            actions={
              refusal.kind === 'pending' ? (
                (openButton ?? undefined)
              ) : canConfirm ? (
                <>
                  {refusal.kind === 'outdated' ? reprocessAction : null}
                  {openButton}
                  {cancelling ? <Button disabledReason={CANCELLING_PENDING_REASON}>Cancelar</Button> : cancelAction}
                </>
              ) : (
                (openButton ?? undefined)
              )
            }
          >
            {refusal.message}
          </Notice>
          {cancelError !== null ? (
            <Notice type="error" title={CANCEL_FAILED_TITLE}>
              {cancelError}
            </Notice>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
