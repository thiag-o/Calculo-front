import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Loading, Notice, Skeleton, Status, Text } from '../../design-system';
import { useSession } from '../../session';
import { isRunning, statusPresentation, useExecution, useProceedExecution, type Execution, type ExecutionMode } from '../api';
import { dateTime, executionDuration, executionVersionText, modeText, shortDateTime, triggeredByText } from '../list/format';
import { DependencySection } from '../dependency-tree';
import { DependentsSection } from '../propagation';
import {
  ExecutionRecords,
  NO_RECORDS_FILTER,
  errorGroupLabel,
  type ErrorGroupFilter,
  type RecordsFilter,
  type RenderRecordAction,
  type RenderRecordTrace,
} from '../records';
import { TRIGGER_PERMISSION } from '../trigger';
import { ReferenceComparison } from '../comparison';
import { AwaitingConfirmation, DeliveryDiff, EXPIRED_TEXT, hasDeliveryDiff } from '../diff';
import { DISMISS_PERMISSION, DismissDialog, DismissedSection, canDismiss, currentTarget, type DismissTarget } from '../dismissals';
import { FailureRetryDialog, canRetryFailures } from '../failure-retry';
import { REPROCESS_PERMISSION, ReprocessDialog, isReprocessable } from '../reprocessing';
import { NO_RECORD_TO_DEBUG, firstRecordErrorMessage, useFirstRecordOfGroup } from '../debug';
import { CancelDialog, CancelExecution } from './CancelExecution';
import { DownloadOutput } from './DownloadOutput';
import {
  PHASE_STATE_WORDS,
  TRACE_LEVEL_LABELS,
  countText,
  executionPhases,
  executionProgress,
  parameterText,
  percentText,
  shortId,
} from './format';
import { CheckIcon, ChevronIcon } from './icons';
import { ABORT_GUIDANCE, canRetryExecution, executionErrorMessage, proceedErrorMessage } from './messages';
import { FilesRead } from './FilesRead';
import { DerivedExecutions, OriginLine, PropagatedLine } from './Lineage';
import { DecisionNote, DuplicateKeyExamples, PreValidationSummary, duplicateKeysText } from './PreValidation';
import { SourceCounts } from './SourceCounts';
import { StateSection, type StateTarget } from './StateSection';
import './execution-panel.css';

/** The permission of the records table and of the trace (E6-21). */
export const TRACES_PERMISSION = 'traces.view';
/** The permission of the simulations: it also decides on, and cancels, a simulation (E7-21). */
export const SIMULATIONS_PERMISSION = 'simulations.run';
/** The permission of the reprocessing and of the failure retry (epic 11), declared with the dialog of the reprocessing. */
export { REPROCESS_PERMISSION };

/** The permission that cancels an execution and decides on its pre-validation alert, by the mode (contract, ADR 0046). */
export const MODE_PERMISSIONS: Readonly<Record<ExecutionMode, string>> = {
  batch: TRIGGER_PERMISSION,
  simulation: SIMULATIONS_PERMISSION,
  // Epic 11 (ADR 0046): `executions.reprocess` in the reprocessing and in the failure retry.
  reprocessing: REPROCESS_PERMISSION,
  failure_retry: REPROCESS_PERMISSION,
  // Epic 13: the run for another workflow is decided on by whoever may trigger batches.
  dependency: TRIGGER_PERMISSION,
};

