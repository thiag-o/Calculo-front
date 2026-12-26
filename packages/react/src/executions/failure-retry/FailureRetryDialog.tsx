import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, Dialog, DialogClose, FieldMessage, Notice, Text, type DialogProps } from '../../design-system';
import { isSameSessionData } from '../../session';
import type { Execution } from '../api';
import { isStorageUnavailable, pendingExecutionOf } from '../reprocessing/messages';
import {
  BLOCKED_RETRY_NOTE,
  INITIAL_VALUE_ONLY_HELP,
  NO_PERMISSION_MESSAGE,
  SENDING_REASON,
  XLSX_ACCEPT,
  chosenAnnouncement,
  fileProblem,
  fileSize,
  originsWithErrors,
  retryErrorMessage,
  retryNote,
  shortHash,
} from './messages';
import { useRetryFailures, type CorrectedFiles } from './queries';
import './failure-retry.css';

type FileRead = Execution['files_read'][number];

export interface FailureRetryDialogProps {
  /** The finished execution whose failures are read again (`origin_execution` of the new one). */
  execution: Execution;
  /** Called on close without sending (Cancelar, Esc or "Fechar"). Never while the retry is sent. */
  onClose: () => void;
  /** Called with the new execution (`pending`): the caller closes the dialog and opens its panel. */
  onRetried: (execution: Execution) => void;
  /** Who gets focus on close (the button that opened the dialog). */
  focusOnClose?: DialogProps['focusOnClose'];
  /**
   * Opens the panel of an execution: with it, the `409 reprocessing_pending` offers **Abrir execução** with the reprocessing
   * that waits (`pending_execution`). The dialog closes before calling it.
   */
  onOpenExecution?: (id: string) => void;
  /**
   * Whether the person still has the permission to reprocess (default `true`). The dialog stays open when it goes (a send in
   * flight must not lose its answer), but the send is disabled with the reason. While the retry is sent nothing changes.
   */
  allowed?: boolean;
}

/** A copy of the record without one key. */
function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

