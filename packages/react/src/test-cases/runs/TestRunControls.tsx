import { Button, Notice, Skeleton, Text } from '../../design-system';
import { runError } from './messages';
import type { useTestRun } from './queries';
import { RunSummary } from './RunSummary';
import './runs.css';

export type TestRunner = ReturnType<typeof useTestRun>;

export interface TestRunControlsProps {
  runner: TestRunner;
  /** Without **Rodar testes**: the summary and the error of the run only (the editor runs the tests from its bar, E10-26). */
  hideRunButton?: boolean;
}

/**
 * The top of the tests (E10-28): the summary of the last run ("4 passando · 1 falhando · rodados há 1 min") and **Rodar
 * testes** beside it, with the error of the run below, in the API text (`409 draft_has_problems` with the problems). Before
 * any run it says so. The button is the same in the draft and in a version; it needs only `workflows.view`.
 */
export function TestRunControls({ runner, hideRunButton = false }: TestRunControlsProps) {
  const { run, isRunning, isLoadingStored, error, storedError, retryStored, runTests } = runner;
  const failure = error ? runError(error) : null;

  let summary;
  if (isLoadingStored) {
    summary = (
      <div role="status" aria-live="polite" className="fc-test-run-summary">
        <span className="fc-visually-hidden">Carregando o resultado dos testes</span>
        <Skeleton width={220} />
      </div>
    );
  } else if (run) {
    summary = <RunSummary run={run} />;
  } else {
    summary = (
      <Text as="p" variant="label-14" emphasis="secondary" className="fc-test-run-hint">
        Os testes ainda não rodaram.
      </Text>
    );
  }

  return (
    <div className="fc-test-run-controls">
      <div className="fc-test-run-bar">
        {summary}
        {hideRunButton ? null : (
          <Button loading={isRunning} disabledReason={isLoadingStored ? 'Aguarde o resultado dos testes' : undefined} onClick={() => void runTests()}>
            Rodar testes
          </Button>
        )}
      </div>
      {failure ? (
        <Notice type="error" title="Não foi possível rodar os testes">
          <p className="fc-test-run-note">{failure.note}</p>
          {failure.problems.length > 0 ? (
            <ul className="fc-test-run-list">
              {failure.problems.map((problem, index) => (
                <li key={index}>{problem}</li>
              ))}
            </ul>
          ) : null}
        </Notice>
      ) : null}
      {storedError ? (
        <Notice
          type="error"
          title="Não foi possível carregar o resultado dos testes"
          actions={
            <Button size="small" onClick={retryStored}>
              Tentar de novo
            </Button>
          }
        >
          {runError(storedError).note}
        </Notice>
      ) : null}
    </div>
  );
}
