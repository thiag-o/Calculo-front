// The states of the epic 9 simulation (pnpm e2e), injected in the epic 7 simulation as its `stateApplier` (D61): the states of
// the tenant with their values by key and the statement, the application of a batch after the calculation (the lock between
// executions, `awaiting_state` and `applying_state`, the provisional values and the final transaction), the application in
// memory of a simulation with a reference file, and the routes of the states: the list, a state, the values, the statement,
// the executions that applied it, the adjustment and the cascade simulation, recalculated from the statement and the records
// of each execution. In memory, one per test. Answers like the contract (../backend/contracts/openapi.yaml, the one of B215)
// and the backend plan (Contratos, "Bloco de Estado e extrato").
//
// What the simulation decides where the contract does not say (only the simulated mode depends on it):
// - a cascade simulation is found `pending` at its first read and `completed` at the next one (the front asks every 2 s);
// - the search of the values by key is "starts with" over the text of the key as the screen writes it ("2", "(1, 2)");
// - the messages of the refusals of a new state are this simulation's.
import { randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { EvaluationFailure } from '../../epic-4/support/formula';
import type { ApplierExecution, Caller, RouteResponse, StateApplier } from '../../epic-7/support/simulation';
import { EXAMPLES, type ErrorBody, type Schemas } from '../../support/contract';
import { BUDGET_STATE, BUDGET_STATE_ID, BUDGET_WORKFLOW, CAP_STATE_ID, CAP_WORKFLOW, EPIC9_CATALOG, SIMULATED_CAMPAIGNS, budgetState, capState, epic9VariablesOf, type NewState, type StateNode } from './campaign';
import { applyRule, difference, keyText, knownValues, outputFieldsOf, recordStateKey, sameScalar, stateNodes, sum, type Scalar } from './rule';
import { simulationNow } from '../../support/simulation-clock';

type State = Schemas['State'];
type StateDefinition = Schemas['StateDefinition'];
type StateValue = Schemas['StateValue'];
type StatementLine = Schemas['StatementLine'];
type Summary = Schemas['StateApplicationSummary'];
type Cascade = Schemas['CascadeSimulation'];
type CascadeStep = Schemas['CascadeStep'];
type CascadeRecord = Schemas['CascadeRecord'];
type Value = Schemas['Value'];
type UserRef = Schemas['UserRef'];
type TraceStateNode = Schemas['TraceStateNode'];

const STATES_PER_WORKFLOW = 5;
const NAME_MAX = 100;
const REASON_MAX = 500;
const STATEMENT_PAGE = 50;
const VALUES_PAGE = 50;
const APPLICATIONS_PAGE = 20;
const RECORDS_PAGE = 50;
const DECIMAL = /^-?\d+(\.\d+)?$/;

/** Who created the two states of `prepare-local`: the demonstration Admin. */
const PREPARE_LOCAL: UserRef = { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' };

/** A state of the tenant: its definition, the value of each key (`""` in the global one), the statement and the lock. */
interface StoredState {
  definition: StateDefinition;
  values: Map<string, StateValue>;
  /** The statement, oldest first. */
  lines: StatementLine[];
  lock: { executionId: string; acquiredAt: string } | null;
  /** The executions waiting for the lock, the oldest first (E9-7). */
  waiting: string[];
  /** The executions of a batch that applied the state, oldest first (`GET …/applications`). */
  applications: Schemas['StateApplication'][];
}

/** A value of a key while an execution applies the state (provisional until the final transaction). */
interface Running {
  value: Scalar;
  version: number | null;
  /** The value came from the initial value (the key had none). */
  initial: boolean;
}

/** One record an execution applied, kept for the cascade: its values, the outputs of the workflow and what it did to each state. */
interface AppliedRecord {
  resultKey: string;
  recordKey: Record<string, string>;
  values: Map<string, Value>;
  outputs: Record<string, Value>;
}

/** The application of one execution, from its creation. */
interface Application {
  execution: ApplierExecution;
  nodes: StateNode[];
  begun: boolean;
  /** How many records were gone through. */
  done: number;
  running: Map<string, Map<string, Running>>;
  /** Where each global state started (for the summary). */
  start: Map<string, Running>;
  pending: Map<string, StatementLine[]>;
  applied: Map<string, number>;
  touched: Map<string, Set<string>>;
  records: AppliedRecord[];
}

interface StoredCascade {
  done: Cascade;
  reads: number;
  records: Map<number, CascadeRecord[]>;
}

export class StateStore implements StateApplier {
  readonly routes = ['states', 'cascade-simulations'] as const;

  private readonly states: StoredState[] = [];
  private readonly applications = new Map<string, Application>();
  private readonly cascades = new Map<string, StoredCascade>();
  private workflows: () => readonly { id: string; name: string }[] = () => [];
  /** The workflow of each state of `prepare-local`, by name, until it is resolved. */
  private readonly owners = new Map<string, string>();

  constructor(private readonly now: () => number = simulationNow) {}

  attach(workflows: () => readonly { id: string; name: string }[]): void {
    this.workflows = workflows;
    // The two states of `prepare-local`, still without a value (no execution applied them yet).
    const at = new Date(this.now() - 60 * 60 * 1000).toISOString();
    // The workflows are created after this call: the reference to each one is filled at the first route (`resolve`).
    const seed = (id: string, body: NewState, workflow: string) => {
      this.owners.set(id, workflow);
      this.states.push({
        definition: { ...body, id, workflow: null, created_by: PREPARE_LOCAL, created_at: at, updated_at: at },
        values: new Map(),
        lines: [],
        lock: null,
        waiting: [],
        applications: [],
      });
    };
    seed(BUDGET_STATE_ID, budgetState(BUDGET_STATE, SIMULATED_CAMPAIGNS), BUDGET_WORKFLOW);
    seed(CAP_STATE_ID, capState(EXAMPLES.StateCap.name), CAP_WORKFLOW);
  }

  // --- What the engine and the tests read ------------------------------------------------------------------------------

  /** The definition of a state (the engine reads the type and the places), or `undefined`. */
  definitionOf(id: string): StateDefinition | undefined {
    return this.states.find((state) => state.definition.id === id)?.definition;
  }

  /**
   * The value the state (or the key) starts a record with outside a batch (the preview, "Calcular", a simulation): the
   * confirmed value, or the initial one (`initial`); `null` when there is none.
   */
  startValue(id: string, key: Readonly<Record<string, string>> | null): Running | null {
    const state = this.states.find((each) => each.definition.id === id);
    if (!state) return null;
    const confirmed = state.values.get(keyText(key));
    if (confirmed) return { value: confirmed.value, version: confirmed.version, initial: false };
    const initial = initialValueOf(state.definition, key);
    return initial === null ? null : { value: initial, version: null, initial: true };
  }

  /** The status of an execution the store saw (the tests move the simulated worker until it gets there). */
  statusOf(executionId: string): Schemas['ExecutionStatus'] | undefined {
    return this.applications.get(executionId)?.execution.body.status;
  }

  // --- The application (StateApplier) ----------------------------------------------------------------------------------

  start(execution: ApplierExecution): Summary | null {
    const nodes = stateNodes(execution.definition);
    if (nodes.length === 0) return null;
    this.applications.set(execution.body.id, {
      execution,
      nodes,
      begun: false,
      done: 0,
      running: new Map(),
      start: new Map(),
      pending: new Map(),
      applied: new Map(),
      touched: new Map(),
      records: [],
    });
    return {
      applied: false,
      lock: { status: 'not_needed', waiting_since: null, acquired_at: null, released_at: null, waiting_for: null },
      progress: { chunks_done: 0, records_done: 0 },
      states: nodes.map((node) => {
        const state = this.definitionOf(node.state_id);
        return {
          state_id: node.state_id,
          state_name: state?.name ?? node.name,
          node_id: node.id,
          keyed: (state?.key.length ?? node.key.length) > 0,
          before: null,
          after: null,
          initial: null,
          version_before: null,
          version_after: null,
          keys_touched: null,
          records_applied: 0,
        };
      }),
    };
  }

  acquire(execution: ApplierExecution): boolean {
    const application = this.applications.get(execution.body.id);
    const summary = execution.body.state_application;
    if (!application || !summary) return true;
    const id = execution.body.id;
    const states = this.statesOf(application);
    const now = iso(this.now());
    const free = states.every((state) => (state.lock === null || state.lock.executionId === id) && (state.waiting.length === 0 || state.waiting[0] === id));
    if (!free) {
      for (const state of states) if (!state.waiting.includes(id)) state.waiting.push(id);
      const holder = states.map((state) => state.lock?.executionId).find((each) => each !== undefined && each !== id);
      const holding = holder ? this.applications.get(holder)?.execution.body : undefined;
      summary.lock = {
        status: 'waiting',
        waiting_since: summary.lock.waiting_since ?? now,
        acquired_at: null,
        released_at: null,
        waiting_for: holding ? { id: holding.id, workflow_name: holding.workflow_name, status: holding.status } : null,
      };
      return false;
    }
    // All or nothing (E9-7): every state of the workflow at once.
    for (const state of states) {
      state.lock = { executionId: id, acquiredAt: now };
      state.waiting = state.waiting.filter((each) => each !== id);
    }
    summary.lock = { ...summary.lock, status: 'held', acquired_at: now, waiting_for: null };
    this.begin(application);
    return true;
  }

  applyChunk(execution: ApplierExecution, size: number): boolean {
    const application = this.applications.get(execution.body.id);
    const summary = execution.body.state_application;
    if (!application || !summary) return true;
    if (!application.begun) this.begin(application);
    const batch = execution.body.mode === 'batch';
    const chunk = execution.records.slice(application.done, application.done + size);
    for (const record of chunk) this.applyRecord(application, record, batch);
    application.done += chunk.length;
    summary.progress = { chunks_done: summary.progress.chunks_done + 1, records_done: application.done };
    this.summarize(application, summary);
    if (application.done < execution.records.length) return false;
    if (batch) this.commit(application, summary);
    return true;
  }

  release(execution: ApplierExecution): void {
    const application = this.applications.get(execution.body.id);
    const summary = execution.body.state_application;
    if (!application || !summary) return;
    const id = execution.body.id;
    let held = false;
    for (const state of this.statesOf(application)) {
      if (state.lock?.executionId === id) {
        state.lock = null;
        held = true;
      }
      state.waiting = state.waiting.filter((each) => each !== id);
    }
    // The provisional of the statement goes: the state does not change (E9-8).
    application.pending.clear();
    summary.lock = held ? { ...summary.lock, status: 'released', released_at: iso(this.now()) } : { ...summary.lock, status: 'not_needed', waiting_for: null };
  }

  private statesOf(application: Application): StoredState[] {
    const ids = [...new Set(application.nodes.map((node) => node.state_id))];
    return ids.flatMap((id) => this.states.filter((state) => state.definition.id === id));
  }

  /** The application starts from the confirmed value of each state at this moment (an adjustment made while it waited counts). */
  private begin(application: Application): void {
    application.begun = true;
    for (const node of application.nodes) {
      application.running.set(node.state_id, new Map());
      application.pending.set(node.state_id, []);
      application.applied.set(node.state_id, 0);
      application.touched.set(node.state_id, new Set());
    }
  }

  /** The value a key of a state has in this application: the running one, the confirmed one or the initial one (with its line). */
  private current(application: Application, state: StoredState, key: Record<string, string> | null, batch: boolean): Running | null {
    const running = application.running.get(state.definition.id)!;
    const text = keyText(key);
    const found = running.get(text);
    if (found) return found;
    const confirmed = state.values.get(text);
    let start: Running;
    if (confirmed) {
      start = { value: confirmed.value, version: confirmed.version, initial: false };
    } else {
      const initial = initialValueOf(state.definition, key);
      if (initial === null) return null;
      start = { value: initial, version: batch ? 1 : null, initial: true };
      // The initial value is the version 1 of the key, written by the execution that applied it first.
      if (batch) application.pending.get(state.definition.id)!.push(this.line(application, state, key, 1, 'initial', null, initial, null));
    }
    running.set(text, start);
    if (key === null) application.start.set(state.definition.id, start);
    return start;
  }

  private line(application: Application, state: StoredState, key: Record<string, string> | null, version: number, kind: 'initial' | 'record', before: Scalar | null, after: Scalar, record: AppliedRecord | null): StatementLine {
    const { body } = application.execution;
    return {
      id: randomUUID(),
      state_id: state.definition.id,
      key,
      version,
      origin: { kind, execution_id: body.id, result_key: record?.resultKey ?? null, record_key: record?.recordKey ?? null, cascade_simulation_id: null },
      before,
      after,
      at: '',
      by: body.triggered_by,
      reason: null,
    };
  }

  /** One record (E9-5, E9-6): only `ok` and `ok_with_warnings` apply; a failure of the block leaves the record with the error. */
  private applyRecord(application: Application, record: ApplierExecution['records'][number], batch: boolean): void {
    if ((record.status !== 'ok' && record.status !== 'ok_with_warnings') || !record.trace || record.resultKey === null) return;
    const { definition } = application.execution;
    const trace = record.trace;
    const values = knownValues(trace);
    const kept: AppliedRecord = {
      resultKey: record.resultKey,
      recordKey: Object.fromEntries(Object.entries(record.recordKey).map(([name, value]) => [name, value ?? ''])),
      values: new Map(values),
      outputs: {},
    };
    for (const node of application.nodes) {
      const state = this.states.find((each) => each.definition.id === node.state_id);
      if (!state) continue;
      const shape = state.definition;
      const traced: TraceStateNode = {
        type: 'state',
        node_id: node.id,
        status: 'ok',
        state: { state_id: shape.id, state_name: shape.name, key: null, before: null, after: null, version: null, initial: false, applied: false },
        values: {},
        warnings: [],
        error: null,
      };
      try {
        const key = recordStateKey(node, values, shape.name);
        traced.state!.key = key;
        const now = this.current(application, state, key, batch);
        if (now === null) throw new EvaluationFailure('state_no_initial_value', `O estado ${shape.name} não tem valor inicial para a chave deste registro.`);
        const result = applyRule(node, shape, now.value, values, definition.settings.rounding.mode);
        const version = batch && now.version !== null ? now.version + 1 : null;
        traced.state = { ...traced.state!, before: now.value, after: result.after, version, initial: now.initial, applied: batch };
        traced.values = result.outputs;
        for (const [name, value] of Object.entries(result.outputs)) values.set(name, value);
        for (const [field, output] of outputFieldsOf(definition, node)) trace.outputs[field] = result.outputs[output] ?? null;
        if (batch && version !== null) application.pending.get(shape.id)!.push(this.line(application, state, key, version, 'record', now.value, result.after, kept));
        application.running.get(shape.id)!.set(keyText(key), { value: result.after, version, initial: false });
        application.applied.set(shape.id, (application.applied.get(shape.id) ?? 0) + 1);
        application.touched.get(shape.id)!.add(keyText(key));
      } catch (error) {
        const failure = error instanceof EvaluationFailure ? error : new EvaluationFailure('null_result', String(error));
        traced.status = 'error';
        traced.error = { code: failure.code, message: failure.message };
        record.status = 'error';
        record.errorNodeId = node.id;
        record.errorCode = failure.code as Schemas['RecordFailureCode'];
        trace.status = 'error';
      }
      trace.nodes.push(traced);
    }
    kept.outputs = { ...trace.outputs };
    if (record.status !== 'error') application.records.push(kept);
  }

  /** The provisional of the panel: where each state is after the last chunk confirmed. */
  private summarize(application: Application, summary: Summary): void {
    const batch = application.execution.body.mode === 'batch';
    summary.states = summary.states.map((item) => {
      const state = this.states.find((each) => each.definition.id === item.state_id);
      const applied = application.applied.get(item.state_id) ?? 0;
      if (!state || state.definition.key.length > 0) return { ...item, keys_touched: application.touched.get(item.state_id)?.size ?? 0, records_applied: applied };
      const start = application.start.get(item.state_id);
      const now = application.running.get(item.state_id)?.get('');
      if (!start || !now) return item;
      return {
        ...item,
        before: start.value,
        after: now.value,
        initial: start.initial,
        version_before: start.initial ? null : start.version,
        version_after: batch ? now.version : null,
        records_applied: applied,
      };
    });
  }

  /** The final transaction (E9-9): the statement, the values and versions, the list of applications; the lock is released. */
  private commit(application: Application, summary: Summary): void {
    const { body } = application.execution;
    const at = iso(this.now());
    for (const state of this.statesOf(application)) {
      const id = state.definition.id;
      const lines = (application.pending.get(id) ?? []).map((line) => ({ ...line, at }));
      if (lines.length === 0) continue;
      state.lines.push(...lines);
      for (const [text, running] of application.running.get(id) ?? []) {
        const last = [...lines].reverse().find((line) => keyText(line.key) === text);
        if (last) state.values.set(text, { key: last.key, value: running.value, version: last.version, updated_at: at });
      }
      const keyed = state.definition.key.length > 0;
      const start = application.start.get(id);
      state.applications.push({
        execution_id: body.id,
        workflow_name: body.workflow_name,
        mode: body.mode,
        created_at: body.created_at,
        applied_at: at,
        parameters: body.parameters,
        records_applied: application.applied.get(id) ?? 0,
        keys_touched: keyed ? (application.touched.get(id)?.size ?? 0) : null,
        before: keyed ? null : (start?.value ?? null),
        after: keyed ? null : (application.running.get(id)?.get('')?.value ?? null),
        first_version: keyed ? null : (lines[0]?.version ?? null),
        last_version: keyed ? null : (lines.at(-1)?.version ?? null),
      });
      if (state.lock?.executionId === body.id) state.lock = null;
    }
    application.pending.clear();
    summary.applied = true;
    summary.lock = { ...summary.lock, status: 'released', released_at: at };
  }

  /** The reference of the states of `prepare-local` to their workflows, once these exist. */
  private resolve(): void {
    for (const [id, name] of this.owners) {
      const workflow = this.workflows().find((each) => each.name === name);
      const state = this.states.find((each) => each.definition.id === id);
      if (!workflow || !state) continue;
      state.definition = { ...state.definition, workflow: { id: workflow.id, name: workflow.name } };
      this.owners.delete(id);
    }
  }

  // --- The routes ------------------------------------------------------------------------------------------------------

  handle(route: string, id: string, second: string, url: URL, request: Request, caller: Caller): RouteResponse | null {
    this.resolve();
    const can = (...permissions: string[]) => permissions.some((permission) => caller.permissions.has(permission));
    const denied = (...permissions: string[]) => (can(...permissions) ? null : problem(EXAMPLES.NoPermission));
    switch (route) {
      case 'GET /v1/workflows/{id}/states':
        return denied('workflows.view') ?? this.withWorkflow(id, (workflow) => json(200, { items: this.definitionsOf(workflow.id) } satisfies Schemas['StateDefinitionList']));
      case 'POST /v1/workflows/{id}/states':
        return denied('workflows.edit') ?? this.withWorkflow(id, (workflow) => this.create(workflow, request, caller));
      case 'GET /v1/states':
        return denied('states.view') ?? this.list(url);
      case 'GET /v1/states/{id}':
        return denied('states.view') ?? this.withState(id, (state) => json(200, this.body(state)));
      case 'PUT /v1/states/{id}':
        return denied('workflows.edit') ?? this.withState(id, (state) => this.update(state, request));
      case 'GET /v1/states/{id}/values':
        return denied('states.view') ?? this.withState(id, (state) => this.values(state, url));
      case 'GET /v1/states/{id}/statement':
        return denied('states.view') ?? this.withState(id, (state) => this.statement(state, url));
      case 'GET /v1/states/{id}/applications':
        return denied('states.view') ?? this.withState(id, (state) => this.applicationList(state, url));
      case 'POST /v1/states/{id}/adjustments':
        return denied('states.adjust') ?? this.withState(id, (state) => this.adjust(state, request, caller));
      case 'GET /v1/states/{id}/cascade-simulations':
        return denied('states.view') ?? this.withState(id, (state) => this.cascadeList(state));
      case 'POST /v1/states/{id}/cascade-simulations':
        return denied('states.adjust', 'simulations.run') ?? this.withState(id, (state) => this.startCascade(state, request, caller));
      case 'GET /v1/cascade-simulations/{id}':
        return denied('states.view') ?? this.readCascade(id);
      case 'GET /v1/cascade-simulations/{id}/steps/{index}/records':
        return denied('traces.view', 'simulations.run') ?? this.cascadeRecords(id, second, url);
      default:
        return null;
    }
  }

  private withWorkflow(id: string, then: (workflow: { id: string; name: string }) => RouteResponse): RouteResponse {
    const workflow = this.workflows().find((each) => each.id === id);
    return workflow ? then(workflow) : problem(EXAMPLES.NotFound);
  }

  private withState(id: string, then: (state: StoredState) => RouteResponse): RouteResponse {
    const state = this.states.find((each) => each.definition.id === id);
    return state ? then(state) : problem(EXAMPLES.StateNotFound);
  }

  private definitionsOf(workflowId: string): StateDefinition[] {
    return this.states
      .filter((state) => state.definition.workflow?.id === workflowId)
      .map((state) => state.definition)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /** The `State` of the API: the definition with the current value (global), the count of keys (per key) and the lock. */
  private body(state: StoredState): State {
    const global = state.definition.key.length === 0;
    const value = state.values.get('');
    return {
      ...state.definition,
      current: global && value ? { value: value.value, version: value.version, updated_at: value.updated_at } : null,
      keys_count: global ? null : state.values.size > 0 ? state.values.size : null,
      lock: state.lock ? { execution_id: state.lock.executionId, acquired_at: state.lock.acquiredAt } : null,
    };
  }

  private list(url: URL): RouteResponse {
    const workflowId = url.searchParams.get('workflow_id');
    const items = this.states
      .filter((state) => workflowId === null || state.definition.workflow?.id === workflowId)
      .map((state) => this.body(state))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id));
    return json(200, { items, next_cursor: null } satisfies Schemas['StateList']);
  }

  private create(workflow: { id: string; name: string }, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const fields: Record<string, string> = {};
    if (name === '' || name.length > NAME_MAX) fields.name = 'Informe um nome de 1 a 100 caracteres.';
    if (typeof body?.value_type !== 'string') fields.value_type = 'Escolha o tipo do valor.';
    if (body?.value_type === 'decimal' && typeof body.scale !== 'number') fields.scale = 'Informe as casas do decimal.';
    if (!Array.isArray(body?.key)) fields.key = 'Envie a chave (vazia no estado global).';
    if (!isObject(body?.initial_value)) fields.initial_value = 'Informe o valor inicial.';
    if (Object.keys(fields).length > 0) return problem({ ...EXAMPLES.InvalidData, fields });
    const key = name.toLocaleLowerCase('pt-BR');
    if (this.states.some((state) => state.definition.name.toLocaleLowerCase('pt-BR') === key)) return problem(EXAMPLES.StateNameTaken);
    if (this.states.filter((state) => state.definition.workflow?.id === workflow.id).length >= STATES_PER_WORKFLOW) return problem(EXAMPLES.TooManyStates);
    const at = iso(this.now());
    const sent = body as unknown as NewState;
    const definition: StateDefinition = {
      id: randomUUID(),
      name,
      description: typeof sent.description === 'string' ? sent.description : null,
      value_type: sent.value_type,
      scale: sent.value_type === 'decimal' ? sent.scale : null,
      key: sent.key,
      initial_value: sent.initial_value,
      workflow: { id: workflow.id, name: workflow.name },
      created_by: caller.user,
      created_at: at,
      updated_at: at,
    };
    const state: StoredState = { definition, values: new Map(), lines: [], lock: null, waiting: [], applications: [] };
    this.states.push(state);
    return json(201, this.body(state));
  }

  private update(state: StoredState, request: Request): RouteResponse {
    const body = readJson(request);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (name === '' || name.length > NAME_MAX || !isObject(body?.initial_value)) return problem(EXAMPLES.InvalidData);
    const key = name.toLocaleLowerCase('pt-BR');
    if (this.states.some((other) => other !== state && other.definition.name.toLocaleLowerCase('pt-BR') === key)) return problem(EXAMPLES.StateNameTaken);
    state.definition = {
      ...state.definition,
      name,
      description: typeof body.description === 'string' ? body.description : null,
      initial_value: body.initial_value as unknown as StateDefinition['initial_value'],
      updated_at: iso(this.now()),
    };
    return json(200, this.body(state));
  }

  private values(state: StoredState, url: URL): RouteResponse {
    const search = url.searchParams.get('search') ?? '';
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    const rows = [...state.values.entries()]
      .filter(([text]) => text.startsWith(search))
      .sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true }))
      .map(([, value]) => value);
    return json(200, page(rows, offset, VALUES_PAGE) satisfies Schemas['StateValueList']);
  }

  private statement(state: StoredState, url: URL): RouteResponse {
    const origins = url.searchParams.getAll('origin');
    const executionId = url.searchParams.get('execution_id');
    const sentKey = url.searchParams.get('key');
    let key: Record<string, string> | null = null;
    try {
      key = sentKey === null ? null : (JSON.parse(sentKey) as Record<string, string>);
    } catch {
      return problem(EXAMPLES.InvalidData);
    }
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    const lines = [...state.lines]
      .reverse()
      .filter((line) => origins.length === 0 || origins.includes(line.origin.kind))
      .filter((line) => executionId === null || line.origin.execution_id === executionId)
      .filter((line) => key === null || Object.entries(key).every(([part, value]) => line.key?.[part] === String(value)));
    return json(200, page(lines, offset, STATEMENT_PAGE) satisfies Schemas['StatementLineList']);
  }

  private applicationList(state: StoredState, url: URL): RouteResponse {
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    return json(200, page([...state.applications].reverse(), offset, APPLICATIONS_PAGE) satisfies Schemas['StateApplicationList']);
  }

  /** `POST …/adjustments` (E9-11): a new line of the statement, if the version the person saw is still the current one. */
  private adjust(state: StoredState, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (typeof body?.expected_version !== 'number' || (typeof body.value !== 'string' && typeof body.value !== 'boolean') || reason === '' || reason.length > REASON_MAX) {
      return problem(EXAMPLES.InvalidData);
    }
    const value = body.value;
    const { definition } = state;
    if (typeof value === 'string' && (definition.value_type === 'decimal' || definition.value_type === 'integer')) {
      const places = value.split('.')[1]?.length ?? 0;
      if (!DECIMAL.test(value) || places > (definition.scale ?? 0)) {
        return problem({ ...EXAMPLES.InvalidDataAdjustment, fields: { value: `Use no máximo ${String(definition.scale ?? 0)} casas.` } });
      }
    }
    if (state.lock) return problem(lockedProblem(state.lock.executionId));
    const key = isObject(body.key) ? (Object.fromEntries(Object.entries(body.key).map(([part, each]) => [part, String(each)])) as Record<string, string>) : null;
    const row = state.values.get(keyText(key));
    if (!row) return problem(key === null ? EXAMPLES.StateNotInitialized : EXAMPLES.StateKeyNotFound);
    if (body.expected_version !== row.version) {
      return problem({ ...EXAMPLES.StateVersionConflict, current: { value: row.value, version: row.version } } as unknown as ErrorBody);
    }
    if (sameScalar(value, row.value)) return problem({ ...EXAMPLES.InvalidDataAdjustment, fields: { value: 'O novo valor é igual ao atual.' } });
    const cascadeId = typeof body.cascade_simulation_id === 'string' ? body.cascade_simulation_id : null;
    if (cascadeId !== null && this.cascades.get(cascadeId)?.done.state_id !== definition.id) return problem(EXAMPLES.CascadeSimulationNotFound);
    const at = iso(this.now());
    const line: StatementLine = {
      id: randomUUID(),
      state_id: definition.id,
      key,
      version: row.version + 1,
      origin: { kind: 'adjustment', execution_id: null, result_key: null, record_key: null, cascade_simulation_id: cascadeId },
      before: row.value,
      after: value,
      at,
      by: caller.user,
      reason,
    };
    state.lines.push(line);
    state.values.set(keyText(key), { key, value, version: line.version, updated_at: at });
    return json(201, line);
  }

  // --- The cascade simulation (E9-12) ----------------------------------------------------------------------------------

  private cascadeList(state: StoredState): RouteResponse {
    const items = [...this.cascades.values()]
      .filter((each) => each.done.state_id === state.definition.id)
      .map((each) => this.withStale(each.done))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return json(200, { items, next_cursor: null } satisfies Schemas['CascadeSimulationList']);
  }

  /**
   * `POST …/cascade-simulations`: the chain is frozen now (the lines of the state, or of the key, from the first line of the
   * execution to the current version) and recalculated from the records each execution kept: one step per execution and one
   * per adjustment, the adjustment as a difference in the numeric types (Q10).
   */
  private startCascade(state: StoredState, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const { definition } = state;
    const keyed = definition.key.length > 0;
    if (typeof body?.from_execution_id !== 'string' || (typeof body.before_value !== 'string' && typeof body.before_value !== 'boolean')) return problem(EXAMPLES.InvalidData);
    if (keyed !== isObject(body.key)) return problem(keyed ? EXAMPLES.InvalidDataCascadeKey : EXAMPLES.InvalidData);
    const key = isObject(body.key) ? (Object.fromEntries(Object.entries(body.key).map(([part, each]) => [part, String(each)])) as Record<string, string>) : null;
    const text = keyText(key);
    const lines = state.lines.filter((line) => keyText(line.key) === text);
    const first = lines.findIndex((line) => line.origin.execution_id === body.from_execution_id);
    if (first < 0) return problem(EXAMPLES.ExecutionNotApplied);
    const chain = lines.slice(first);
    const executionIds = [...new Set(chain.flatMap((line) => (line.origin.kind === 'adjustment' ? [] : [line.origin.execution_id ?? ''])))];
    const minimal = executionIds.filter((id) => this.applications.get(id)?.execution.body.trace_level === 'minimal');
    if (minimal.length > 0) {
      return problem({
        ...EXAMPLES.CascadeNeedsTrace,
        detail: `As execuções ${minimal.join(', ')} guardaram o trace no nível mínimo, sem os valores que a simulação precisa.`,
        executions: minimal.map((id) => ({ id, trace_level: 'minimal' as const })),
      } as unknown as ErrorBody);
    }
    const base = state.values.get(text);
    if (!base) return problem(EXAMPLES.ExecutionNotApplied);
    const numeric = definition.value_type === 'decimal' || definition.value_type === 'integer';
    const records = new Map<number, CascadeRecord[]>();
    const steps: CascadeStep[] = [];
    let value: Scalar = body.before_value;
    for (let at = 0; at < chain.length; ) {
      const line = chain[at]!;
      const index = steps.length + 1;
      if (line.origin.kind === 'adjustment') {
        const next: Scalar = numeric && typeof value === 'string' && typeof line.before === 'string' && typeof line.after === 'string' ? sum(value, difference(line.after, line.before)) : line.after;
        steps.push({
          index,
          kind: 'adjustment',
          execution: null,
          adjustment: { statement_line_id: line.id, version: line.version, by: line.by, at: line.at, reason: line.reason ?? '' },
          original: { before: line.before ?? line.after, after: line.after },
          simulated: { before: value, after: next },
          records: null,
        });
        value = next;
        at += 1;
        continue;
      }
      const executionId = line.origin.execution_id!;
      const own: StatementLine[] = [];
      while (at < chain.length && chain[at]!.origin.kind !== 'adjustment' && chain[at]!.origin.execution_id === executionId) own.push(chain[at++]!);
      const recordLines = own.filter((each) => each.origin.kind === 'record');
      const application = this.applications.get(executionId);
      const node = application?.nodes.find((each) => each.state_id === definition.id);
      const stepRecords: CascadeRecord[] = [];
      const before = value;
      for (const recordLine of recordLines) {
        const kept = application?.records.find((each) => each.resultKey === recordLine.origin.result_key);
        if (!application || !node || !kept) continue;
        const original = { before: recordLine.before ?? recordLine.after, after: recordLine.after, outputs: kept.outputs };
        try {
          const result = applyRule(node, definition, value, kept.values, application.execution.definition.settings.rounding.mode);
          const outputs = { ...kept.outputs };
          for (const [field, output] of outputFieldsOf(application.execution.definition, node)) outputs[field] = result.outputs[output] ?? null;
          const changed = Object.keys(outputs).some((name) => !sameScalar(outputs[name], kept.outputs[name]));
          stepRecords.push({ result_key: kept.resultKey, record_key: kept.recordKey, outcome: changed ? 'changed' : 'equal', original, simulated: { before: value, after: result.after, outputs }, error: null });
          value = result.after;
        } catch (error) {
          const failure = error instanceof EvaluationFailure ? error : new EvaluationFailure('null_result', String(error));
          stepRecords.push({
            result_key: kept.resultKey,
            record_key: kept.recordKey,
            outcome: 'failed',
            original,
            simulated: { before: value, after: null, outputs: {} },
            error: { node_id: node.id, path: null, code: failure.code, message: failure.message, values: {} },
          });
        }
      }
      records.set(index, stepRecords);
      const run = application?.execution.body;
      steps.push({
        index,
        kind: 'execution',
        execution: { id: executionId, workflow_name: run?.workflow_name ?? '', created_at: run?.created_at ?? '', parameters: run?.parameters ?? {} },
        adjustment: null,
        original: { before: recordLines[0]?.before ?? own[0]?.after ?? before, after: recordLines.at(-1)?.after ?? own.at(-1)?.after ?? before },
        simulated: { before, after: value },
        records: {
          applied: recordLines.length,
          changed: stepRecords.filter((each) => each.outcome === 'changed').length,
          equal: stepRecords.filter((each) => each.outcome === 'equal').length,
          failed: stepRecords.filter((each) => each.outcome === 'failed').length,
        },
      });
    }
    const same = sameScalar(value, base.value);
    const created = iso(this.now());
    const from = this.applications.get(body.from_execution_id)?.execution.body;
    const done: Cascade = {
      id: randomUUID(),
      state_id: definition.id,
      state_name: definition.name,
      key,
      from_execution: { id: body.from_execution_id, created_at: from?.created_at ?? created },
      before_value: body.before_value,
      status: 'completed',
      progress: { steps_done: steps.length, steps_total: steps.length },
      created_by: caller.user,
      created_at: created,
      finished_at: created,
      base: { value: base.value, version: base.version },
      steps,
      simulated_final: value,
      proposed_adjustment: same ? null : { value, delta: numeric && typeof value === 'string' && typeof base.value === 'string' ? difference(value, base.value) : null },
      stale: false,
      failure: null,
      origin: { kind: 'manual', execution_id: null },
    };
    this.cascades.set(done.id, { done, reads: 0, records });
    return json(202, pendingOf(done));
  }

  /** `stale` is read now: the version of the state (or of the key) moved after the simulation. */
  private withStale(done: Cascade): Cascade {
    const state = this.states.find((each) => each.definition.id === done.state_id);
    const current = state?.values.get(keyText(done.key));
    return { ...done, stale: current !== undefined && current.version !== done.base.version };
  }

  private readCascade(id: string): RouteResponse {
    const found = this.cascades.get(id);
    if (!found) return problem(EXAMPLES.CascadeSimulationNotFound);
    found.reads += 1;
    // The first read finds it still in the line; the next one finds it done (the front asks again every 2 s).
    return json(200, found.reads === 1 ? pendingOf(found.done) : this.withStale(found.done));
  }

  private cascadeRecords(id: string, index: string, url: URL): RouteResponse {
    const found = this.cascades.get(id);
    if (!found) return problem(EXAMPLES.CascadeSimulationNotFound);
    if (found.reads < 2) return problem(EXAMPLES.CascadeNotFinished);
    const records = found.records.get(Number(index));
    if (!records) return problem(EXAMPLES.CascadeStepNotFound);
    const outcomes = url.searchParams.getAll('outcome');
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    const matching = records.filter((record) => outcomes.length === 0 || outcomes.includes(record.outcome));
    return json(200, page(matching, offset, RECORDS_PAGE) satisfies Schemas['CascadeRecordList']);
  }
}

