import { useRef, useState } from 'react';
import type { Schemas } from '../../../api';
import { Button, Notice, Text } from '../../../design-system';
import { SimulationDialog } from '../../../executions';
import { useSession } from '../../../session';
import { useComponentSimulation } from '../../component-instance';
import { parameterText } from './format';
import { NO_PERMISSION_TEXT, ORIGIN_LABEL, SIMULATE_LABEL, SIMULATION_CREATED_TEXT } from './messages';
import './missing-result.css';

/** Permission to simulate (E11-16): without it there is no **Simular**. */
const SIMULATIONS_RUN = 'simulations.run';

export interface MissingResultProps {
  /** The title of the screen's own error note ("Não foi possível calcular"). */
  title: string;
  /** The message of the API. */
  message: string;
  dependency: Schemas['DependencyRef'];
}

/**
 * There is no result of an origin for these parameters (E13-47): the message of the API, the origin, its version and the
 * parameters. **Simular** opens the simulation of that version with those parameters; nothing runs by itself. After it,
 * the person goes to the panel of the execution by the way the module gave (`useComponentSimulation`), or reads that the
 * simulation was created.
 */
export function MissingResult({ title, message, dependency }: MissingResultProps) {
  const session = useSession();
  const simulation = useComponentSimulation();
  const button = useRef<HTMLButtonElement>(null);
  const [simulating, setSimulating] = useState(false);
  const [created, setCreated] = useState(false);
  const canSimulate = session.hasPermission(SIMULATIONS_RUN);
  const parameters = Object.entries(dependency.parameters);

  return (
    <div className="fc-missing-result">
      <Notice
        type="error"
        title={title}
        actions={
          canSimulate ? (
            <Button
              ref={button}
              size="small"
              onClick={() => {
                setCreated(false);
                setSimulating(true);
              }}
            >
              {SIMULATE_LABEL}
            </Button>
          ) : undefined
        }
      >
        <p className="fc-missing-result-message">{canSimulate ? message : `${message} ${NO_PERMISSION_TEXT}`}</p>
        <dl className="fc-missing-result-facts">
          <div>
            <dt>{ORIGIN_LABEL}</dt>
            <dd>
              {`${dependency.workflow_name} · `}
              <Text as="span" variant="mono-13">{`v${dependency.version}`}</Text>
            </dd>
          </div>
          {parameters.map(([name, value]) => (
            <div key={name}>
              <dt className="fc-missing-result-name">{name}</dt>
              <dd>{parameterText(value)}</dd>
            </div>
          ))}
        </dl>
      </Notice>
      {/* Always on the page, empty until the simulation is created: a region that arrives with its text is not announced. */}
      <div role="status" className="fc-missing-result-status">
        {created ? (
          <Text as="span" variant="label-13" emphasis="secondary">
            {SIMULATION_CREATED_TEXT}
          </Text>
        ) : null}
      </div>
      {simulating ? (
        <SimulationDialog
          workflowId={dependency.workflow_id}
          target={{ kind: 'version', number: dependency.version }}
          initialParameters={dependency.parameters}
          focusOnClose={button}
          onClose={() => setSimulating(false)}
          onSimulated={(execution) => {
            setSimulating(false);
            if (simulation?.canOpenExecution) simulation.openExecution(execution.id);
            else setCreated(true);
          }}
        />
      ) : null}
    </div>
  );
}
