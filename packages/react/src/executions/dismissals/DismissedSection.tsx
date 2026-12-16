import { useId } from 'react';
import { Button, EmptyState, Notice, Table, Text, type TableColumn } from '../../design-system';
import { dateTime } from '../list/format';
import { recordKeyOrUnavailable } from '../records/labels';
import { dismissalsErrorMessage, dismissedSummary } from './messages';
import { useDismissals, type Dismissal } from './queries';
import './dismissals.css';

export interface DismissedSectionProps {
  executionId: string;
  /** `totals.dismissed` of the execution: the section is for the panel that has at least one. */
  total: number;
}

const COLUMNS: readonly TableColumn<Dismissal>[] = [
  {
    key: 'record',
    title: 'Registro',
    skeletonWidth: 160,
    cell: (dismissal) => (
      <Text variant="mono-13" className="fc-dismissed-wrap">
        {recordKeyOrUnavailable(dismissal.record_key, dismissal.result_key)}
      </Text>
    ),
  },
  {
    key: 'justification',
    title: 'Justificativa',
    skeletonWidth: 240,
    cell: (dismissal) => <span className="fc-dismissed-wrap">{dismissal.justification}</span>,
  },
  {
    key: 'by',
    title: 'Quem',
    skeletonWidth: 100,
    cell: (dismissal) => dismissal.dismissed_by.name,
  },
  {
    key: 'at',
    title: 'Quando',
    skeletonWidth: 120,
    cell: (dismissal) => dateTime(dismissal.dismissed_at),
  },
];

/**
 * **Ignorados** (E11-21): the records ignored with a justification, with the justification, who and when, newest first, 50
 * per page with "Carregar mais". Shown by the panel when `totals.dismissed` is above zero; with the states of loading, error
 * and the empty list (the count can be ahead of the list for a moment after a dismissal).
 */
export function DismissedSection({ executionId, total }: DismissedSectionProps) {
  const titleId = useId();
  const list = useDismissals(executionId);
  const items = list.data;
  const noDataError = list.isError && items === undefined ? list.error : null;
  return (
    <section className="fc-execution-box" aria-labelledby={titleId}>
      <div className="fc-dismissed-top">
        <Text as="h2" variant="heading-16" id={titleId}>
          Ignorados
        </Text>
        <Text as="p" variant="label-13" emphasis="secondary">
          {dismissedSummary(total)}
        </Text>
      </div>
      <Table
        caption="Registros ignorados com justificativa"
        columns={COLUMNS}
        rows={items}
        rowKey={(dismissal) => dismissal.result_key}
        loading={list.isPending}
        loadingRows={2}
        error={
          noDataError ? (
            <Notice
              type="error"
              title="Não foi possível carregar os registros ignorados"
              actions={
                <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
                  Tentar de novo
                </Button>
              }
            >
              {dismissalsErrorMessage(noDataError)}
            </Notice>
          ) : undefined
        }
        empty={<EmptyState title="Nenhum registro ignorado ainda" description="Os registros ignorados com justificativa aparecem aqui." />}
      />
      {list.isError && items !== undefined ? (
        <Notice
          type="error"
          title={list.isFetchNextPageError ? 'Não foi possível carregar mais registros ignorados' : 'Não foi possível atualizar os registros ignorados'}
          actions={
            <Button size="small" loading={list.isFetching} onClick={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}>
              Tentar de novo
            </Button>
          }
        >
          {dismissalsErrorMessage(list.error)}
        </Notice>
      ) : list.hasNextPage ? (
        <div className="fc-dismissed-more">
          <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            Carregar mais
          </Button>
        </div>
      ) : null}
    </section>
  );
}
