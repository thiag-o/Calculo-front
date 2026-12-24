import * as RadixDialog from '@radix-ui/react-dialog';
import { useMemo, useRef, type ReactNode } from 'react';
import type { Schemas } from '../../api';
import { Button, Loading, Notice, Skeleton, Status, Text, useFluxoPortal } from '../../design-system';
import { useExecutionDefinition, useExecutionRecord, useStateValueTypes, type ExecutionDefinition, type ExecutionRecord, type ExecutionRecordTrace } from '../api';
import { CloseIcon } from './icons';
import { MultipleItems, blockNames } from './MultipleItems';
import { StateTrace, stateNodes, stateSymbols } from './StateTrace';
import { frozenTypeSymbols } from './frozenTypes';
import { RECORD_STATUS, STOPPED_BEFORE_CALCULATION, recordKeyText } from './labels';
import { DEBUG_LABEL, traceErrorMessage } from './messages';

/** What the drawer gives the trace component (the one of the editor's "Calcular", wired by the module, ADR 0062). */
export interface RecordTraceRenderProps {
  /** The stored trace of the record (the format of the unit run). */
  trace: ExecutionRecordTrace;
  /** The record as the execution kept it (status, key, hashes, outputs). */
  record: ExecutionRecord;
  /** The definition the execution ran, frozen: it names the blocks and gives the types of the values (B154). */
  definition: ExecutionDefinition['definition'];
  /**
   * The versions of the components the execution froze, by the path of the instance (`grp_pontuacao`, `grp_pontuacao/bonus`): they
   * name the blocks inside a component and type what was read there (E12-30). Empty without components.
   */
  components: ExecutionDefinition['components'];
  /**
   * The state values of the trace (`origin: state_value`, one per Estado block that ran), with the type of the state (the frozen definition or the state itself), for
   * the trace component to show them in the Brazilian pattern as "Calcular" does. The module adds the symbols it knows (F165).
   */
  symbols: Schemas['Symbol'][];
}

/** Renders the trace of a record (blocks, values, rule, warnings, outputs and hashes). */
export type RenderRecordTrace = (props: RecordTraceRenderProps) => ReactNode;

/** The note of the minimal level (E6-21). */
export const MINIMAL_TRACE_NOTE = 'Esta execução guardou o trace mínimo.';

/** What the drawer gives the action of a record (E10-29): which record is open. */
export interface RecordActionRenderProps {
  workflowId: string;
  executionId: string;
  /** The key of the record in the execution (`result_key`). */
  resultKey: string;
  /** The record as the execution kept it. */
  record: ExecutionRecord;
}

/**
 * Renders an action of the open record, beside its status and key (**Salvar como teste**, wired by the module so executions
 * never imports `test-cases`, ADR 0078). The module decides the permissions.
 */
export type RenderRecordAction = (props: RecordActionRenderProps) => ReactNode;

export interface RecordTraceDrawerProps {
  executionId: string;
  /**
   * The workflow the execution ran, for `renderRecordAction`. Without it, or without the render prop, the drawer has no
   * action.
   */
  workflowId?: string;
  /** An action of the record (E10-29), drawn beside its status and key. Without it, the drawer is as it was. */
  renderRecordAction?: RenderRecordAction;
  /** The record whose trace is open; `null` closes the drawer. */
  resultKey: string | null;
  onClose: () => void;
  renderRecordTrace?: RenderRecordTrace;
  /** Who gets the focus back on close (the key that opened the drawer); a function, read only on close. */
  focusOnClose?: () => HTMLElement | null | undefined;
  /** **Depurar** (E11-22): opens the "Depurar" screen of the open record. Without it, the drawer has no such action. */
  onDebugRecord?: (resultKey: string) => void;
  /** Opens the record of the origin that blocked this one (E13-18). Without it, that record is plain text. */
  onOpenOrigin?: (executionId: string, resultKey: string) => void;
}

/**
 * The side drawer with the stored trace of one record (E6-21). In the minimal level, only the hashes, with "Esta execução
 * guardou o trace mínimo."; in the standard and full ones, the trace through `renderRecordTrace` (without it, the outputs
 * and the hashes). Modal: the focus stays inside, Esc and "Fechar" close and the focus goes back to the record. The portal
 * sits in the module root (ADR 0011).
 */
