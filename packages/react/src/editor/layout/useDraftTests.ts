import { useEffect, useRef, useState } from 'react';
import { useTestRun, type TestRun } from '../../test-cases';
import { ANALYSIS_DELAY_MS, useDraftEditor } from '../draft';

/** After a save, the tests run again after this pause, like the analysis after a keystroke (E10-26, E4-23). */
export const TEST_RUN_DELAY_MS = ANALYSIS_DELAY_MS;

/**
 * The tests of the draft in the editor (E10-26): they run by themselves when the editor opens and 400 ms after each save
 * (a new `revision`; another save within the pause restarts it), and **Rodar testes** runs them now. The run is shared by the
 * cache key `['test-cases', id, 'run', revision]`, so the Testes tab and the dialog **Enviar para revisão** see it.
 *
 * `lastRun` is the last run that came back, of any revision: after a save whose run fails (a draft with problems is not run,
 * `409 draft_has_problems`), the failing tests of the previous run still count in the reason of **Enviar para revisão**.
 */
export function useDraftTests() {
  const { workflowId, revision } = useDraftEditor();
  const runner = useTestRun(workflowId, { kind: 'draft', revision });
  const { runTests } = runner;
  const [lastRun, setLastRun] = useState<TestRun | null>(null);
  if (runner.run && runner.run !== lastRun) setLastRun(runner.run);

  const ranRevision = useRef<number | null>(null);
  useEffect(() => {
    if (ranRevision.current === revision) return undefined;
    if (ranRevision.current === null) {
      ranRevision.current = revision;
      void runTests();
      return undefined;
    }
    // The revision counts as run only when the timer fires: a cleanup before it (another save) leaves it to the next one.
    const timer = setTimeout(() => {
      ranRevision.current = revision;
      void runTests();
    }, TEST_RUN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [revision, runTests]);

  return { runner, lastRun };
}
