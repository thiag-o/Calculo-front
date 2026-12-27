// The executions of the epic 13 simulation (dependencies-simulation.ts): the runs of B (the closing) and of A (the origin) and
// what keeps them: whether A has a kept result and was delivered, so the plan of a batch says reuse, run and deliver, or run
// without delivering (E13-10 to E13-14). The answers are the contract's examples with the ids, the status and the dependencies
// of each run. A run of B waits for the run of A it started; `finishOrigin` and `abortOrigin` move both.
import { EXAMPLES, type Schemas } from './contract';
import { simulationNow } from './simulation-clock';

export const CLOSING_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e32';
export const CLOSING_NAME = 'Campanha de referência — fechamento por nota';
export const ORIGIN_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';
export const ORIGIN_NAME = 'Campanha de referência — origem';

/** The first runs of B (the closing) and of A (the origin, started by B), and the failure retry of B. */
export const CLOSING_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01';
export const ORIGIN_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d02';
export const RETRY_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d08';

/** The period the flows run: February 2026. */
export const PERIOD = { start: '2026-02-01', end: '2026-02-28' };

/** `expected_dependency.csv` of the reference campaign: the CSV of the closing with its two blocked notes (5 and 14). */
export const CLOSING_CSV = `nota_id,pontos_nota,itens_pontuados,status
1,94.28,3,ok
2,5.50,3,ok
3,139.52,2,ok
4,76.89,3,ok
5,,,blocked
6,166.72,2,ok
7,38.70,3,ok
8,163.76,3,ok
9,129.00,3,ok
10,113.73,3,ok
11,108.16,3,ok
12,30.88,3,ok
13,49.96,3,ok
14,,,blocked
15,44.47,3,ok
16,21.71,2,ok
17,290.72,3,ok
18,0.00,0,ok
19,0.00,0,ok
20,156.78,2,ok
`;

/** What the retry of the failures calculates for the two blocked notes, once their items are dismissed in the origin. */
const UNBLOCKED: Readonly<Record<string, readonly [string, string]>> = { '5': ['123.89', '2'], '14': ['159.73', '2'] };

/** The notes the v2 of the origin changes (rule 4 of Multiplicador at 1.25) and their new points. */
const V2_POINTS: Readonly<Record<string, string>> = { '7': '43.98', '8': '169.46', '9': '129.41', '10': '123.01', '11': '109.47' };

export interface Note {
  note: string;
  points: string;
  items: string;
  status: 'ok' | 'blocked';
}

/** The 20 notes of a batch of the closing, with the origin in its version `version`. */
export function closingNotes(version: number): Note[] {
  return CLOSING_CSV.trimEnd()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [note = '', points = '', items = '', status = ''] = line.split(',');
      return { note, items, points: version === 2 ? (V2_POINTS[note] ?? points) : points, status: status === 'ok' ? 'ok' : 'blocked' };
    });
}

/** The two notes the retry of the failures calculates. */
export function retriedNotes(): Note[] {
  return Object.entries(UNBLOCKED).map(([note, [points, items]]) => ({ note, points, items, status: 'ok' as const }));
}

/** The key of the result of a note, 64 hexadecimal digits. */
export const resultKey = (note: string): string => `${'c'.repeat(62)}${note.padStart(2, '0')}`;

/** The CSV a batch of the closing delivers, in the shape of the back (E6-10): only the calculated notes. */
export function deliveredCsv(runId: string, notes: readonly Note[]): string {
  const rows = notes
    .filter((each) => each.status === 'ok')
    .map((each) => [resultKey(each.note), '1', runId, '1', 'ok', each.note, each.points, each.items, ''].join(','));
  return [['result_key', 'revision', 'run_id', 'workflow_version', 'status', 'nota_id', 'pontos_nota', 'itens_pontuados', '_warnings'].join(','), ...rows, ''].join('\r\n');
}

export interface Run {
  id: string;
  workflow: 'closing' | 'origin';
  mode: 'batch' | 'simulation' | 'dependency';
  version: number;
  state: 'waiting' | 'done' | 'aborted' | 'cancelled';
  createdAt: string;
  /** The run of A that serves a run of B, and how. */
  child?: { id: string; how: 'triggered' | 'reused' };
}

const at = (minutes: number) => new Date(Date.UTC(2026, 2, 2, 13, 50 + minutes)).toISOString().replace('.000Z', 'Z');

