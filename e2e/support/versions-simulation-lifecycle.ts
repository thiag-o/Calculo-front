// Epic 11 simulated API: the life of an execution over the clock (the reprocessing that settles after the confirmation and the one that expires).
import { deliveryId } from './reprocessing-simulation';
import { type Execution, type StoredExecution, OUTPUT_DAYS } from './versions-simulation-model';
import { iso } from './versions-simulation-http';
import { csvOf } from './versions-simulation-csv';
import { SimulationVersions } from './versions-simulation-versions';

export class SimulationLifecycle extends SimulationVersions {
  /** The execution a settled `delivering` reprocessing became: delivered, with its CSV, at the first read after the confirmation. */
  protected settled(stored: StoredExecution): StoredExecution {
    this.expire(stored);
    if (!stored.settling) return stored;
    stored.settling = false;
    stored.csv = this.scopeCsv(stored);
    const { body } = stored;
    body.status = body.totals.error > 0 ? 'completed_with_errors' : 'completed';
    body.finished_at = iso(this.now());
    body.output = { available: true, expires_at: iso(this.now() + OUTPUT_DAYS * 24 * 60 * 60 * 1000), rows: Math.max(0, stored.csv.split('\r\n').length - 2) };
    this.syncDerived(stored);
    return stored;
  }

  /**
   * A reprocessing that waited past its deadline (E11-6, the scheduler of the backend): cancelled with
   * `confirmation_expired`, nothing delivered, and the alert `reprocessing_expired`. Read on each access, so the clock of
   * the simulation (moved by the test) decides.
   */
  protected expire(stored: StoredExecution): void {
    const { body } = stored;
    if (body.status !== 'awaiting_confirmation' || !body.confirmation) return;
    if (Date.parse(body.confirmation.expires_at) > this.now()) return;
    body.status = 'cancelled';
    body.cancellation_reason = 'confirmation_expired';
    body.finished_at = body.confirmation.expires_at;
    this.syncDerived(stored);
    const workflow = this.workflows.find((each) => each.id === body.workflow_id);
    if (workflow) {
      this.executionAlert(workflow, body.id, 'reprocessing_expired', 'Reprocessamento expirado', `O reprocessamento de ${workflow.name} expirou sem confirmação. Nada foi entregue.`);
    }
  }

  /** The status of a reprocessing or failure retry as the panel of its origin lists it (`derived_executions`). */
  protected syncDerived(stored: StoredExecution): void {
    const originId = stored.body.origin_execution?.id;
    const origin = this.executions.find((each) => each.body.id === originId);
    if (!origin?.body.derived_executions) return;
    origin.body.derived_executions = origin.body.derived_executions.map((each) => (each.id === stored.body.id ? { ...each, status: stored.body.status } : each));
  }

  /**
   * The whole CSV of the scope of a confirmed reprocessing: every key delivered in it, with its revision now. The version and the
   * run are the reprocessing's in every line, the equal ones too; only the revision is per key (OutputLayout.row of the back).
   */
  protected scopeCsv(execution: StoredExecution): string {
    const rows = execution.scope
      .flatMap((record) => {
        const delivery = this.deliveries.get(deliveryId(execution.body.workflow_id, record.resultKey ?? ''));
        return record.resultKey !== null && delivery ? [{ resultKey: record.resultKey, delivery }] : [];
      })
      .concat(
        (execution.diff?.rows ?? [])
          .filter((row) => row.class === 'new')
          .flatMap((row) => {
            const delivery = this.deliveries.get(deliveryId(execution.body.workflow_id, row.result_key));
            return delivery ? [{ resultKey: row.result_key, delivery }] : [];
          }),
      );
    return csvOf(execution.definition, execution.body, rows);
  }

  protected isFinal(body: Execution): boolean {
    return body.status === 'completed' || body.status === 'completed_with_errors' || body.status === 'aborted';
  }
}
