import { useQueryClient } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ApiError } from '../../api';
import { Badge, Button, EmptyState, Notice, Skeleton, Tabs, Text, textClasses, type TabItem, type TableColumn, Table } from '../../design-system';
import { useSession } from '../../session';
import { isRunning, type Execution } from '../api';
import { recordKeyOrUnavailable } from '../records/labels';
import { CLASS_ICONS, EmptyFilterIcon, FileCheckIcon } from './icons';
import { CLASS_ORDER, CLASS_PRESENTATION, DIFFERENT_CLASSES, OLD_UNAVAILABLE_TEXT, countText, revisionText, sideText, summaryPart } from './labels';
import { COMPARING_TEXT, OLD_VALUES_NOTE, diffErrorMessage, listedText } from './messages';
import { diffRecordsKey, useDiffRecords, useExecutionDiff, type DiffClass, type DiffCounts, type DiffRecord } from './queries';
import './diff.css';

/** The list of the diff accepts either permission (contract, ADR 0046); the summary only needs to see the execution. */
const RECORDS_PERMISSIONS = ['simulations.run', 'traces.view'] as const;

/** The class filter: every difference (default, the classes but "igual") or one class. */
type ClassFilter = 'different' | DiffClass;

/** The tabs of the filter, with the words of the summary line (E11-17). */
const FILTER_TABS: readonly TabItem<ClassFilter>[] = [
  { value: 'different', label: 'Todas as diferenças' },
  { value: 'changed', label: 'Mudam' },
  { value: 'equal', label: 'Iguais' },
  { value: 'new', label: 'Novos' },
  { value: 'failed', label: 'Falharam' },
  { value: 'not_in_result', label: 'Fora do resultado' },
];

function classesOf(filter: ClassFilter): readonly DiffClass[] {
  return filter === 'different' ? DIFFERENT_CLASSES : [filter];
}

/** Whether the execution compares with the deliveries: the reprocessing and the simulation without a reference file. */
export function hasDeliveryDiff(execution: Pick<Execution, 'mode' | 'reference_file' | 'diff_summary' | 'status'>): boolean {
  if (execution.diff_summary !== null) return true;
  const compares = execution.mode === 'reprocessing' || (execution.mode === 'simulation' && execution.reference_file === null);
  return compares && isRunning(execution.status);
}

export interface DeliveryDiffProps {
  /** A simulation without a reference file or a reprocessing (see `hasDeliveryDiff`). */
  execution: Execution;
}

/**
 * Diferenças (E11-17): the diff of a simulation without a file or of a reprocessing against what is delivered in the same
 * period. The summary line by class ("312 mudam · 9.688 iguais · 0 novos · 0 falharam · 0 fora do resultado", the zeros in
 * secondary text), the note when the old values were not kept and, with `simulations.run` or `traces.view`, the list of
 * the keys with the class filter (compact tabs) and the cursor: the key in mono, the class (icon + word), the delivered
 * revision and, for each changed field, "16,50 → 18,75". Until the `comparing` ends: "Comparando com o que foi entregue…".
 */
export function DeliveryDiff({ execution }: DeliveryDiffProps) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <section className="fc-diff" aria-labelledby={titleId}>
      {/* Gets the focus when "Carregar mais" goes away with it (the last page), instead of the body. */}
      <h2 id={titleId} ref={heading} tabIndex={-1} className={`fc-text ${textClasses({ variant: 'heading-16' })} fc-diff-title`}>
        Diferenças
      </h2>
      {execution.diff_summary !== null ? <DiffBody execution={execution} heading={heading} /> : <NoDiffYet execution={execution} />}
    </section>
  );
}

/**
 * Before the summary exists. `hasDeliveryDiff` only mounts the section without `diff_summary` while the execution runs, so
 * the text is either the `comparing` or the calculation still going.
 */
function NoDiffYet({ execution }: { execution: Execution }) {
  if (execution.status === 'comparing') {
    return (
      <div role="status" className="fc-diff-comparing">
        <Text as="p" variant="label-13" emphasis="secondary">
          {COMPARING_TEXT}
        </Text>
        <div className="fc-diff-skeleton" aria-hidden="true">
          <Skeleton width={320} />
          <Skeleton width="100%" />
          <Skeleton width="100%" />
        </div>
      </div>
    );
  }
  return (
    <Text as="p" variant="label-13" emphasis="secondary">
      As diferenças aparecem quando o cálculo terminar e a comparação com o que foi entregue acabar.
    </Text>
  );
}

