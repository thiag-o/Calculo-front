import { useId } from 'react';
import { Text } from '../design-system';
import { MissingVersionNotice, WorkflowTestCases, useDraftMissingVersion } from './cases';
import { ReferenceFiles } from './reference-files';
import { TestRunControls, useTestRun, type RenderTestTrace } from './runs';
import './test-cases.css';

export interface TestCasesProps {
  /** The workflow whose tests are shown. */
  workflowId: string;
  /**
   * Opens the panel of an execution (`/executions/:id` in the module): the simulation just started by "Simular" and the
   * last comparison of a reference file.
   */
  onOpenExecution: (id: string) => void;
  /**
   * Draws the trace of a test in the drawer of **Ver trace** (E10-28). The `module/` gives it, with the `UnitRunResult` of the
   * editor; without it the results have no **Ver trace**.
   */
  renderTrace?: RenderTestTrace;
  /** Opens the editor of a function (**Abrir componente**, D324); without it the notice has no action. */
  onOpenComponent?: (workflowId: string) => void;
}

/**
 * Testes of a workflow (design §15, E7-25, E10-27 and E10-28): **Rodar testes** and the summary of the last run on top, the
 * **Testes do workflow** section (the inline tests, with their origin, history, import and the result of each one) and the
 * **Arquivo de referência**. Needs `ApiProvider`, `QueryClientProvider` and `FluxoRoot` (portal of the dialogs, of the menus and
 * of the drawer).
 */
export function TestCases({ workflowId, onOpenExecution, renderTrace, onOpenComponent }: TestCasesProps) {
  const titleId = useId();
  return (
    <div className="fc-test-cases" role="region" aria-labelledby={titleId}>
      {/* Another workflow starts from scratch: no run, no open dialog, open row or message of the previous one. */}
      <TestRunSection
        key={`run-${workflowId}`}
        workflowId={workflowId}
        titleId={titleId}
        renderTrace={renderTrace}
        onOpenComponent={onOpenComponent}
      />
      <ReferenceFiles key={workflowId} workflowId={workflowId} onOpenExecution={onOpenExecution} />
    </div>
  );
}

/**
 * The top of the screen (title, **Rodar testes** and the summary of the last run) and the tests with their results. The run
 * is on the saved draft, at the revision it has when **Rodar testes** is pressed. The draft is also read when the screen
 * opens, for the notice of a component without a version (D324).
 */
function TestRunSection({ workflowId, titleId, renderTrace, onOpenComponent }: Omit<TestCasesProps, 'onOpenExecution'> & { titleId: string }) {
  const runner = useTestRun(workflowId, { kind: 'saved-draft' });
  const missing = useDraftMissingVersion(workflowId).data ?? null;
  return (
    <>
      <header className="fc-test-cases-top">
        <Text as="h1" variant="heading-24" id={titleId}>
          Testes
        </Text>
        <Text as="p" variant="label-14" emphasis="secondary">
          Confira o workflow com resultados que você já conhece, antes de executar o lote
        </Text>
        <div className="fc-test-run-top">
          <TestRunControls runner={runner} />
        </div>
      </header>
      {missing ? <MissingVersionNotice missing={missing} onOpenComponent={onOpenComponent} /> : null}
      <WorkflowTestCases workflowId={workflowId} run={runner.run} renderTrace={renderTrace} onOpenComponent={onOpenComponent} />
    </>
  );
}
