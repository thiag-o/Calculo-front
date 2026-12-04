import { Badge, Text } from '../../design-system';
import { TestRunControls } from './TestRunControls';
import { TestResultDetails, TestResultMark } from './TestResultDetails';
import { useTestRun, type TestRunTarget } from './queries';
import type { RenderTestTrace } from './TraceDrawer';
import './runs.css';

export interface TestRunPanelProps {
  workflowId: string;
  /** What the tests run on: the saved draft at a revision, or a version (E10-28). */
  target: Exclude<TestRunTarget, { kind: 'saved-draft' }>;
  /** Draws the trace of a test in the drawer of **Ver trace**; without it there is no **Ver trace**. */
  renderTrace?: RenderTestTrace;
  /**
   * Without **Rodar testes** (default `false`): the Testes tab of the editor, whose bar already has the button (E10-26, "sem
   * botão duplicado"). The summary, the error of the run and the results stay.
   */
  hideRunButton?: boolean;
}

const ORIGIN: Record<'client' | 'configurator', { label: string; tone: 'blue' | 'gray' }> = {
  client: { label: 'Cliente', tone: 'blue' },
  configurator: { label: 'Configurador', tone: 'gray' },
};

/**
 * The compact panel of the tests (E10-28), for the Testes tab of the editor and for the screen of a version: the summary of
 * the last run, **Rodar testes** and, below, each test with its result; the ones that did not pass bring the grid of expected
 * against obtained, the error of the record with its node, the warnings and the problems of the line. In a version it opens
 * with the results saved in it. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot`.
 */
export function TestRunPanel({ workflowId, target, renderTrace, hideRunButton = false }: TestRunPanelProps) {
  const runner = useTestRun(workflowId, target);
  const { run } = runner;
  return (
    <section className="fc-test-run-panel" aria-label="Testes do workflow">
      <TestRunControls runner={runner} hideRunButton={hideRunButton} />
      {run && run.results.length === 0 ? (
        <Text as="p" variant="label-14" emphasis="secondary">
          Este workflow ainda não tem testes.
        </Text>
      ) : null}
      {run && run.results.length > 0 ? (
        <ul className="fc-test-run-results" aria-label="Resultado de cada teste">
          {run.results.map((result) => (
            <li key={result.test_case_id} className="fc-test-run-result">
              <div className="fc-test-run-result-top">
                <TestResultMark outcome={result.outcome} />
                <Text variant="heading-14" className="fc-test-run-wrap">
                  {result.name}
                </Text>
                <Badge tone={ORIGIN[result.origin].tone}>{ORIGIN[result.origin].label}</Badge>
              </div>
              <TestResultDetails result={result} renderTrace={renderTrace} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
