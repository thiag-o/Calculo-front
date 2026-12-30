// Epic 14 simulated API: the propagation of a reprocessing to the dependents. `seedPropagation()` adds A (the origin), B (the
// closing by note), the "fechamento da rede" (still on the v1 of A) and C (the summary, which uses A and B), each with a batch of
// February. The origins of each execution are its `dependencies`: the list of dependents, its P3 order, the request and the
// confirmation are decided by them and by the clock of the simulation. The answers are the contract's examples with the ids and
// the states of each run. Also here: the "Calcular" of these workflows with `inputs` cut at 100 and the cascade that the
// contract refuses (`cascade_list_unavailable`). Without the seed, the list of dependents of any execution is empty.
import { randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { EXAMPLES, type Schemas } from './contract';
import { closingNotes } from './dependencies-simulation-runs';
import { emptyDependents } from './propagation-stub';
import { CONFIRMATION_DAYS, type StoredDiff } from './reprocessing-simulation';
import { SimulationComponents } from './versions-simulation-components';
import { json, problem, readJson, iso } from './versions-simulation-http';
import type { Caller, Definition, Execution, RouteResponse, StoredExecution, StoredVersion, StoredWorkflow } from './versions-simulation-model';

type Dependent = Schemas['ExecutionDependent'];
type Dependency = Schemas['ExecutionDependency'];
type Totals = Schemas['ExecutionTotals'];

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long the result of an execution is kept for its dependents (E13-22). */
const RESULT_DAYS = 7;
const PERIOD = { periodo: { start: '2026-02-01', end: '2026-02-28' } };

export const PROPAGATION = {
  origin: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: 'Campanha de referência — origem', run: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e01' },
  closing: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e32', name: 'Campanha de referência — fechamento por nota', run: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e02' },
  network: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e34', name: 'Campanha de referência — fechamento da rede', run: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e03' },
  summary: { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e35', name: 'Campanha de referência — resumo da rede', run: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8e04' },
} as const;

/** The alias each workflow gives an origin. */
const ALIASES: Readonly<Record<string, string>> = { [PROPAGATION.origin.id]: 'campanha', [PROPAGATION.closing.id]: 'fechamento' };
/** The dependents of each workflow, in the order of the list: by name (P2). */
const DEPENDENTS: Readonly<Record<string, readonly string[]>> = {
  [PROPAGATION.origin.id]: [PROPAGATION.network.id, PROPAGATION.closing.id, PROPAGATION.summary.id],
  [PROPAGATION.closing.id]: [PROPAGATION.summary.id],
};
/** The version of each origin that the published version of a dependent pins. */
const PINS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  [PROPAGATION.network.id]: { [PROPAGATION.origin.id]: 1 },
  [PROPAGATION.closing.id]: { [PROPAGATION.origin.id]: 2 },
  [PROPAGATION.summary.id]: { [PROPAGATION.origin.id]: 2, [PROPAGATION.closing.id]: 2 },
};

const isPropagation = (workflowId: string): boolean => Object.values(PROPAGATION).some((each) => each.id === workflowId);
const isDone = (body: Execution): boolean => body.status === 'completed' || body.status === 'completed_with_errors';
const isPending = (body: Execution): boolean => body.mode === 'reprocessing' && (body.status === 'awaiting_confirmation' || body.status === 'delivering');

export class SimulationPropagation extends SimulationComponents {
  /** The frozen definitions of the seeded workflows: their "Calcular" answers with a list cut at 100. */
  private readonly propagationDefinitions = new Set<Definition>();

  seedPropagation(): void {
    const at = iso(this.now() - 60 * 60 * 1000);
    // A has its v2 published and nothing run with it yet; B and C already use it, and the network stays on the v1.
    this.seedWorkflow(PROPAGATION.origin, 2);
    this.seedWorkflow(PROPAGATION.network, 1);
    this.seedWorkflow(PROPAGATION.closing, 2);
    this.seedWorkflow(PROPAGATION.summary, 2);
    const origin = this.seedBatch(PROPAGATION.origin, 1, [], at, originTotals());
    const closing = this.seedBatch(PROPAGATION.closing, 1, [dependencyOn(origin, 'reused')], at, closingTotals());
    this.seedBatch(PROPAGATION.network, 1, [dependencyOn(origin, 'reused')], at, closingTotals());
    this.seedBatch(PROPAGATION.summary, 1, [dependencyOn(origin, 'reused'), dependencyOn(closing, 'reused')], at, closingTotals());
  }

