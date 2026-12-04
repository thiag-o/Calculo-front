import { TestRunPanel, type RenderTestTrace } from '../../test-cases';
import { useDraftEditor } from '../draft';

/** The value of the Testes tab of the bottom panel. */
export const TESTS_TAB = 'tests';

export interface TestsTabProps {
  /** Opens the Testes screen of the workflow (`/workflows/:id/tests`): the link "Abrir em Testes". Without it, no link. */
  onOpenTests?: () => void;
  /** Draws the trace of a test (**Ver trace**); without it there is no **Ver trace**. */
  renderTrace?: RenderTestTrace;
}

/**
 * The Testes tab of the editor (E10-26; estilos.md §16): the compact panel of the tests (F172) on the saved revision, with the
 * summary ("4 passando · 1 falhando · rodados há 1 min") and each test with its result, without a second **Rodar testes**
 * (the one of the bar runs them, and this tab follows the same run).
 */
export function TestsTab({ onOpenTests, renderTrace }: TestsTabProps) {
  const { workflowId, revision } = useDraftEditor();
  return (
    <div className="fc-editor-tests">
      {onOpenTests ? (
        <p className="fc-editor-tests-link">
          <button type="button" className="fc-editor-link" onClick={onOpenTests}>
            Abrir em Testes
          </button>
        </p>
      ) : null}
      <TestRunPanel workflowId={workflowId} target={{ kind: 'draft', revision }} renderTrace={renderTrace} hideRunButton />
    </div>
  );
}
