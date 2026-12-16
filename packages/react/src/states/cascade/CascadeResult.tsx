import { useRef, useState } from 'react';
import { Button, Notice, Text } from '../../design-system';
import { AdjustValueDialog, initialValueText, type AdjustTarget } from '../adjustment';
import { scalarText, type CascadeSimulation, type State, type StatementLine } from '../api';
import { proposedReason, signedNumberText } from './format';
import { isFinalSimulateError, keptRecordsNotes, simulateErrorMessage } from './messages';
import { useSimulateCascade } from './queries';

export const STALE_MESSAGE = 'O estado mudou depois desta simulação. Simule de novo para ajustar.';
export const SAME_VALUE_MESSAGE = 'O valor atual já é o da simulação.';

export interface CascadeResultProps {
  state: Pick<State, 'id' | 'key' | 'value_type' | 'scale'>;
  simulation: CascadeSimulation;
  /** Whether **Ajustar valor** shows (`states.adjust`). */
  canAdjust: boolean;
  /** Why **Ajustar valor** is disabled (the lock of an execution); `undefined` when it is enabled. */
  adjustDisabledReason?: string;
  /** Whether **Simular de novo** shows (`states.adjust` or `simulations.run`). */
  canSimulate: boolean;
  /** Called with the new line of the statement after the adjustment the simulation proposed. */
  onAdjusted?: (line: StatementLine) => void;
  /** Called with the new simulation that **Simular de novo** started. */
  onSimulated: (simulation: CascadeSimulation) => void;
}

/** "Valor atual 0,00 · pela simulação 585,60 · diferença +585,60" (the difference only in the numeric types). */
function summaryText(simulation: CascadeSimulation, type: State['value_type']): string {
  const parts = [`Valor atual ${scalarText(simulation.base.value, type)}`];
  if (simulation.simulated_final !== null) parts.push(`pela simulação ${scalarText(simulation.simulated_final, type)}`);
  const delta = simulation.proposed_adjustment?.delta;
  if (delta !== null && delta !== undefined) parts.push(`diferença ${signedNumberText(delta)}`);
  return parts.join(' · ');
}

/**
 * The **Resultado** of a finished simulation (E9-29): the failure with its message; or the current value, the simulated one
 * and the difference, with **Ajustar valor** already filled in (the proposed value and the reason "Correção pela simulação de
 * cascata de 27/11/2026.", editable, sent with `cascade_simulation_id` and the version of the `base`). Without a difference,
 * "O valor atual já é o da simulação.", with no action. When the state changed after the simulation (`stale`), the note and
 * **Simular de novo** in place of the adjustment. A simulation that failed offers **Simular cascata**, the same one again.
 */
export function CascadeResult({
  state,
  simulation,
  canAdjust,
  adjustDisabledReason,
  canSimulate,
  onAdjusted,
  onSimulated,
}: CascadeResultProps) {
  const adjustButton = useRef<HTMLButtonElement>(null);
  const [adjusting, setAdjusting] = useState<AdjustTarget | null>(null);
  const again = useSimulateCascade(state.id);
  const type = state.value_type;
  const proposal = simulation.proposed_adjustment;

  // A reprocessing starts from itself: the origin execution would redo the account with the old version and hide the correction,
  // and the value before comes from the statement (the API refuses `before_value` there).
  const reprocessingId = simulation.origin.kind === 'reprocessing' ? simulation.origin.execution_id : null;
  // What trying again would not change: the text of the API stays and the button goes away.
  const finalRefusal = isFinalSimulateError(again.error);

  function simulateAgain() {
    const start =
      reprocessingId === null
        ? { from_execution_id: simulation.from_execution.id, key: simulation.key, before_value: simulation.before_value }
        : { from_execution_id: reprocessingId, key: simulation.key };
    again.mutate(start, { onSuccess: (next) => onSimulated(next) });
  }

  if (simulation.status === 'failed') {
    return (
      <>
        <Notice
          type="error"
          title="A simulação falhou"
          actions={
            canSimulate && !finalRefusal ? (
              <Button size="small" loading={again.isPending} onClick={simulateAgain}>
                Simular cascata
              </Button>
            ) : undefined
          }
        >
          {simulation.failure?.message ?? 'A simulação parou antes de terminar. Simule de novo.'}
        </Notice>
        {again.isError ? <Notice type="error">{simulateErrorMessage(again.error)}</Notice> : null}
      </>
    );
  }

  let action = null;
  if (simulation.stale) {
    action = (
      <Notice
        type="warning"
        actions={
          canSimulate && !finalRefusal ? (
            <Button size="small" loading={again.isPending} onClick={simulateAgain}>
              Simular de novo
            </Button>
          ) : undefined
        }
      >
        {STALE_MESSAGE}
      </Notice>
    );
  } else if (proposal === null) {
    action = (
      <Text as="p" variant="label-14" emphasis="secondary">
        {SAME_VALUE_MESSAGE}
      </Text>
    );
  } else if (canAdjust) {
    action = (
      <div className="fc-cascade-actions">
        <Button
          ref={adjustButton}
          variant="primary"
          disabledReason={adjustDisabledReason}
          showReason="beside"
          onClick={() => setAdjusting({ key: simulation.key, value: simulation.base.value, version: simulation.base.version })}
        >
          Ajustar valor
        </Button>
      </div>
    );
  }

  const keptNotes = keptRecordsNotes(simulation.kept_records);
  return (
    <>
      <Text as="p" variant="mono-13" className="fc-cascade-summary">
        {summaryText(simulation, type)}
      </Text>
      {keptNotes.length > 0 ? (
        <Notice type="warning">
          {keptNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </Notice>
      ) : null}
      {action}
      {again.isError ? <Notice type="error">{simulateErrorMessage(again.error)}</Notice> : null}
      {canAdjust && proposal !== null ? (
        <AdjustValueDialog
          state={state}
          target={adjusting}
          onClose={() => setAdjusting(null)}
          onAdjusted={onAdjusted}
          focusOnClose={adjustButton}
          initialValue={initialValueText(type, proposal.value)}
          initialReason={proposedReason(simulation)}
          cascadeSimulationId={simulation.id}
        />
      ) : null}
    </>
  );
}

