import { useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, type DialogProps } from '../../design-system';
import { ApiError } from '../../api';
import { isSameSessionData, useSession } from '../../session';
import { useTriggerExecution, type Execution } from '../api';
import { ParameterForm, parameterErrorsFrom, readParameters, useParameterForm, type WorkflowParameter } from '../parameter-form';
import { ExecutionPlanSection, blockedReason, useExecutionPlan } from '../plan';
import { REPROCESS_PERMISSION, ReprocessDialog, isReprocessable } from '../reprocessing';
import {
  NO_PUBLISHED_REASON,
  VERSION_NOTE,
  overlappingFrom,
  readErrorMessage,
  triggerErrorMessage,
  versionTitle,
  type OverlappingExecution,
} from './messages';
import { OverlapNote } from './OverlapNote';
import { usePinnedWorkflow, usePublishedDefinition } from './queries';
import './trigger.css';

const NO_PARAMETERS: readonly WorkflowParameter[] = [];

/** The `409` that say the published version is no longer the one on screen (another one, or none): the workflow is read again. */
const VERSION_CHANGED_CODES: ReadonlySet<string> = new Set(['published_version_changed', 'no_published_version']);

/** The reason beside the disabled "Cancelar" while the trigger is in flight (estilos.md §14). */
export const SENDING_REASON = 'Aguarde o envio do lote';

export interface TriggerExecutionDialogProps {
  workflowId: string;
  /** Called on close without triggering (Cancelar, Esc or "Fechar"). Never while the trigger is in flight. */
  onClose: () => void;
  /** Called with the new execution (`pending`). The caller closes the dialog and opens the execution panel (E6-19). */
  onTriggered: (execution: Execution) => void;
  /**
   * Opens the panel of an execution. With it, the note of a scope already delivered (E7-22) links each execution of that
   * scope, and the reprocessing dialog links the reprocessing that already waits (E11-18); the dialog closes before calling
   * it. Without it, the note lists them as text.
   */
  onOpenExecution?: (id: string) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * "Executar lote" (E6-19, E10-32): runs the **published version** in batch ("Versão 2" at the top; the parameters form comes
 * from the frozen definition of that version, never from the draft). The `409` of the trigger are explained in a note and the
 * `422` of a parameter goes to its field; `published_version_changed` reads the workflow again, so the dialog shows the new
 * version; `scope_already_delivered` (E7-22) asks to confirm, until a parameter changes: **Executar mesmo assim** (or
 * "Executar lote" again) sends `confirm_overlap`, and with `executions.reprocess` **Reprocessar** opens the reprocessing dialog
 * from the newest execution of the scope (E11-18); a reprocessing triggered there goes to `onTriggered`. Locked while the
 * trigger is in flight (ADR 0064). Mount it only while open.
 */
export function TriggerExecutionDialog({
  workflowId,
  onClose,
  onTriggered,
  onOpenExecution,
  focusOnClose,
}: TriggerExecutionDialogProps) {
  const formId = useId();
  // The version is pinned while the dialog is open: a refetch on window focus must not swap it under the person.
  const { query: workflowQuery, workflow, reread } = usePinnedWorkflow(workflowId);
  const trigger = useTriggerExecution(workflowId);
  const queryClient = useQueryClient();
  const session = useSession();
  const sending = trigger.isPending;
  // **Reprocessar** of the overlap note (E11-18): the execution it starts from, while its dialog is open over this one.
  const [reprocessFrom, setReprocessFrom] = useState<string | null>(null);
  const reprocessButton = useRef<HTMLButtonElement>(null);
  // The number of the published version the person saw: the batch runs it (E10-12).
  const published = workflow?.published_version ?? null;
  const version = published?.number;
  const definitionQuery = usePublishedDefinition(workflowId, version);
  const definition = definitionQuery.data;
  const readingWorkflow = workflow === undefined && (workflowQuery.isPending || workflowQuery.isFetching);
  const reading = readingWorkflow || (version !== undefined && definitionQuery.isPending);
  const noVersion = workflow !== undefined && published === null;
  const ready = workflow !== undefined && definition !== undefined && version !== undefined;
  const declared = definition?.definition.parameters ?? NO_PARAMETERS;
  const form = useParameterForm(declared, { workflowId });
  // The plan of the origins (E13-46) is asked while the parameters read well; it never stops the trigger, only a `blocked` origin does.
  const typedValues = form.formProps.values;
  const plannedParameters = useMemo(() => {
    const reading = readParameters(declared, typedValues);
    return reading.ok ? reading.parameters : null;
  }, [declared, typedValues]);
  const plan = useExecutionPlan(workflowId, { mode: 'batch', parameters: plannedParameters, version, enabled: ready });
  const planBlock = blockedReason(plan.items);

  // A parameter error is shown at its field; any other error, in the note.
  const triggerError =
    trigger.error && parameterErrorsFrom(trigger.error) === null && overlappingFrom(trigger.error) === null
      ? triggerErrorMessage(trigger.error)
      : null;
  // The scope already delivered, tied to the values it was asked with: any change to a parameter drops the note (E7-22).
  const [overlap, setOverlap] = useState<OverlappingExecution[] | null>(null);
  const overlapNote = overlap;
  // The newest execution of the scope comes first (`overlapping`, newest first).
  const newestOverlapping = overlapNote?.[0] ?? null;
  // Only a finished execution is reprocessed (`409 execution_not_finished` otherwise). The overlap lists batches only
  // (`counts_for_overlap`, backend/src/fluxo/executions/domain/scope.py:49), so the mode is always `batch`.
  const offersReprocess =
    newestOverlapping !== null &&
    session.hasPermission(REPROCESS_PERMISSION) &&
    isReprocessable({ mode: 'batch', status: newestOverlapping.status });
  // The form says explicitly that a parameter changed: that is what takes the note away, not the identity of its values.
  const formProps = {
    ...form.formProps,
    onChange: (values: Parameters<typeof form.formProps.onChange>[0]) => {
      setOverlap(null);
      form.formProps.onChange(values);
    },
  };

  function openExecution(id: string) {
    onClose();
    onOpenExecution?.(id);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || sending || planBlock !== undefined) return;
    trigger.reset();
    const parametersReading = form.read();
    if (!parametersReading.ok) return;
    trigger.mutate(
      { version, parameters: parametersReading.parameters, confirm_overlap: overlapNote !== null },
      {
        // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
        onSuccess: (execution, _body, mark) => {
          if (isSameSessionData(queryClient, mark)) onTriggered(execution);
        },
        onError: (error, _body, mark) => {
          if (!isSameSessionData(queryClient, mark) || form.applyError(error)) return;
          const overlapping = overlappingFrom(error);
          if (overlapping) {
            setOverlap(overlapping);
            return;
          }
          // Another version is the published one now (or none): read the workflow again, so the dialog shows it.
          if (error instanceof ApiError && VERSION_CHANGED_CODES.has(error.code)) void reread();
        },
      },
    );
  }

