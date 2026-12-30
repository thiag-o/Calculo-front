import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { ApiError, Schemas } from '../../api';
import { Button, Dialog, DialogClose, Notice, Text, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { NO_PERMISSION_MESSAGE } from '../failure-retry/messages';
import { DependentSummary } from './DependentSummary';
import {
  PROPAGATION_NOTE,
  SENDING_REASON,
  dialogTitle,
  isNotPropagatable,
  requestErrorMessage,
  selectionReason,
  type Dependent,
} from './messages';
import { usePropagate } from './queries';

interface PropagationDialogProps {
  executionId: string;
  /** The chosen dependents, as the list shows them now. */
  items: readonly Dependent[];
  /** `executions.reprocess`, as the session says now: without it the send is disabled, and the dialog stays (ADR 0064). */
  allowed: boolean;
  onClose: () => void;
  /** The request was answered: the choice is cleared. */
  onSent: () => void;
  /** `409 not_propagatable`: the dialog gives way to the section, which says it (E14-42). */
  onNotPropagatable: (error: ApiError) => void;
  onOpenExecution?: (id: string) => void;
  focusOnClose: DialogProps['focusOnClose'];
}

/**
 * "Reprocessar {n} dependentes?" (E14-44): the chosen ones and, after the answer, what was created and what was refused, in
 * the same dialog. Locked while the request is sent (ADR 0064). An error of the whole request stays here, keeping the choice.
 */
export function PropagationDialog({
  executionId,
  items,
  allowed,
  onClose,
  onSent,
  onNotPropagatable,
  onOpenExecution,
  focusOnClose,
}: PropagationDialogProps) {
  const queryClient = useQueryClient();
  const propagate = usePropagate(executionId);
  // What was sent: the list is read again after the answer, and the answer only brings ids.
  const [sent, setSent] = useState<readonly Dependent[] | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const sending = propagate.isPending;
  const result = propagate.data;
  const shown = sent ?? items;

  // The button that sent is gone with the answer: the focus goes to "Fechar".
  useEffect(() => {
    if (result) close.current?.focus();
  }, [result]);

  function send() {
    if (sending || !allowed || selectionReason(items.length)) return;
    setSent(items);
    propagate.mutate(
      items.map((item) => item.base_execution.id),
      {
        onSuccess: (_result, _ids, mark) => {
          if (isSameSessionData(queryClient, mark)) onSent();
        },
        onError: (error, _ids, mark) => {
          if (!isSameSessionData(queryClient, mark)) return;
          setSent(null);
          if (isNotPropagatable(error)) onNotPropagatable(error);
        },
      },
    );
  }

  function open(id: string) {
    onClose();
    onOpenExecution?.(id);
  }

  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(next) => {
        if (!next && !sending) onClose();
      }}
      title={dialogTitle(shown.length)}
      description={PROPAGATION_NOTE}
      actions={
        result ? (
          <DialogClose>
            <Button ref={close}>Fechar</Button>
          </DialogClose>
        ) : (
          <>
            <DialogClose>
              <Button disabledReason={sending ? SENDING_REASON : undefined}>Voltar</Button>
            </DialogClose>
            <Button
              variant="primary"
              loading={sending}
              disabledReason={sending ? undefined : allowed ? selectionReason(shown.length) : NO_PERMISSION_MESSAGE}
              showReason="beside"
              onClick={send}
            >
              Reprocessar dependentes
            </Button>
          </>
        )
      }
    >
      {result ? null : (
        <ul className="fc-propagation-list" role="list" aria-label="Dependentes selecionados">
          {shown.map((item) => (
            <li key={item.base_execution.id} className="fc-propagation-content">
              <Text as="p" variant="heading-14">
                {item.workflow.name}
              </Text>
              <DependentSummary item={item} />
            </li>
          ))}
        </ul>
      )}
      {propagate.error && !isNotPropagatable(propagate.error) ? (
        <Notice type="error">{requestErrorMessage(propagate.error)}</Notice>
      ) : null}
      {/* Mounted before the answer, so the screen reader hears what arrives in it. */}
      <div role="status" className="fc-propagation-result">
        {result ? <Outcome result={result} sent={shown} onOpen={onOpenExecution ? open : undefined} /> : null}
      </div>
    </Dialog>
  );
}

interface OutcomeProps {
  result: Schemas['ExecutionPropagation'];
  sent: readonly Dependent[];
  onOpen?: (id: string) => void;
}

function Outcome({ result, sent, onOpen }: OutcomeProps) {
  const nameOf = (baseId: string) => sent.find((item) => item.base_execution.id === baseId)?.workflow.name ?? '';
  const link = (id: string, baseId: string) =>
    onOpen ? (
      <button type="button" className="fc-execution-link" aria-label={`Abrir execução de ${nameOf(baseId)}`} onClick={() => onOpen(id)}>
        Abrir execução
      </button>
    ) : null;
  return (
    <>
      {result.created.length > 0 ? (
        <>
          <Text as="h3" variant="heading-14">
            Reprocessamentos criados
          </Text>
          <ul className="fc-propagation-list" role="list" aria-label="Reprocessamentos criados">
            {result.created.map((item) => (
              <li key={item.base_execution_id} className="fc-propagation-content">
                <Text as="p" variant="label-14">
                  {nameOf(item.base_execution_id)}
                </Text>
                {link(item.execution.id, item.base_execution_id)}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {result.refused.length > 0 ? (
        <>
          <Text as="h3" variant="heading-14">
            Não criados
          </Text>
          <ul className="fc-propagation-list" role="list" aria-label="Não criados">
            {result.refused.map((item) => (
              <li key={item.base_execution_id} className="fc-propagation-content">
                <Text as="p" variant="label-14">
                  {nameOf(item.base_execution_id)}
                </Text>
                <Text as="p" variant="label-13" emphasis="secondary">
                  {item.message}
                </Text>
                {item.related_execution ? link(item.related_execution.id, item.base_execution_id) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