/** One Excel file the origin read: the dataset, the file and its hash, with the optional corrected file. */
function FileRow({
  file,
  corrected,
  problem,
  disabled,
  onChoose,
  onRemove,
  buttonRef,
}: {
  file: FileRead;
  corrected: File | undefined;
  problem: string | undefined;
  disabled: boolean;
  onChoose: (file: File | undefined) => void;
  onRemove: () => void;
  buttonRef: (element: HTMLButtonElement | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const helpId = useId();
  // The help and the refusal are read with the button of the dataset, which is where the focus is when the refusal shows.
  const describedBy = [file.initial_value_only ? helpId : null, problem ? problemId : null].filter(Boolean).join(' ') || undefined;
  return (
    <li className="fc-failure-retry-file">
      <div className="fc-failure-retry-file-what">
        <Text as="p" variant="heading-14" className="fc-failure-retry-wrap">
          {file.dataset_name}
        </Text>
        <Text as="p" variant="label-13" emphasis="secondary" className="fc-failure-retry-wrap">
          {file.file_name}
        </Text>
        <Text as="p" variant="mono-13" emphasis="secondary" title={file.sha256}>
          <span className="fc-visually-hidden">SHA-256 </span>
          {shortHash(file.sha256)}
        </Text>
      </div>
      <div className="fc-failure-retry-file-action">
        <input
          ref={input}
          type="file"
          accept={XLSX_ACCEPT}
          hidden
          tabIndex={-1}
          aria-label={`Arquivo corrigido de ${file.dataset_name} (.xlsx)`}
          onChange={(event) => {
            onChoose(event.target.files?.[0]);
            // Choosing the same file again (after fixing it) must fire the change again.
            event.target.value = '';
          }}
        />
        {corrected ? (
          <div className="fc-failure-retry-chosen">
            <Text as="p" variant="label-13" className="fc-failure-retry-wrap">
              {`${corrected.name} · ${fileSize(corrected.size)}`}
            </Text>
            <Button
              size="small"
              ref={buttonRef}
              aria-label={`Remover o arquivo corrigido de ${file.dataset_name}`}
              aria-describedby={describedBy}
              disabledReason={disabled ? SENDING_REASON : undefined}
              onClick={onRemove}
            >
              Remover
            </Button>
          </div>
        ) : (
          <Button
            ref={buttonRef}
            aria-label={`Enviar arquivo corrigido de ${file.dataset_name}`}
            aria-describedby={describedBy}
            disabledReason={disabled ? SENDING_REASON : undefined}
            onClick={() => input.current?.click()}
          >
            Enviar arquivo corrigido
          </Button>
        )}
      </div>
      {file.initial_value_only ? (
        <FieldMessage id={helpId} className="fc-failure-retry-help">
          {INITIAL_VALUE_ONLY_HELP}
        </FieldMessage>
      ) : null}
      {problem ? (
        <FieldMessage id={problemId} type="error" role="alert" className="fc-failure-retry-problem">
          {problem}
        </FieldMessage>
      ) : null}
    </li>
  );
}

/**
 * **Reprocessar falhas** (E11-20): reads again only the records with error of a finished execution, on the same version and
 * period ("Relê só os 12 registros com erro, na mesma versão e no mesmo período."). Each Excel file the origin read
 * (`files_read`) shows the dataset, the file and the cut SHA-256, with an optional **Enviar arquivo corrigido** (`.xlsx` up
 * to 20 MB, refused on screen with the reason when it is not one) and **Remover**. **Reprocessar falhas** sends `{}` or, with
 * corrected files, the `multipart/form-data` with `files[<dataset_id>]`; the errors show the text of the API. Locked while it
 * is sent (ADR 0064). Without the permission (lost while it is open) the send is disabled and says why. Mount it only while open; needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function FailureRetryDialog({ execution, onClose, onRetried, onOpenExecution, focusOnClose, allowed = true }: FailureRetryDialogProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const retry = useRetryFailures(execution.id);
  const sending = retry.isPending;
  const [corrected, setCorrected] = useState<CorrectedFiles>({});
  const [problems, setProblems] = useState<Readonly<Record<string, string>>>({});
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  // The dataset whose button gets the focus once the render that swaps its two buttons is on screen.
  const [focusDataset, setFocusDataset] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // While **Tentar de novo** sends again the mutation drops its error: the one it answers stays on screen, so the button stays
  // where the focus is (busy), and the note goes away with the answer.
  const [retryOf, setRetryOf] = useState<{ error: Error } | null>(null);
  const shownError = sending && retryOf ? retryOf.error : retry.error;
  const failure = shownError ? retryErrorMessage(shownError) : null;
  const pending = pendingExecutionOf(shownError);

  // The button that was pressed is gone after choosing or removing a file: the focus goes to the one that replaces it.
  useEffect(() => {
    if (focusDataset === null) return;
    buttons.current.get(focusDataset)?.focus();
    setFocusDataset(null);
  }, [focusDataset]);

  function choose(datasetId: string, datasetName: string, file: File | undefined) {
    if (file === undefined) return;
    // The error of the API answered what was sent before this choice.
    retry.reset();
    const problem = fileProblem(file);
    setProblems((current) => {
      const rest = without(current, datasetId);
      return problem === undefined ? rest : { ...rest, [datasetId]: problem };
    });
    if (problem !== undefined) return;
    setCorrected((current) => ({ ...current, [datasetId]: file }));
    setAnnouncement(chosenAnnouncement(datasetName, file));
    setFocusDataset(datasetId);
  }

  function remove(datasetId: string) {
    retry.reset();
    setProblems((current) => without(current, datasetId));
    setCorrected((current) => without(current, datasetId));
    setAnnouncement('');
    setFocusDataset(datasetId);
  }

  function submit(event: { preventDefault: () => void }, retried: Error | null = null) {
    event.preventDefault();
    if (sending || !allowed) return;
    setRetryOf(retried ? { error: retried } : null);
    retry.mutate(corrected, {
      onSettled: () => setRetryOf(null),
      // An answer that arrives after the session data was cleared (sign-out, 401, tenant switch) opens nothing (ADR 0015).
      onSuccess: (created, _files, mark) => {
        if (isSameSessionData(queryClient, mark)) onRetried(created);
      },
    });
  }

  const files = execution.files_read;
  return (
    <Dialog
      open
      focusOnClose={focusOnClose}
      onOpenChange={(open) => {
        // Locked while the retry is sent: closing now would lose it and invite a second one (ADR 0064).
        if (!open && !sending) onClose();
      }}
      title="Reprocessar falhas"
      description={retryNote(execution.totals.error, execution.totals.blocked)}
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
            disabledReason={allowed || sending ? undefined : NO_PERMISSION_MESSAGE}
            showReason="beside"
          >
            Reprocessar falhas
          </Button>
        </>
      }
    >
      <form id={formId} className="fc-failure-retry-form" onSubmit={submit} noValidate>
        {files.length > 0 ? (
          <section className="fc-failure-retry-files" aria-label="Arquivos lidos">
            <Text as="p" variant="label-13" emphasis="secondary">
              Arquivos Excel lidos. Se o erro estava na planilha, envie a corrigida; sem ela, a leitura usa o mesmo arquivo.
            </Text>
            <ul className="fc-failure-retry-list">
              {files.map((file) => (
                <FileRow
                  key={file.dataset_id}
                  file={file}
                  corrected={corrected[file.dataset_id]}
                  problem={problems[file.dataset_id]}
                  disabled={sending}
                  onChoose={(chosen) => choose(file.dataset_id, file.dataset_name, chosen)}
                  onRemove={() => remove(file.dataset_id)}
                  buttonRef={(element) => {
                    if (element) buttons.current.set(file.dataset_id, element);
                    else buttons.current.delete(file.dataset_id);
                  }}
                />
              ))}
            </ul>
          </section>
        ) : (
          <Text as="p" variant="label-13" emphasis="secondary">
            Esta execução não leu arquivos Excel: a leitura é refeita nas mesmas fontes.
          </Text>
        )}
        {execution.totals.blocked > 0 ? (
          <div className="fc-failure-retry-blocked">
            <Text as="p" variant="label-13">
              {BLOCKED_RETRY_NOTE}
            </Text>
            {onOpenExecution
              ? originsWithErrors(execution.dependencies).map((item) => (
                  <Button
                    key={item.execution.id}
                    size="small"
                    variant="ghost"
                    disabledReason={sending ? SENDING_REASON : undefined}
                    onClick={() => {
                      onClose();
                      onOpenExecution(item.execution.id);
                    }}
                  >
                    {`Abrir a execução de ${item.workflow.name}`}
                  </Button>
                ))
              : null}
          </div>
        ) : null}
        <p role="status" className="fc-visually-hidden">
          {announcement}
        </p>
        {failure ? (
          <Notice
            type="error"
            title={failure.title}
            actions={
              pending && onOpenExecution ? (
                <Button
                  size="small"
                  onClick={() => {
                    onClose();
                    onOpenExecution(pending.id);
                  }}
                >
                  Abrir execução
                </Button>
              ) : isStorageUnavailable(shownError) ? (
                // The storage was down (D202): nothing was created, so the same send (with the files chosen) goes again.
                <Button
                  size="small"
                  loading={sending}
                  disabledReason={allowed ? undefined : NO_PERMISSION_MESSAGE}
                  onClick={() => submit({ preventDefault: () => undefined }, retry.error)}
                >
                  Tentar de novo
                </Button>
              ) : undefined
            }
          >
            {failure.message}
          </Notice>
        ) : null}
      </form>
    </Dialog>
  );
}