function DiffBody({ execution, heading }: { execution: Execution; heading: RefObject<HTMLHeadingElement | null> }) {
  const session = useSession();
  const diff = useExecutionDiff(execution.id, true);
  const canViewRecords = RECORDS_PERMISSIONS.some((permission) => session.hasPermission(permission));

  if (diff.isPending) {
    return (
      <div className="fc-diff-summary">
        <div role="status" className="fc-diff-skeleton">
          <span className="fc-visually-hidden">Carregando as diferenças</span>
          <Skeleton width={360} />
          <Skeleton width={200} />
        </div>
      </div>
    );
  }
  if (diff.isError) {
    return (
      <Notice
        type="error"
        title="Não foi possível carregar as diferenças"
        actions={
          <Button size="small" loading={diff.isFetching} onClick={() => void diff.refetch()}>
            Tentar de novo
          </Button>
        }
      >
        {diffErrorMessage(diff.error)}
      </Notice>
    );
  }
  const summary = diff.data;
  return (
    <>
      <div className="fc-diff-summary" role="group" aria-label="Resumo das diferenças">
        <SummaryLine counts={summary.counts} />
        <Text as="p" variant="label-13" emphasis="secondary">
          {summary.against.delivered_keys === 1
            ? 'Comparado com 1 registro entregue neste período.'
            : `Comparado com ${countText(summary.against.delivered_keys)} registros entregues neste período.`}
        </Text>
      </div>
      {summary.old_values !== 'available' ? <Notice type="warning">{OLD_VALUES_NOTE}</Notice> : null}
      {canViewRecords ? <DiffList execution={execution} counts={summary.counts} heading={heading} /> : null}
    </>
  );
}

/** "312 mudam · 9.688 iguais · 0 novos · 0 falharam · 0 fora do resultado", the zeros in secondary text. */
function SummaryLine({ counts }: { counts: DiffCounts }) {
  return (
    <p className="fc-diff-line">
      {CLASS_ORDER.map((diffClass, index) => (
        <span key={diffClass}>
          {index > 0 ? <span className="fc-diff-zero">{' · '}</span> : null}
          <span className={counts[diffClass] === 0 ? 'fc-diff-zero' : 'fc-diff-count'}>{summaryPart(diffClass, counts)}</span>
        </span>
      ))}
    </p>
  );
}

interface DiffListProps {
  execution: Execution;
  counts: DiffCounts;
  /** The title of the section, where the focus goes when "Carregar mais" goes away with it. */
  heading: RefObject<HTMLHeadingElement | null>;
}

function DiffList({ execution, counts, heading }: DiffListProps) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<ClassFilter>('different');
  const classes = classesOf(filter);
  const list = useDiffRecords(execution.id, classes, true);
  const records = list.data;
  const noDataError = list.isError && records === undefined ? list.error : null;
  const invalidCursor = list.error instanceof ApiError && list.error.code === 'invalid_cursor';
  const nothingDiffers = DIFFERENT_CLASSES.every((diffClass) => counts[diffClass] === 0);

  const columns: readonly TableColumn<DiffRecord>[] = [
    {
      key: 'key',
      title: 'Registro',
      skeletonWidth: 180,
      cell: (record) => <span className="fc-diff-mono fc-diff-wrap">{recordKeyOrUnavailable(record.record_key, record.result_key)}</span>,
    },
    {
      key: 'class',
      title: 'Classe',
      skeletonWidth: 80,
      cell: (record) => <ClassBadge diffClass={record.class} />,
    },
    {
      key: 'revision',
      title: 'Entregue',
      skeletonWidth: 48,
      // A new key has no delivered revision: the table shows "—".
      cell: (record) =>
        record.delivered_revision === null ? null : <span className="fc-diff-mono fc-diff-nowrap">{revisionText(record.delivered_revision)}</span>,
    },
    {
      key: 'values',
      title: 'Antes → depois',
      skeletonWidth: 220,
      cell: (record) => <Changes record={record} />,
    },
  ];

  const backToDifferent = (
    <Button size="small" onClick={() => setFilter('different')}>
      Ver todas as diferenças
    </Button>
  );

  return (
    <Tabs<ClassFilter> label="Classe" size="small" items={FILTER_TABS} value={filter} onValueChange={setFilter} panelClassName="fc-diff-panel">
      <div className="fc-diff-list">
        {/* Always there, so the count of each new page is announced; hidden while there is nothing to count. */}
        <Text
          as="p"
          role="status"
          variant="label-13"
          emphasis="secondary"
          className={records && records.length > 0 ? undefined : 'fc-visually-hidden'}
        >
          {records && records.length > 0 ? listedText(records.length, list.hasNextPage) : ''}
        </Text>
        <Table
          caption="Registros comparados com o que foi entregue"
          columns={columns}
          rows={records}
          rowKey={(record) => record.result_key}
          loading={list.isPending}
          loadingRows={5}
          error={
            noDataError ? (
              <Notice
                type="error"
                title="Não foi possível carregar os registros"
                actions={
                  <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
                    Tentar de novo
                  </Button>
                }
              >
                {diffErrorMessage(noDataError)}
              </Notice>
            ) : undefined
          }
          empty={
            filter === 'different' ? (
              <EmptyState
                icon={<FileCheckIcon />}
                title="Nenhuma diferença"
                description={
                  nothingDiffers ? 'Todos os registros são iguais ao que foi entregue.' : 'Nenhum registro diferente do que foi entregue.'
                }
                action={
                  <Button size="small" onClick={() => setFilter('equal')}>
                    Ver os iguais
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<EmptyFilterIcon />}
                title="Nenhum registro nesta classe"
                description="Escolha outra classe ou volte para todas as diferenças."
                action={backToDifferent}
              />
            )
          }
        />

        {list.isError && records !== undefined ? (
          <Notice
            type="error"
            title={list.isFetchNextPageError ? 'Não foi possível carregar mais registros' : 'Não foi possível atualizar as diferenças'}
            actions={
              invalidCursor ? (
                <Button
                  size="small"
                  loading={list.isFetching}
                  onClick={() => void queryClient.resetQueries({ queryKey: diffRecordsKey(execution.id, classes), exact: true })}
                >
                  Recarregar as diferenças
                </Button>
              ) : (
                <Button size="small" loading={list.isFetching} onClick={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}>
                  Tentar de novo
                </Button>
              )
            }
          >
            {diffErrorMessage(list.error)}
          </Notice>
        ) : list.hasNextPage ? (
          <LoadMore heading={heading} loading={list.isFetchingNextPage} onLoad={() => void list.fetchNextPage()} />
        ) : null}
      </div>
    </Tabs>
  );
}

