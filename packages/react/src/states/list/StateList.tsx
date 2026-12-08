import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Button, EmptyState, Notice, Status, Table, Text, TextField, type TableColumn } from '../../design-system';
import { useSession } from '../../session';
import { relativeTime } from '../../workflows';
import {
  hasValue,
  isFinalError,
  isInvalidCursor,
  keysCountText,
  readErrorMessage,
  scalarText,
  shapeAndTypeText,
  stateListKey,
  useStateList,
  versionText,
  type State,
} from '../api';
import { EmptyFilterIcon, StateIcon } from './icons';
import './state-list.css';

/** The permission to open the workflow list ("Abrir workflows" of the empty list). */
const WORKFLOWS_VIEW_PERMISSION = 'workflows.view';

export interface StateListProps {
  /** Opens the screen of a state (`/states/:id` in the module). Without it, the names are plain text. */
  onOpenState?: (id: string) => void;
  /** Opens the workflow list, from the empty list ("Abrir workflows", with `workflows.view`). Without it, no action. */
  onOpenWorkflows?: () => void;
}

/** "Global · Decimal, 2 casas · Campanha de referência — orçamento". */
function subtitle(state: State): string {
  const shape = shapeAndTypeText(state);
  return state.workflow ? `${shape} · ${state.workflow.name}` : shape;
}

/** "2 estados", "Mais de 50 estados". */
function count(total: number, hasMore: boolean): string {
  if (hasMore) return `Mais de ${total.toLocaleString('pt-BR')} estados`;
  return total === 1 ? '1 estado' : `${total.toLocaleString('pt-BR')} estados`;
}

/**
 * What the status line under the title says: the total shown. With a filter, the other pages are not filtered yet, so it says
 * the total is of the loaded ones.
 */
function totalText(states: readonly State[] | undefined, shown: readonly State[] | undefined, name: string, hasMore: boolean): string {
  if (!states || states.length === 0 || !shown) return 'Os valores guardados entre execuções, por nome';
  if (!name) return shown.length === 0 ? 'Nenhum estado' : count(shown.length, hasMore);
  const text = shown.length === 0 ? 'Nenhum estado' : count(shown.length, false);
  return hasMore ? `${text} entre os já carregados` : text;
}

