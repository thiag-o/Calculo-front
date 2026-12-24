import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { Schemas } from '../../api';
import { Button, Loading, Notice, Skeleton, Status, Text, textClasses } from '../../design-system';
import {
  useExecution,
  useExecutionDefinition,
  useExecutionRecord,
  useStateValueTypes,
  type Execution,
  type ExecutionDefinition,
  type ExecutionRecord,
  type ExecutionRecordTrace,
} from '../api';
import { RECORD_STATUS, STOPPED_BEFORE_CALCULATION, frozenTypeSymbols, recordKeyText, stateNodes, stateSymbols, nodelessName, type RenderRecordAction } from '../records';
import { BlockPanel } from './BlockPanel';
import { BackIcon, NextIcon, PreviousIcon } from './icons';
import {
  BACK_LABEL,
  GROUP_FAILED_REASON,
  KEYS_HELP,
  RETRY_LABEL,
  UNKNOWN_POSITION_REASON,
  UNKNOWN_POSITION_TEXT,
  MINIMAL_DEBUG_NOTE,
  NEXT_LABEL,
  NO_ANALYSIS_NOTE,
  PREVIOUS_LABEL,
  debugErrorMessage,
  positionLabel,
  positionText,
  versionText,
} from './messages';
import { useDefinitionAnalysis, type DebugGroup } from './queries';
import { useGroupNavigation, type GroupNavigation } from './useGroupNavigation';
import './debug.css';

/** What the screen gives the canvas (the one of the editor, wired by the module, ADR 0062). */
export interface RecordCanvasRenderProps {
  /** The workflow the execution ran. */
  workflowId: string;
  /** The definition the execution ran, frozen. */
  definition: ExecutionDefinition['definition'];
  /** The analysis of the frozen definition (the links); `null` when it could not be read. */
  analysis: Schemas['Analysis'] | null;
  /** The stored trace of the record. */
  trace: ExecutionRecordTrace;
  /** The types of the values: the frozen `variable_types` and the type of each state. */
  symbols: Schemas['Symbol'][];
  /** The versions of the components the execution froze, by the path of the instance (E12-30): they name and type what ran inside one. */
  components: ExecutionDefinition['components'];
  /** The block selected on the screen; `null`: none. */
  selectedNodeId: string | null;
  /** A block chosen on the canvas (`null`: the selection was cleared). */
  onSelectNode: (nodeId: string | null) => void;
  /** Enter on a block: the panel of the block takes the focus. */
  onOpenNode: () => void;
}

/** Draws the frozen definition in read-only, with the values of the record on each block. */
export type RenderRecordCanvas = (props: RecordCanvasRenderProps) => ReactNode;

export interface RecordDebugProps {
  /** The execution (`/executions/:id/records/:resultKey/debug` in the module). */
  executionId: string;
  /** The record (`result_key`). */
  resultKey: string;
  /** The canvas: the module passes the one of the editor (`RecordCanvas`), because executions never imports the editor. */
  renderRecordCanvas: RenderRecordCanvas;
  /** **Salvar como teste** (E10-11), wired by the module with its permission (ADR 0078). Without it, no action. */
  renderRecordAction?: RenderRecordAction;
  /** "Voltar para a execução": the panel of the execution. */
  onBack: () => void;
  /** **Anterior** and **Próximo**: the "Depurar" screen of another record of the group. */
  onOpenRecord: (resultKey: string) => void;
}