export function RecordTraceDrawer({
  executionId,
  workflowId,
  resultKey,
  onClose,
  renderRecordTrace,
  renderRecordAction,
  focusOnClose,
  onDebugRecord,
  onOpenOrigin,
}: RecordTraceDrawerProps) {
  const portal = useFluxoPortal();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <RadixDialog.Root open={resultKey !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      {portal && resultKey !== null ? (
        <RadixDialog.Portal container={portal}>
          <RadixDialog.Overlay className="fc-record-drawer-backdrop" />
          <RadixDialog.Content
            ref={panel}
            className="fc-record-drawer"
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              // The focus goes to the drawer itself, not to "Fechar": its tooltip would open on focus and the first Esc
              // would close the tooltip, not the drawer (as in the Dialog of the design system).
              event.preventDefault();
              panel.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              // Without a Radix trigger, the focus would be lost: it goes back to the record that opened the drawer.
              const target = focusOnClose?.();
              if (!target?.isConnected) return;
              event.preventDefault();
              target.focus();
            }}
          >
            <div className="fc-record-drawer-header">
              <RadixDialog.Title asChild>
                <Text as="h2" variant="heading-16">
                  Trace do registro
                </Text>
              </RadixDialog.Title>
              <RadixDialog.Close asChild>
                <Button iconOnly variant="ghost" size="small" label="Fechar" icon={<CloseIcon />} />
              </RadixDialog.Close>
            </div>
            <div className="fc-record-drawer-body">
              <DrawerContent
                executionId={executionId}
                workflowId={workflowId}
                resultKey={resultKey}
                renderRecordTrace={renderRecordTrace}
                renderRecordAction={renderRecordAction}
                onDebugRecord={onDebugRecord}
                onOpenOrigin={onOpenOrigin}
              />
            </div>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      ) : null}
    </RadixDialog.Root>
  );
}

function DrawerContent({
  executionId,
  workflowId,
  resultKey,
  renderRecordTrace,
  renderRecordAction,
  onDebugRecord,
  onOpenOrigin,
}: {
  executionId: string;
  workflowId?: string;
  resultKey: string;
  renderRecordTrace?: RenderRecordTrace;
  renderRecordAction?: RenderRecordAction;
  onDebugRecord?: (resultKey: string) => void;
  onOpenOrigin?: (executionId: string, resultKey: string) => void;
}) {
  const query = useExecutionRecord(executionId, resultKey);
  const record = query.data;

  if (query.isPending) {
    return (
      <Loading label="Carregando o trace do registro">
        <div className="fc-record-drawer-skeleton">
          <Skeleton width="50%" />
          <Skeleton width="80%" />
          <Skeleton width="100%" />
          <Skeleton width="70%" />
        </div>
      </Loading>
    );
  }
  if (!record) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar o trace"
        actions={
          <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {traceErrorMessage(query.error)}
      </Notice>
    );
  }

  const status = RECORD_STATUS[record.status];
  return (
    <>
      <div className="fc-record-drawer-record">
        <Status tone={status.tone}>{status.word}</Status>
        <Text as="p" variant="mono-13" className="fc-record-drawer-key">
          <span className="fc-visually-hidden">Registro </span>
          {recordKeyText(record.record_key)}
        </Text>
        {onDebugRecord && record.status !== 'blocked' ? (
          <Button size="small" className="fc-record-drawer-debug" onClick={() => onDebugRecord(resultKey)}>
            {DEBUG_LABEL}
          </Button>
        ) : null}
      </div>
      {record.status === 'blocked' ? (
        <BlockedNote record={record} showMessage={!renderRecordTrace} canDebug={onDebugRecord !== undefined} onOpenOrigin={onOpenOrigin} />
      ) : null}
      {workflowId !== undefined && renderRecordAction ? renderRecordAction({ workflowId, executionId, resultKey, record }) : null}

      {record.trace_level === 'minimal' || record.trace === null ? (
        <>
          <div className="fc-record-drawer-note">
            <Text as="p" variant="label-14" medium>
              {MINIMAL_TRACE_NOTE}
            </Text>
            <Text as="p" variant="label-13" emphasis="secondary">
              Só os hashes das entradas e da saída ficaram guardados: eles provam se o dado mudou, sem mostrar os valores.
            </Text>
          </div>
          <Hashes record={record} />
        </>
      ) : (
        <>
          {renderRecordTrace ? (
            <FrozenTrace executionId={executionId} record={record} trace={record.trace} renderRecordTrace={renderRecordTrace} />
          ) : (
            <>
              <Outputs record={record} />
              <StateTrace trace={record.trace} record={record} />
              <MultipleItems trace={record.trace} />
              <Hashes record={record} />
            </>
          )}
        </>
      )}
    </>
  );
}

