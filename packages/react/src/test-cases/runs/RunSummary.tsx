import { Status } from '../../design-system';
import { summaryText, summaryTone } from './format';
import type { TestRun } from './queries';
import { useNow } from './useNow';
import './runs.css';

export interface RunSummaryProps {
  run: Pick<TestRun, 'summary' | 'ran_at'>;
  /** The clock, for tests; by default the current time, read again every 30 s. */
  now?: Date;
}

/**
 * The summary of a run (estilos.md §16): "4 passando · 1 falhando · rodados há 1 min", with the dot green when every test
 * passed and red when one did not (the word always comes with the dot). A `status` region: the screen reader hears the new
 * result when the tests run again.
 */
export function RunSummary({ run, now }: RunSummaryProps) {
  const current = useNow();
  return (
    <div role="status" className="fc-test-run-summary">
      <Status tone={summaryTone(run.summary)}>{summaryText(run.summary, run.ran_at, now ?? current)}</Status>
    </div>
  );
}