/** The name filter keeps the states whose name contains the text, ignoring case and accents. */
function normalized(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

/**
 * Estados (E9-27; design §15): the tenant states, by name, in the deploys style (estilos.md §7.6): the name with the shape,
 * the type and the workflow; the current value in mono with "versão 49 · há 2 h" (or "8 chaves" in the per-key state),
 * "● Aplicando" while an execution holds the lock and "Ainda sem valor" before the first execution; **Filtrar por nome**
 * over the loaded pages and "Carregar mais". Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function StateList({ onOpenState, onOpenWorkflows }: StateListProps = {}) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const session = useSession();
  const list = useStateList();
  const [typed, setTyped] = useState('');
  const filterField = useRef<HTMLInputElement>(null);
  const name = typed.trim();
  const states = list.data;
  const shown = states && name ? states.filter((state) => normalized(state.name).includes(normalized(name))) : states;
  const neverCreated = states !== undefined && states.length === 0;
  const noDataError = list.isError && states === undefined ? list.error : null;
  const now = new Date();

  const columns: readonly TableColumn<State>[] = [
    {
      key: 'state',
      title: 'Estado',
      skeletonWidth: 240,
      cell: (state) => (
        <span className="fc-states-what">
          {onOpenState ? (
            <button type="button" className="fc-states-name fc-states-link" onClick={() => onOpenState(state.id)}>
              {state.name}
            </button>
          ) : (
            <Text variant="heading-14" className="fc-states-name">
              {state.name}
            </Text>
          )}
          <Text variant="label-13" emphasis="secondary" className="fc-states-wrap">
            {subtitle(state)}
          </Text>
        </span>
      ),
    },
    {
      key: 'value',
      title: 'Valor atual',
      skeletonWidth: 160,
      cell: (state) => {
        const global = state.key.length === 0;
        const applying = state.lock ? (
          <Status tone="amber" pulsing className="fc-states-nowrap">
            Aplicando
          </Status>
        ) : null;
        if (!hasValue(state)) {
          return (
            <span className="fc-states-value">
              <span className="fc-states-value-line">
                <Text variant="label-14" emphasis="secondary">
                  Ainda sem valor
                </Text>
                {applying}
              </span>
            </span>
          );
        }
        return (
          <span className="fc-states-value">
            <span className="fc-states-value-line">
              {global && state.current ? (
                <Text variant="mono-13" medium className="fc-states-number">
                  {scalarText(state.current.value, state.value_type)}
                </Text>
              ) : (
                <Text variant="label-14" className="fc-states-number">
                  {keysCountText(state.keys_count ?? 0)}
                </Text>
              )}
              {applying}
            </span>
            {global && state.current ? (
              <Text variant="label-13" emphasis="secondary" className="fc-states-nowrap">
                {`${versionText(state.current.version)} · ${relativeTime(state.current.updated_at, now)}`}
              </Text>
            ) : null}
          </span>
        );
      },
    },
  ];

  const canOpenWorkflows = onOpenWorkflows !== undefined && session.hasPermission(WORKFLOWS_VIEW_PERMISSION);

  return (
    <section className="fc-states" aria-labelledby={titleId}>
      <header className="fc-states-top">
        <Text as="h1" variant="heading-24" id={titleId}>
          Estados
        </Text>
        {/* A status region from the load on (one that appears with its text may not be said): the filter changes the total. */}
        <Text as="p" variant="label-14" emphasis="secondary" role="status">
          {totalText(states, shown, name, list.hasNextPage)}
        </Text>
      </header>

      {neverCreated ? null : (
        <TextField
          type="search"
          label="Filtrar por nome"
          className="fc-states-filter"
          autoComplete="off"
          ref={filterField}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      )}

      <Table
        caption="Estados do tenant"
        columns={columns}
        rows={shown}
        rowKey={(state) => state.id}
        loading={list.isPending}
        loadingRows={3}
        error={
          noDataError ? (
            <Notice
              type="error"
              title="Não foi possível carregar os estados"
              actions={
                isFinalError(noDataError) ? undefined : (
                  <Button size="small" loading={list.isFetching} onClick={() => void list.refetch()}>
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
          neverCreated ? (
            <EmptyState
              icon={<StateIcon />}
              title="Nenhum estado ainda"
              description="Crie um bloco de Estado no editor de um workflow."
              action={
                canOpenWorkflows ? (
                  <Button size="small" onClick={onOpenWorkflows}>
                    Abrir workflows
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <EmptyState
              icon={<EmptyFilterIcon />}
              title={`Nenhum estado com “${name}” no nome`}
              description={list.hasNextPage ? 'O filtro olha só os estados já carregados: carregue mais para procurar nos outros.' : 'Mude o filtro ou limpe-o para ver todos os estados.'}
              action={
                <Button
                  size="small"
                  onClick={() => {
                    // The button goes away with the filter: the focus goes to the filter field.
                    filterField.current?.focus();
                    setTyped('');
                  }}
                >
                  Limpar filtro
                </Button>
              }
            />
          )
        }
      />

      {list.isError && states !== undefined ? (
        <Notice
          type="error"
          title={list.isFetchNextPageError ? 'Não foi possível carregar mais estados' : 'Não foi possível atualizar a lista'}
          actions={
            isInvalidCursor(list.error) ? (
              <Button
                size="small"
                loading={list.isFetching}
                onClick={() => void queryClient.resetQueries({ queryKey: stateListKey(), exact: true })}
              >
                Recarregar lista
              </Button>
            ) : (
              <Button
                size="small"
                loading={list.isFetching}
                onClick={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}
              >
                Tentar de novo
              </Button>
            )
          }
        >
          {readErrorMessage(list.error)}
        </Notice>
      ) : list.hasNextPage ? (
        <div className="fc-states-more">
          <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            Carregar mais
          </Button>
        </div>
      ) : null}
    </section>
  );
}