/**
 * The "Depurar" screen of one stored record (E11-22; design §12, "Tela de debug"), full screen like the editor: on top,
 * "Voltar para a execução", the key of the record, its status, the version and **Salvar como teste**; the canvas of the
 * frozen definition in read-only with the values of the record (by render prop), the block that failed selected and the
 * side panel with the error and what the selected block read and gave. **Anterior** and **Próximo** (and the arrows ← →) go
 * through the records of the same error group. With the trace level `minimal`, a note in place of the canvas. Needs
 * `traces.view` (the module opens it only with it), `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function RecordDebug({ executionId, resultKey, renderRecordCanvas, renderRecordAction, onBack, onOpenRecord }: RecordDebugProps) {
  const execution = useExecution(executionId);
  const record = useExecutionRecord(executionId, resultKey);
  const trace = record.data?.trace ?? null;
  // A blocked record is not in an error group to walk through (the groups walked are the ones of the status `error`).
  const failedAt = record.data?.status === 'blocked' ? null : trace?.error;
  const group = useKeptGroup(record.data === undefined ? undefined : failedAt ? { nodeId: failedAt.node_id, code: failedAt.code } : null);
  const navigation = useGroupNavigation(execution.data, resultKey, group, onOpenRecord);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!navigation || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    // The arrows of a field, of the canvas (it moves its own way) and of a dialog over the screen are theirs.
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="tablist"], .fc-debug-canvas')) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft' && !navigation.previousReason) navigation.previous();
    if (event.key === 'ArrowRight' && !navigation.nextReason) navigation.next();
  };

  const failure = execution.error ?? record.error;
  return (
    <div className="fc-debug" onKeyDown={onKeyDown}>
      <header className="fc-debug-bar">
        <Button variant="ghost" size="small" icon={<BackIcon />} onClick={onBack}>
          {BACK_LABEL}
        </Button>
        {record.data ? <RecordTitle record={record.data} /> : record.isPending ? <Skeleton width="220px" /> : null}
        {execution.data ? <VersionTag execution={execution.data} /> : null}
        {navigation && group ? <Navigation navigation={navigation} group={group} /> : null}
        {record.data && execution.data && renderRecordAction ? (
          <div className="fc-debug-action">
            {renderRecordAction({ workflowId: execution.data.workflow_id, executionId, resultKey, record: record.data })}
          </div>
        ) : null}
      </header>

      {!record.data || !execution.data ? (
        record.isPending || execution.isPending ? (
          <Loading label="Carregando o registro">
            <div className="fc-debug-body">
              <div className="fc-debug-canvas fc-debug-skeleton">
                <Skeleton width="40%" />
                <Skeleton width="70%" />
                <Skeleton width="55%" />
              </div>
              <div className="fc-debug-panel fc-debug-skeleton">
                <Skeleton width="60%" />
                <Skeleton width="90%" />
                <Skeleton width="80%" />
              </div>
            </div>
          </Loading>
        ) : (
          <div className="fc-debug-message">
            <Notice
              type="error"
              title="Não foi possível abrir o registro"
              actions={
                <>
                  <Button
                    size="small"
                    loading={record.isFetching || execution.isFetching}
                    onClick={() => {
                      if (record.isError) void record.refetch();
                      if (execution.isError) void execution.refetch();
                    }}
                  >
                    Tentar de novo
                  </Button>
                  <Button size="small" variant="ghost" onClick={onBack}>
                    {BACK_LABEL}
                  </Button>
                </>
              }
            >
              {debugErrorMessage(failure)}
            </Notice>
          </div>
        )
      ) : record.data.status === 'blocked' ? (
        <div className="fc-debug-message">
          <Notice
            type="warning"
            actions={
              <Button size="small" onClick={onBack}>
                {BACK_LABEL}
              </Button>
            }
          >
            {STOPPED_BEFORE_CALCULATION}
          </Notice>
        </div>
      ) : record.data.trace_level === 'minimal' || trace === null ? (
        <div className="fc-debug-message">
          <Notice
            type="warning"
            actions={
              <Button size="small" onClick={onBack}>
                {BACK_LABEL}
              </Button>
            }
          >
            {MINIMAL_DEBUG_NOTE}
          </Notice>
        </div>
      ) : (
        <Debugger
          key={resultKey}
          execution={execution.data}
          trace={trace}
          renderRecordCanvas={renderRecordCanvas}
        />
      )}
    </div>
  );
}

function sameGroup(a: DebugGroup | null, b: DebugGroup | null): boolean {
  return a === b || (a !== null && b !== null && a.nodeId === b.nodeId && a.code === b.code);
}

/**
 * The error group of the record on screen. While the next record loads (`undefined`, after **Anterior** or **Próximo**), the
 * group of the previous one stays: the navigation is not taken down, so the focus stays on its button, the arrows keep
 * working and the position is announced by the same live region.
 */