/** A week from now: the CSV can still be downloaded. */
const expiry = () => new Date(simulationNow() + 7 * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

function uuid(tail: string): string {
  return `6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b${tail}`;
}

export class DependencyRuns {
  readonly runs = new Map<string, Run>();
  /** The versions of A with a kept result, and whether the period was delivered by A. */
  private kept = new Set<number>();
  private delivered = false;
  /** Whether B delivered the period (the next batch of B asks to confirm, E7-22). */
  private closingDelivered = false;
  private count = 0;

  constructor() {
    this.add({ id: ORIGIN_RUN_ID, workflow: 'origin', mode: 'batch', version: 1, state: 'waiting', createdAt: at(0) });
    this.add({ id: CLOSING_RUN_ID, workflow: 'closing', mode: 'batch', version: 1, state: 'waiting', createdAt: at(0), child: { id: ORIGIN_RUN_ID, how: 'triggered' } });
  }

  private add(run: Run): Run {
    this.runs.set(run.id, run);
    return run;
  }

  private nextId(): string {
    this.count += 1;
    return uuid(`9${String(this.count).padStart(3, '0')}`);
  }

  hasResult(version: number): boolean {
    return this.kept.has(version);
  }

  /** What the trigger does with the origin: E13-10 to E13-14. */
  planFor(mode: 'batch' | 'simulation', version: number): 'reuse' | 'run_and_deliver' | 'run_only' {
    if (this.kept.has(version)) return 'reuse';
    return mode === 'simulation' || this.delivered ? 'run_only' : 'run_and_deliver';
  }

  /** The kept result a simulation of A leaves (the origin of the missing result of "Calcular"). */
  keep(version: number): void {
    this.kept.add(version);
  }

  /** `409 scope_already_delivered` of the batch of B. */
  alreadyDelivered(): boolean {
    return this.closingDelivered;
  }

  /** A batch or a simulation of B over the version `version` of A. The first batch of B is the seeded one. */
  trigger(mode: 'batch' | 'simulation', version: number): Run {
    const plan = this.planFor(mode, version);
    const first = this.runs.get(CLOSING_RUN_ID)!;
    if (mode === 'batch' && this.count === 0 && !this.closingDelivered && first.state === 'waiting') return first;
    const childMode = plan === 'run_and_deliver' ? 'batch' : 'dependency';
    const reused = plan === 'reuse' ? [...this.runs.values()].find((run) => run.workflow === 'origin' && run.version === version && run.state === 'done') : undefined;
    const child = reused ?? this.add({ id: this.nextId(), workflow: 'origin', mode: childMode, version, state: 'waiting', createdAt: at(this.count) });
    return this.add({
      id: this.nextId(),
      workflow: 'closing',
      mode,
      version: 1,
      state: reused ? 'done' : 'waiting',
      createdAt: at(this.count),
      child: { id: child.id, how: reused ? 'reused' : 'triggered' },
    });
  }

  /** A simulation of A started by the person (the **Simular** of a missing result): finished at once, with a kept result. */
  simulateOrigin(version: number): Run {
    this.keep(version);
    return this.add({ id: this.nextId(), workflow: 'origin', mode: 'simulation', version, state: 'done', createdAt: at(this.count) });
  }

  /** The runs of A end, with the two items that had no match, and the runs of B waiting for them go on. */
  finishOrigin(): void {
    for (const run of this.runs.values()) {
      if (run.workflow !== 'origin' || run.state !== 'waiting') continue;
      run.state = 'done';
      this.keep(run.version);
      if (run.mode === 'batch') this.delivered = true;
    }
    for (const run of this.runs.values()) {
      if (run.workflow !== 'closing' || run.state !== 'waiting') continue;
      run.state = 'done';
      if (run.mode === 'batch') this.closingDelivered = true;
    }
  }

  /** The waiting runs of A abort, and the runs of B waiting for them abort without delivering. */
  abortOrigin(): void {
    for (const run of this.runs.values()) if (run.state === 'waiting') run.state = 'aborted';
  }

  /** "Cancelar execução" of B while it waits: cancels the run of A it started. */
  cancel(id: string): Run | undefined {
    const run = this.runs.get(id);
    if (!run || run.state !== 'waiting') return undefined;
    run.state = 'cancelled';
    const child = run.child && run.child.how === 'triggered' ? this.runs.get(run.child.id) : undefined;
    if (child?.state === 'waiting') child.state = 'cancelled';
    return run;
  }

  // --- The answers ---

  private status(run: Run): Schemas['ExecutionStatus'] {
    if (run.state === 'waiting') return run.workflow === 'closing' ? 'awaiting_dependencies' : 'calculating';
    if (run.state === 'aborted') return 'aborted';
    if (run.state === 'cancelled') return 'cancelled';
    return 'completed_with_errors';
  }

  /** The dependency of a run of B, as the execution and the tree show it. */
  private childOf(run: Run): Run | undefined {
    return run.child ? this.runs.get(run.child.id) : undefined;
  }

  closingExecution(run: Run): Schemas['Execution'] {
    const child = this.childOf(run)!;
    const base = (
      run.state === 'waiting' ? EXAMPLES.ExecutionAwaitingDependencies : run.state === 'aborted' ? EXAMPLES.ExecutionDependencyFailed : EXAMPLES.ExecutionDependencyCompletedWithErrors
    ) as Schemas['Execution'];
    const execution: Schemas['Execution'] = {
      ...base,
      id: run.id,
      mode: run.mode,
      status: this.status(run),
      created_at: run.createdAt,
      workflow_version: run.version,
      derived_executions: [],
      dependencies: [
        {
          alias: 'campanha',
          workflow: { id: ORIGIN_ID, name: ORIGIN_NAME },
          version: child.version,
          execution: { id: child.id, mode: child.mode, status: this.status(child) },
          how: run.child!.how,
          unmatched_failed_records: 0,
        },
      ],
    };
    if (execution.output.available) execution.output = { ...execution.output, expires_at: expiry() };
    // A simulation delivers nothing (E13-14).
    if (run.mode === 'simulation') execution.output = { available: false, expires_at: null, rows: null };
    if (run.state === 'cancelled') {
      execution.status = 'cancelled';
      execution.cancel_requested_at = at(1);
      execution.finished_at = at(1);
      execution.abort_reason = null;
    }
    return execution;
  }

  originExecution(run: Run, dismissed: number): Schemas['Execution'] {
    const done = EXAMPLES.ExecutionDependencyCompletedWithErrors as Schemas['Execution'];
    const left = 2 - dismissed;
    const finished = run.state === 'done';
    return {
      ...done,
      id: run.id,
      workflow_id: ORIGIN_ID,
      workflow_name: ORIGIN_NAME,
      workflow_version: run.version,
      mode: run.mode,
      status: this.status(run),
      abort_reason: run.state === 'aborted' ? { code: 'error_limit_exceeded', message: 'Os registros com erro passaram do limite. Nada foi entregue.' } : null,
      created_at: run.createdAt,
      finished_at: finished ? '2026-03-02T14:02:00Z' : null,
      total_records: 60,
      progress: { chunks_done: 1, records_done: finished ? 60 : 30 },
      totals: this.originTotals(dismissed),
      error_groups: left > 0 ? [{ node_id: 'produto', node_name: 'Produto', code: 'no_match', count: left, paths: [] }] : [],
      output: {
        available: finished && run.mode === 'batch',
        expires_at: finished && run.mode === 'batch' ? expiry() : null,
        rows: finished && run.mode === 'batch' ? 58 : null,
      },
      dependencies: [],
      derived_executions: [],
    };
  }

  originTotals(dismissed: number): Schemas['ExecutionTotals'] {
    return { read: 60, ok: 58, ok_with_warnings: 0, error: 2 - dismissed, ignored: 0, filtered: 0, dismissed, blocked: 0 };
  }

  tree(run: Run): Schemas['ExecutionTree'] {
    const closing = run.workflow === 'closing' ? run : [...this.runs.values()].reverse().find((each) => each.child?.id === run.id)!;
    const child = this.childOf(closing)!;
    return {
      root_id: closing.id,
      requested_id: run.id,
      nodes: [
        {
          execution: closing.id,
          workflow: { id: CLOSING_ID, name: CLOSING_NAME },
          version: closing.version,
          mode: closing.mode,
          status: this.status(closing),
          how: null,
          depends_on: [child.id],
        },
        {
          execution: child.id,
          workflow: { id: ORIGIN_ID, name: ORIGIN_NAME },
          version: child.version,
          mode: child.mode,
          status: this.status(child),
          how: closing.child!.how,
          depends_on: [],
        },
      ],
    };
  }
}
