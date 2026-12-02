import { useId, useRef, useState } from 'react';
import { ApiError } from '../../api';
import { Button, Card, Loading, Notice, Skeleton, Status, Text } from '../../design-system';
import { useSession } from '../../session';
import {
  SIMULATIONS_RUN_PERMISSION,
  STATES_ADJUST_PERMISSION,
  TRACES_VIEW_PERMISSION,
  isCascadeRunning,
  isFinalError,
  readErrorMessage,
  scalarText,
  shortExecutionId,
  stateKeyText,
  useCascadeSimulation,
  type CascadeSimulation,
  type State,
  type StatementLine,
} from '../api';
import { CascadeRecords } from './CascadeRecords';
import { CascadeResult } from './CascadeResult';
import { CascadeSteps, stepTitle } from './CascadeSteps';
import { dayMonthTimeText, progressText } from './format';
import './cascade.css';

/** The simulation that belongs to another state. */
export const NOT_FOUND_MESSAGE = 'Simulação não encontrada.';
/** "Ver registros" before the simulation finishes: the API only gives the records of a finished one. */
export const RECORDS_NOT_FINISHED_REASON = 'A simulação ainda não terminou.';
/** "Ver registros" of a simulation that failed: the records were not all redone. */
export const RECORDS_FAILED_REASON = 'A simulação falhou antes de refazer os registros.';

export interface CascadeSimulationViewProps {
  state: State;
  cascadeId: string;
  /** Why **Ajustar valor** is disabled (the lock of an execution); `undefined` when it is enabled. */
  adjustDisabledReason?: string;
  /** Called with the new line of the statement after the adjustment the simulation proposed. */
  onAdjusted?: (line: StatementLine) => void;
  /** Opens another simulation of the state (the one **Simular de novo** started). */
  onOpenCascade: (cascadeId: string) => void;
}

/** "● Na fila", "● Simulando o passo 2 de 3", "● Concluída", "● Falhou" (estilos.md §7.3: the dot pulses while it runs). */
function SimulationStatus({ simulation }: { simulation: CascadeSimulation }) {
  switch (simulation.status) {
    case 'pending':
      return (
        <Status tone="gray" pulsing>
          Na fila
        </Status>
      );
    case 'running':
      return (
        <Status tone="amber" pulsing>
          {progressText(simulation.progress)}
        </Status>
      );
    case 'completed':
      return <Status tone="green">Concluída</Status>;
    default:
      return <Status tone="red">Falhou</Status>;
  }
}