/**
 * Why a record is blocked (E13-18): the message of the API (the trace component shows it when it draws the trace), the
 * first record of the origin that failed, with the link to it in its execution, how many more there are and, where
 * **Depurar** would be, why there is none.
 */
function BlockedNote({
  record,
  showMessage,
  canDebug,
  onOpenOrigin,
}: {
  record: ExecutionRecord;
  showMessage: boolean;
  canDebug: boolean;
  onOpenOrigin?: (executionId: string, resultKey: string) => void;
}) {
  const origin = record.blocked_by;
  const message = showMessage ? record.trace?.error?.message : undefined;
  const key = origin ? recordKeyText(origin.record_key) : '';
  return (
    <div className="fc-record-drawer-note">
      {message ? (
        <Text as="p" variant="label-14">
          {message}
        </Text>
      ) : null}
      {origin ? (
        <Text as="p" variant="label-14">
          {`Falhou em ${origin.workflow_name}: `}
          {onOpenOrigin ? (
            <button
              type="button"
              className="fc-records-key"
              aria-label={`Abrir o registro ${key} de ${origin.workflow_name}`}
              onClick={() => onOpenOrigin(origin.execution_id, origin.result_key)}
            >
              {key}
            </button>
          ) : (
            <span className="fc-record-drawer-mono">{key}</span>
          )}
          {origin.blocked_records > 1 ? ` e mais ${(origin.blocked_records - 1).toLocaleString('pt-BR')}` : null}
        </Text>
      ) : null}
      {canDebug ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {STOPPED_BEFORE_CALCULATION}
        </Text>
      ) : null}
    </div>
  );
}

/** The trace of a record with the frozen definition of the execution (names of the blocks and types of the values). */
function FrozenTrace({
  executionId,
  record,
  trace,
  renderRecordTrace,
}: {
  executionId: string;
  record: ExecutionRecord;
  trace: ExecutionRecordTrace;
  renderRecordTrace: RenderRecordTrace;
}) {
  const query = useExecutionDefinition(executionId);
  const stateTypes = useStateValueTypes(stateNodes(trace.nodes).map((node) => node.state!.state_id));
  const definition = query.data?.definition;
  const variableTypes = query.data?.variable_types ?? null;
  const symbols = useMemo(
    () => (definition ? [...frozenTypeSymbols(variableTypes, definition), ...stateSymbols(trace, definition, stateTypes)] : []),
    [trace, definition, variableTypes, stateTypes],
  );
  if (query.isPending) {
    return (
      <Loading label="Carregando a definição da execução">
        <div className="fc-record-drawer-skeleton">
          <Skeleton width="60%" />
          <Skeleton width="90%" />
          <Skeleton width="100%" />
        </div>
      </Loading>
    );
  }
  if (!query.data) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar a definição da execução"
        actions={
          <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {traceErrorMessage(query.error)}
      </Notice>
    );
  }
  return (
    <>
      {renderRecordTrace({ trace, record, definition: query.data.definition, components: query.data.components, symbols })}
      <StateTrace trace={trace} record={record} definition={query.data.definition} />
      <MultipleItems trace={trace} names={blockNames(query.data.definition.root.nodes)} />
    </>
  );
}

/** The output fields as the API sends them (when no component renders the trace). */
function Outputs({ record }: { record: ExecutionRecord }) {
  const entries = Object.entries(record.outputs ?? {});
  return (
    <section className="fc-record-drawer-section" aria-label="Saídas">
      <Text as="h3" variant="heading-14">
        Saídas
      </Text>
      {entries.length > 0 ? (
        <dl className="fc-record-drawer-values">
          {entries.map(([name, value]) => (
            <div key={name} className="fc-record-drawer-value">
              <dt className="fc-record-drawer-mono">{name}</dt>
              <dd className="fc-record-drawer-mono">{value === null ? '—' : String(value)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <Text as="p" variant="label-13" emphasis="secondary">
          Sem saídas neste registro.
        </Text>
      )}
    </section>
  );
}

function Hashes({ record }: { record: ExecutionRecord }) {
  return (
    <dl className="fc-record-drawer-values" aria-label="Hashes">
      <div className="fc-record-drawer-value">
        <dt>Hash das entradas</dt>
        <dd className="fc-record-drawer-mono fc-record-drawer-hash">{record.input_hash}</dd>
      </div>
      <div className="fc-record-drawer-value">
        <dt>Hash da saída</dt>
        <dd className="fc-record-drawer-mono fc-record-drawer-hash">{record.output_hash ?? '—'}</dd>
      </div>
    </dl>
  );
}
