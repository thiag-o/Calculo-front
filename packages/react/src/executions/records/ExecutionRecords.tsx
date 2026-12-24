import { useQueryClient } from '@tanstack/react-query';
import { forwardRef, useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import { ApiError } from '../../api';
import { Button, Checkbox, EmptyState, Notice, Select, Status, Table, Text, textClasses, type SelectOption, type TableColumn } from '../../design-system';
import {
  executionRecordListsKey,
  executionRecordsKey,
  useExecutionRecords,
  type Execution,
  type ExecutionRecordFilter,
  type ExecutionRecordSummary,
  type RecordFailureCode,
  type RecordStatus,
} from '../api';
import { DismissDialog } from '../dismissals';
import { EmptyFilterIcon, ListIcon } from './icons';
import { RECORD_STATUS, RECORD_STATUS_CHOICES, nodelessName, recordKeyText } from './labels';
import { DEBUG_LABEL, recordsErrorMessage, recordsSummary } from './messages';
import { RecordSelectionBar, selectableKeys, useRecordSelection } from './RecordSelection';
import { RecordTraceDrawer, type RenderRecordAction, type RenderRecordTrace } from './RecordTraceDrawer';
import './records.css';

/** Value of "Todos" in the status filter (Radix Select does not accept an empty value). */
const ALL = 'all';

/** The options of the status filter; "bloqueado" only when the execution has a blocked record (E13-48). */
function statusOptions(withBlocked: boolean): readonly SelectOption[] {
  return [
    { value: ALL, label: 'Todos os status' },
    ...RECORD_STATUS_CHOICES.filter((choice) => withBlocked || choice.value !== 'blocked').map((choice) => ({
      value: choice.value,
      label: choice.label,
    })),
  ];
}

/** An error group chosen in the panel: the records with the error in that node and code. */
export interface ErrorGroupFilter {
  /** The node; `null` in the batch source and in the key errors (then `without_node=true` filters). */
  nodeId: string | null;
  code: RecordFailureCode;
  /** How the group reads ("calc_pontos" or "Fonte do lote"). */
  label: string;
}

/** The filter of the records table: one status at a time and, optionally, an error group. */
export interface RecordsFilter {
  status: RecordStatus | null;
  group: ErrorGroupFilter | null;
}

export const NO_RECORDS_FILTER: RecordsFilter = { status: null, group: null };

/** **Depurar** on each calculated record (E11-22): a record without `result_key` has no trace to debug. */
function debugColumn(onDebugRecord: (resultKey: string) => void): TableColumn<ExecutionRecordSummary> {
  return {
    key: 'debug',
    title: 'Ações',
    hiddenTitle: true,
    skeletonWidth: 72,
    cell: (record) => {
      const resultKey = record.result_key;
      // A blocked record stopped before the calculation: there is nothing to debug (E13-18).
      if (!resultKey || record.status === 'blocked') return null;
      return (
        <Button size="small" aria-label={`${DEBUG_LABEL} ${recordKeyText(record.record_key)}`} onClick={() => onDebugRecord(resultKey)}>
          {DEBUG_LABEL}
        </Button>
      );
    },
  };
}

/** The API filter of the table filter. A group without a node filters with `without_node=true` (B154) and the code. */
export function apiRecordFilter(filter: RecordsFilter): ExecutionRecordFilter {
  return {
    ...(filter.status ? { statuses: [filter.status] } : {}),
    ...(filter.group ? (filter.group.nodeId ? { nodeId: filter.group.nodeId } : { withoutNode: true }) : {}),
    ...(filter.group ? { code: filter.group.code } : {}),
  };
}

export interface ExecutionRecordsProps {
  execution: Execution;
  filter: RecordsFilter;
  onFilterChange: (filter: RecordsFilter) => void;
  /** The trace of a record in the drawer (the component of the editor, wired by the module, ADR 0062). */
  renderRecordTrace?: RenderRecordTrace;
  /** An action of the open record in the drawer (**Salvar como teste**, wired by the module, ADR 0078). */
  renderRecordAction?: RenderRecordAction;
  /**
   * **Reprocessar selecionados** (E11-18): with it (`executions.reprocess` on a finished execution), **Selecionar registros**
   * turns on a box per record and this gets the chosen result keys (up to 10.000) and the button, which gets the focus back
   * when the dialog closes. Without it, the list has no choice.
   */
  onReprocessSelected?: (resultKeys: readonly string[], opener: HTMLElement) => void;
  /**
   * **Ignorar com justificativa** of the choice (E11-21, `errors.ignore` on a finished execution that is not a simulation): the
   * bar of the choice gets the action, which takes only the chosen records with error and opens the modal. The list turns the
   * choice on even without `onReprocessSelected`.
   */
  canDismiss?: boolean;
  /**
   * **Depurar** (E11-22, `traces.view`): opens the "Depurar" screen of a record (the module navigates to
   * `/executions/:id/records/:resultKey/debug`). With it, each calculated record and the trace drawer get the action; without
   * it, they are as before.
   */
  onDebugRecord?: (resultKey: string) => void;
  /**
   * Opens a record of another execution: the link of a blocked record to the one of the origin that failed (E13-18). Without
   * it, that record is plain text.
   */
  onOpenOrigin?: (executionId: string, resultKey: string) => void;
  /** The record whose drawer starts open (the address of a record of this execution). */
  initialRecordKey?: string;
}

/**
 * Registros (E6-21, `traces.view`): the records of the execution in the reading order, with status, key and error, the
 * status filter and the error group chosen in the panel; "Carregar mais registros" by cursor. The key of a calculated
 * record opens its trace in the side drawer. While the execution runs, the list is read again at each new chunk.
 */
export const ExecutionRecords = forwardRef<HTMLHeadingElement, ExecutionRecordsProps>(function ExecutionRecords(
  { execution, filter, onFilterChange, renderRecordTrace, renderRecordAction, onReprocessSelected, canDismiss = false, onDebugRecord, onOpenOrigin, initialRecordKey },
  headingRef,
) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const statusFilter = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const setHeading = (element: HTMLHeadingElement | null) => {
    heading.current = element;
    const outer: Ref<HTMLHeadingElement> = headingRef;
    if (typeof outer === 'function') outer(element);
    else if (outer) outer.current = element;
  };
  const [openKey, setOpenKey] = useState<string | null>(initialRecordKey ?? null);
  const opener = useRef<HTMLElement | null>(null);
  const apiFilter = apiRecordFilter(filter);
  const list = useExecutionRecords(execution.id, apiFilter);
  const records = list.data;
  const statusByKey = useMemo(
    () => new Map((records ?? []).flatMap((record) => (record.result_key ? [[record.result_key, record.status] as const] : []))),
    [records],
  );
  const selection = useRecordSelection((resultKey) => statusByKey.get(resultKey));
  // The records ignored by the modal, which opens from the bar; the button that opened it gets the focus back.
  const [dismissing, setDismissing] = useState<{ resultKeys: readonly string[]; blockedKeys: ReadonlySet<string>; opener: HTMLElement } | null>(null);
  const hasSelection = onReprocessSelected !== undefined || canDismiss;
  const choosing = hasSelection && selection.active;
  const loadedKeys = useMemo(() => selectableKeys(records), [records]);
  // A record without `result_key` (failed before it had one) is told apart by its place in the list: two of them can
  // share the record key and the error code.
  const positions = useMemo(() => new Map((records ?? []).map((record, index) => [record, index])), [records]);
  const filtered = filter.status !== null || filter.group !== null;
  const noDataError = list.isError && records === undefined ? list.error : null;
  const invalidCursor = list.error instanceof ApiError && list.error.code === 'invalid_cursor';

  // A new chunk (or the final state) brings new records: every list of this execution is read again.
  const progressMark = `${execution.progress.chunks_done}:${execution.status}`;
  const lastMark = useRef(progressMark);
  useEffect(() => {
    if (lastMark.current === progressMark) return;
    lastMark.current = progressMark;
    void queryClient.invalidateQueries({ queryKey: executionRecordListsKey(execution.id) });
  }, [progressMark, execution.id, queryClient]);

  // "Carregar mais registros" goes away on the last page, with the focus on it: the focus goes to the title of the table
  // instead of falling to the `body`.
  // Only when the focus was on that button: a change of filter that ends the pages does not take the focus (nor the scroll) away.
  const hasNextPage = list.hasNextPage;
  const hadNextPage = useRef(hasNextPage);
  const moreFocused = useRef(false);
  useEffect(() => {
    const lost = hadNextPage.current && !hasNextPage;
    hadNextPage.current = hasNextPage;
    if (!lost) return;
    const hadFocus = moreFocused.current;
    moreFocused.current = false;
    if (hadFocus && document.activeElement === document.body) heading.current?.focus();
  }, [hasNextPage]);

  // The change of filter or of page is announced by a region that is always there, so the screen reader hears it even when the
  // table has nothing to show (the status of the table itself is not a live region).
  const announcement = noDataError
    ? 'Não foi possível carregar os registros'
    : list.isPending || list.isPlaceholderData
      ? ''
      : records && records.length > 0
        ? recordsSummary(records.length, hasNextPage, filtered)
        : records
          ? 'Nenhum registro'
          : '';

  function clearFilters() {
    onFilterChange(NO_RECORDS_FILTER);
    // The action goes away with the new list: focus goes to the status filter.
    statusFilter.current?.focus();
  }

  const selectColumn: TableColumn<ExecutionRecordSummary> = {
    key: 'select',
    title: 'Seleção',
    hiddenTitle: true,
    width: '44px',
    skeletonWidth: 16,
    cell: (record) => {
      const resultKey = record.result_key;
      if (!resultKey) return null;
      return (
        <Checkbox
          className="fc-records-check"
          label={<span className="fc-visually-hidden">{`Selecionar ${recordKeyText(record.record_key)}`}</span>}
          checked={selection.selected.has(resultKey)}
          onCheckedChange={(checked) => selection.toggle(resultKey, checked === true)}
        />
      );
    },
  };

  const columns: readonly TableColumn<ExecutionRecordSummary>[] = [
    ...(choosing ? [selectColumn] : []),
    {
      key: 'status',
      title: 'Status',
      skeletonWidth: 80,
      cell: (record) => {
        const status = RECORD_STATUS[record.status];
        return (
          <Status tone={status.tone} className="fc-records-nowrap">
            {status.word}
          </Status>
        );
      },
    },
    {
      key: 'key',
      title: 'Registro',
      skeletonWidth: 200,
      cell: (record) => {
        const key = recordKeyText(record.record_key);
        const resultKey = record.result_key;
        return resultKey ? (
          <button
            type="button"
            className="fc-records-key"
            aria-label={`Abrir o trace de ${key}`}
            onClick={(event) => {
              opener.current = event.currentTarget;
              setOpenKey(resultKey);
            }}
          >
            {key}
          </button>
        ) : (
          <span className="fc-records-what">
            <Text variant="mono-13" className="fc-records-wrap">
              {key}
            </Text>
            <Text variant="label-12" emphasis="secondary">
              Sem trace: o registro não foi calculado
            </Text>
          </span>
        );
      },
    },
    {
      key: 'error',
      title: 'Erro',
      skeletonWidth: 220,
      cell: (record) =>
        record.error_code ? (
          <span className="fc-records-what">
            <Text variant="mono-13" className="fc-records-wrap">
              {record.error_node_id ?? nodelessName(record.error_code)}
            </Text>
            <Text variant="mono-12" emphasis="secondary" className="fc-records-wrap">
              {record.error_code}
            </Text>
          </span>
        ) : null,
    },
    ...(onDebugRecord ? [debugColumn(onDebugRecord)] : []),
  ];

  // The API refused the filter chosen: trying again with it changes nothing, so it also offers the unfiltered records.
  const invalidFilter = filtered && list.error instanceof ApiError && list.error.code === 'invalid_data';
  const defaultFilterButton = (
    <Button size="small" onClick={clearFilters}>
      Ver as divergências
    </Button>
  );

  const clearButton = (
    <Button size="small" onClick={clearFilters}>
      Limpar filtros
    </Button>
  );

  return (
    <section className="fc-records" aria-labelledby={titleId}>
      <div className="fc-records-top">
        <h2 id={titleId} ref={setHeading} tabIndex={-1} className={`fc-text ${textClasses({ variant: 'heading-16' })} fc-records-title`}>
          Registros
        </h2>
        <Text as="p" variant="label-13" emphasis="secondary">
          {records && records.length > 0 ? recordsSummary(records.length, list.hasNextPage, filtered) : 'Na ordem de leitura do lote'}
        </Text>
      </div>

      <p role="status" className="fc-visually-hidden fc-records-status">
        {announcement}
      </p>

      <div className="fc-records-filters" role="group" aria-label="Filtros dos registros">
        <Select
          ref={statusFilter}
          className="fc-records-filter"
          label="Status"
          options={statusOptions(execution.totals.blocked > 0 || filter.status === 'blocked')}
          value={filter.status ?? ALL}
          onValueChange={(value) => onFilterChange({ ...filter, status: value === ALL ? null : (value as RecordStatus) })}
        />
        {filter.group ? (
          <div className="fc-records-group" role="status">
            <Text variant="label-13" emphasis="secondary">
              Erro
            </Text>
            <Text variant="mono-13">{filter.group.label}</Text>
            <Text variant="mono-12" emphasis="secondary">
              {filter.group.code}
            </Text>
            <Button size="small" variant="ghost" onClick={() => onFilterChange({ ...filter, group: null })}>
              Limpar filtro do erro
            </Button>
          </div>
        ) : null}
      </div>

      {hasSelection ? (
        <RecordSelectionBar
          selection={selection}
          loadedKeys={loadedKeys}
          onReprocessSelected={onReprocessSelected}
          onDismissSelected={canDismiss ? (resultKeys, opener) => setDismissing({ resultKeys, blockedKeys: selection.blockedKeys ?? new Set(), opener }) : undefined}
          fallbackFocus={() => heading.current}
        />
      ) : null}
      {dismissing ? (
        <DismissDialog
          executionId={execution.id}
          target={{ kind: 'keys', resultKeys: dismissing.resultKeys, blockedKeys: dismissing.blockedKeys }}
          focusOnClose={() => (dismissing.opener.isConnected ? dismissing.opener : heading.current)}
          onClose={() => setDismissing(null)}
          onRefused={(refused) => {
            // The API said these are not errors (any more): they leave the choice and the target of the modal, so the next try
            // does not repeat the refusal.
            selection.toggleAll(refused, false);
            setDismissing((current) => (current ? { ...current, resultKeys: current.resultKeys.filter((key) => !refused.includes(key)) } : current));
          }}
          onDismissed={() => {
            // The ignored records leave the choice: they are not errors any more.
            selection.toggleAll(dismissing.resultKeys, false);
            setDismissing(null);
          }}
        />
      ) : null}

      <Table
        caption="Registros da execução"
        columns={columns}
        rows={records}
        rowKey={(record) => record.result_key ?? `row:${positions.get(record) ?? -1}:${JSON.stringify(record.record_key)}`}
        loading={list.isPending}
        loadingRows={5}
        error={
          noDataError ? (
            <Notice
              type="error"
              title="Não foi possível carregar os registros"
              actions={
                <>
                  <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
                    Tentar de novo
                  </Button>
                  {invalidFilter ? defaultFilterButton : null}
                </>
              }
            >
              {recordsErrorMessage(noDataError)}
            </Notice>
          ) : undefined
        }
        empty={
          filtered ? (
            <EmptyState
              icon={<EmptyFilterIcon />}
              title="Nenhum registro com esse filtro"
              description="Mude o status ou limpe os filtros para ver todos os registros."
              action={clearButton}
            />
          ) : (
            <EmptyState
              icon={<ListIcon />}
              title="Nenhum registro ainda"
              description="Os registros aparecem aqui conforme a execução calcula cada parte do lote."
            />
          )
        }
      />

      {list.isError && records !== undefined ? (
        <Notice
          type="error"
          title={list.isFetchNextPageError ? 'Não foi possível carregar mais registros' : 'Não foi possível atualizar os registros'}
          actions={
            invalidCursor ? (
              <Button
                size="small"
                loading={list.isFetching}
                onClick={() => void queryClient.resetQueries({ queryKey: executionRecordsKey(execution.id, apiFilter), exact: true })}
              >
                Recarregar registros
              </Button>
            ) : (
              <>
                <Button size="small" loading={list.isFetching} onClick={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}>
                  Tentar de novo
                </Button>
                {invalidFilter ? defaultFilterButton : null}
              </>
            )
          }
        >
          {recordsErrorMessage(list.error)}
        </Notice>
      ) : list.hasNextPage ? (
        <div className="fc-records-more" onFocus={() => (moreFocused.current = true)} onBlur={() => (moreFocused.current = false)}>
          <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            Carregar mais registros
          </Button>
        </div>
      ) : null}

      <RecordTraceDrawer
        executionId={execution.id}
        workflowId={execution.workflow_id}
        resultKey={openKey}
        onClose={() => setOpenKey(null)}
        renderRecordTrace={renderRecordTrace}
        renderRecordAction={renderRecordAction}
        focusOnClose={() => opener.current}
        onDebugRecord={onDebugRecord}
        onOpenOrigin={
          onOpenOrigin
            ? (originId, originKey) => {
                setOpenKey(null);
                onOpenOrigin(originId, originKey);
              }
            : undefined
        }
      />
    </section>
  );
});
