// The cleanup at the end of an epic 12 test in real mode: what the test created and has no version or use is deleted, and what stays
// (a copy or a function with a version, a batch that ran, a function a workflow still uses) is accepted.
import type { Page } from '@playwright/test';
import { deleteCreatedWorkflows, trackCreatedWorkflow } from '../../epic-5/support/created-workflows';

/** The code of a function a workflow still uses: `DELETE /v1/workflows/{id}` answers `409 function_in_use`. */
export const FUNCTION_IN_USE = '409 function_in_use';

/** What a removal at the end may meet and leave: a copy or a function with a version, or that ran, or a function in use. */
export const KEPT = ['409 workflow_has_versions', '409 workflow_has_executions', '409 workflow_in_use', '409 workflow_has_usages', FUNCTION_IN_USE];

/** The workflow operations the cleanup needs, replaceable in the test of the order. */
export interface Removal {
  deleteAll: (page: Page) => Promise<string[]>;
  track: (page: Page, apiOrigin: string, id: string) => void;
}

const REAL_REMOVAL: Removal = { deleteAll: deleteCreatedWorkflows, track: trackCreatedWorkflow };

/**
 * Deletes what the test created. A function the test made may be deleted before the workflow that uses it (`409 function_in_use`):
 * after the first pass, the functions still in use are tried again, now that the ones that used them are gone. Returns what failed
 * and was not a `KEPT` case.
 */
export async function deleteCreatedInOrder(page: Page, apiOrigin: string, removal: Removal = REAL_REMOVAL): Promise<string[]> {
  const first = await removal.deleteAll(page);
  const inUse = first.filter((failure) => failure.includes(FUNCTION_IN_USE)).map((failure) => failure.split(':')[0] ?? '');
  for (const id of inUse) removal.track(page, apiOrigin, id);
  const second = inUse.length > 0 ? await removal.deleteAll(page) : [];
  return [...first.filter((failure) => !failure.includes(FUNCTION_IN_USE)), ...second].filter((failure) => !KEPT.some((kept) => failure.includes(kept)));
}
