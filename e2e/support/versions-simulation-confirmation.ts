// Epic 11 simulated API: the confirmation of a reprocessing (**Confirmar entrega**) and its cancel.
import { EXAMPLES } from './contract';
import { deliveryId, outputsOf } from './reprocessing-simulation';
import type { StoredExecution, Caller, RouteResponse } from './versions-simulation-model';
import { json, problem, iso } from './versions-simulation-http';
import { SimulationReprocessings } from './versions-simulation-reprocessing';

export class SimulationConfirmations extends SimulationReprocessings {
  /**
   * The cancel of an execution of this simulation, as in the back: a run still in its phases (`pending` to `comparing`) and a
   * reprocessing waiting for the confirmation are accepted, and nothing is delivered; a finished one is `409`.
   */
  protected cancel(stored: StoredExecution): RouteResponse {
    this.expire(stored);
    const seen = this.current(stored);
    if (stored.phases) return this.cancelRunning(stored, seen);
    const { body } = stored;
    if (body.status !== 'awaiting_confirmation') return problem(EXAMPLES.ExecutionFinished);
    const at = iso(this.now());
    body.status = 'cancelled';
    body.cancel_requested_at = at;
    body.finished_at = at;
    this.syncDerived(stored);
    return json(202, body);
  }

  /**
   * A `pending` run is `cancelled` at once. In the other phases the request is kept and the answer still shows the phase; the
   * worker stops, so the next read finds it `cancelled`. Without a final result either way.
   */
  private cancelRunning(stored: StoredExecution, seen: StoredExecution['body']): RouteResponse {
    const at = iso(this.now());
    stored.undeliver?.();
    Object.assign(stored, { phases: null, records: [], comparison: null, diff: null, csv: null });
    Object.assign(stored.body, seen, { status: 'cancelled', cancel_requested_at: at, finished_at: at, output: { available: false, expires_at: null, rows: null } });
    this.syncDerived(stored);
    return json(202, seen.status === 'pending' ? stored.body : { ...seen, cancel_requested_at: at });
  }

  /**
   * E14-12: an origin of the run that delivered the same period again after it was calculated (another execution of the same
   * workflow, version and parameters, delivering or finished after it). Nothing is delivered.
   */
  private outdatedOrigin(body: StoredExecution['body']): RouteResponse | null {
    for (const dependency of body.dependencies) {
      const used = this.executions.find((each) => each.body.id === dependency.execution.id)?.body;
      if (!used) continue;
      const newer = this.executions
        .map((each) => this.current(each))
        .filter((each) => each.id !== used.id && each.workflow_id === used.workflow_id && each.workflow_version === used.workflow_version)
        .filter((each) => (each.mode === 'batch' || each.mode === 'reprocessing') && JSON.stringify(each.parameters) === JSON.stringify(used.parameters))
        .filter((each) => each.status === 'delivering' || ((each.status === 'completed' || each.status === 'completed_with_errors') && (each.finished_at ?? '') > body.created_at))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (newer) {
        return problem({
          ...EXAMPLES.ReprocessingOutdatedOrigin,
          detail: `${used.workflow_name} entregou de novo este período depois do cálculo. Cancele e reprocesse de novo.`,
          outdated_origin: { workflow: dependency.workflow, execution: { id: newer.id } },
        });
      }
    }
    return null;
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
    const outdated = this.outdatedOrigin(body);
    if (outdated) return outdated;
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
