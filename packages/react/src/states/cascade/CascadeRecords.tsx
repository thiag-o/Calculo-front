import { useEffect, useId, useRef, useState } from 'react';
import { Button, Checkbox, EmptyState, Notice, Table, Text, textClasses, type TableColumn } from '../../design-system';
import { isFinalError, readErrorMessage, recordKeyText, scalarText, useCascadeRecords, type CascadeRecord, type State } from '../api';
import { changedFields } from './format';

export interface CascadeRecordsProps {
  state: Pick<State, 'id' | 'value_type'>;
  cascadeId: string;
  /** The execution step whose records are shown (from 1). */
  index: number;
  /** "Passo 1 · Execução 3f2a1c · fev/2026": what the title says about the step. */
  stepTitle: string;
  onClose: () => void;
}

/**
 * **Ver registros** of an execution step (E9-29): the table Registro · Antes · Depois · Campos que mudam, each value as
 * "original → simulado", with the filter "Só os que mudam", 50 records per page with "Carregar mais". A record that failed in
 * the recalculation shows the error. The title takes the focus when it opens.
 */
export function CascadeRecords({ state, cascadeId, index, stepTitle, onClose }: CascadeRecordsProps) {
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [changedOnly, setChangedOnly] = useState(false);
  const records = useCascadeRecords(state.id, cascadeId, index, changedOnly);
  const rows = records.data;
  const noDataError = records.isError && rows === undefined ? records.error : null;

  useEffect(() => {
    title.current?.focus();
  }, [index]);

  const value = (scalar: CascadeRecord['original']['before'] | null) => (scalar === null ? '—' : scalarText(scalar, state.value_type));
  const pair = (original: CascadeRecord['original']['before'] | null, simulated: CascadeRecord['original']['before'] | null) => (
    <Text variant="mono-13" className="fc-cascade-nowrap">
      {`${value(original)} → ${value(simulated)}`}
    </Text>
  );

  const columns: TableColumn<CascadeRecord>[] = [
    {
      key: 'record',
      title: 'Registro',
      skeletonWidth: 56,
      cell: (record) => <Text variant="mono-13">{recordKeyText(record.record_key)}</Text>,
    },
    { key: 'before', title: 'Antes', skeletonWidth: 120, cell: (record) => pair(record.original.before, record.simulated.before) },
    { key: 'after', title: 'Depois', skeletonWidth: 120, cell: (record) => pair(record.original.after, record.simulated.after) },
    {
      key: 'fields',
      title: 'Campos que mudam (original → simulado)',
      skeletonWidth: 200,
      cell: (record) => {
        if (record.outcome === 'failed') {
          return (
            <Text variant="label-14" className="fc-cascade-record-error">
              {record.error ? `Falhou no recálculo: ${record.error.message}` : 'Falhou no recálculo.'}
            </Text>
          );
        }
        const fields = changedFields(record);
        if (fields.length === 0) return null;
        return (
          <ul className="fc-cascade-fields">
            {fields.map((field) => (
              <li key={field.name}>
                <Text variant="mono-13">{field.name}</Text>{' '}
                <Text variant="mono-13" className="fc-cascade-nowrap">{`${field.original} → ${field.simulated}`}</Text>
              </li>
            ))}
          </ul>
        );
      },
    },
  ];

  return (
    <section className="fc-cascade-records" aria-labelledby={titleId}>
      <div className="fc-cascade-records-head">
        <h2 id={titleId} ref={title} tabIndex={-1} className={`fc-text ${textClasses({ variant: 'heading-16' })} fc-cascade-records-title`}>
          {`Registros do ${stepTitle}`}
        </h2>
        <Button size="small" variant="ghost" onClick={onClose}>
          Fechar registros
        </Button>
      </div>
      <Checkbox label="Só os que mudam" checked={changedOnly} onCheckedChange={(checked) => setChangedOnly(checked === true)} />
      <div
        className="fc-cascade-scroll"
        role="region"
        tabIndex={0}
        aria-label="Tabela dos registros do passo"
        aria-busy={records.isPlaceholderData || undefined}
      >
        <Table
          caption={`Registros do ${stepTitle}`}
          columns={columns}
          rows={rows}
          rowKey={(record) => record.result_key}
          loading={records.isPending}
          loadingRows={5}
          error={
            noDataError ? (
              <Notice
                type="error"
                title="Não foi possível carregar os registros"
                actions={
                  isFinalError(noDataError) ? undefined : (
                    <Button size="small" loading={records.isFetching} onClick={() => void records.refetch()}>
                      Tentar de novo
                    </Button>
                  )
                }
              >
                {readErrorMessage(noDataError)}
              </Notice>
            ) : undefined
          }
          empty={
            changedOnly ? (
              <EmptyState
                title="Nenhum registro muda neste passo"
                description="Desmarque “Só os que mudam” para ver todos os registros."
              />
            ) : (
              <EmptyState title="Nenhum registro neste passo" description="A execução não aplicou o estado em nenhum registro." />
            )
          }
        />
      </div>
      {records.isError && rows !== undefined ? (
        <Notice
          type="error"
          title="Não foi possível carregar mais registros"
          actions={
            <Button size="small" loading={records.isFetching} onClick={() => void records.fetchNextPage()}>
              Tentar de novo
            </Button>
          }
        >
          {readErrorMessage(records.error)}
        </Notice>
      ) : records.hasNextPage && !records.isPlaceholderData ? (
        <div className="fc-cascade-more">
          <Button loading={records.isFetchingNextPage} onClick={() => void records.fetchNextPage()}>
            Carregar mais
          </Button>
        </div>
      ) : null}
    </section>
  );
}
