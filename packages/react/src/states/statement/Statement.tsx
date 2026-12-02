import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, EmptyState, Notice, Table, Text, type TableColumn } from '../../design-system';
import {
  isFinalError,
  isInvalidCursor,
  readErrorMessage,
  recordKeyText,
  scalarText,
  shortDateTime,
  shortExecutionId,
  stateKeyText,
  statementKey,
  useStatement,
  type State,
  type StatementFilter,
  type StatementLine,
} from '../api';
import { KeyFilter, filterKey } from './KeyFilter';
import { ORIGINS_OF, OriginFilter, type OriginChoice } from './OriginFilter';
import { EmptyFilterIcon, StatementIcon } from './icons';
import './statement.css';

/** How long the key filter waits after the last key before asking the API (ms). */
export const KEY_FILTER_DELAY_MS = 300;

export interface StatementProps {
  state: State;
  /**
   * Opens the panel of an execution (`/executions/:id`, outside this screen: the module keeps that route). With it, the
   * origin "Execução 3f2a1c" is a link; without it, plain text.
   */
  onOpenExecution?: (id: string) => void;
  /** The line to highlight: the one an adjustment has just written (E9-28). Without it, none. */
  highlightedLineId?: string;
}

/** "Nenhuma linha", "1 linha", "12 linhas", "Mais de 50 linhas". */
function linesText(total: number, hasMore: boolean): string {
  if (hasMore) return `Mais de ${total.toLocaleString('pt-BR')} linhas`;
  if (total === 0) return 'Nenhuma linha';
  return total === 1 ? '1 linha' : `${total.toLocaleString('pt-BR')} linhas`;
}

/** The origin of a line as people read it (E9-27). */
function originText(line: StatementLine): string {
  switch (line.origin.kind) {
    case 'initial':
      return 'Valor inicial';
    case 'adjustment':
      return line.origin.cascade_simulation_id ? 'Ajuste pela cascata' : 'Ajuste';
    default:
      return line.origin.execution_id ? `Execução ${shortExecutionId(line.origin.execution_id)}` : 'Execução';
  }
}

/** Who: the person who triggered (record and initial value) or adjusted; a scheduled execution has nobody. */
function whoText(line: StatementLine): string {
  if (line.by) return line.by.name;
  return line.origin.kind === 'adjustment' ? '' : 'Agendada';
}

/**
 * **Extrato** of a state (E9-27; design §8): Versão (mono) · Origem · Registro (mono) · Antes · Depois · Quando · Quem ·
 * Motivo, newest first, 50 lines per page with "Carregar mais"; the segmented filter **Tudo | Execuções | Ajustes** and, in
 * the per-key state, the Chave column and the filter by the key. The origin "Execução 3f2a1c" opens the execution. The
 * table scrolls sideways inside a region that takes the focus, so the keyboard reaches all the columns.
 */
