import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { testRunKey, useTestRun, type TestRun } from '../../test-cases';
import { workflowDraftKey } from '../../workflows';
import { ANALYSIS_DELAY_MS, useDraftEditor, type CompleteDraft } from '../draft';

/** After a save, the tests run again after this pause, like the analysis after a keystroke (E10-26, E4-23). */
export const TEST_RUN_DELAY_MS = ANALYSIS_DELAY_MS;

/** The run in the air: the revision it runs and the promise of its end. */
interface ActiveRun {
  revision: number;
  done: Promise<void>;
}

/**
 * The tests of the draft in the editor (E10-26): they run by themselves when the editor opens and 400 ms after each save
 * (a new `revision`; another save within the pause restarts it), and **Rodar testes** runs them now. The run is shared by the
 * cache key `['test-cases', id, 'run', revision]`, so the Testes tab and the dialog **Enviar para revisão** see it.
 *
 * A new run cancels the one in the air (its request is aborted by the `signal`) and starts at once: only the result of the
 * newest revision shows, and a run that never answers holds nothing. A cancelled run is not an error: no message, no
 * `lastRun`. **Rodar testes** on the revision that is already running joins that run. Leaving the editor cancels the run in
 * the air and the one in the pause, and nothing else is sent.
 *
 * **Rodar testes** pressed in the pause after a save runs at once and cancels the pause, so the revision is sent once. A run
 * of the draft that does not answer within 60 s ends as an error of the run (the message is the screen's, `lastRun` does
 * not change) and frees **Rodar testes**; the deadline belongs to the run (`test-cases/runs`), so a cancelled run leaves no
 * message.
 *
 * A draft with problems is not run (the API answers `409 draft_has_problems`), so it is not even asked (D329): the
 * revision saved with a problem is left without a run, and the save that takes the problem away sends it. The problems looked
 * at are the ones of the revision asked for (the saved draft in the cache), not the newest ones, which may be of a change not
 * saved yet. **Rodar testes** still asks, and the screen shows what the API answers.
 *
 * `lastRun` is the last run that came back, of any revision: after a save that is not run (a draft with problems) or whose
 * run fails, the failing tests of the previous run still count in the reason of **Enviar para revisão**.
 */
export function useDraftTests() {
  const { workflowId, revision, problems } = useDraftEditor();
  const queryClient = useQueryClient();
  const runner = useTestRun(workflowId, { kind: 'draft', revision });
  const { runTests } = runner;
  const [lastRun, setLastRun] = useState<TestRun | null>(null);
  if (runner.run && runner.run !== lastRun) setLastRun(runner.run);

  // The `runTests` of the newest render: a run that starts after the pause uses the revision of the save that came before it.
  const latest = useRef(runTests);
  useEffect(() => {
    latest.current = runTests;
  }, [runTests]);

  const active = useRef<ActiveRun | null>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useCallback(
    (run: ActiveRun) => {
      void queryClient.cancelQueries({ queryKey: testRunKey(workflowId, { kind: 'draft', revision: run.revision }), exact: true });
    },
    [queryClient, workflowId],
  );
  const schedule = useCallback(
    (target: number): Promise<void> => {
      const current = active.current;
      if (current?.revision === target) return current.done;
      if (current) cancel(current);
      const run: ActiveRun = { revision: target, done: Promise.resolve() };
      active.current = run;
      setBusy(true);
      // `runTests` swallows the error of the query (it is in the query state) and the cancellation with it.
      run.done = latest.current().finally(() => {
        if (active.current !== run) return;
        active.current = null;
        setBusy(false);
      });
      return run.done;
    },
    [cancel],
  );

  const newestProblems = useRef(problems);
  useEffect(() => {
    newestProblems.current = problems;
  }, [problems]);
  // The draft read or saved at the revision `target` is in the cache; without it there, the newest problems are what is known.
  const isBlocked = useCallback(
    (target: number) => {
      const saved = queryClient.getQueryData<CompleteDraft>(workflowDraftKey(workflowId));
      return (saved?.revision === target ? saved.problems : newestProblems.current).length > 0;
    },
    [queryClient, workflowId],
  );

  // The run nobody asked for: with a problem that blocks the tests, nothing is sent and the run of the older revision ends.
  const runByItself = useCallback(
    (target: number) => {
      if (!isBlocked(target)) {
        void schedule(target);
        return;
      }
      if (active.current) cancel(active.current);
      active.current = null;
      setBusy(false);
    },
    [cancel, isBlocked, schedule],
  );

  const ranRevision = useRef<number | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (ranRevision.current === revision) return undefined;
    if (ranRevision.current === null) {
      ranRevision.current = revision;
      runByItself(revision);
      return undefined;
    }
    // The revision counts as run only when the timer fires: a cleanup before it (another save) leaves it to the next one.
    const timer = setTimeout(() => {
      pause.current = null;
      ranRevision.current = revision;
      runByItself(revision);
    }, TEST_RUN_DELAY_MS);
    pause.current = timer;
    return () => {
      clearTimeout(timer);
      pause.current = null;
    };
  }, [revision, runByItself]);

  // **Rodar testes**: runs now, and the pause that was waiting for this revision has nothing left to do.
  const runNow = useCallback(() => {
    if (pause.current !== null) clearTimeout(pause.current);
    pause.current = null;
    ranRevision.current = revision;
    return schedule(revision);
  }, [revision, schedule]);

  // Leaving the editor (and the clean-up of StrictMode, which mounts again and must run the tests once more).
  useEffect(
    () => () => {
      ranRevision.current = null;
      if (active.current) cancel(active.current);
      active.current = null;
    },
    [cancel],
  );

  return { runner: { ...runner, isRunning: runner.isRunning || busy, runTests: runNow }, lastRun };
}