interface LoadMoreProps {
  /** The title of the section, where the focus goes when "Carregar mais" goes away with it. */
  heading: RefObject<HTMLHeadingElement | null>;
  loading: boolean;
  onLoad: () => void;
}

/**
 * "Carregar mais". When it goes away (the last page, or the error takes its place) with the focus on it, the focus goes to the
 * title of the section instead of the body. The decision reads `document.activeElement` in the cleanup of a layout effect,
 * which runs before the node leaves the document, and not the pair `onFocus`/`onBlur`: a `blur` the browser fires for another
 * reason (or on the removal itself) would make it lose the focus. A change of class that moved the focus elsewhere does not
 * move it back.
 */
function LoadMore({ heading, loading, onLoad }: LoadMoreProps) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    return () => {
      const active = element?.ownerDocument.activeElement;
      // The title outlives this button (it is the section's own): the node read now is the one that gets the focus.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (element && active && element.contains(active)) heading.current?.focus();
    };
  }, [heading]);
  return (
    <div ref={box} className="fc-diff-more">
      <Button loading={loading} onClick={onLoad}>
        Carregar mais
      </Button>
    </div>
  );
}

/** The class as a badge with icon + word (never only the color, estilos.md §11). */
function ClassBadge({ diffClass }: { diffClass: DiffClass }) {
  const presentation = CLASS_PRESENTATION[diffClass];
  return (
    <Badge tone={presentation.tone} className="fc-diff-badge">
      {CLASS_ICONS[diffClass]()}
      {presentation.word}
    </Badge>
  );
}

/**
 * The fields shown for a changed key. Without the old values the API sends no `changed_fields` (the class comes from the hash
 * only): the fields of the new side stand in, each with the reason on the old side.
 */
function changedFieldsOf(record: DiffRecord): readonly string[] {
  if (record.changed_fields.length > 0 || record.old_unavailable === null) return record.changed_fields;
  return Object.keys(record.new?.outputs ?? {});
}

/** For each changed field, old → new; what the other classes mean, in words. */
function Changes({ record }: { record: DiffRecord }) {
  switch (record.class) {
    case 'changed': {
      const fields = changedFieldsOf(record);
      if (fields.length === 0) return null;
      return (
        <ul className="fc-diff-fields">
          {fields.map((field) => (
            <li key={field} className="fc-diff-field">
              <Text variant="heading-14" className="fc-diff-wrap">
                {field}
              </Text>
              <span className="fc-diff-mono fc-diff-wrap">
                <span className="fc-visually-hidden">antes </span>
                {record.old_unavailable === null ? sideText(record.old?.outputs, field) : OLD_UNAVAILABLE_TEXT[record.old_unavailable]}
                <span aria-hidden="true" className="fc-diff-arrow">
                  {' → '}
                </span>
                <span className="fc-visually-hidden">, depois </span>
                {sideText(record.new?.outputs, field)}
              </span>
            </li>
          ))}
        </ul>
      );
    }
    case 'equal':
      return (
        <Text as="span" variant="label-13" emphasis="secondary">
          Nenhum campo muda.
        </Text>
      );
    case 'new':
      return (
        <Text as="span" variant="label-13" emphasis="secondary">
          Sem entrega antes neste período.
        </Text>
      );
    case 'not_in_result':
      return (
        <Text as="span" variant="label-13" emphasis="secondary">
          Continua entregue: o registro não está no resultado novo.
        </Text>
      );
    case 'failed': {
      const error = record.new?.error ?? null;
      if (!error) {
        return (
          <Text as="span" variant="label-13" emphasis="secondary">
            Falhou no cálculo. A entrega de antes continua.
          </Text>
        );
      }
      return (
        <span className="fc-diff-failure">
          <span className="fc-diff-mono">{error.code}</span>
          <Text as="span" variant="label-13">
            {error.message}
          </Text>
        </span>
      );
    }
  }
}
