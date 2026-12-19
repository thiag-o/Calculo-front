import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { ApiError } from '../../api';
import { Button, Dialog, DialogClose, Loading, Notice, Skeleton, Text, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import { useExecution, type Execution } from '../api';
import { parameterText } from '../detail/format';
import { shortDateTime } from '../list/format';
import { usePinnedWorkflow } from '../trigger/queries';
import {
  NO_PUBLISHED_REASON,
  REPROCESS_NOTE,
  RESTART_NOTE,
  VERSION_CHANGED_CODES,
  SENDING_REASON,
  originVersionNote,
  isStorageUnavailable,
  needsWholePeriod,
  pendingExecutionOf,
  readErrorMessage,
  reprocessErrorMessage,
  scopeText,
  selectionReason,
  versionTitle,
} from './messages';
import { useReprocessExecution, type ReprocessingRequest } from './queries';
import './reprocessing.css';

export interface ReprocessDialogProps {
  /** The workflow of the origin: its published version is the one the reprocessing runs. */
  workflowId: string;
  /** The finished execution that is reprocessed (`origin_execution` of the new one). */
  originId: string;
  /** Only these records of the origin (`result_keys`, up to 10.000); `null` or absent: every record of the period. */
  resultKeys?: readonly string[] | null;
  /**
   * The version to run, sent in the body: **Reprocessar** after a `409 reprocessing_outdated` keeps the version of the
   * cancelled reprocessing (D63, D64). Absent: the published version, read from the workflow and not sent (`{}`).
   */
  version?: number;
  /**
   * The dialog opened again after a `409 reprocessing_outdated` (D64): it says the scope is the whole period again, since the
   * keys asked before are not known.
   */
  restarted?: boolean;
  /** Called on close without reprocessing (Cancelar, Esc or "Fechar"). Never while the reprocessing is sent. */
  onClose: () => void;
  /** Called with the new reprocessing (`pending`): the caller closes the dialog and opens its panel. */
  onReprocessed: (execution: Execution) => void;
  /**
   * Opens the panel of an execution: with it, the `409 reprocessing_pending` offers **Abrir reprocessamento pendente**. The
   * dialog closes before calling it.
   */
  onOpenExecution?: (id: string) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
}

/**
 * **Reprocessar** (E11-18): runs a finished execution again on the published version ("Versão 2 (publicada)", fixed; "A
 * execução de origem usou a v1." when the origin ran another one), over every record of the period or only the selected
 * ones, with the resolved parameters of the origin only for reading and the note "O Fluxo simula primeiro. Nada é entregue
 * sem a sua confirmação.". **Reprocessar** sends `{}`, `{result_keys}` or, after a `409 reprocessing_outdated`, `{version}`;
 * the `409` show the text of the API, and the `reprocessing_pending` links the reprocessing that waits. Locked while the
 * reprocessing is sent (ADR 0064). Mount it only while open; needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function ReprocessDialog({
  workflowId,
  originId,
  resultKeys = null,
  version: fixedVersion,
  restarted = false,
  onClose,
  onReprocessed,
  onOpenExecution,
  focusOnClose,
}: ReprocessDialogProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const originQuery = useExecution(originId);
  const origin = originQuery.data;
  const { query: workflowQuery, workflow, reread } = usePinnedWorkflow(workflowId);
  const reprocess = useReprocessExecution(originId);
  const sending = reprocess.isPending;

  const published = workflow?.published_version ?? null;
  const version = fixedVersion ?? published?.number;
  const readingWorkflow = fixedVersion === undefined && workflow === undefined && (workflowQuery.isPending || workflowQuery.isFetching);
  const reading = (origin === undefined && originQuery.isPending) || readingWorkflow;
  const noVersion = fixedVersion === undefined && workflow !== undefined && published === null;
  const ready = origin !== undefined && version !== undefined;
  // **Reprocessar todos os registros**, offered when the API refuses the chosen ones: the scope is the whole period from then on.
  const [wholePeriod, setWholePeriod] = useState(false);
  const keys = wholePeriod ? null : resultKeys;
  const keysReason = keys === null ? undefined : selectionReason(keys.length);

  const unreadTitle = origin === undefined ? 'Não foi possível ler a execução de origem' : 'Não foi possível ler a versão publicada';
  const failure = reprocess.error ? reprocessErrorMessage(reprocess.error, keys !== null) : null;
  const pending = pendingExecutionOf(reprocess.error);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || sending || keysReason) return;
    send(keys);
  }

  function reprocessWholePeriod() {
    if (!ready || sending) return;
    setWholePeriod(true);
    send(null);
  }

  function send(sentKeys: readonly string[] | null) {
    const body: ReprocessingRequest = {
      ...(fixedVersion !== undefined ? { version: fixedVersion } : {}),
      ...(sentKeys !== null ? { result_keys: [...sentKeys] } : {}),
    };
    reprocess.mutate(body, {
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
      onSuccess: (execution, _body, mark) => {
        if (isSameSessionData(queryClient, mark)) onReprocessed(execution);
      },
      onError: (error, _body, mark) => {
        // Another version is the published one now (or none): read the workflow again, so the dialog shows it. A fixed
        // version (the one of the cancelled reprocessing) stays: the note says why it was refused.
        if (!isSameSessionData(queryClient, mark) || fixedVersion !== undefined) return;
        if (error instanceof ApiError && VERSION_CHANGED_CODES.has(error.code)) void reread();
      },
    });
  }

  function openPending(id: string) {
    onClose();
    onOpenExecution?.(id);
  }

  let content;
  if (reading) {
    content = (
      <Loading label="Carregando a execução de origem">
        <div className="fc-reprocessing-skeleton">
          <Skeleton width="60%" />
          <Skeleton width="40%" />
          <Skeleton width="100%" />
        </div>
      </Loading>
    );
  } else if (noVersion) {
    content = (
      <Notice type="warning" title="Este workflow não tem versão publicada">
        Só a versão publicada entrega. Publique uma versão para reprocessar.
      </Notice>
    );
  } else if (!ready) {
    const originFailed = origin === undefined;
    content = (
      <Notice
        type="error"
        title={unreadTitle}
        actions={
          <Button
            size="small"
            loading={originQuery.isFetching || workflowQuery.isFetching}
            onClick={() => {
              if (originFailed) void originQuery.refetch();
              else void reread();
            }}
          >
            Tentar de novo
          </Button>
        }
      >
        {readErrorMessage(originFailed ? originQuery.error : workflowQuery.error)}
      </Notice>
    );
  } else {
    const otherVersion = originVersionNote(origin.workflow_version, version);
    const parameters = Object.entries(origin.parameters);
    content = (
      <form id={formId} className="fc-reprocessing-form" onSubmit={submit} noValidate>
        <div className="fc-reprocessing-version">
          <Text as="p" variant="heading-14">
            {versionTitle(version)}
          </Text>
          {otherVersion ? (
            <Text as="p" variant="label-13" emphasis="secondary">
              {otherVersion}
            </Text>
          ) : null}
        </div>
        <dl className="fc-reprocessing-pairs">
          <div className="fc-reprocessing-pair">
            <dt>Origem</dt>
            <dd>{`Execução de ${shortDateTime(origin.created_at)}`}</dd>
          </div>
          <div className="fc-reprocessing-pair">
            <dt>Escopo</dt>
            <dd>{scopeText(keys)}</dd>
          </div>
        </dl>
        {restarted ? <Notice type="warning">{RESTART_NOTE}</Notice> : null}
        <section className="fc-reprocessing-parameters" aria-label="Parâmetros da origem">
          <Text as="p" variant="label-13" emphasis="secondary">
            Parâmetros da origem, os mesmos valores resolvidos
          </Text>
          <dl className="fc-reprocessing-pairs">
            {parameters.length > 0 ? (
              parameters.map(([name, value]) => (
                <div key={name} className="fc-reprocessing-pair">
                  <dt className="fc-reprocessing-name">{name}</dt>
                  <dd>{parameterText(value)}</dd>
                </div>
              ))
            ) : (
              <div className="fc-reprocessing-pair">
                <dt>Parâmetros</dt>
                <dd>Sem parâmetros</dd>
              </div>
            )}
          </dl>
        </section>
        {failure ? (
          <Notice
            type="error"
            title={failure.title}
            actions={
              pending && onOpenExecution ? (
                <Button size="small" onClick={() => openPending(pending.id)}>
                  Abrir reprocessamento pendente
                </Button>
              ) : isStorageUnavailable(reprocess.error) ? (
                <Button size="small" onClick={() => send(keys)}>
                  Tentar de novo
                </Button>
              ) : keys !== null && needsWholePeriod(reprocess.error) ? (
                <Button size="small" onClick={reprocessWholePeriod}>
                  Reprocessar todos os registros
                </Button>
              ) : undefined
            }
          >
            {failure.message}
          </Notice>
        ) : null}
      </form>
    );
  }

  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the reprocessing is sent: closing now would lose it and invite a second one (ADR 0064).
        if (!open && !sending) onClose();
      }}
      title="Reprocessar"
      description={REPROCESS_NOTE}
      actions={
        <>
          <DialogClose>
            <Button disabledReason={sending ? SENDING_REASON : undefined}>Cancelar</Button>
          </DialogClose>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={sending}
            disabledReason={
              reading
                ? 'Aguarde a leitura da execução de origem'
                : noVersion
                  ? NO_PUBLISHED_REASON
                  : !ready
                    ? unreadTitle
                    : keysReason
            }
            showReason="beside"
          >
            Reprocessar
          </Button>
        </>
      }
    >
      {content}
    </Dialog>
  );
}