export interface ExecutionPanelProps {
  /** The execution (`/executions/:id` in the module). */
  executionId: string;
  /**
   * The trace of a record, in the side drawer: the module passes the trace component of the editor's "Calcular"
   * (exported by `editor/index.ts`), because executions never imports the editor (ADR 0062). Without it, the drawer shows
   * the outputs and the hashes.
   */
  renderRecordTrace?: RenderRecordTrace;
  /** An action of the open record in the trace drawer (**Salvar como teste**, E10-29), wired by the module (ADR 0078). */
  renderRecordAction?: RenderRecordAction;
  /**
   * Opens the panel of another execution (`/executions/:id` in the module): the execution this one ran again over (a
   * confirmed overlap, E7-21), the origin and the reprocessings of this one, the reprocessing just triggered and the one that
   * already waits (E11-18). Without it, those executions are plain text and the dialog only closes after **Reprocessar**.
   */
  onOpenExecution?: (id: string, target?: { resultKey: string }) => void;
  /**
   * The record whose drawer starts open: where `onOpenExecution` with a `resultKey` leads (the link of a blocked record to
   * the record of the origin that failed, E13-18). The module reads it from the address. Needs `traces.view`.
   */
  openRecordKey?: string;
  /**
   * Opens the screen of a state (`/states/:id` in the module): the "Abrir estado" of the Estado section, which shows only with
   * `states.view`. The module passes it, because executions never imports `states` (ADR 0081). Without it, the link does not show.
   * After a confirmed reprocessing with Estado, `target` says where the screen opens: the cascade simulation it started
   * (`cascadeId`, **Ver proposta**) or a changed key (`key`, **Simular cascata**); the module builds the address (ADR 0097).
   */
  onOpenState?: (stateId: string, target?: StateTarget) => void;
  /**
   * Opens the catalog (`/catalog` in the module): the "Abrir catálogo" of an execution aborted by `catalog_changed` (E10-32),
   * which says a variable changed in the catalog since the version. Executions never imports `catalog`, so the button shows
   * only when whoever mounts the panel passes this prop.
   */
  onOpenCatalog?: () => void;
  /** Opens a workflow: the names of **Dependentes** are links only with it. The module passes it. */
  onOpenWorkflow?: (id: string) => void;
  /**
   * **Depurar** (E11-22, `traces.view`): opens the "Depurar" screen of a record (the module navigates to
   * `/executions/:id/records/:resultKey/debug`): on each record, in the trace drawer and, as "Depurar o primeiro", on each
   * error group. Without it, none of them shows.
   */
  onDebugRecord?: (resultKey: string) => void;
}

/**
 * The panel of one execution (E6-21, E7-21): status and abort reason, the phases Carga → Pré-validação → Cálculo → Entrega
 * (Comparação in a simulation) with the progress bar, the comparison with the reference file at the top of a simulation
 * (E7-26), the pre-validation alert waiting for "Prosseguir" or "Cancelar", the
 * summary (resolved parameters, the "agora", trace level, error limit, who triggered or the schedule, the overlap), the
 * pre-validation, the counts of the Fonte blocks, the totals, the errors grouped by block and code (a click filters the
 * records) and, with `traces.view`, the records with the trace drawer. "Baixar CSV" (disabled with the reason) and
 * "Cancelar execução" (with the permission of the mode, while it runs). Asks the API again every 2 s until a final state.
 * Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot` (portals).
 */