  private seedWorkflow({ id, name }: { id: string; name: string }, published: number): void {
    const model = this.seeded();
    const [version] = model.versions;
    const versions: StoredVersion[] = Array.from({ length: published }, (_, index) => {
      const definition = structuredClone(version!.definition);
      this.propagationDefinitions.add(definition);
      const number = index + 1;
      return {
        ...structuredClone(version!),
        definition,
        body: { ...structuredClone(version!.body), workflow_id: id, workflow: { id, name }, number, status: number === published ? 'published' : 'superseded' },
      };
    });
    const workflow: StoredWorkflow = { ...structuredClone(model), id, name, versions, tests: [], changes: [], origins: new Map(), files: [] };
    this.propagationDefinitions.add(workflow.draft.definition);
    this.workflows.push(workflow);
  }

  private seedBatch(workflow: { id: string; name: string; run: string }, version: number, dependencies: Dependency[], at: string, totals: Totals): Execution {
    const body = executionBody(workflow, { id: workflow.run, version, dependencies, at, totals, user: this.seeded().createdBy });
    body.output = { available: true, expires_at: iso(Date.parse(at) + RESULT_DAYS * DAY_MS), rows: totals.ok };
    this.executions.push(storedExecution(body, this.definitionOf(workflow.id, version)));
    return body;
  }

  private definitionOf(workflowId: string, version: number): Definition {
    return this.workflows.find((each) => each.id === workflowId)!.versions.find((each) => each.body.number === version)!.definition;
  }

  private publishedNumber(workflowId: string): number {
    return this.published(this.workflows.find((each) => each.id === workflowId)!)!.body.number;
  }

  /** The finished real executions of a workflow, the newest first (P1: by `finished_at`, the `id` breaks the tie). */
  private finishedOf(workflowId: string): Execution[] {
    return this.executions
      .map((stored) => this.current(stored))
      .filter((body) => body.workflow_id === workflowId && (body.mode === 'batch' || body.mode === 'reprocessing') && isDone(body))
      .sort((a, b) => (b.finished_at ?? '').localeCompare(a.finished_at ?? '') || b.id.localeCompare(a.id));
  }

  private pendingOf(workflowId: string): Execution | undefined {
    return this.executions.map((stored) => this.current(stored)).find((body) => body.workflow_id === workflowId && isPending(body));
  }

  private expiresAt(source: Execution): number {
    return Date.parse(source.finished_at ?? source.created_at) + RESULT_DAYS * DAY_MS;
  }

  /** One item of the list: the first line of P3 that serves. */
  private dependent(workflowId: string, source: Execution): Dependent {
    const workflow = this.workflows.find((each) => each.id === workflowId)!;
    const [base] = this.finishedOf(workflowId);
    const pinned = PINS[workflowId]![source.workflow_id]!;
    const item: Dependent = {
      workflow: { id: workflowId, name: workflow.name },
      base_execution: { id: base!.id, mode: base!.mode, status: base!.status },
      parameters: base!.parameters,
      delivered_version: base!.workflow_version,
      version: this.publishedNumber(workflowId),
      origin_version: pinned,
      uses_state: false,
      status: 'blocked',
      reason: null,
      message: null,
      related_execution: null,
      related_workflow: null,
      also_runs: [],
      stays_behind: [],
    };
    if (base!.dependencies.some((each) => each.execution.id === source.id)) return { ...item, status: 'up_to_date', message: 'Já usa este resultado.' };
    const pending = this.pendingOf(workflowId);
    if (pending) return { ...item, status: 'pending', reason: 'reprocessing_pending', message: 'Já tem um reprocessamento pendente.', related_execution: { id: pending.id } };
    if (pinned !== source.workflow_version) {
      return { ...item, reason: 'pins_other_version', message: `Usa a v${String(pinned)}; atualize a versão em ${workflow.name}.` };
    }
    if (this.now() >= this.expiresAt(source)) {
      const message = `O resultado desta execução não está mais guardado. Reprocesse ${source.workflow_name} de novo para propagar.`;
      return { ...item, reason: 'result_not_available', message };
    }
    // The diamond: C waits for B while B is still on the previous result and can leave it.
    if (workflowId === PROPAGATION.summary.id && source.workflow_id === PROPAGATION.origin.id) {
      const closing = this.dependent(PROPAGATION.closing.id, source);
      if (closing.status === 'ready' || closing.status === 'pending') {
        const message = `Também usa ${closing.workflow.name}, que ainda está com o resultado anterior. Reprocesse ${closing.workflow.name} antes.`;
        return { ...item, reason: 'waits_for_dependent', message, related_workflow: closing.workflow };
      }
    }
    return { ...item, status: 'ready' };
  }

