// The "Estado" section of the panel (E9-26): what the execution did to each state it applies, from `state_application`.
// The values come from the API, only formatted (E4-24); the type of the state is read from the shape of the value.
import { Badge, Text } from '../../design-system';
import { useSession } from '../../session';
import { stateScalarText, type Execution } from '../api';
import { countText } from './format';

/** The permission of the screen of the states: "Abrir estado" needs it. */
export const STATES_VIEW_PERMISSION = 'states.view';

type StateItem = NonNullable<Execution['state_application']>['states'][number];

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
  /** Opens the screen of a state (`/states/:id` in the module). Without it, "Abrir estado" does not show. */
  onOpenState?: (stateId: string) => void;
}

/**
 * One line per state the execution applies; before the final transaction the values are "provisório" (the ones of the last
 * confirmed chunk), in a simulation "Simulação: o estado não mudou." and in an aborted or cancelled execution "O estado não
 * mudou." (the provisional is discarded, E9-8). "Abrir estado" shows with `states.view`.
 */
export function StateSection({ execution, onOpenState }: StateSectionProps) {
  const session = useSession();
  const application = execution.state_application;
  if (application === null) return null;
  const canOpen = onOpenState !== undefined && session.hasPermission(STATES_VIEW_PERMISSION);
  const discarded = execution.status === 'aborted' || execution.status === 'cancelled';
  const simulation = execution.mode === 'simulation';
  const provisional = !application.applied && !discarded && !simulation;
  const note = discarded ? STATE_SECTION_TEXT.unchanged : simulation ? STATE_SECTION_TEXT.simulation : null;
  return (
    <section className="fc-execution-box" aria-label={STATE_SECTION_TEXT.title}>
      <Text as="h2" variant="heading-16">
        {STATE_SECTION_TEXT.title}
      </Text>
      <ul className="fc-execution-states">
        {application.states.map((item) => (
          <li key={item.node_id} className="fc-execution-state">
            <Text as="span" variant="label-14" className="fc-execution-number">
              {stateItemText(item, !discarded)}
            </Text>
            {provisional ? <Badge>{STATE_SECTION_TEXT.provisional}</Badge> : null}
            {canOpen ? (
              <button
                type="button"
                className="fc-execution-link"
                aria-label={application.states.length > 1 ? `${STATE_SECTION_TEXT.open} ${item.state_name}` : undefined}
                onClick={() => onOpenState(item.state_id)}
              >
                {STATE_SECTION_TEXT.open}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {note !== null ? (
        <Text as="p" variant="label-13" emphasis="secondary">
          {note}
        </Text>
      ) : null}
    </section>
  );
}