export function ExecutionPanel({
  executionId,
  renderRecordTrace,
  renderRecordAction,
  onOpenExecution,
  onOpenState,
  onOpenCatalog,
  onOpenWorkflow,
  onDebugRecord,
  openRecordKey,
}: ExecutionPanelProps) {
  const titleId = useId();
  const session = useSession();
  const query = useExecution(executionId);
  const execution = query.data;
  const recordsHeading = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLDivElement>(null);
  // One cancel dialog for the header's button and the alert's: the execution leaving `awaiting_decision` moves the button, and
  // the dialog (with the error of a `409 execution_finished`) must stay where it is.
  const [cancelling, setCancelling] = useState<{ origin: HTMLElement | null } | null>(null);
  const [recordsFilter, setRecordsFilter] = useState<RecordsFilter>(NO_RECORDS_FILTER);
  // The **Reprocessar** dialog (E11-18), from the header, the chosen records or the band of a reprocessing that got outdated.
  const [reprocessing, setReprocessing] = useState<ReprocessRequest | null>(null);
  // The **Reprocessar falhas** dialog (E11-20); the button that opened it gets the focus back.
  const [retrying, setRetrying] = useState<{ opener: HTMLElement } | null>(null);
  // The **Ignorar com justificativa** modal of an error group (E11-21); the button that opened it gets the focus back.
  const [dismissing, setDismissing] = useState<{ target: DismissTarget; opener: HTMLElement } | null>(null);
  const proceed = useProceedExecution(executionId);
  const canViewTraces = session.hasPermission(TRACES_PERMISSION);
  // "Depurar o primeiro" of an error group (E11-22): the first record of the group with a trace opens the "Depurar" screen.
  const firstOfGroup = useFirstRecordOfGroup(executionId);
  const [debugFailure, setDebugFailure] = useState<string | null>(null);
  const [debuggingGroup, setDebuggingGroup] = useState<string | null>(null);
  // The search of the first record is dropped when the panel leaves (nothing is set nor opened after that).
  const debugSearch = useRef<AbortController | null>(null);
  useEffect(() => () => debugSearch.current?.abort(), []);

  if (!execution) {
    if (query.isPending) {
      return (
        <section className="fc-execution" aria-label="Execução">
          <Loading label="Carregando a execução">
            <div className="fc-execution-skeleton">
              <Skeleton width={280} />
              <Skeleton width={160} />
              <Skeleton width="100%" />
              <Skeleton width="100%" />
              <Skeleton width="60%" />
            </div>
          </Loading>
        </section>
      );
    }
    return (
      <section className="fc-execution" aria-label="Execução">
        <Notice
          type="error"
          title="Não foi possível carregar a execução"
          actions={
            canRetryExecution(query.error) ? (
              <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
                Tentar de novo
              </Button>
            ) : undefined
          }
        >
          {executionErrorMessage(query.error)}
        </Notice>
      </section>
    );
  }

  const presentation = statusPresentation(execution);
  const version = executionVersionText(execution);
  const canDecide = session.hasPermission(MODE_PERMISSIONS[execution.mode]);
  const awaitingDecision = execution.status === 'awaiting_decision';
  // The reprocessing waiting for the confirmation (E11-19): the band at the top has its own "Cancelar".
  const awaitingConfirmation = execution.status === 'awaiting_confirmation';
  const canReprocess = session.hasPermission(REPROCESS_PERMISSION) && isReprocessable(execution);
  const canRetry = session.hasPermission(REPROCESS_PERMISSION) && canRetryFailures(execution);
  const canIgnore = session.hasPermission(DISMISS_PERMISSION) && canDismiss(execution);
  const canReadDefinition = canViewTraces || (execution.mode === 'simulation' && session.hasPermission(SIMULATIONS_PERMISSION));

  async function debugFirst(group: ErrorGroupFilter) {
    // One search at a time: while one runs every "Depurar o primeiro" shows it is busy (the click does nothing, visibly).
    if (!onDebugRecord || debugSearch.current !== null) return;
    const id = `${group.nodeId ?? ''}:${group.code}`;
    const controller = new AbortController();
    debugSearch.current = controller;
    setDebuggingGroup(id);
    setDebugFailure(null);
    try {
      const resultKey = await firstOfGroup({ nodeId: group.nodeId, code: group.code }, controller.signal);
      if (controller.signal.aborted) return;
      if (resultKey) onDebugRecord(resultKey);
      else setDebugFailure(NO_RECORD_TO_DEBUG);
    } catch (error) {
      if (!controller.signal.aborted) setDebugFailure(firstRecordErrorMessage(error));
    } finally {
      if (debugSearch.current === controller) debugSearch.current = null;
      if (!controller.signal.aborted) setDebuggingGroup(null);
    }
  }

  function chooseGroup(group: ErrorGroupFilter) {
    setRecordsFilter({ status: null, group });
    // The records are below: the focus goes to their title, so the keyboard and the screen reader follow the filter.
    recordsHeading.current?.focus();
    recordsHeading.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <section className="fc-execution" aria-labelledby={titleId}>
      <header className="fc-execution-top">
        <div ref={title} tabIndex={-1} className="fc-execution-title">
          <Text as="h1" variant="heading-24" id={titleId} className="fc-execution-wrap">
            {execution.workflow_name}
          </Text>
          <div className="fc-execution-subtitle">
            <Status tone={presentation.tone} pulsing={presentation.pulsing}>
              {presentation.label}
            </Status>
            <Text variant="mono-13" emphasis="secondary" title={execution.id}>
              <span className="fc-visually-hidden">Execução </span>
              {shortId(execution.id)}
            </Text>
            {version ? (
              <Text variant="mono-13" title={execution.workflow_version === null ? undefined : `Versão ${execution.workflow_version}`}>
                {version}
              </Text>
            ) : null}
            {modeText(execution.mode) ? (
              <Text variant="label-13" emphasis="secondary">
                {modeText(execution.mode)}
              </Text>
            ) : null}
            {execution.workflow_version === null ? (
              <Text variant="label-13" emphasis="secondary">
                {`Revisão ${countText(execution.draft_revision)} do rascunho`}
              </Text>
            ) : null}
          </div>
          {execution.overlap_of ? <Overlap overlap={execution.overlap_of} onOpenExecution={onOpenExecution} /> : null}
          {execution.origin_execution ? (
            <OriginLine origin={execution.origin_execution} mode={execution.mode} onOpenExecution={onOpenExecution} />
          ) : null}
          {execution.propagated_from ? (
            <PropagatedLine propagatedFrom={execution.propagated_from} onOpenExecution={onOpenExecution} />
          ) : null}
        </div>
        <div className="fc-execution-actions">
          {/* While the alert or the confirmation waits, "Cancelar" is in it: one button per action. */}
          {canDecide && !awaitingDecision && !awaitingConfirmation ? (
            <CancelExecution execution={execution} onRequest={(origin) => setCancelling({ origin })} />
          ) : null}
          {canReprocess ? (
            <Button
              onClick={(event) =>
                setReprocessing({ originId: execution.id, resultKeys: null, restarted: false, opener: event.currentTarget })
              }
            >
              Reprocessar
            </Button>
          ) : null}
          {canRetry ? <Button onClick={(event) => setRetrying({ opener: event.currentTarget })}>Reprocessar falhas</Button> : null}
          {execution.mode === 'dependency' ? null : <DownloadOutput execution={execution} />}
        </div>
      </header>

      {query.isError ? (
        // A failed update keeps the last data on screen and stops the 2 s refresh (useExecution); this says so.
        <Notice
          type="error"
          title="Não foi possível atualizar a execução"
          actions={
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {executionErrorMessage(query.error)}
        </Notice>
      ) : null}

      {awaitingDecision ? (
        <DecisionNote
          execution={execution}
          canDecide={canDecide}
          proceeding={proceed.isPending}
          onProceed={() => {
            if (!proceed.isPending) proceed.mutate();
          }}
          onCancel={(origin) => setCancelling({ origin })}
        />
      ) : null}
      {/* Mounted in every reprocessing: its dialog outlives the band when the execution leaves `awaiting_confirmation`. */}
      {execution.mode === 'reprocessing' ? (
        <AwaitingConfirmation
          execution={execution}
          canConfirm={canDecide}
          cancelAction={(beforeRequest) => (
            <CancelExecution
              execution={execution}
              label="Cancelar"
              onRequest={(origin) => {
                beforeRequest();
                setCancelling({ origin });
              }}
            />
          )}
          fallbackFocus={() => title.current}
          onOpenExecution={onOpenExecution}
          onReprocessAgain={({ origin, version }) =>
            // D64: the whole scope again, on the version of the cancelled reprocessing; the dialog says why.
            setReprocessing({ originId: origin.id, resultKeys: null, version: version ?? undefined, restarted: true, opener: null })
          }
        />
      ) : null}
      {reprocessing ? (
        <ReprocessDialog
          workflowId={execution.workflow_id}
          originId={reprocessing.originId}
          resultKeys={reprocessing.resultKeys}
          version={reprocessing.version}
          restarted={reprocessing.restarted}
          focusOnClose={() => (reprocessing.opener?.isConnected ? reprocessing.opener : title.current)}
          onClose={() => setReprocessing(null)}
          onOpenExecution={onOpenExecution}
          onReprocessed={(created) => {
            setReprocessing(null);
            onOpenExecution?.(created.id);
          }}
        />
      ) : null}
      {/* Mounted while it is open, whatever `canRetry` says now: a permission read again during the send must not drop the dialog
          (and with it the answer, which opens the new execution). Without the permission the dialog disables the send and says why. */}
      {retrying ? (
        <FailureRetryDialog
          execution={execution}
          allowed={session.hasPermission(REPROCESS_PERMISSION)}
          onOpenExecution={onOpenExecution}
          focusOnClose={() => (retrying.opener.isConnected ? retrying.opener : title.current)}
          onClose={() => setRetrying(null)}
          onRetried={(created) => {
            setRetrying(null);
            onOpenExecution?.(created.id);
          }}
        />
      ) : null}
      {/* Mounted while open, with the permission as a prop: it closes by itself (through `onClose`) when the permission goes. */}
      {dismissing ? (
        <DismissDialog
          executionId={execution.id}
          target={currentTarget(dismissing.target, execution)}
          allowed={canIgnore}
          focusOnClose={() => (dismissing.opener.isConnected ? dismissing.opener : title.current)}
          onClose={() => setDismissing(null)}
          onDismissed={() => setDismissing(null)}
        />
      ) : null}
      {canDecide ? (
        <CancelDialog
          execution={execution}
          open={cancelling !== null}
          origin={cancelling?.origin ?? null}
          fallbackFocus={() => title.current}
          onClose={() => setCancelling(null)}
        />
      ) : null}
      {/* The error belongs to the alert: once the execution leaves `awaiting_decision` (this or another person decided), it goes. */}
      {proceed.isError && awaitingDecision ? (
        <Notice type="error" title="Não foi possível prosseguir">
          {proceedErrorMessage(proceed.error)}
        </Notice>
      ) : null}

      <StatusNotes execution={execution} onOpenExecution={onOpenExecution} onOpenCatalog={onOpenCatalog} />

      {/* A simulation with a reference file: the comparison goes at the top (E7-26). */}
      {execution.mode === 'simulation' && execution.reference_file ? (
        <ReferenceComparison execution={execution} renderRecordTrace={renderRecordTrace} renderRecordAction={renderRecordAction} />
      ) : null}

      <Phases execution={execution} />

      <section className="fc-execution-box" aria-label="Resumo">
        <Text as="h2" variant="heading-16">
          Resumo
        </Text>
        <Summary execution={execution} />
      </section>

      <DependencySection execution={execution} onOpenExecution={onOpenExecution} />

      {execution.files_read.length > 0 ? <FilesRead files={execution.files_read} /> : null}

      {execution.derived_executions && execution.derived_executions.length > 0 ? (
        <DerivedExecutions executions={execution.derived_executions} onOpenExecution={onOpenExecution} />
      ) : null}

      <DependentsSection
        key={execution.id}
        execution={execution}
        onOpenExecution={onOpenExecution}
        onOpenWorkflow={onOpenWorkflow}
        fallbackFocus={() => title.current}
      />

      {/* A simulation without a file or a reprocessing: the diff against the deliveries, after the summary (E11-17). */}
      {hasDeliveryDiff(execution) ? <DeliveryDiff execution={execution} /> : null}

      {execution.pre_validation ? <PreValidationSummary check={execution.pre_validation} /> : null}

      <SourceCounts execution={execution} canReadDefinition={canReadDefinition} />

      <StateSection execution={execution} onOpenState={onOpenState} />

      <section className="fc-execution-box" aria-label="Totais">
        <Text as="h2" variant="heading-16">
          Totais
        </Text>
        <Totals execution={execution} />
      </section>

      <ErrorGroups
        execution={execution}
        selected={recordsFilter.group}
        onChoose={canViewTraces ? chooseGroup : undefined}
        onDismiss={canIgnore ? (target, opener) => setDismissing({ target, opener }) : undefined}
        onDebugFirst={canViewTraces && onDebugRecord ? (group) => void debugFirst(group) : undefined}
        debugging={debuggingGroup}
        debugFailure={debugFailure}
      />

      {/* The records ignored with a justification (E11-21): only when there is one. */}
      {execution.totals.dismissed > 0 ? <DismissedSection executionId={execution.id} total={execution.totals.dismissed} /> : null}

      {canViewTraces ? (
        <ExecutionRecords
          ref={recordsHeading}
          execution={execution}
          filter={recordsFilter}
          onFilterChange={setRecordsFilter}
          renderRecordTrace={renderRecordTrace}
          renderRecordAction={renderRecordAction}
          onReprocessSelected={
            canReprocess
              ? (resultKeys, opener) => setReprocessing({ originId: execution.id, resultKeys, restarted: false, opener })
              : undefined
          }
          canDismiss={canIgnore}
          onDebugRecord={onDebugRecord}
          onOpenOrigin={onOpenExecution ? (id, resultKey) => onOpenExecution(id, { resultKey }) : undefined}
          initialRecordKey={openRecordKey}
        />
      ) : null}
    </section>
  );
}

/** What the **Reprocessar** dialog opens with (E11-18, D64). */
interface ReprocessRequest {
  originId: string;
  /** The chosen records; `null`: every record of the period. */
  resultKeys: readonly string[] | null;
  /** The version of a reprocessing cancelled because it got outdated; absent: the published one. */
  version?: number;
  /** Opened again after a `409 reprocessing_outdated`. */
  restarted: boolean;
  /** The button that opened it, which gets the focus back; `null` falls to the title of the panel. */
  opener: HTMLElement | null;
}

/** The abort reason, the wait for the lock of the state, the cancel request and the wait for the source. */
function StatusNotes({
  execution,
  onOpenExecution,
  onOpenCatalog,
}: {
  execution: Execution;
  onOpenExecution?: (id: string) => void;
  onOpenCatalog?: () => void;
}) {
  if (execution.status === 'aborted' && execution.abort_reason) {
    return (
      <Notice
        type="error"
        title="Execução abortada"
        actions={
          execution.abort_reason.code === 'catalog_changed' && onOpenCatalog ? (
            <Button size="small" onClick={onOpenCatalog}>
              Abrir catálogo
            </Button>
          ) : undefined
        }
      >
        <span className="fc-execution-code">{execution.abort_reason.code}</span> {execution.abort_reason.message}{' '}
        {ABORT_GUIDANCE[execution.abort_reason.code]}
        {execution.abort_reason.code === 'dependency_failed' ? (
          <FailedOrigins dependencies={execution.dependencies} onOpenExecution={onOpenExecution} />
        ) : null}
        {execution.abort_reason.code === 'duplicate_record_key' && execution.pre_validation ? (
          <span className="fc-execution-abort-keys">
            {`${duplicateKeysText(execution.pre_validation.duplicate_keys.count)}. Exemplos:`}
            <DuplicateKeyExamples keys={execution.pre_validation.duplicate_keys.examples} label="Chaves repetidas: exemplos" />
          </span>
        ) : null}
      </Notice>
    );
  }
  if (execution.status === 'cancelled' && execution.cancellation_reason === 'confirmation_expired') {
    return <Notice type="warning">{EXPIRED_TEXT}</Notice>;
  }
  if (execution.status === 'awaiting_source') {
    return (
      <Notice type="warning" title="Aguardando a fonte">
        {execution.next_retry_at ? `Uma fonte está fora do ar. A próxima tentativa é em ${dateTime(execution.next_retry_at)}. ` : 'Uma fonte está fora do ar. '}
        A execução tenta de novo sozinha depois de 30 s, 2 min e 10 min; se a quarta tentativa falhar, ela é abortada e nada
        é entregue.
      </Notice>
    );
  }
  if (execution.status === 'awaiting_state') return <StateWait execution={execution} onOpenExecution={onOpenExecution} />;
  if (isRunning(execution.status) && execution.cancel_requested_at) {
    return (
      <Notice type="warning" title="Cancelamento pedido">
        {`Pedido em ${dateTime(execution.cancel_requested_at)}. A execução para ao terminar a parte do lote em andamento e não entrega nada.`}
      </Notice>
    );
  }
  return null;
}

/** The origins that did not finish, which made this execution abort (E13-16), each with the link to its execution. */
function FailedOrigins({
  dependencies,
  onOpenExecution,
}: {
  dependencies: Execution['dependencies'];
  onOpenExecution?: (id: string) => void;
}) {
  return dependencies
    .filter((item) => item.execution.status === 'aborted' || item.execution.status === 'cancelled')
    .map((item) => (
      <span key={item.alias} className="fc-execution-abort-keys">
        {'Não terminou: '}
        {onOpenExecution ? (
          <button
            type="button"
            className="fc-execution-link"
            aria-label={`Abrir a execução que não terminou, de ${item.workflow.name}`}
            onClick={() => onOpenExecution(item.execution.id)}
          >
            {item.workflow.name}
          </button>
        ) : (
          item.workflow.name
        )}
      </span>
    ));
}

/** "Aguardando a execução 3f2a1c terminar de aplicar o estado Orçamento da campanha.", with the link to the one that holds the lock (E9-26). */
function StateWait({ execution, onOpenExecution }: { execution: Execution; onOpenExecution?: (id: string) => void }) {
  const holder = execution.state_application?.lock.waiting_for ?? null;
  const names = execution.state_application?.states.map((item) => item.state_name) ?? [];
  const what = names.length === 1 ? `o estado ${names[0]}` : names.length > 1 ? `os estados ${names.join(', ')}` : 'o estado';
  return (
    <Notice type="warning" title="Aguardando o estado">
      {holder ? (
        <>
          {'Aguardando a execução '}
          {onOpenExecution ? (
            <button type="button" className="fc-execution-link fc-execution-code" onClick={() => onOpenExecution(holder.id)}>
              {holder.id.slice(0, 6)}
            </button>
          ) : (
            <span className="fc-execution-code">{holder.id.slice(0, 6)}</span>
          )}
          {` terminar de aplicar ${what}.`}
        </>
      ) : (
        `Aguardando outra execução terminar de aplicar ${what}.`
      )}{' '}
      Quem espera há mais tempo começa primeiro; esta execução segue sozinha quando a trava soltar.
    </Notice>
  );
}

/** "Executada de novo sobre a execução de 03/11 às 02:00", with the link to it (a confirmed overlap, E7-21). */
function Overlap({ overlap, onOpenExecution }: { overlap: NonNullable<Execution['overlap_of']>; onOpenExecution?: (id: string) => void }) {
  const what = `execução de ${shortDateTime(overlap.created_at)}`;
  return (
    <Text as="p" variant="label-13" emphasis="secondary" className="fc-execution-overlap">
      Executada de novo sobre a{' '}
      {onOpenExecution ? (
        <button type="button" className="fc-execution-link" onClick={() => onOpenExecution(overlap.id)}>
          {what}
        </button>
      ) : (
        what
      )}
    </Text>
  );
}

/** The phases with the progress bar once the batch was counted. */
function Phases({ execution }: { execution: Execution }) {
  const phases = executionPhases(execution);
  const progress = executionProgress(execution);
  const counting = progress === null && (execution.status === 'loading' || execution.status === 'awaiting_source');
  return (
    <section className="fc-execution-box" aria-label="Fases">
      <ol className="fc-execution-phases">
        {phases.map((phase, index) => (
          <li
            key={phase.key}
            className={`fc-execution-phase fc-execution-phase-${phase.state}`}
            aria-current={
              phase.state === 'current' || phase.state === 'waiting' || phase.state === 'waiting_state' || phase.state === 'deciding' ? 'step' : undefined
            }
          >
            {index > 0 ? (
              <span className="fc-execution-phase-arrow">
                <ChevronIcon />
              </span>
            ) : null}
            {phase.state === 'done' ? <CheckIcon /> : null}
            <span className="fc-execution-phase-label">{phase.label}</span>
            <span className="fc-execution-phase-state">{PHASE_STATE_WORDS[phase.state]}</span>
          </li>
        ))}
      </ol>
      {progress ? (
        <div className="fc-execution-progress">
          <div
            className="fc-execution-meter"
            role="progressbar"
            aria-label={progress.label}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.done}
            aria-valuetext={progress.text}
          >
            <span className="fc-execution-meter-fill" style={{ width: `${progress.percent}%` }} />
          </div>
          <Text as="p" variant="label-13" emphasis="secondary" className="fc-execution-number">
            {progress.text}
          </Text>
        </div>
      ) : counting ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          Contando os registros do lote
        </Text>
      ) : null}
    </section>
  );
}

