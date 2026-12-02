import { Button, Text } from '../../design-system';
import type { CascadeStep, State } from '../api';
import { adjustmentStepTitle, executionStepTitle, recordCountsText, transitionText } from './format';

export interface CascadeStepsProps {
  state: Pick<State, 'value_type'>;
  steps: readonly CascadeStep[];
  /** Whether **Ver registros** shows: only with `traces.view` or `simulations.run` (E9-29). */
  showRecords: boolean;
  /** Why **Ver registros** is disabled (the simulation has not finished); `undefined` when it is enabled. */
  recordsDisabledReason?: string;
  /** Opens the records of an execution step. */
  onOpenRecords: (step: CascadeStep) => void;
}

/** "Passo 1 · Execução 3f2a1c · fev/2026" or "Passo 2 · Ajuste de 27/11 por Ana Souza: +500,00". */
export function stepTitle(step: CascadeStep, state: Pick<State, 'value_type'>): string {
  const title = step.execution ? executionStepTitle(step.execution) : adjustmentStepTitle(step, state.value_type);
  return `passo ${step.index.toLocaleString('pt-BR')} · ${title}`;
}

/**
 * The steps of the chain, in the order of the statement (E9-29): each execution with "original 500,00 → 0,00", "simulado
 * 2.500,00 → 585,60" (once redone) and "48 mudam · 0 iguais", with **Ver registros**; each adjustment as "Ajuste de 27/11 por
 * Ana Souza: +500,00".
 */
export function CascadeSteps({ state, steps, showRecords, recordsDisabledReason, onOpenRecords }: CascadeStepsProps) {
  const type = state.value_type;
  return (
    <ol className="fc-cascade-steps">
      {steps.map((step) => {
        const execution = step.execution;
        return (
          <li key={step.index} className="fc-cascade-step">
            <div className="fc-cascade-step-text">
              <Text as="p" variant="label-12" emphasis="secondary">
                {`Passo ${step.index.toLocaleString('pt-BR')}`}
              </Text>
              <Text as="p" variant="heading-14">
                {execution ? executionStepTitle(execution) : adjustmentStepTitle(step, type)}
              </Text>
              {execution ? (
                <Text as="p" variant="label-13" emphasis="secondary" className="fc-cascade-numbers">
                  {`original ${transitionText(step.original.before, step.original.after, type)}`}
                </Text>
              ) : null}
              {step.simulated ? (
                <Text as="p" variant="label-13" emphasis="secondary" className="fc-cascade-numbers">
                  {`simulado ${transitionText(step.simulated.before, step.simulated.after, type)}`}
                </Text>
              ) : null}
              {step.records ? (
                <Text as="p" variant="label-13" emphasis="secondary">
                  {recordCountsText(step.records)}
                </Text>
              ) : null}
            </div>
            {execution && showRecords ? (
              <Button
                size="small"
                aria-label={`Ver registros do passo ${step.index.toLocaleString('pt-BR')}`}
                data-records-step={step.index}
                disabledReason={recordsDisabledReason}
                showReason="beside"
                onClick={() => onOpenRecords(step)}
              >
                Ver registros
              </Button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
