// The "Estado" section of the panel (E9-26): what the execution did to each state it applies, from `state_application`, and, in a
// confirmed reprocessing, what it changed (E11-24, `state_reprocessing`): the proposal of the global state and the changed keys.
// The values come from the API, only formatted (E4-24); the type of the state is read from the shape of the value.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, dataOrError, useApiClient, type Schemas } from '../../api';
import { Badge, Button, Notice, Text } from '../../design-system';
import { useSession } from '../../session';
import { stateScalarText, useStateValueTypes, type Execution } from '../api';
import { recordKeyText } from '../records';
import { countText } from './format';

/** The permission of the screen of the states: "Abrir estado" needs it. */
export const STATES_VIEW_PERMISSION = 'states.view';

type StateItem = NonNullable<Execution['state_application']>['states'][number];
type ReprocessingItem = NonNullable<Execution['state_reprocessing']>['states'][number];

/** How often the cascade a confirmation opened is read again while it runs (ms). */
export const CASCADE_REFRESH_MS = 2000;

/** How many reads in a row must fail, while the cascade runs, before the section says it cannot follow it. */
export const CASCADE_POLL_FAILURES = 3;

/**
 * Where the screen of the state opens (E11-24): on the cascade simulation the confirmation started (**Ver proposta**) or on a
 * changed key of a per-key state (**Simular cascata**). Without a target, the screen of the state as usual.
 */
export interface StateTarget {
  cascadeId?: string;
  key?: Schemas['StateKey'];
}

/** The words of the section. */
export const STATE_SECTION_TEXT = {
  title: 'Estado',
  provisional: 'provisório',
  simulation: 'Simulação: o estado não mudou.',
  unchanged: 'O estado não mudou.',
  notApplied: 'A aplicação ainda não começou.',
  open: 'Abrir estado',
  records: (count: number) => (count === 1 ? '1 registro' : `${countText(count)} registros`),
  keys: (count: number) => (count === 1 ? '1 chave' : `${countText(count)} chaves`),
  version: (version: number) => `versão ${countText(version)}`,
  simulating: 'Simulando a cascata…',
  proposal: (value: string) => `Proposta de ajuste: ${value} (a cascata a partir deste reprocessamento)`,
  noProposal: 'O valor do estado já está certo: a cascata a partir deste reprocessamento não propõe ajuste.',
  viewProposal: 'Ver proposta',
  proposalUnavailable: 'Não foi possível ler a proposta de ajuste.',
  pollFailed: 'Não foi possível acompanhar a simulação da cascata.',
  retry: 'Tentar de novo',
  reprocessedList: 'O que o reprocessamento mudou no estado',
  changedKeysList: (stateName: string) => `Chaves que mudaram em ${stateName}`,
  cascadeFailed: 'A simulação da cascata falhou',
  keysChanged: (count: number) => (count === 1 ? '1 chave mudou' : `${countText(count)} chaves mudaram`),
  moreKeys: (count: number) => (count === 1 ? 'e mais 1 chave' : `e mais ${countText(count)} chaves`),
  simulateCascade: 'Simular cascata',
} as const;

/** "Orçamento da campanha · 1.000,00 → 0,00 · 48 registros · versão 49" (global) or "Teto por cliente · 8 chaves · 48 registros". */
export function stateItemText(item: StateItem, showValues: boolean): string {
  if (!showValues) return item.state_name;
  if (item.keyed) {
    if (item.keys_touched === null) return `${item.state_name} · ${STATE_SECTION_TEXT.notApplied}`;
    return [item.state_name, STATE_SECTION_TEXT.keys(item.keys_touched), STATE_SECTION_TEXT.records(item.records_applied)].join(' · ');
  }
  if (item.before === null || item.after === null) return `${item.state_name} · ${STATE_SECTION_TEXT.notApplied}`;
  const parts = [
    item.state_name,
    `${stateScalarText(item.before)} → ${stateScalarText(item.after)}`,
    STATE_SECTION_TEXT.records(item.records_applied),
  ];
  if (item.version_after !== null) parts.push(STATE_SECTION_TEXT.version(item.version_after));
  return parts.join(' · ');
}

export interface StateSectionProps {
  execution: Execution;
  /**
   * Opens the screen of a state (`/states/:id` in the module), on the `target` when there is one (the cascade of the
   * proposal, a changed key). Without it, "Abrir estado", **Ver proposta** and **Simular cascata** do not show.
   */
  onOpenState?: (stateId: string, target?: StateTarget) => void;
}