  let body;
  if (reading) {
    body = (
      <Loading label="Carregando a versão publicada">
        <div className="fc-trigger-skeleton">
          <Skeleton width="80%" />
          <Skeleton width="40%" />
          <Skeleton width="100%" />
        </div>
      </Loading>
    );
  } else if (noVersion) {
    body = (
      <Notice type="warning" title="Este workflow não tem versão publicada">
        Envie o rascunho para revisão e publique uma versão para executar o lote.
      </Notice>
    );
  } else if (!ready) {
    body = (
      <Notice
        type="error"
        title="Não foi possível ler a versão publicada"
        actions={
          <Button
            size="small"
            loading={workflowQuery.isFetching || definitionQuery.isFetching}
            onClick={() => {
              if (workflow === undefined && workflowQuery.isError) void reread();
              if (definitionQuery.isError) void definitionQuery.refetch();
            }}
          >
            Tentar de novo
          </Button>
        }
      >
        {readErrorMessage(workflow === undefined ? (workflowQuery.error ?? definitionQuery.error) : definitionQuery.error)}
      </Notice>
    );
  } else {
    body = (
      <form id={formId} className="fc-trigger-form" onSubmit={submit} noValidate>
        <div className="fc-trigger-version">
          <Text as="p" variant="heading-14">
            {versionTitle(version)}
          </Text>
          <Text as="p" variant="label-13" emphasis="secondary">
            {published?.message}
          </Text>
        </div>
        <ParameterForm {...formProps} disabled={sending} />
        <ExecutionPlanSection plan={plan} />
        {overlapNote ? (
          <OverlapNote
            executions={overlapNote}
            onOpenExecution={onOpenExecution ? openExecution : undefined}
            onReprocess={offersReprocess ? () => setReprocessFrom(newestOverlapping.id) : undefined}
            reprocessRef={reprocessButton}
            formId={formId}
            sending={sending}
            disabledReason={planBlock}
          />
        ) : null}
        {triggerError ? (
          <Notice type="error" title={triggerError.title}>
            {triggerError.message}
          </Notice>
        ) : null}
      </form>
    );
  }

  return (
    <>
      <Dialog
        open
        focusOnClose={focusOnClose}
        onOpenChange={(open) => {
          // Locked while the trigger is in flight: closing now would lose the new execution and invite a second trigger.
          if (!open && !sending) onClose();
        }}
        title="Executar lote"
        description={VERSION_NOTE}
        actions={
          <>
            <DialogClose>
              <Button disabledReason={sending ? SENDING_REASON : undefined}>Cancelar</Button>
            </DialogClose>
            <Button
              type="submit"
              form={formId}
              // One main action per area (estilos.md §12): with the overlap note, it is its **Reprocessar**.
              variant={overlapNote && offersReprocess ? 'secondary' : 'primary'}
              loading={sending}
              disabledReason={
                reading
                  ? 'Aguarde a leitura da versão publicada'
                  : noVersion
                    ? NO_PUBLISHED_REASON
                    : !ready
                      ? 'Não foi possível ler a versão publicada'
                      : planBlock
              }
              showReason="beside"
            >
              Executar lote
            </Button>
          </>
        }
      >
        {body}
      </Dialog>
      {reprocessFrom !== null ? (
        <ReprocessDialog
          workflowId={workflowId}
          originId={reprocessFrom}
          focusOnClose={reprocessButton}
          onClose={() => setReprocessFrom(null)}
          onOpenExecution={onOpenExecution ? openExecution : undefined}
          onReprocessed={onTriggered}
        />
      ) : null}
    </>
  );
}
