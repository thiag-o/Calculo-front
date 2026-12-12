// Epic 11 simulated API: the confirmation of a reprocessing (**Confirmar entrega**) and its cancel.
import { EXAMPLES } from './contract';
import { deliveryId, outputsOf } from './reprocessing-simulation';
import type { StoredExecution, Caller, RouteResponse } from './versions-simulation-model';
import { json, problem, iso } from './versions-simulation-http';
import { SimulationReprocessings } from './versions-simulation-reprocessing';

export class SimulationConfirmations extends SimulationReprocessings {
  /**
   * The cancel of an execution of this simulation: only a reprocessing still waiting for the confirmation can be cancelled
   * (the batches end at once here), right away and with nothing delivered.
   */
  protected cancel(stored: StoredExecution): RouteResponse {
    this.expire(stored);
    const { body } = stored;
    if (body.status !== 'awaiting_confirmation') return problem(EXAMPLES.ExecutionFinished);
    const at = iso(this.now());
    body.status = 'cancelled';
    body.cancel_requested_at = at;
    body.finished_at = at;
    this.syncDerived(stored);
    return json(202, body);
  }

  /** **Confirmar entrega** (E11-5): delivers the keys that changed and the new ones, with the next revision; the rest stays. */
  protected confirm(stored: StoredExecution, caller: Caller): RouteResponse {
    this.expire(stored);
    const { body, diff } = stored;
    const expires = body.confirmation ? Date.parse(body.confirmation.expires_at) : 0;
    if (body.mode !== 'reprocessing' || body.status !== 'awaiting_confirmation' || !diff || expires <= this.now()) return problem(EXAMPLES.NotAwaitingConfirmation);
    for (const [resultKey, revision] of diff.seen) {
      if (this.deliveries.get(deliveryId(body.workflow_id, resultKey))?.revision !== revision) return problem(EXAMPLES.ReprocessingOutdated);
    }
    for (const row of diff.rows) {
      if (row.class === 'new' && this.deliveries.has(deliveryId(body.workflow_id, row.result_key))) return problem(EXAMPLES.ReprocessingOutdated);
    }
    for (const row of diff.rows) {
      if (row.class !== 'changed' && row.class !== 'new') continue;
      const record = stored.records.find((each) => each.resultKey === row.result_key);
      if (!record) continue;
      const id = deliveryId(body.workflow_id, row.result_key);
      this.deliveries.set(id, {
        revision: (this.deliveries.get(id)?.revision ?? 0) + 1,
        status: record.status,
        outputs: outputsOf(record),
        recordKey: record.recordKey,
        executionId: body.id,
        workflowVersion: body.workflow_version,
        warnings: [...new Set(record.trace?.warnings.map((warning) => warning.code) ?? [])].join('|'),
      });
    }
    body.status = 'delivering';
    body.confirmation = { ...body.confirmation!, confirmed_by: caller.user, confirmed_at: iso(this.now()) };
    this.executionEvent(stored, 'execution_reprocessing_confirmed', caller, { origin_execution_id: body.origin_execution?.id ?? null, workflow_version: body.workflow_version, counts: diff.counts });
    stored.settling = true;
    this.syncDerived(stored);
    return json(200, body);
  }
}