function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fc-execution-pair">
      <dt>{label}</dt>
      <dd>{children === '' || children === null ? '—' : children}</dd>
    </div>
  );
}

/** The resolved parameters, the "agora", the trace level, the error limit and who triggered. */
function Summary({ execution }: { execution: Execution }) {
  const parameters = Object.entries(execution.parameters);
  const duration = executionDuration(execution, new Date());
  return (
    <div className="fc-execution-summary">
      <dl className="fc-execution-pairs">
        {parameters.length > 0 ? (
          parameters.map(([name, value]) => (
            <Pair key={name} label={name}>
              {parameterText(value)}
            </Pair>
          ))
        ) : (
          <Pair label="Parâmetros">Sem parâmetros</Pair>
        )}
      </dl>
      <dl className="fc-execution-pairs">
        <Pair label="Agora">{dateTime(execution.now)}</Pair>
        <Pair label="Nível do trace">{TRACE_LEVEL_LABELS[execution.trace_level]}</Pair>
        <Pair label="Limite de erro">{percentText(execution.error_limit_percent)}</Pair>
        <Pair label="Disparado por">{`${triggeredByText(execution)} em ${dateTime(execution.created_at)}`}</Pair>
        <Pair label="Início">{dateTime(execution.started_at)}</Pair>
        <Pair label="Dados lidos em">{dateTime(execution.data_read_at)}</Pair>
        <Pair label="Duração">{duration}</Pair>
      </dl>
    </div>
  );
}