/** The meter of the steps redone (estilos.md §7.7: 4px bar). */
function Progress({ simulation }: { simulation: CascadeSimulation }) {
  const { steps_done: done, steps_total: total } = simulation.progress;
  const percent = total === 0 ? 0 : Math.min(100, Math.round((done / total) * 100));
  return (
    <div
      className="fc-cascade-meter"
      role="progressbar"
      aria-label="Passos refeitos"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Math.min(done, total)}
    >
      <span className="fc-cascade-meter-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** "Orçamento da campanha · a partir da execução 6a7b8c de 27/11 15:00 · valor antes 2.500,00" (and the key, per key). */
function subtitleText(simulation: CascadeSimulation, state: State): string {
  const parts = [state.name];
  if (simulation.key) parts.push(`chave ${stateKeyText(simulation.key, state.key)}`);
  parts.push(
    `a partir da execução ${shortExecutionId(simulation.from_execution.id)} de ${dayMonthTimeText(simulation.from_execution.created_at)}`,
  );
  parts.push(`valor antes ${scalarText(simulation.before_value, state.value_type)}`);
  return parts.join(' · ');
}

/**
 * The screen of a cascade simulation (`/states/:id/cascades/:cascadeId`, E9-29): the progress ("Simulando o passo 2 de 3",
 * asked again every 2 s while `pending` or `running`), the **Resultado** with the proposal, the **Passos** and, per execution
 * step, **Ver registros** (only with `traces.view` or `simulations.run`). Needs `ApiProvider`, `QueryClientProvider`,
 * `FluxoRoot` and the session.
 */
export function CascadeSimulationView({ state, cascadeId, adjustDisabledReason, onAdjusted, onOpenCascade }: CascadeSimulationViewProps) {
  const titleId = useId();
  const resultId = useId();
  const stepsId = useId();
  const session = useSession();
  const query = useCascadeSimulation(state.id, cascadeId);
  const simulation = query.data;
  const [recordsIndex, setRecordsIndex] = useState<number | null>(null);
  const stepsSection = useRef<HTMLElement>(null);

  // Closing the records gives the focus back to the "Ver registros" that opened them.
  function closeRecords(index: number) {
    setRecordsIndex(null);
    stepsSection.current?.querySelector<HTMLElement>(`[data-records-step="${index}"]`)?.focus();
  }

  const canAdjust = session.hasPermission(STATES_ADJUST_PERMISSION);
  const canSimulate = canAdjust || session.hasPermission(SIMULATIONS_RUN_PERMISSION);
  const canSeeRecords = session.hasPermission(TRACES_VIEW_PERMISSION) || session.hasPermission(SIMULATIONS_RUN_PERMISSION);

  if (query.isPending) {
    return (
      <Loading label="Carregando a simulação" className="fc-cascade">
        <div className="fc-cascade-loading">
          <Skeleton width={240} />
          <Skeleton width={360} />
          <Card className="fc-cascade-box">
            <Skeleton width="40%" />
            <Skeleton width="70%" />
          </Card>
        </div>
      </Loading>
    );
  }

  if (!simulation) {
    const error = query.error;
    const final = isFinalError(error) || (error instanceof ApiError && error.status === 404);
    return (
      <Notice
        type="error"
        title="Não foi possível abrir a simulação"
        actions={
          final ? undefined : (
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          )
        }
      >
        {readErrorMessage(error)}
      </Notice>
    );
  }

  // A simulation of another state (a link to the screen of this one with someone else's id) is not found here: the screen
  // never shows it, and **Ajustar valor** never sends its `cascade_simulation_id`.
  if (simulation.state_id !== state.id) {
    return (
      <Notice type="error" title="Não foi possível abrir a simulação">
        {NOT_FOUND_MESSAGE}
      </Notice>
    );
  }

  const running = isCascadeRunning(simulation.status);
  const finished = !running;
  const recordsStep = recordsIndex === null ? undefined : simulation.steps.find((step) => step.index === recordsIndex);

  return (
    <section className="fc-cascade" aria-labelledby={titleId}>
      <header className="fc-cascade-top">
        <Text as="h1" variant="heading-24" id={titleId}>
          Simulação de cascata
        </Text>
        <Text as="p" variant="label-14" emphasis="secondary" className="fc-cascade-subtitle">
          {subtitleText(simulation, state)}
        </Text>
        <Text as="p" variant="label-13" emphasis="secondary">
          {`Simulada por ${simulation.created_by.name} em ${dayMonthTimeText(simulation.created_at)}`}
        </Text>
      </header>

      {query.isError ? (
        <Notice
          type="error"
          title="Não foi possível atualizar a simulação"
          actions={
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Tentar de novo
            </Button>
          }
        >
          {readErrorMessage(query.error)}
        </Notice>
      ) : null}

      <div className="fc-cascade-progress" role="status" aria-live="polite">
        <SimulationStatus simulation={simulation} />
        {running ? <Progress simulation={simulation} /> : null}
      </div>

      {finished ? (
        <Card as="section" className="fc-cascade-box" aria-labelledby={resultId}>
          <Text as="h2" variant="heading-16" id={resultId}>
            Resultado
          </Text>
          <CascadeResult
            state={state}
            simulation={simulation}
            canAdjust={canAdjust}
            adjustDisabledReason={adjustDisabledReason}
            canSimulate={canSimulate}
            onAdjusted={onAdjusted}
            onSimulated={(next) => onOpenCascade(next.id)}
          />
        </Card>
      ) : null}

      <section className="fc-cascade-section" aria-labelledby={stepsId} ref={stepsSection}>
        <Text as="h2" variant="heading-16" id={stepsId}>
          Passos
        </Text>
        <CascadeSteps
          state={state}
          steps={simulation.steps}
          showRecords={canSeeRecords}
          recordsDisabledReason={
            simulation.status === 'completed' ? undefined : simulation.status === 'failed' ? RECORDS_FAILED_REASON : RECORDS_NOT_FINISHED_REASON
          }
          onOpenRecords={(step) => setRecordsIndex(step.index)}
        />
      </section>

      {recordsStep && canSeeRecords && simulation.status === 'completed' ? (
        <CascadeRecords
          key={recordsStep.index}
          state={state}
          cascadeId={simulation.id}
          index={recordsStep.index}
          stepTitle={stepTitle(recordsStep, state)}
          onClose={() => closeRecords(recordsStep.index)}
        />
      ) : null}
    </section>
  );
}