export function Statement({ state, onOpenExecution, highlightedLineId }: StatementProps) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const perKey = state.key.length > 0;
  const [origin, setOrigin] = useState<OriginChoice>('all');
  const [typedKey, setTypedKey] = useState<Record<string, string>>({});
  const [appliedKey, setAppliedKey] = useState<Record<string, string> | undefined>(undefined);
  const firstFilter = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedKey(filterKey(state.key, typedKey)), KEY_FILTER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state.key, typedKey]);

  const filter: StatementFilter = { origins: ORIGINS_OF[origin], ...(appliedKey ? { key: appliedKey } : {}) };
  const statement = useStatement(state.id, filter);
  const lines = statement.data;
  const filtered = origin !== 'all' || appliedKey !== undefined;
  const noDataError = statement.isError && lines === undefined ? statement.error : null;

  function clearFilters() {
    // The button that clears goes away with the filter: the focus goes to the first filter, not to the page.
    firstFilter.current?.focus();
    setOrigin('all');
    setTypedKey({});
    setAppliedKey(undefined);
  }

  const value = (scalar: StatementLine['before']) =>
    scalar === null ? null : (
      <Text variant="mono-13" className="fc-statement-number">
        {scalarText(scalar, state.value_type)}
      </Text>
    );

  const columns: TableColumn<StatementLine>[] = [
    {
      key: 'version',
      title: 'Versão',
      align: 'end',
      width: '88px',
      skeletonWidth: 32,
      cell: (line) => (
        <Text variant="mono-13" className="fc-statement-number">
          {line.id === highlightedLineId ? (
            // The row is highlighted by the marker (CSS), and the word tells it to who does not see the colour.
            <span className="fc-statement-new" data-highlighted="true">
              {line.version.toLocaleString('pt-BR')}
              <span className="fc-statement-new-word"> (nova)</span>
            </span>
          ) : (
            line.version.toLocaleString('pt-BR')
          )}
        </Text>
      ),
    },
    ...(perKey
      ? [
          {
            key: 'key',
            title: 'Chave',
            width: '128px',
            skeletonWidth: 48,
            cell: (line: StatementLine) => (line.key ? <Text variant="mono-13" className="fc-statement-mono">{stateKeyText(line.key, state.key)}</Text> : null),
          },
        ]
      : []),
    {
      key: 'origin',
      title: 'Origem',
      width: '160px',
      skeletonWidth: 120,
      cell: (line) => {
        const executionId = line.origin.kind === 'record' ? line.origin.execution_id : null;
        if (executionId && onOpenExecution) {
          return (
            <button type="button" className="fc-statement-link" onClick={() => onOpenExecution(executionId)}>
              {originText(line)}
            </button>
          );
        }
        return (
          <Text variant="label-14" className="fc-statement-nowrap">
            {originText(line)}
          </Text>
        );
      },
    },
    {
      key: 'record',
      title: 'Registro',
      width: '152px',
      skeletonWidth: 56,
      cell: (line) => (line.origin.record_key ? <Text variant="mono-13" className="fc-statement-mono">{recordKeyText(line.origin.record_key)}</Text> : null),
    },
    { key: 'before', title: 'Antes', align: 'end', width: '120px', skeletonWidth: 64, cell: (line) => value(line.before) },
    { key: 'after', title: 'Depois', align: 'end', width: '120px', skeletonWidth: 64, cell: (line) => value(line.after) },
    {
      key: 'when',
      title: 'Quando',
      width: '136px',
      skeletonWidth: 96,
      cell: (line) => (
        <Text variant="label-14" className="fc-statement-nowrap">
          {shortDateTime(line.at)}
        </Text>
      ),
    },
    {
      key: 'who',
      title: 'Quem',
      width: '232px',
      skeletonWidth: 96,
      cell: (line) => (
        <Text variant="label-14" className="fc-statement-wrap">
          {whoText(line)}
        </Text>
      ),
    },
    {
      key: 'reason',
      title: 'Motivo',
      skeletonWidth: 160,
      cell: (line) =>
        line.reason ? (
          <Text variant="label-14" className="fc-statement-wrap">
            {line.reason}
          </Text>
        ) : null,
    },
  ];

  const clearButton = (
    <Button size="small" onClick={clearFilters}>
      Ver tudo
    </Button>
  );

  return (
    <section className="fc-statement" aria-labelledby={titleId}>
      <Text as="h2" variant="heading-16" id={titleId}>
        Extrato
      </Text>
      <div className="fc-statement-filters" role="group" aria-label="Filtros do extrato">
        <OriginFilter value={origin} onChange={setOrigin} firstRef={firstFilter} />
        {perKey ? (
          <KeyFilter
            parts={state.key}
            values={typedKey}
            onChange={setTypedKey}
            onSubmit={() => setAppliedKey(filterKey(state.key, typedKey))}
          />
        ) : null}
      </div>
      {/* Said when the filter changes the rows: the total of the lines shown. */}
      <p role="status" className="fc-visually-hidden">
        {lines === undefined ? '' : linesText(lines.length, statement.hasNextPage)}
      </p>
      {/* The region scrolls sideways and takes the focus: the arrows scroll it (estilos.md §11). */}
      <div
        className="fc-statement-scroll"
        role="region"
        tabIndex={0}
        aria-label="Tabela do extrato"
        aria-busy={statement.isPlaceholderData || undefined}
      >
        <Table
          caption="Extrato"
          className="fc-statement-table"
          columns={columns}
          rows={lines}
          rowKey={(line) => line.id}
          loading={statement.isPending}
          loadingRows={5}
          error={
            noDataError ? (
              <Notice
                type="error"
                title="Não foi possível carregar o extrato"
                actions={
                  isFinalError(noDataError) ? (filtered ? clearButton : undefined) : (
                    <Button size="small" loading={statement.isFetching} onClick={() => void statement.refetch()}>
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
            filtered ? (
              <EmptyState
                icon={<EmptyFilterIcon />}
                title="Nenhuma linha no extrato com esse filtro"
                description="Mude o filtro ou veja tudo para conferir as outras linhas."
                action={clearButton}
              />
            ) : (
              <EmptyState
                icon={<StatementIcon />}
                title="Nenhuma linha no extrato"
                description="O extrato começa na primeira execução que aplicar o estado."
              />
            )
          }
        />
      </div>
      {statement.isError && lines !== undefined ? (
        <Notice
          type="error"
          title={statement.isFetchNextPageError ? 'Não foi possível carregar mais linhas' : 'Não foi possível atualizar o extrato'}
          actions={
            isInvalidCursor(statement.error) ? (
              <Button
                size="small"
                loading={statement.isFetching}
                onClick={() => void queryClient.resetQueries({ queryKey: statementKey(state.id, filter), exact: true })}
              >
                Recarregar extrato
              </Button>
            ) : (
              <Button
                size="small"
                loading={statement.isFetching}
                onClick={() => void (statement.isFetchNextPageError ? statement.fetchNextPage() : statement.refetch())}
              >
                Tentar de novo
              </Button>
            )
          }
        >
          {readErrorMessage(statement.error)}
        </Notice>
      ) : statement.hasNextPage && !statement.isPlaceholderData ? (
        <div className="fc-statement-more">
          <Button loading={statement.isFetchingNextPage} onClick={() => void statement.fetchNextPage()}>
            Carregar mais
          </Button>
        </div>
      ) : null}
    </section>
  );
}