/**
 * One line per state the execution applies; before the final transaction the values are "provisório" (the ones of the last
 * confirmed chunk), in a simulation "Simulação: o estado não mudou." and in an aborted or cancelled execution "O estado não
 * mudou." (the provisional is discarded, E9-8). "Abrir estado" shows with `states.view`. In a confirmed reprocessing, below
 * them, what it changed (E11-24).
 */
export function StateSection({ execution, onOpenState }: StateSectionProps) {
  const session = useSession();
  const application = execution.state_application;
  const reprocessing = execution.state_reprocessing ?? null;
  if (application === null && reprocessing === null) return null;
  const canOpen = onOpenState !== undefined && session.hasPermission(STATES_VIEW_PERMISSION);
  const applied = application?.states ?? [];
  const discarded = execution.status === 'aborted' || execution.status === 'cancelled';
  const simulation = execution.mode === 'simulation';
  const provisional = application !== null && !application.applied && !discarded && !simulation;
  const note = discarded ? STATE_SECTION_TEXT.unchanged : simulation ? STATE_SECTION_TEXT.simulation : null;
  return (
    <section className="fc-execution-box" aria-label={STATE_SECTION_TEXT.title}>
      <Text as="h2" variant="heading-16">
        {STATE_SECTION_TEXT.title}
      </Text>
      {applied.length > 0 ? (
        <ul className="fc-execution-states">
          {applied.map((item) => (
            <li key={item.node_id} className="fc-execution-state">
              <Text as="span" variant="label-14" className="fc-execution-number">
                {stateItemText(item, !discarded)}
              </Text>
              {provisional ? <Badge>{STATE_SECTION_TEXT.provisional}</Badge> : null}
              {canOpen ? (
                <button
                  type="button"
                  className="fc-execution-link"
                  aria-label={applied.length > 1 ? `${STATE_SECTION_TEXT.open} ${item.state_name}` : undefined}
                  onClick={() => onOpenState(item.state_id)}
                >
                  {STATE_SECTION_TEXT.open}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {reprocessing !== null ? (
        <ul className="fc-execution-states" aria-label={STATE_SECTION_TEXT.reprocessedList}>
          {reprocessing.states.map((item) => (
            <li key={item.state_id} className="fc-execution-state">
              <Text as="span" variant="label-14" className="fc-execution-number">
                {item.state_name}
              </Text>
              {item.keyed ? (
                <ChangedKeys item={item} onOpenState={canOpen ? onOpenState : undefined} />
              ) : (
                <Proposal item={item} onOpenState={canOpen ? onOpenState : undefined} />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {note !== null ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {note}
        </Text>
      ) : null}
    </section>
  );
}

/** A refusal or a loss that will not pass by itself: reading again changes nothing until the person asks. */
function isFinalReadError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

/**
 * The cascade a confirmation opened, read by executions itself (`executions` never imports `states`, ADR 0081), and whether
 * the wait for it cannot go on: the last answer says it still runs but the reads fail for good (a `403` or `404`, or
 * `CASCADE_POLL_FAILURES` failures in a row; one that comes back counts again from zero).
 */
function useReprocessingCascade(cascadeId: string | null) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: ['executions', 'state-cascade', cascadeId] as const,
    enabled: cascadeId !== null,
    retry: false,
    queryFn: ({ signal }) =>
      dataOrError(client.GET('/v1/cascade-simulations/{id}', { params: { path: { id: cascadeId ?? '' } }, signal })),
    refetchInterval: (current) => {
      const status = current.state.data?.status;
      // A refusal is not read again by itself ("Tentar de novo" does). A failed read while it runs does not stop the wait: the
      // last answer says it is still running.
      if (isFinalReadError(current.state.error)) return false;
      return status === 'pending' || status === 'running' ? CASCADE_REFRESH_MS : false;
    },
  });
  // The failures in a row, counted as the answers come: a new error adds one, a new answer starts over.
  const [streak, setStreak] = useState({ errorAt: 0, dataAt: 0, failures: 0 });
  if (streak.errorAt !== query.errorUpdatedAt || streak.dataAt !== query.dataUpdatedAt) {
    const failures = streak.dataAt !== query.dataUpdatedAt ? 0 : streak.failures + 1;
    setStreak({ errorAt: query.errorUpdatedAt, dataAt: query.dataUpdatedAt, failures });
  }
  // Only while the last answer says it still runs: a finished simulation (proposal or failure) stays on screen when a read fails.
  const running = query.data?.status === 'pending' || query.data?.status === 'running';
  const stalled = running && query.isError && (isFinalReadError(query.error) || streak.failures >= CASCADE_POLL_FAILURES);
  return { query, stalled };
}

interface ReprocessedStateProps {
  item: ReprocessingItem;
  /** Without it (no `states.view`, or the host did not give it), the proposal and the keys show as text only. */
  onOpenState?: (stateId: string, target?: StateTarget) => void;
}

/** The global state: "Simulando a cascata…", the proposal with **Ver proposta**, or the message of the failed cascade. */
function Proposal({ item, onOpenState }: ReprocessedStateProps) {
  const cascadeId = item.cascade_simulation_id;
  const { query: cascade, stalled } = useReprocessingCascade(cascadeId);
  const types = useStateValueTypes(cascadeId === null ? [] : [item.state_id]);
  if (cascadeId === null) return null;
  const simulation = cascade.data;
  if ((cascade.isError && simulation === undefined) || stalled) {
    return (
      <>
        <Text as="span" variant="label-13" emphasis="secondary">
          {simulation === undefined ? STATE_SECTION_TEXT.proposalUnavailable : STATE_SECTION_TEXT.pollFailed}
        </Text>
        <Button size="small" loading={cascade.isFetching} onClick={() => void cascade.refetch()}>
          {STATE_SECTION_TEXT.retry}
        </Button>
      </>
    );
  }
  if (simulation === undefined || simulation.status === 'pending' || simulation.status === 'running') {
    return (
      <Text as="span" variant="label-13" emphasis="secondary" role="status">
        {STATE_SECTION_TEXT.simulating}
      </Text>
    );
  }
  if (simulation.status === 'failed') {
    return (
      <Notice type="error" title={STATE_SECTION_TEXT.cascadeFailed}>
        {simulation.failure?.message ?? STATE_SECTION_TEXT.proposalUnavailable}
      </Notice>
    );
  }
  const proposed = simulation.proposed_adjustment;
  if (proposed === null) {
    return (
      <Text as="span" variant="label-13" emphasis="secondary">
        {STATE_SECTION_TEXT.noProposal}
      </Text>
    );
  }
  return (
    <>
      <Text as="span" variant="label-14" className="fc-execution-number">
        {STATE_SECTION_TEXT.proposal(stateScalarText(proposed.value, types.get(item.state_id)?.type))}
      </Text>
      {onOpenState ? (
        <button
          type="button"
          className="fc-execution-link"
          aria-label={`${STATE_SECTION_TEXT.viewProposal} de ${item.state_name}`}
          onClick={() => onOpenState(item.state_id, { cascadeId })}
        >
          {STATE_SECTION_TEXT.viewProposal}
        </button>
      ) : null}
    </>
  );
}

/** The per-key state: "3 chaves mudaram" and the list (up to 100) with **Simular cascata** on each key. */
function ChangedKeys({ item, onOpenState }: ReprocessedStateProps) {
  const keys = item.keys_changed ?? [];
  if (item.keys_changed_count === 0 || keys.length === 0) return null;
  const hidden = item.keys_changed_count - keys.length;
  return (
    <>
      <Text as="span" variant="label-14" className="fc-execution-number">
        {STATE_SECTION_TEXT.keysChanged(item.keys_changed_count)}
      </Text>
      <ul className="fc-execution-states" aria-label={STATE_SECTION_TEXT.changedKeysList(item.state_name)}>
        {keys.map((entry) => {
          const text = recordKeyText(entry.key);
          return (
            <li key={JSON.stringify(entry.key)} className="fc-execution-state">
              <Text as="span" variant="mono-13">
                {text}
              </Text>
              {onOpenState ? (
                <button
                  type="button"
                  className="fc-execution-link"
                  aria-label={`${STATE_SECTION_TEXT.simulateCascade} da chave ${text}`}
                  onClick={() => onOpenState(item.state_id, { key: entry.key })}
                >
                  {STATE_SECTION_TEXT.simulateCascade}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <Text as="span" variant="label-13" emphasis="secondary">
          {STATE_SECTION_TEXT.moreKeys(hidden)}
        </Text>
      ) : null}
    </>
  );
}