/**
 * The initial value of a state (E9-4) for a key (`null` in the global one): the fixed value, or the one row of the dataset of
 * the catalog that passes the filters (and, per key, whose key variables are the key), with the value not null.
 */
export function initialValueOf(state: Pick<StateDefinition, 'initial_value' | 'key' | 'scale'>, key: Readonly<Record<string, string>> | null): Scalar | null {
  const initial = state.initial_value;
  if (initial.kind === 'fixed') return initial.value;
  const dataset = EPIC9_CATALOG.find((each) => each.id === initial.dataset_id);
  if (!dataset) return null;
  const variables = epic9VariablesOf(dataset);
  const column = (id: string) => variables.find((variable) => variable.id === id)?.column;
  const rows = dataset.rows.filter(
    (row) =>
      initial.filters.every((filter) => {
        const name = column(filter.variable_id);
        return name !== undefined && filter.operator === '=' && String(row[name]) === filter.values[0];
      }) && initial.key_variable_ids.every((id, index) => String(row[column(id) ?? '']) === Object.values(key ?? {})[index]),
  );
  const value = rows.length === 1 ? rows[0]?.[column(initial.variable_id) ?? ''] : null;
  return value === null || value === undefined ? null : value;
}

/** The `409 state_locked` with the execution that holds the lock. */
function lockedProblem(executionId: string): ErrorBody {
  return {
    ...EXAMPLES.StateLocked,
    detail: `A execução ${executionId} está aplicando este estado. Ajuste depois que ela terminar.`,
    execution: { id: executionId },
  } as unknown as ErrorBody;
}