  /** `409 not_propagatable` unless `source` is the newest execution that delivered the period. */
  private notPropagatable(source: Execution): RouteResponse | null {
    const [newest] = this.finishedOf(source.workflow_id);
    if (newest?.id === source.id) return null;
    const body = { ...EXAMPLES.NotPropagatable, newest_execution: newest ? { id: newest.id } : null };
    return problem(body);
  }

  protected dependents(stored: StoredExecution): RouteResponse {
    const source = this.current(stored);
    if (!isPropagation(source.workflow_id)) return json(200, emptyDependents(source.id));
    const refused = this.notPropagatable(source);
    if (refused) return refused;
    const expiresAt = this.expiresAt(source);
    return json(200, {
      execution: { id: source.id, workflow: { id: source.workflow_id, name: source.workflow_name }, version: source.workflow_version },
      result_expires_at: this.now() < expiresAt ? iso(expiresAt) : null,
      failed_records: source.totals.error + source.totals.blocked,
      removed_records: 0,
      items: (DEPENDENTS[source.workflow_id] ?? []).map((id) => this.dependent(id, source)),
      next_cursor: null,
    } satisfies Schemas['ExecutionDependentList']);
  }

  protected propagate(stored: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const ids = readJson(request)?.execution_ids;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 20 || new Set(ids).size !== ids.length) return problem(EXAMPLES.InvalidDataExecutionPropagation);
    const source = this.current(stored);
    const refusedAll = this.notPropagatable(source);
    if (refusedAll) return refusedAll;
    const result: Schemas['ExecutionPropagation'] = { created: [], refused: [] };
    for (const id of ids as string[]) {
      const base = this.executions.find((each) => each.body.id === id)?.body;
      const workflowId = base && (DEPENDENTS[source.workflow_id] ?? []).includes(base.workflow_id) ? base.workflow_id : null;
      if (workflowId === null) {
        result.refused.push({ base_execution_id: id, code: 'not_found', message: 'Esta execução não depende deste resultado.', related_execution: null });
        continue;
      }
      const item = this.dependent(workflowId, source);
      if (item.base_execution.id !== id) {
        const message = `${item.workflow.name} rodou de novo depois que a lista foi aberta. Atualize a lista.`;
        result.refused.push({ base_execution_id: id, code: 'dependent_changed', message, related_execution: null });
      } else if (item.status !== 'ready') {
        const code = item.reason ?? item.status;
        result.refused.push({ base_execution_id: id, code, message: item.message ?? '', related_execution: item.related_execution });
      } else {
        const created = this.propagated(workflowId, source, base!, caller);
        result.created.push({ base_execution_id: id, execution: { id: created.id } });
      }
    }
    return json(202, result);
  }

  /** The reprocessing of one dependent: the published version, `propagated_from`, the results reused, nothing delivered. */
  private propagated(workflowId: string, source: Execution, base: Execution, caller: Caller): Execution {
    const body = this.pendingReprocessing(workflowId, base, caller, source);
    body.propagated_from = { execution: { id: source.id }, workflow: { id: source.workflow_id, name: source.workflow_name }, version: source.workflow_version! };
    this.executionEvent(this.storedOf(body.id), 'execution_reprocessing_propagated', caller, {
      origin_execution_id: source.id,
      origin_workflow_id: source.workflow_id,
      origin_workflow_name: source.workflow_name,
      origin_version: source.workflow_version,
      base_execution_id: base.id,
      workflow_name: body.workflow_name,
      version: body.workflow_version,
    });
    return body;
  }

  private storedOf(id: string): StoredExecution {
    return this.executions.find((each) => each.body.id === id)!;
  }

  /** A reprocessing of `origin` on the published version, waiting for the confirmation, with its diff and its alert. */
  private pendingReprocessing(workflowId: string, origin: Execution, caller: Caller, source: Execution | null): Execution {
    const workflow = this.workflows.find((each) => each.id === workflowId)!;
    const version = this.publishedNumber(workflowId);
    const dependencies = origin.dependencies.map((dependency) => {
      const reused = source && dependency.workflow.id === source.workflow_id ? source : this.finishedOf(dependency.workflow.id)[0]!;
      return dependencyOn(reused, 'reused');
    });
    const diff = workflowId === PROPAGATION.origin.id ? originDiff(origin.workflow_version !== version) : closingDiff();
    const body = executionBody(workflow, { id: randomUUID(), version, dependencies, at: iso(this.now()), totals: workflowId === PROPAGATION.origin.id ? originTotals() : closingTotals(), user: caller.user });
    body.mode = 'reprocessing';
    body.status = 'awaiting_confirmation';
    body.finished_at = null;
    body.origin_execution = { id: origin.id, mode: origin.mode, created_at: origin.created_at };
    body.confirmation = { expires_at: iso(this.now() + CONFIRMATION_DAYS * DAY_MS), confirmed_by: null, confirmed_at: null };
    body.diff_summary = diff.counts;
    this.executions.push({ ...storedExecution(body, this.definitionOf(workflowId, version)), diff });
    const previous = this.storedOf(origin.id).body;
    previous.derived_executions = [...(previous.derived_executions ?? []), { id: body.id, mode: 'reprocessing', status: body.status, created_at: body.created_at }];
    this.executionAlert(workflow, body.id, 'reprocessing_awaiting_confirmation', 'Reprocessamento aguardando confirmação', `O reprocessamento de ${workflow.name} está esperando a sua confirmação.`);
    return body;
  }

  /** **Reprocessar** of a seeded workflow: not run by the engine, which does not read the result of another workflow. */
  protected override reprocess(origin: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body } = origin;
    if (!isPropagation(body.workflow_id)) return super.reprocess(origin, request, caller);
    if (!isDone(this.current(origin))) return problem(EXAMPLES.ExecutionNotFinished);
    const pending = this.pendingOf(body.workflow_id);
    if (pending) return problem({ ...EXAMPLES.ReprocessingPending, pending_execution: { id: pending.id, created_at: pending.created_at } });
    return json(202, this.pendingReprocessing(body.workflow_id, body, caller, null));
  }

  /** The executions of the run and of its origins (`GET …/tree`). */
  protected tree(stored: StoredExecution): RouteResponse {
    const requested = this.current(stored);
    const nodes: Schemas['ExecutionTreeNode'][] = [];
    const visit = (body: Execution, how: Schemas['DependencyHow'] | null) => {
      if (nodes.some((node) => node.execution === body.id)) return;
      nodes.push({
        execution: body.id,
        workflow: { id: body.workflow_id, name: body.workflow_name },
        version: body.workflow_version,
        status: body.status,
        mode: body.mode,
        how,
        depends_on: body.dependencies.map((dependency) => dependency.execution.id),
      });
      for (const dependency of body.dependencies) visit(this.current(this.storedOf(dependency.execution.id)), dependency.how);
    };
    visit(requested, null);
    return json(200, { root_id: requested.id, requested_id: requested.id, nodes } satisfies Schemas['ExecutionTree']);
  }

  /** "Calcular" of a seeded workflow: the trace of the contract with a list of 101 items cut at 100 (P7). */
  protected override unitRun(definition: Definition, request: Request): RouteResponse {
    return this.propagationDefinitions.has(definition) ? json(200, EXAMPLES.UnitRunInputsTruncated) : super.unitRun(definition, request);
  }
}

