// Epic 11 simulated API: the life of an execution over the clock (the reprocessing that settles after the confirmation and the one that expires).
import { deliveryId } from './reprocessing-simulation';
import { type Execution, type StoredExecution, OUTPUT_DAYS } from './versions-simulation-model';
import { iso } from './versions-simulation-http';
import { csvOf } from './versions-simulation-csv';
import { SimulationVersions } from './versions-simulation-versions';

/** How long each phase of a run lasts on the clock of the simulation; a read of the execution also counts as one phase. */
export const PHASE_MS = 250;

const BATCH_PHASES = ['pending', 'loading', 'pre_validating', 'calculating'] as const;
/** A simulation still compares after calculating, before it ends. */
const SIMULATION_PHASES = [...BATCH_PHASES, 'comparing'] as const;
type Phase = (typeof SIMULATION_PHASES)[number];

/**
 * The execution in a phase, as the backend answers it (rehearsal 2 of the epic 12): each phase knows a bit more. The source file
 * is read before the pre-validation, the pre-validation comes before the calculation, and the counts only when it has ended.
 */
function inPhase(body: Execution, phase: Phase): Execution {
  const read = phase === 'pre_validating' || phase === 'calculating' || phase === 'comparing';
  const checked = phase === 'calculating' || phase === 'comparing';
  const calculated = phase === 'comparing';
  return {
    ...body,
    status: phase,
    started_at: phase === 'pending' ? null : body.created_at,
    data_read_at: read ? body.created_at : null,
    finished_at: null,
    total_records: read ? body.total_records : null,
    progress: calculated ? body.progress : { chunks_done: 0, records_done: 0 },
    totals: calculated ? body.totals : { read: 0, ok: 0, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    error_groups: calculated ? body.error_groups : [],
    source_counts: calculated ? body.source_counts : [],
    output: { available: false, expires_at: null, rows: null },
    pre_validation: checked ? body.pre_validation : null,
    files_read: read ? body.files_read : [],
    comparison: null,
    diff_summary: null,
  };
}

export class SimulationLifecycle extends SimulationVersions {
  /** The answer to the request that created the execution: a run that takes time is born `pending`. */
  protected born(stored: StoredExecution): Execution {
    return stored.phases ? inPhase(stored.body, 'pending') : stored.body;
  }

  /** The execution as it is now on the clock of the simulation, without counting as a read. */
  protected current(stored: StoredExecution): Execution {
    const { phases, body } = this.settled(stored);
    if (!phases) return body;
    const order = body.mode === 'simulation' ? SIMULATION_PHASES : BATCH_PHASES;
    const phase = order[Math.floor((this.now() - phases.since) / PHASE_MS) + phases.reads];
    if (phase) return inPhase(body, phase);
    stored.phases = null;
    return body;
  }

  /**
   * The execution as a read of the API answers it: the phase it is in now, and each read moves it on by one phase, so no test
   * has to wait for the clock. The first read right after the request still finds it `pending`.
   */
  protected read(stored: StoredExecution): Execution {
    const seen = this.current(stored);
    this.advance(stored);
    return seen;
  }

  /** Counts a read of the execution: one phase further. */
  protected advance(stored: StoredExecution): void {
    if (stored.phases) stored.phases.reads += 1;
  }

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
