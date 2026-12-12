// Epic 11 simulated API: the diff of a simulation or reprocessing against the deliveries (`GET …/diff` and `…/diff/records`).
import { createHash } from 'node:crypto';
import type { BatchRecord } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import { diffPage, isDiffClass } from './reprocessing-simulation';
import type { StoredExecution, RouteResponse } from './versions-simulation-model';
import { json, problem } from './versions-simulation-http';
import { SimulationReferenceFiles } from './versions-simulation-reference-files';

export class SimulationDiffs extends SimulationReferenceFiles {
  protected scopeHash(records: readonly BatchRecord[]): string {
    return createHash('sha256').update(records.map((record) => record.resultKey ?? '').join(',')).digest('hex');
  }

  protected diff(stored: StoredExecution): RouteResponse {
    const { diff, body } = stored;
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
    if (!stored.diff) return problem(EXAMPLES.DiffNotFound);
    const classes = url.searchParams.getAll('class');
    if (!classes.every(isDiffClass)) return problem(EXAMPLES.InvalidDataDiffClass);
    const page = diffPage(stored.diff, classes, url.searchParams.get('cursor'));
    return page ? json(200, page) : problem(EXAMPLES.InvalidCursor);
  }
}
