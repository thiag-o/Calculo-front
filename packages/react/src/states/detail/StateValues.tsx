import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Button, EmptyState, Notice, Table, Text, TextField, type TableColumn } from '../../design-system';
import { useSession } from '../../session';
import { relativeTime } from '../../workflows';
import { AdjustValueDialog, type AdjustTarget } from '../adjustment';
import {
  isFinalError,
  isInvalidCursor,
  readErrorMessage,
  scalarText,
  stateKeyText,
  stateValuesKey,
  useStateValues,
  type State,
  type StateValue,
  type StatementLine,
} from '../api';
import { adjustReason, canAdjust } from './actions';
import { KeyIcon } from './icons';

/** How long the filter waits after the last key before asking the API (ms). */
export const FILTER_DELAY_MS = 300;

/**
 * Why a row without a key cannot be adjusted: in a per-key state it would be taken as the global value. A global state has
 * no key to miss: its one row is the global value.
 */
export const NO_KEY_REASON = 'Esta linha não tem chave.';

/** "Nenhuma chave", "1 chave", "8 chaves", "Mais de 50 chaves". */
function keysText(total: number, hasMore: boolean): string {
  if (hasMore) return `Mais de ${total.toLocaleString('pt-BR')} chaves`;
  if (total === 0) return 'Nenhuma chave';
  return total === 1 ? '1 chave' : `${total.toLocaleString('pt-BR')} chaves`;
}

/**
 * **Valores por chave** of a per-key state (E9-27): Chave (mono) · Valor · Versão · Atualizado · **Ajustar valor** on each row
 * (with `states.adjust`), 50 keys per page with "Carregar mais", and **Filtrar por chave** ("começa com", asked to the API
 * after a pause in typing, or at once with Enter).
 */
export function StateValues({ state, now, onAdjusted }: { state: State; now: Date; onAdjusted?: (line: StatementLine) => void }) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const session = useSession();
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const values = useStateValues(state.id, search);
  const showAdjust = canAdjust(session.hasPermission);
  const perKey = state.key.length > 0;
  // One modal for every row; the button of each row gets the focus back when it closes.
  const [adjusting, setAdjusting] = useState<AdjustTarget | null>(null);
  const adjustButtons = useRef(new Map<string, HTMLButtonElement>());
  const lastAdjusted = useRef('');
  const filterField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), FILTER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const rows = values.data;
  const noDataError = values.isError && rows === undefined ? values.error : null;

  const columns: TableColumn<StateValue>[] = [
    {
      key: 'key',
      title: 'Chave',
      skeletonWidth: 80,
      cell: (row) => (row.key ? <Text variant="mono-13">{stateKeyText(row.key, state.key)}</Text> : null),
    },
    {
      key: 'value',
      title: 'Valor',
      align: 'end',
      skeletonWidth: 72,
      cell: (row) => (
        <Text variant="mono-13" className="fc-state-number">
          {scalarText(row.value, state.value_type)}
        </Text>
      ),
    },
    {
      key: 'version',
      title: 'Versão',
      align: 'end',
      skeletonWidth: 64,
      cell: (row) => (
        <Text variant="mono-13" className="fc-state-number">
          {row.version.toLocaleString('pt-BR')}
        </Text>
      ),
    },
    {
      key: 'updated',
      title: 'Atualizado',
      skeletonWidth: 96,
      cell: (row) => (
        <Text variant="label-14" emphasis="secondary" className="fc-state-nowrap">
          {relativeTime(row.updated_at, now)}
        </Text>
      ),
    },
  ];
  if (showAdjust) {
    columns.push({
      key: 'adjust',
      title: 'Ações',
      hiddenTitle: true,
      align: 'end',
      skeletonWidth: 96,
      cell: (row) => {
        const rowKey = JSON.stringify(row.key);
        return (
          <Button
            size="small"
            ref={(button) => {
              if (button) adjustButtons.current.set(rowKey, button);
              else adjustButtons.current.delete(rowKey);
            }}
            aria-label={row.key ? `Ajustar valor da chave ${stateKeyText(row.key, state.key)}` : 'Ajustar valor da linha sem chave'}
            disabledReason={adjustReason(state) ?? (row.key || !perKey ? undefined : NO_KEY_REASON)}
            onClick={() => {
              if (!row.key && perKey) return;
              lastAdjusted.current = rowKey;
              setAdjusting({ key: row.key ?? null, value: row.value, version: row.version });
            }}
          >
            Ajustar valor
          </Button>
        );
      },
    });
  }

  return (
    <section className="fc-state-section" aria-labelledby={titleId}>
      <Text as="h2" variant="heading-16" id={titleId}>
        Valores por chave
      </Text>
      <TextField
        type="search"
        label="Filtrar por chave"
        className="fc-state-filter"
        autoComplete="off"
        ref={filterField}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          // Enter filters right away.
          if (event.key === 'Enter') setSearch(typed.trim());
        }}
      />
      {/* Said when the filter changes the rows: the total of the keys shown. */}
      <p role="status" className="fc-visually-hidden">
        {rows === undefined ? '' : keysText(rows.length, values.hasNextPage)}
      </p>
      <div className="fc-state-results" aria-busy={values.isPlaceholderData || undefined}>
        <Table
          caption="Valores por chave"
          columns={columns}
          rows={rows}
          rowKey={(row) => JSON.stringify(row.key)}
          loading={values.isPending}
          loadingRows={3}
          error={
            noDataError ? (
              <Notice
                type="error"
                title="Não foi possível carregar os valores por chave"
                actions={
                  isFinalError(noDataError) ? undefined : (
                    <Button size="small" loading={values.isFetching} onClick={() => void values.refetch()}>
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
            search ? (
              <EmptyState
                icon={<KeyIcon />}
                title={`Nenhuma chave começa com “${search}”`}
                description="Mude o filtro ou limpe-o para ver todas as chaves."
                action={
                  <Button
                    size="small"
                    onClick={() => {
                      // The button goes away with the filter: the focus goes to the filter field.
                      filterField.current?.focus();
                      setTyped('');
                      setSearch('');
                    }}
                  >
                    Limpar filtro
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<KeyIcon />}
                title="Nenhuma chave com valor ainda"
                description="As chaves ganham valor na primeira execução que aplicar o estado."
              />
            )
          }
        />
      </div>
      {showAdjust ? (
        <AdjustValueDialog
          state={state}
          target={adjusting}
          onClose={() => setAdjusting(null)}
          onAdjusted={onAdjusted}
          focusOnClose={() => adjustButtons.current.get(lastAdjusted.current)}
        />
      ) : null}
      {values.isError && rows !== undefined ? (
        <Notice
          type="error"
          title={values.isFetchNextPageError ? 'Não foi possível carregar mais chaves' : 'Não foi possível atualizar os valores'}
          actions={
            isInvalidCursor(values.error) ? (
              <Button
                size="small"
                loading={values.isFetching}
                onClick={() => void queryClient.resetQueries({ queryKey: stateValuesKey(state.id, search), exact: true })}
              >
                Recarregar lista
              </Button>
            ) : (
              <Button
                size="small"
                loading={values.isFetching}
                onClick={() => void (values.isFetchNextPageError ? values.fetchNextPage() : values.refetch())}
              >
                Tentar de novo
              </Button>
            )
          }
        >
          {readErrorMessage(values.error)}
        </Notice>
      ) : values.hasNextPage && !values.isPlaceholderData ? (
        <div className="fc-state-more">
          <Button loading={values.isFetchingNextPage} onClick={() => void values.fetchNextPage()}>
            Carregar mais
          </Button>
        </div>
      ) : null}
    </section>
  );
}
