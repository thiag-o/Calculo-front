// Epic 11 simulated API: the diff of a simulation or reprocessing against the deliveries (`GET …/diff` and `…/diff/records`).
import { createHash } from 'node:crypto';
import type { BatchRecord } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import { diffPage, executionDiffOf, isDiffClass, type StoredDiff } from './reprocessing-simulation';
import type { Deliveries } from './reprocessing-simulation';
import type { StoredExecution, RouteResponse } from './versions-simulation-model';
import { json, problem } from './versions-simulation-http';
import { SimulationReferenceFiles } from './versions-simulation-reference-files';

export class SimulationDiffs extends SimulationReferenceFiles {
  /**
   * The diff of a run against the deliveries, as the backend makes it (rehearsal 2 of the epic 12): the records the batch ignored or
   * filtered are not part of the result, so only the ones that failed count as `failed`; and a record that failed has, on the `new`
   * side, only its `status` and its `error` (no `outputs` and no `warnings`).
   */
  protected diffAgainstDeliveries(workflowId: string, records: readonly BatchRecord[], scope: readonly BatchRecord[], deliveries: Deliveries): StoredDiff {
    const result = records.filter((record) => record.status !== 'ignored' && record.status !== 'filtered');
    const diff = executionDiffOf(workflowId, result, scope, deliveries, this.scopeHash(scope));
    return {
      ...diff,
      rows: diff.rows.map((row) => {
        if (row.class !== 'failed' || !row.new) return row;
        const failed = Object.fromEntries(Object.entries(row.new).filter(([name]) => name !== 'outputs' && name !== 'warnings'));
        return { ...row, new: failed as unknown as typeof row.new };
      }),
    };
  }

  protected scopeHash(records: readonly BatchRecord[]): string {
    return createHash('sha256').update(records.map((record) => record.resultKey ?? '').join(',')).digest('hex');
  }

  protected diff(stored: StoredExecution): RouteResponse {
    this.current(stored);
    const { diff, body } = stored;
    if (diff && stored.phases) return problem(EXAMPLES.DiffNotReady);
    if (!diff) return problem(EXAMPLES.DiffNotFound);
    return json(200, {
      execution_id: body.id,
      mode: body.mode,
      status: body.status,
      against: { scope_hash: diff.scopeHash, delivered_keys: diff.deliveredKeys },
      counts: diff.counts,
      old_values: 'available',
      state_notice: null,
    } satisfies Schemas['ExecutionDiff']);
  }

  protected diffRecords(stored: StoredExecution, url: URL): RouteResponse {
    this.current(stored);
    if (stored.diff && stored.phases) return problem(EXAMPLES.DiffNotReady);
    if (!stored.diff) return problem(EXAMPLES.DiffNotFound);
    const classes = url.searchParams.getAll('class');
    if (!classes.every(isDiffClass)) return problem(EXAMPLES.InvalidDataDiffClass);
    const page = diffPage(stored.diff, classes, url.searchParams.get('cursor'));
    return page ? json(200, page) : problem(EXAMPLES.InvalidCursor);
  }
}