/** Keeps the origins of an execution as `dependencies` shows them. */
function dependencyOn(source: Execution, how: Schemas['DependencyHow']): Dependency {
  return {
    alias: ALIASES[source.workflow_id]!,
    workflow: { id: source.workflow_id, name: source.workflow_name },
    version: source.workflow_version!,
    execution: { id: source.id, mode: source.mode, status: source.status },
    how,
    unmatched_failed_records: 0,
  };
}

interface NewBody {
  id: string;
  version: number;
  dependencies: Dependency[];
  at: string;
  totals: Totals;
  user: Schemas['UserRef'];
}

/** A finished batch of `PERIOD`, in the shape of the contract's execution. */
function executionBody(workflow: { id: string; name: string }, { id, version, dependencies, at, totals, user }: NewBody): Execution {
  return {
    ...(structuredClone(EXAMPLES.ExecutionPropagated) as unknown as Execution),
    id,
    workflow_id: workflow.id,
    workflow_name: workflow.name,
    workflow_version: version,
    mode: 'batch',
    status: totals.error > 0 ? 'completed_with_errors' : 'completed',
    parameters: PERIOD,
    triggered_by: user,
    created_at: at,
    started_at: at,
    data_read_at: at,
    finished_at: at,
    total_records: totals.read,
    progress: { chunks_done: 1, records_done: totals.read },
    totals,
    error_groups: [],
    pre_validation: null,
    origin_execution: null,
    confirmation: null,
    diff_summary: null,
    propagated_from: null,
    derived_executions: [],
    dependencies,
  };
}