function useKeptGroup(loaded: DebugGroup | null | undefined): DebugGroup | null {
  const [kept, setKept] = useState<DebugGroup | null>(loaded ?? null);
  if (loaded !== undefined && !sameGroup(loaded, kept)) setKept(loaded);
  return loaded === undefined || sameGroup(loaded, kept) ? kept : loaded;
}

/** The key of the record (mono) and its status. */
function RecordTitle({ record }: { record: ExecutionRecord }) {
  const status = RECORD_STATUS[record.status];
  return (
    <div className="fc-debug-record">
      <h1 className={`fc-text fc-debug-key ${textClasses({ variant: 'mono-13', medium: true })}`}>
        <span className="fc-visually-hidden">Depurar o registro</span>{' '}
        {recordKeyText(record.record_key)}
      </h1>
      <Status tone={status.tone}>{status.word}</Status>
    </div>
  );
}

function VersionTag({ execution }: { execution: Execution }) {
  return (
    <Text as="span" variant="mono-13" emphasis="secondary" className="fc-debug-version">
      <span className="fc-visually-hidden">Versão</span>{' '}
      {versionText(execution.workflow_version, execution.draft_revision)}
    </Text>
  );
}

/** **Anterior**, "3 de 12" and **Próximo**, in the error group of the record. */
function Navigation({ navigation, group }: { navigation: GroupNavigation; group: DebugGroup }) {
  const where = group.nodeId ?? nodelessName(group.code);
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // The button that had the focus. A button that becomes disabled (the first or the last of the group, or while the list
  // loads) is drawn again by the design system (the tooltip of the reason): the focus goes back to it, never to the page.
  const focused = useRef<'previous' | 'next' | null>(null);
  useLayoutEffect(() => {
    const wanted = focused.current === 'previous' ? previous.current : focused.current === 'next' ? next.current : null;
    if (!wanted || document.activeElement === wanted) return;
    const active = document.activeElement;
    if (active === null || active === document.body || !active.isConnected) wanted.focus();
  });
  return (
    <div
      className="fc-debug-nav"
      role="group"
      aria-label="Registros do mesmo erro"
      onFocus={(event) => {
        const target: EventTarget = event.target;
        focused.current = target === previous.current ? 'previous' : target === next.current ? 'next' : null;
      }}
      onBlur={(event) => {
        // Left for somewhere else on purpose (Tab, a click): forgotten. A button taken down sends no blur.
        if (event.relatedTarget !== null) focused.current = null;
      }}
    >
      <Button ref={previous} size="small" icon={<PreviousIcon />} disabledReason={navigation.previousReason} onClick={navigation.previous}>
        {PREVIOUS_LABEL}
      </Button>
      <Text as="span" variant="label-13" emphasis="secondary" className="fc-debug-position">
        <span aria-hidden="true">
          {navigation.position !== null ? positionText(navigation.position, navigation.total) : navigation.unknown || navigation.retry ? UNKNOWN_POSITION_TEXT : '…'}
        </span>
        <span className="fc-visually-hidden" role="status">
          {navigation.position !== null
            ? positionLabel(navigation.position, navigation.total, group.code, where)
            : navigation.retry
              ? GROUP_FAILED_REASON
              : navigation.unknown
                ? UNKNOWN_POSITION_REASON
                : ''}
        </span>
      </Text>
      <Button ref={next} size="small" icon={<NextIcon />} disabledReason={navigation.nextReason} onClick={navigation.next}>
        {NEXT_LABEL}
      </Button>
      {navigation.retry ? (
        <Button size="small" variant="ghost" onClick={navigation.retry}>
          {RETRY_LABEL}
        </Button>
      ) : null}
      <span className="fc-visually-hidden">{KEYS_HELP}</span>
    </div>
  );
}