/** The simulation as it is when it was just started: no step simulated yet. */
function pendingOf(done: Cascade): Cascade {
  return {
    ...structuredClone(done),
    status: 'pending',
    progress: { steps_done: 0, steps_total: done.progress.steps_total },
    finished_at: null,
    steps: done.steps.map((step) => ({ ...step, simulated: null, records: step.records ? { ...step.records, changed: 0, equal: 0, failed: 0 } : null })),
    simulated_final: null,
    proposed_adjustment: null,
  };
}

/** A page of a list, with the cursor of the next one. */
function page<T>(items: readonly T[], offset: number, size: number): { items: T[]; next_cursor: string | null } {
  return { items: items.slice(offset, offset + size), next_cursor: offset + size < items.length ? writeCursor(offset + size) : null };
}

/** The cursor of a page: the position of its first item, as an opaque text. */
function writeCursor(offset: number): string {
  return Buffer.from(`s:${offset}`, 'utf8').toString('base64url');
}

/** The position of a cursor (0 without one); `null` for a cursor this simulation did not make. */
function readCursor(cursor: string | null): number | null {
  if (cursor === null) return 0;
  const match = /^s:(\d+)$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  return match ? Number(match[1]) : null;
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

const iso = (instant: number) => new Date(instant).toISOString();

function json(status: number, body: unknown): RouteResponse {
  return { status, contentType: 'application/json', body };
}

function problem(example: ErrorBody): RouteResponse {
  return { status: example.status, contentType: 'application/problem+json', body: example };
}

function readJson(request: Request): Record<string, unknown> | undefined {
  try {
    const body: unknown = request.postDataJSON();
    return isObject(body) ? body : undefined;
  } catch {
    return undefined;
  }
}