function storedExecution(body: Execution, definition: Definition): StoredExecution {
  return { body, definition, records: [], comparison: null, csv: null, diff: null, scope: [], settling: false, phases: null, dismissals: new Map() };
}

const originTotals = (): Totals => ({ read: 50, ok: 48, ok_with_warnings: 0, error: 2, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 });
const closingTotals = (): Totals => ({ read: 20, ok: 18, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 2 });

function diffOf(rows: Schemas['DiffRecord'][]): StoredDiff {
  const counts = { changed: 0, equal: 0, new: 0, not_in_result: 0, failed: 0 };
  for (const row of rows) counts[row.class] += 1;
  return { rows, counts, seen: new Map(), deliveredKeys: rows.length, scopeHash: 'e'.repeat(64) };
}

function diffRow(key: string, name: string, record: string, before: string | null, after: string | null, extra: Record<string, string>): Schemas['DiffRecord'] {
  const side = (value: string) => ({ outputs: { [name]: value }, status: 'ok' as const });
  const changed = before !== null && after !== null && before !== after;
  return {
    result_key: key.padStart(64, 'd'),
    record_key: { ...extra, record },
    class: after === null ? 'failed' : changed ? 'changed' : 'equal',
    delivered_revision: before === null ? null : 1,
    old: before === null ? null : side(before),
    new: after === null ? null : { ...side(after), warnings: [], error: null },
    changed_fields: changed ? [name] : [],
    old_unavailable: null,
  };
}

/** The 20 notes of the closing, from the v1 of the origin to its v2: 5 changed, 13 equal and 2 failed (the blocked ones). */
function closingDiff(): StoredDiff {
  const after = closingNotes(2);
  return diffOf(
    closingNotes(1).map((note, index) => {
      const next = after[index]!;
      const blocked = note.status === 'blocked';
      return diffRow(note.note, 'pontos_nota', note.note, blocked ? null : note.points, blocked ? null : next.points, {});
    }),
  );
}

/** The 50 items of the origin: 10 change with its v2 (38 equal, 2 failed); on the same version, nothing changes. */
function originDiff(newVersion: boolean): StoredDiff {
  return diffOf(
    Array.from({ length: 50 }, (_, index) => {
      const item = String(index + 1);
      const failed = index >= 48;
      const after = newVersion && index < 10 ? '12.50' : '10.00';
      return diffRow(item, 'pontos', item, failed ? null : '10.00', failed ? null : after, {});
    }),
  );
}
