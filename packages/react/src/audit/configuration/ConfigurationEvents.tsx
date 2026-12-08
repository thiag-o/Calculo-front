import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { ApiError } from '../../api';
import { Button, Checkbox, EmptyState, Notice, Select, Table, Text, TextField } from '../../design-system';
import type { SelectOption } from '../../design-system';
import { invertedPeriod, validDay, EmptyFilterIcon, HistoryIcon, INVERTED_PERIOD_MESSAGE } from '../access';
import { configurationColumns } from './ConfigurationColumns';
import { ConfigurationEventDetail } from './ConfigurationEventDetail';
import { EVENT_KINDS, ENTITIES, DRAFT_SAVED, entityName, shortId } from './eventTypes';
import type { ConfigurationEntity, ConfigurationEventType } from './eventTypes';
import { fieldError, filterError, listErrorMessage } from './messages';
import { configurationEventsKey, useConfigurationEventList } from './queries';
import type { ConfigurationEvent } from './queries';
import { useConfigurationFilters } from './useConfigurationFilters';
import type { EntityFilter } from './useConfigurationFilters';
import './configuration-events.css';

/** Value of "Todos …" in the filters (Radix Select does not accept an empty value). */
const ALL = 'all';

const ENTITY_OPTIONS: readonly SelectOption[] = [
  { value: ALL, label: 'Todas as entidades' },
  ...ENTITIES.map((item) => ({ value: item.entity, label: item.label })),
];

const LOADING_TEXT = 'Carregando eventos';

const SUBTITLE = 'Mudanças de configuração neste tenant: conexões, catálogo, workflows, versões, testes, agendamentos e estados';

export type { EntityFilter };

export interface ConfigurationEventsProps {
  /** Narrows the list to one entity (`?entity=workflow&entity_id=…`). The person can remove it. */
  entityFilter?: EntityFilter | null;
  /** Called when the person removes the filter that came from outside. */
  onEntityFilterClear?: () => void;
}

function summary(total: number, hasMore: boolean, filtered: boolean): string {
  const count = total === 1 ? '1 evento' : `${total.toLocaleString('pt-BR')} eventos`;
  const base = hasMore ? `Mais de ${count}` : count;
  return filtered ? `${base} com esses filtros` : base;
}

/**
 * Audit › Configuration: the tenant configuration events, from newest to oldest, with the filters (event, entity, period),
 * "Mostrar salvamentos do rascunho", the detail of each event in a dialog and "Carregar mais eventos" by cursor. The
 * filters apply on value change and take the list back to the first page. Needs `ApiProvider`, `QueryClientProvider` and
 * `FluxoRoot` (portals of the filter lists and of the detail).
 */
