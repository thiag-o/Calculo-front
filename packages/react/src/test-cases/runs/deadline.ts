/** How long a run of the draft may go without an answer: after this the run ends in an error (the draft run only). */
export const TEST_RUN_DEADLINE_MS = 60_000;

/** The run of the draft did not answer in time. It is an error of the run, not a cancellation: the screen says so. */
export class RunDeadlineError extends Error {
  constructor() {
    super('The test run did not answer within the deadline.');
    this.name = 'RunDeadlineError';
  }
}

/**
 * Runs `request` with a signal that aborts after `TEST_RUN_DEADLINE_MS`, or when `signal` (the cancellation of the query)
 * aborts. When the deadline is what aborted it, the rejection is a `RunDeadlineError`; a cancellation keeps its own
 * rejection, and either one clears the timer.
 */
export async function withRunDeadline<T>(signal: AbortSignal | undefined, request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let expired = false;
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    expired = true;
    controller.abort();
  }, TEST_RUN_DEADLINE_MS);
  try {
    return await request(controller.signal);
  } catch (error) {
    if (expired && signal?.aborted !== true) throw new RunDeadlineError();
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
