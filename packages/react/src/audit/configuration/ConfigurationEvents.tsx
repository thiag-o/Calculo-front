import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { ApiError } from '../../api';
import { Button, Checkbox, EmptyState, Notice, Select, Status, Table, Text, TextField } from '../../design-system';
import type { SelectOption, TableColumn } from '../../design-system';
import { dateTime, invertedPeriod, validDay, EmptyFilterIcon, HistoryIcon, INVERTED_PERIOD_MESSAGE } from '../access';
import { ConfigurationEventDetail } from './ConfigurationEventDetail';
import { EVENT_KINDS, ENTITIES, DRAFT_SAVED, entityName, kindPresentation, shortId } from './eventTypes';
import type { ConfigurationEntity, ConfigurationEventType } from './eventTypes';
import { fieldError, filterError, listErrorMessage } from './messages';
import { configurationEventsKey, NO_FILTERS, useConfigurationEventList } from './queries';
import type { ConfigurationEvent, ConfigurationFilters } from './queries';
import { shortDateTime } from './shortDate';
import './configuration-events.css';

/** Value of "Todos …" in the filters (Radix Select does not accept an empty value). */
const ALL = 'all';

const ENTITY_OPTIONS: readonly SelectOption[] = [
  { value: ALL, label: 'Todas as entidades' },
  ...ENTITIES.map((item) => ({ value: item.entity, label: item.label })),
];

const SUBTITLE = 'Mudanças de configuração neste tenant: conexões, catálogo, workflows, versões, testes, agendamentos e estados';

/** The entity the list is already narrowed to by whoever uses the screen (the "Ver histórico na auditoria" link). */
export interface EntityFilter {
  entity: ConfigurationEntity;
  id: string;
}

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

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('pt-BR');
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
  const [selected, setSelected] = useState<ConfigurationEvent | null>(null);
  // What is in the fields and what applies to the list: an inverted period stays only in the fields, with the error, and the list
  // keeps the last valid period.
  const [fields, setFields] = useState<ConfigurationFilters>(NO_FILTERS);
  const [filters, setFilters] = useState<ConfigurationFilters>(NO_FILTERS);
  // The key of the outside filter the person removed, so that it does not come back until it changes.
  const [dismissed, setDismissed] = useState<string | null>(null);

  const outsideKey = entityFilter ? `${entityFilter.entity}:${entityFilter.id}` : null;
  if (outsideKey === null && dismissed !== null) setDismissed(null);
  const outside = entityFilter && dismissed !== outsideKey ? entityFilter : null;

  const applied: ConfigurationFilters = outside
    ? { ...filters, entity: outside.entity, entityId: outside.id }
    : filters;
  const list = useConfigurationEventList(applied);

  function change(newOnes: ConfigurationFilters) {
    setFields(newOnes);
    const from = validDay(newOnes.from) ? newOnes.from : '';
    const until = validDay(newOnes.until) ? newOnes.until : '';
    // With the period inverted, the other filters still apply; the period stays at the last valid one until fixed.
    setFilters((current) =>
      invertedPeriod(from, until) ? { ...newOnes, from: current.from, until: current.until } : { ...newOnes, from, until },
    );
  }

  function toggleDraftSaves(show: boolean) {
    // Hiding the draft saves while "Rascunho salvo" is the chosen event would leave nothing to show: back to all events.
    change({ ...fields, showDraftSaves: show, type: !show && fields.type === DRAFT_SAVED ? null : fields.type });
  }

  function clearFilters() {
    setFields(NO_FILTERS);
    setFilters(NO_FILTERS);
    firstFilter.current?.focus();
  }

  function removeOutsideFilter() {
    setDismissed(outsideKey);
    onEntityFilterClear?.();
  }

  const typeOptions: readonly SelectOption[] = [
    { value: ALL, label: 'Todos os eventos' },
    ...EVENT_KINDS.filter((kind) => fields.showDraftSaves || kind.type !== DRAFT_SAVED).map((kind) => ({
      value: kind.type,
      label: kind.label,
    })),
  ];

  const events = list.data;
  const filtered =
    applied.type !== null ||
    applied.entity !== null ||
    applied.from !== '' ||
    applied.until !== '' ||
    applied.showDraftSaves;
  const noDataError = list.isError && events === undefined ? list.error : null;
  const noPermission = noDataError instanceof ApiError && noDataError.code === 'no_permission';
  const inverted = invertedPeriod(fields.from, fields.until);
  const sinceError = fieldError(noDataError, 'since');
  const untilError = inverted ? INVERTED_PERIOD_MESSAGE : fieldError(noDataError, 'until');
  const invalidCursor = list.error instanceof ApiError && list.error.code === 'invalid_cursor';

  const columns: readonly TableColumn<ConfigurationEvent>[] = [
    {
      key: 'when',
      title: 'Quando',
      width: '112px',
      skeletonWidth: 88,
      cell: (event) => (
        <Text variant="label-14" className="fc-config-number" title={dateTime(event.occurred_at)}>
          {shortDateTime(event.occurred_at)}
        </Text>
      ),
    },
    {
      key: 'who',
      title: 'Quem',
      skeletonWidth: 140,
      cell: (event) =>
        event.user ? (
          <span className="fc-config-person">
            <span className="fc-config-avatar" aria-hidden="true">
              {initials(event.user.name)}
            </span>
            <Text variant="label-14" className="fc-config-wrap">
              {event.user.name}
            </Text>
          </span>
        ) : (
          <Text variant="label-14" emphasis="secondary">
            Pessoa removida
          </Text>
        ),
    },
    {
      key: 'event',
      title: 'Evento',
      skeletonWidth: 160,
      cell: (event) => {
        const kind = kindPresentation(event.type);
        return <Status tone={kind.tone}>{kind.label}</Status>;
      },
    },
    {
      key: 'entity',
      title: 'Entidade',
      skeletonWidth: 180,
      cell: (event) => (
        <Text variant="label-14" className="fc-config-wrap">
          {entityName(event.entity)}
          {' · '}
          {event.entity_label ? (
            event.entity_label
          ) : (
            <Text variant="mono-13" as="span">
              {shortId(event.entity_id)}
            </Text>
          )}
        </Text>
      ),
    },
    {
      key: 'actions',
      title: 'Detalhe',
      hiddenTitle: true,
      align: 'end',
      skeletonWidth: 88,
      cell: (event) => (
        <Button
          size="small"
          variant="secondary"
          aria-label={`Ver detalhe: ${kindPresentation(event.type).label}, ${shortDateTime(event.occurred_at)}`}
          onClick={(click) => {
            detailTrigger.current = click.currentTarget;
            setSelected(event);
          }}
        >
          Ver detalhe
        </Button>
      ),
    },
  ];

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
        <Text as="p" variant="label-14" emphasis="secondary">
          {events && events.length > 0 ? summary(events.length, list.hasNextPage, filtered) : SUBTITLE}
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
              action={filtered ? clearButton : undefined}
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

      <ConfigurationEventDetail event={selected} onClose={() => setSelected(null)} focusOnClose={detailTrigger} />
    </section>
  );
}