const TOTALS: readonly { key: keyof Execution['totals']; label: string; onlyWithAny?: boolean }[] = [
  { key: 'read', label: 'Lidos' },
  { key: 'ok', label: 'Ok' },
  { key: 'ok_with_warnings', label: 'Com avisos' },
  { key: 'error', label: 'Com erro' },
  // Epic 13 (E13-48): the records stopped by a failure of an origin; the line only shows once there is one.
  { key: 'blocked', label: 'Bloqueados', onlyWithAny: true },
  { key: 'ignored', label: 'Ignorados' },
  { key: 'filtered', label: 'Filtrados' },
  // Epic 11 (E11-21): the errors ignored with a justification; the line only shows once there is one.
  { key: 'dismissed', label: 'Ignorados com justificativa', onlyWithAny: true },
];

function Totals({ execution }: { execution: Execution }) {
  return (
    <dl className="fc-execution-totals">
      {TOTALS.filter((total) => !total.onlyWithAny || execution.totals[total.key] > 0).map((total) => (
        <div key={total.key} className="fc-execution-total">
          <dt>{total.label}</dt>
          <dd className="fc-execution-number">{countText(execution.totals[total.key])}</dd>
        </div>
      ))}
    </dl>
  );
}

function recordsCount(count: number): string {
  return count === 1 ? '1 registro' : `${countText(count)} registros`;
}