/** The canvas and the panel of a record with a trace. Mounted again for each record (`key`), so the failed block is selected. */
function Debugger({ execution, trace, renderRecordCanvas }: { execution: Execution; trace: ExecutionRecordTrace; renderRecordCanvas: RenderRecordCanvas }) {
  const definition = useExecutionDefinition(execution.id);
  const analysis = useDefinitionAnalysis(execution.id, execution.workflow_id, definition.data?.definition);
  const stateTypes = useStateValueTypes(stateNodes(trace.nodes).map((node) => node.state!.state_id));
  const panel = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLElement>(null);
  // The block that failed starts selected; without one, no block.
  const [selected, setSelected] = useState<string | null>(trace.error?.node_id ?? null);
  const frozen = definition.data;
  const symbols = useMemo(
    () => (frozen ? [...frozenTypeSymbols(frozen.variable_types, frozen.definition), ...stateSymbols(trace, frozen.definition, stateTypes)] : []),
    [frozen, trace, stateTypes],
  );

  if (!frozen) {
    if (definition.isPending) return <DebuggerSkeleton />;
    return (
      <div className="fc-debug-message">
        <Notice
          type="error"
          title="Não foi possível carregar a definição da execução"
          actions={
            <Button size="small" loading={definition.isFetching} onClick={() => void definition.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {debugErrorMessage(definition.error)}
        </Notice>
      </div>
    );
  }
  // The analysis only helps (the links): the canvas and the panel show without it while it comes (drawn again when it
  // arrives); a failure leaves them without it, with the note and "Tentar de novo".
  const analyzed = analysis.data ?? null;

  return (
    <>
      {analysis.isError ? (
        <Notice
          type="warning"
          className="fc-debug-note"
          actions={
            <Button
              size="small"
              loading={analysis.isFetching}
              onClick={(event) => {
                const button = event.currentTarget;
                void analysis.refetch().then((result) => {
                  // The note goes away with the button: the focus goes to the canvas it was about, which stays on screen.
                  const active = document.activeElement;
                  if (result.isSuccess && (active === button || active === document.body || active === null)) canvas.current?.focus();
                });
              }}
            >
              {RETRY_LABEL}
            </Button>
          }
        >
          {NO_ANALYSIS_NOTE}
        </Notice>
      ) : null}
      <div className="fc-debug-body">
        <section ref={canvas} className="fc-debug-canvas" aria-label="Canvas do registro" tabIndex={-1}>
          {renderRecordCanvas({
            workflowId: execution.workflow_id,
            definition: frozen.definition,
            analysis: analyzed,
            trace,
            symbols,
            components: frozen.components,
            selectedNodeId: selected,
            onSelectNode: setSelected,
            onOpenNode: () => panel.current?.focus(),
          })}
        </section>
        <BlockPanel ref={panel} definition={frozen.definition} trace={trace} analysis={analyzed} symbols={symbols} nodeId={selected} components={frozen.components} />
      </div>
    </>
  );
}

function DebuggerSkeleton() {
  return (
    <Loading label="Carregando o canvas do registro">
      <div className="fc-debug-body">
        <div className="fc-debug-canvas fc-debug-skeleton">
          <Skeleton width="40%" />
          <Skeleton width="70%" />
        </div>
        <div className="fc-debug-panel fc-debug-skeleton">
          <Skeleton width="60%" />
          <Skeleton width="90%" />
        </div>
      </div>
    </Loading>
  );
}
