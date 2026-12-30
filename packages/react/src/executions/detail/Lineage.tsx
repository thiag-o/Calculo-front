import { Status, Text } from '../../design-system';
import { STATUS_PRESENTATION, type Execution, type ExecutionMode } from '../api';
import { shortDateTime } from '../list/format';

/** What an execution that came from another one is, by its mode (E11-18): the start of "Reprocessamento de 10/12 às 14:00". */
const LINEAGE_NAMES: Readonly<Partial<Record<ExecutionMode, string>>> = {
  reprocessing: 'Reprocessamento',
  failure_retry: 'Reprocessamento das falhas',
};

function lineageName(mode: ExecutionMode): string {
  return LINEAGE_NAMES[mode] ?? 'Execução';
}

interface OriginLineProps {
  origin: NonNullable<Execution['origin_execution']>;
  /** The mode of this execution: says what it is of the origin. */
  mode: ExecutionMode;
  onOpenExecution?: (id: string) => void;
}

/** "Reprocessamento de 10/12 às 14:00", with the link to the execution it came from (E11-18). */
export function OriginLine({ origin, mode, onOpenExecution }: OriginLineProps) {
  const when = shortDateTime(origin.created_at);
  return (
    <Text as="p" variant="label-13" emphasis="secondary" className="fc-execution-overlap">
      {`${lineageName(mode)} de `}
      {onOpenExecution ? (
        <button
          type="button"
          className="fc-execution-link"
          aria-label={`Abrir a execução de origem, de ${when}`}
          onClick={() => onOpenExecution(origin.id)}
        >
          {when}
        </button>
      ) : (
        when
      )}
    </Text>
  );
}

interface PropagatedLineProps {
  propagatedFrom: NonNullable<Execution['propagated_from']>;
  onOpenExecution?: (id: string) => void;
}

/** "Propagado de {A}, v{n}": the origin whose reprocessing was propagated to this one (E14-14), with the link to its execution. */
export function PropagatedLine({ propagatedFrom, onOpenExecution }: PropagatedLineProps) {
  const { execution, workflow, version } = propagatedFrom;
  return (
    <Text as="p" variant="label-13" emphasis="secondary" className="fc-execution-overlap fc-execution-wrap">
      {'Propagado de '}
      {onOpenExecution ? (
        <button
          type="button"
          className="fc-execution-link"
          aria-label={`Abrir a execução de ${workflow.name} que foi propagada`}
          onClick={() => onOpenExecution(execution.id)}
        >
          {workflow.name}
        </button>
      ) : (
        workflow.name
      )}
      {version === null ? null : `, v${version.toLocaleString('pt-BR')}`}
    </Text>
  );
}

interface DerivedExecutionsProps {
  executions: readonly NonNullable<Execution['derived_executions']>[number][];
  onOpenExecution?: (id: string) => void;
}

/**
 * The reprocessings and failure retries that came from this execution, newest first (E11-18, only in the detail): each one
 * with its state, what it is and when, with the link to its panel.
 */
export function DerivedExecutions({ executions, onOpenExecution }: DerivedExecutionsProps) {
  return (
    <section className="fc-execution-box" aria-label="Reprocessamentos">
      <Text as="h2" variant="heading-16">
        Reprocessamentos
      </Text>
      <ul className="fc-execution-derived">
        {executions.map((derived) => {
          const presentation = STATUS_PRESENTATION[derived.status];
          const name = lineageName(derived.mode);
          const when = shortDateTime(derived.created_at);
          return (
            <li key={derived.id} className="fc-execution-derived-item">
              <Status tone={presentation.tone} pulsing={presentation.pulsing}>
                {presentation.label}
              </Status>
              <span>{name}</span>
              {onOpenExecution ? (
                <button
                  type="button"
                  className="fc-execution-link"
                  aria-label={`Abrir o ${name.toLocaleLowerCase('pt-BR')} de ${when}`}
                  onClick={() => onOpenExecution(derived.id)}
                >
                  {when}
                </button>
              ) : (
                <span>{when}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