interface ErrorGroupsProps {
  execution: Execution;
  selected: ErrorGroupFilter | null;
  /** With `traces.view`: a click on a group filters the records. Without it, the groups are only read. */
  onChoose?: (group: ErrorGroupFilter) => void;
  /** With `errors.ignore` on a finished execution: **Ignorar com justificativa** on each group (E11-21), with the button. */
  onDismiss?: (target: DismissTarget, opener: HTMLElement) => void;
  /** With `traces.view` and the **Depurar** of the module: "Depurar o primeiro" on each group with a trace (E11-22). */
  onDebugFirst?: (group: ErrorGroupFilter) => void;
  /** The group whose first record is being looked for (`node:code`). */
  debugging?: string | null;
  /** Why "Depurar o primeiro" could not open a record. */
  debugFailure?: string | null;
}

/** The errors without a trace of their own (the record was not calculated): nothing to debug. */
const NO_TRACE_CODES: ReadonlySet<string> = new Set(['null_record_key', 'duplicate_record_key', 'empty_row', 'dependency_blocked']);

/** The errors grouped by block and code, from the largest (E6-21). */
function ErrorGroups({ execution, selected, onChoose, onDismiss, onDebugFirst, debugging = null, debugFailure = null }: ErrorGroupsProps) {
  const groups = execution.error_groups;
  return (
    <section className="fc-execution-box" aria-label="Erros agrupados">
      <Text as="h2" variant="heading-16">
        Erros agrupados
      </Text>
      {groups.length > 0 ? (
        <ul className="fc-execution-groups">
          {groups.map((group) => {
            const label = errorGroupLabel(group);
            const filter: ErrorGroupFilter = { nodeId: group.node_id, code: group.code, label };
            const isSelected = selected !== null && selected.nodeId === group.node_id && selected.code === group.code;
            const debuggable = onDebugFirst !== undefined && !NO_TRACE_CODES.has(group.code);
            const groupId = `${group.node_id ?? ''}:${group.code}`;
            const content = (
              <>
                <span className="fc-execution-group-what">
                  <span className="fc-execution-group-name">{label}</span>
                  <span className="fc-execution-code">{group.code}</span>
                </span>
                <span className="fc-execution-group-count">{recordsCount(group.count)}</span>
              </>
            );
            return (
              <li key={groupId} className={onDismiss || debuggable ? 'fc-execution-group fc-execution-group-with-action' : 'fc-execution-group'}>
                {onChoose ? (
                  <button
                    type="button"
                    className="fc-execution-group-button"
                    aria-pressed={isSelected}
                    aria-label={`${label}, ${group.code}: ${recordsCount(group.count)}. Filtrar os registros`}
                    onClick={() => onChoose(filter)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className="fc-execution-group-line">{content}</div>
                )}
                {debuggable ? (
                  <Button
                    size="small"
                    loading={debugging !== null}
                    aria-label={`Depurar o primeiro registro de ${label}, ${group.code}`}
                    onClick={() => onDebugFirst?.(filter)}
                  >
                    Depurar o primeiro
                  </Button>
                ) : null}
                {onDismiss ? (
                  <Button
                    size="small"
                    aria-label={`Ignorar com justificativa os ${recordsCount(group.count)} de ${label}, ${group.code}`}
                    onClick={(event) =>
                      onDismiss({ kind: 'group', nodeId: group.node_id, code: group.code, label, count: group.count }, event.currentTarget)
                    }
                  >
                    Ignorar com justificativa
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {groups.length > 0 && debugFailure ? <Notice type="error">{debugFailure}</Notice> : null}
      {groups.length > 0 ? null : (
        <Text as="p" variant="label-13" emphasis="secondary">
          {isRunning(execution.status) ? 'Nenhum registro com erro até agora.' : 'Nenhum registro com erro.'}
        </Text>
      )}
    </section>
  );
}