export function ConfigurationEvents({ entityFilter = null, onEntityFilterClear }: ConfigurationEventsProps) {
  const titleId = useId();
  const queryClient = useQueryClient();
  const firstFilter = useRef<HTMLButtonElement>(null);
  const detailTrigger = useRef<HTMLElement | null>(null);
  // The event whose detail is open; it stays after the dialog closes, so the content does not empty during the exit animation.
  const [selected, setSelected] = useState<ConfigurationEvent | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const { fields, applied, outside, filtered, change, toggleDraftSaves, clearFilters, removeOutsideFilter } = useConfigurationFilters(
    entityFilter,
    onEntityFilterClear,
    firstFilter,
  );
  const list = useConfigurationEventList(applied);

  const typeOptions: readonly SelectOption[] = [
    { value: ALL, label: 'Todos os eventos' },
    ...EVENT_KINDS.filter((kind) => fields.showDraftSaves || kind.type !== DRAFT_SAVED).map((kind) => ({
      value: kind.type,
      label: kind.label,
    })),
  ];

  const events = list.data;
  const noDataError = list.isError && events === undefined ? list.error : null;
  const noPermission = noDataError instanceof ApiError && noDataError.code === 'no_permission';
  const inverted = invertedPeriod(fields.from, fields.until);
  const sinceError = fieldError(noDataError, 'since');
  const untilError = inverted ? INVERTED_PERIOD_MESSAGE : fieldError(noDataError, 'until');
  const invalidCursor = list.error instanceof ApiError && list.error.code === 'invalid_cursor';

  const columns = configurationColumns((event, trigger) => {
    detailTrigger.current = trigger;
    setSelected(event);
    setDetailOpen(true);
  });

  const clearButton = (
    <Button size="small" variant="secondary" onClick={clearFilters}>
      Limpar filtros
    </Button>
  );

  return (
    <section className="fc-config" aria-labelledby={titleId}>
      <header className="fc-config-title">
        <Text as="h2" variant="heading-16" id={titleId}>
          Configuração
        </Text>
        {/* A status region: when a filter changes, the loading and then the count are said. */}
        <Text as="p" variant="label-14" emphasis="secondary" role="status" aria-live="polite">
          {list.isFetching && !list.isFetchingNextPage && !list.isError
            ? LOADING_TEXT
            : events && events.length > 0
              ? summary(events.length, list.hasNextPage, filtered)
              : SUBTITLE}
        </Text>
      </header>

      {outside ? (
        <div className="fc-config-outside" role="group" aria-label="Filtro por entidade">
          <Text variant="label-14">
            Mostrando só o histórico de {entityName(outside.entity)} ·{' '}
            <Text variant="mono-13" as="span">
              {shortId(outside.id)}
            </Text>
          </Text>
          <Button size="small" variant="secondary" onClick={removeOutsideFilter}>
            Remover filtro
          </Button>
        </div>
      ) : null}

      <div className="fc-config-filters" role="group" aria-label="Filtros dos eventos">
        <Select
          ref={firstFilter}
          className="fc-config-select-filter"
          label="Evento"
          options={typeOptions}
          value={fields.type ?? ALL}
          onValueChange={(value) => change({ ...fields, type: value === ALL ? null : (value as ConfigurationEventType) })}
        />
        <Select
          className="fc-config-select-filter"
          label="Entidade"
          options={ENTITY_OPTIONS}
          value={applied.entity ?? ALL}
          disabled={outside !== null}
          onValueChange={(value) => change({ ...fields, entity: value === ALL ? null : (value as ConfigurationEntity) })}
        />
        <TextField
          className="fc-config-day-filter"
          label="De"
          type="date"
          value={fields.from}
          max={validDay(fields.until) ? fields.until : undefined}
          error={sinceError}
          onChange={(event) => change({ ...fields, from: event.target.value })}
        />
        <TextField
          className="fc-config-day-filter"
          label="Até"
          type="date"
          value={fields.until}
          min={validDay(fields.from) ? fields.from : undefined}
          error={untilError}
          onChange={(event) => change({ ...fields, until: event.target.value })}
        />
      </div>
      <Checkbox
        label="Mostrar salvamentos do rascunho"
        checked={fields.showDraftSaves}
        onCheckedChange={(checked) => toggleDraftSaves(checked === true)}
      />

      <Table
        caption="Eventos de configuração do tenant"
        columns={columns}
        rows={events}
        rowKey={(event) => event.id}
        loading={list.isPending}
        loadingRows={5}
        error={
          noDataError ? (
            <Notice
              type="error"
              title="Não foi possível carregar os eventos de configuração"
              actions={
                noPermission ? undefined : filterError(noDataError) ? (
                  clearButton
                ) : (
                  <Button size="small" onClick={() => void list.refetch()} loading={list.isFetching}>
                    Tentar de novo
                  </Button>
                )
              }
            >
              {listErrorMessage(noDataError)}
            </Notice>
          ) : undefined
        }
        empty={
          filtered || outside ? (
            <EmptyState
              icon={<EmptyFilterIcon />}
              title="Nenhum evento com esses filtros"
              description="Mude o evento, a entidade ou o período, ou limpe os filtros para ver todos os eventos."
              action={clearButton}
            />
          ) : (
            <EmptyState
              icon={<HistoryIcon />}
              title="Nenhuma mudança de configuração ainda"
              description="As mudanças de conexões, catálogo, workflows, versões, testes, agendamentos e estados aparecem aqui."
            />
          )
        }
      />

      {list.isError && events !== undefined ? (
        <Notice
          type="error"
          title={list.isFetchNextPageError ? 'Não foi possível carregar mais eventos' : 'Não foi possível atualizar a lista'}
          actions={
            invalidCursor ? (
              <Button
                size="small"
                loading={list.isFetching}
                onClick={() => void queryClient.resetQueries({ queryKey: configurationEventsKey(applied), exact: true })}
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
          {listErrorMessage(list.error)}
        </Notice>
      ) : list.hasNextPage ? (
        <div className="fc-config-more">
          <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            Carregar mais eventos
          </Button>
        </div>
      ) : null}

      <ConfigurationEventDetail event={selected} open={detailOpen} onClose={() => setDetailOpen(false)} focusOnClose={detailTrigger} />
    </section>
  );
}
