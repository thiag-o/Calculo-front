// Epic 9 simulated API (pnpm e2e): the catalog and the three workflows of the epic ("Campanha de referência", before the
// states, "— orçamento" and "— teto por cliente", with an Estado block), their states with the current value, the statement, the
// values by key, the adjustment, the cascade simulation, the analysis, the preview and "Calcular", and the executions the
// statement links to (the batch of the budget, the one that is applying and the one that waits), in memory, one per test. The
// answers are the contract's examples (states-campaign.ts); a state or a block the test creates is kept like the backend does.
// It answers `/v1/workflows...`, `/v1/formula-language`, `/v1/datasets...`, `/v1/states...`, `/v1/cascade-simulations...`,
// `/v1/executions...`, the bell and the schedules; the others (session, sign-in, preflight) go on to the epic 2 simulation,
// which keeps the session (`route.fallback()`).
//
// Answers like the contract (../backend/contracts/openapi.yaml): optimistic revision of the draft (`409 draft_conflict`), the
// preview and "Calcular" only on the saved draft, `404 record_not_found`, `409 state_version_conflict` and `409 state_locked` on the
// adjustment, `409 state_not_initialized` on a state that has no value yet, and the permission of each route (`states.view`,
// `states.adjust`, `workflows.edit`, `simulations.run`, `traces.view`, `executions.view`, `connections.view`).
import { createHash, randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Request, Response, Route } from '@playwright/test';
import { EXAMPLES, type ErrorBody, type Schemas, type Session } from './contract';
import { notificationPage } from './needs-action';
import { datasetBody } from './history-campaign';
import { API_ROUTES, isApiCall } from './simulated-api';
import {
  BASE_WORKFLOW,
  BUDGET_STATE_ID,
  BUDGET_WORKFLOW,
  CAP_WORKFLOW,
  STATES_CATALOG,
  analyzeWithStates,
  baseDefinition,
  budgetDefinition,
  capDefinition,
  previewWithStates,
  stateBudget,
  stateCap,
  statesVariablesOf,
  unitRunWithStates,
  type StateBody,
} from './states-campaign';
import { simulationNow } from './simulation-clock';

type Definition = Schemas['WorkflowDefinition'];
type UserRef = Schemas['UserRef'];
type Analysis = Schemas['Analysis'];
type StatementLine = Schemas['StatementLine'];
type StateValue = Schemas['StateValue'];
type Execution = Schemas['Execution'];
type Cascade = Schemas['CascadeSimulation'];

const CSRF_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESULT_KEY = /^[0-9a-f]{64}$/;
const SAMPLE_MAX = 100;
const DEFAULT_SAMPLE = 20;
const STATES_PER_WORKFLOW = 5;
/** Who created the workflows in the backend: `prepare-local`, with the demonstration Admin. */
const PREPARE_LOCAL: UserRef = { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' };
/** The two workflows of the examples keep the ids the contract gives them (the states point to them). */
const BUDGET_WORKFLOW_ID = EXAMPLES.StateBudget.workflow.id;
const CAP_WORKFLOW_ID = EXAMPLES.StateCap.workflow.id;
/** The executions the statement and the cascade point to, in the contract's examples. */
const FIRST_EXECUTION_ID = EXAMPLES.ExecutionBudgetCampaign.id;
const SECOND_EXECUTION_ID = EXAMPLES.StateApplicationList.items[0]?.execution_id ?? FIRST_EXECUTION_ID;

interface StoredWorkflow {
  id: string;
  name: string;
  objective: string | null;
  createdAt: number;
  updatedAt: number;
  draft: { revision: number; definition: Definition; analysis: Analysis; updatedAt: number };
}

interface StoredState {
  body: StateBody;
  /** The values by key of a keyed state (the global one has one row, with a null key). */
  values: StateValue[];
  /** The statement, newest first. */
  lines: StatementLine[];
}

interface StoredCascade {
  done: Cascade;
  polls: number;
}

interface Caller {
  permissions: ReadonlySet<string>;
  user: UserRef;
}

interface RouteResponse {
  status: number;
  contentType: 'application/json' | 'application/problem+json';
  body: unknown;
}

/** A request the shell sent to the routes of this simulation (method, path and body), for the tests to check what went. */
export interface ReceivedCall {
  method: string;
  path: string;
  body: unknown;
}

const KNOWN_ROUTES = ['workflows', 'formula-language', 'datasets', 'notifications', 'schedules', 'states', 'cascade-simulations', 'executions'];

export class StatesSimulation {
  readonly unexpected: string[] = [];
  readonly calls: ReceivedCall[] = [];

  private readonly workflows: StoredWorkflow[] = [];
  private readonly states: StoredState[] = [];
  private readonly cascades = new Map<string, StoredCascade>();
  private readonly sessions = new Map<BrowserContext, Promise<Caller | null>>();

  constructor(
    private readonly shellOrigin: string,
    private readonly now: () => number = simulationNow,
  ) {
    const created = this.now() - 60 * 60 * 1000;
    this.states.push(seedState(stateBudget(), 'budget'), seedState(stateCap(), 'cap'));
    const add = (id: string, name: string, objective: string, definition: Definition, revision: number) =>
      this.workflows.push({
        id,
        name,
        objective,
        createdAt: created,
        updatedAt: created,
        draft: { revision, definition, analysis: this.analyze(definition), updatedAt: created },
      });
    add(randomUUID(), BASE_WORKFLOW, 'Pontos por item de nota fiscal: a campanha de referência dos épicos 5 a 9.', baseDefinition(), 1);
    add(BUDGET_WORKFLOW_ID, BUDGET_WORKFLOW, 'A campanha de referência com um orçamento que se gasta a cada registro (épico 9).', budgetDefinition(), 1);
    add(CAP_WORKFLOW_ID, CAP_WORKFLOW, 'A campanha de referência com um teto de pontos por cliente (épico 9).', capDefinition(), 1);
  }

  /** The definition saved in the draft of a workflow (a copy), for the tests to check what the editor wrote. */
  savedDefinition(name: string): Definition | undefined {
    const found = this.workflows.find((workflow) => workflow.name === name);
    return found ? structuredClone(found.draft.definition) : undefined;
  }

  /** The state `name` as the API has it now (a copy): its current value, version and statement. */
  stateNamed(name: string): { body: StateBody; values: StateValue[]; lines: StatementLine[] } | undefined {
    const found = this.states.find((state) => state.body.name === name);
    return found ? structuredClone({ body: found.body, values: found.values, lines: found.lines }) : undefined;
  }

  async install(page: Page): Promise<void> {
    const context = page.context();
    page.on('response', (response) => this.watchSession(response, context));
    await page.route(API_ROUTES, (route) => (isApiCall(route, this.shellOrigin) ? this.respond(route, context) : route.fallback()));
  }

  private analyze(definition: Definition): Analysis {
    const states = this.states.map((state) => state.body);
    return analyzeWithStates(definition, states);
  }

  private watchSession(response: Response, context: BrowserContext): void {
    const url = new URL(response.url());
    const method = response.request().method();
    if (url.origin === this.shellOrigin || !url.pathname.startsWith('/v1/session')) return;
    if (method === 'DELETE') {
      this.sessions.set(context, Promise.resolve(null));
      return;
    }
    if (response.status() !== 200 || method === 'OPTIONS') return;
    this.sessions.set(
      context,
      response
        .json()
        .then((session: Session) => ({ permissions: new Set(session.permissions), user: { id: session.user.id, name: session.user.name } }))
        .catch(() => null),
    );
  }

  private async respond(route: Route, context: BrowserContext): Promise<void> {
    const request = route.request();
    const method = request.method().toUpperCase();
    const url = new URL(request.url());
    const parts = url.pathname.split('/');
    if (method === 'OPTIONS' || !KNOWN_ROUTES.includes(parts[2] ?? '')) {
      await route.fallback();
      return;
    }
    // The ids in the path, in order: `{id}` and, after it, the second one (`{result_key}` or the step `{index}`).
    const ids: string[] = [];
    if (parts.length >= 4) {
      ids.push(parts[3] ?? '');
      parts[3] = '{id}';
    }
    if (parts[2] === 'executions' && parts[4] === 'records' && parts.length >= 6) {
      ids.push(parts[5] ?? '');
      parts[5] = '{result_key}';
    }
    if (parts[2] === 'cascade-simulations' && parts[4] === 'steps' && parts.length >= 6) {
      ids.push(parts[5] ?? '');
      parts[5] = '{index}';
    }
    const key = `${method} ${parts.join('/')}`;
    this.calls.push({ method, path: url.pathname, body: readJson(request) ?? null });
    const response =
      ids[0] !== undefined && !UUID.test(ids[0])
        ? problem(EXAMPLES.InvalidDataId)
        : key.includes('{result_key}') && !RESULT_KEY.test(ids[1] ?? '')
          ? problem(EXAMPLES.InvalidDataId)
          : await this.authenticated(method, request, context, (caller) => this.handle(key, ids[0] ?? '', ids[1] ?? '', url, request, caller));
    await route.fulfill({
      status: response.status,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? this.shellOrigin,
        'access-control-allow-credentials': 'true',
        vary: 'Origin',
        ...(response.body === undefined ? {} : { 'content-type': response.contentType }),
      },
      body: response.body === undefined ? undefined : JSON.stringify(response.body),
    });
  }

  private async authenticated(method: string, request: Request, context: BrowserContext, then: (caller: Caller) => RouteResponse): Promise<RouteResponse> {
    const caller = await this.sessions.get(context);
    if (!caller) return problem(EXAMPLES.NoSession);
    // The embedded module (host app page) sends a Bearer token and no cookie: no CSRF there.
    const bearer = (request.headers().authorization ?? '').startsWith('Bearer ');
    if (CSRF_METHODS.has(method) && !bearer) {
      const cookies = await context.cookies(new URL(request.url()).origin);
      const session = cookies.find((cookie) => cookie.name === 'fc_session');
      const csrf = cookies.find((cookie) => cookie.name === 'fc_csrf');
      if (!session) return problem(EXAMPLES.NoSession);
      if (csrf === undefined || request.headers()['x-csrf-token'] !== csrf.value) return problem(EXAMPLES.InvalidCsrf);
    }
    return then(caller);
  }

  private handle(route: string, id: string, second: string, url: URL, request: Request, caller: Caller): RouteResponse {
    const can = (...permissions: string[]) => permissions.some((permission) => caller.permissions.has(permission));
    const denied = (...permissions: string[]) => (can(...permissions) ? null : problem(EXAMPLES.NoPermission));
    switch (route) {
      case 'GET /v1/formula-language':
        return denied('workflows.view') ?? json(200, EXAMPLES.FormulaLanguage);
      case 'GET /v1/datasets':
        return denied('connections.view') ?? json(200, { items: STATES_CATALOG.map(datasetBody) } satisfies Schemas['DatasetList']);
      case 'GET /v1/datasets/{id}': {
        const found = STATES_CATALOG.find((each) => each.id === id);
        return denied('connections.view') ?? (found ? json(200, datasetBody(found)) : problem(EXAMPLES.NotFound));
      }
      case 'GET /v1/datasets/{id}/variables': {
        const found = STATES_CATALOG.find((each) => each.id === id);
        return denied('connections.view') ?? (found ? json(200, { items: statesVariablesOf(found) } satisfies Schemas['VariableList']) : problem(EXAMPLES.NotFound));
      }
      case 'GET /v1/versions':
        // "Precisa de você" on the Home reads the versions waiting for review; none here.
        return json(200, { items: [], next_cursor: null });
      case 'GET /v1/notifications':
        // The bell and the "Próxima execução" of the overview read these two; the contract's examples serve.
        return json(200, notificationPage(EXAMPLES.NotificationList as Schemas['NotificationList'], url));
      case 'GET /v1/schedules':
        return json(200, EXAMPLES.ScheduleList);
      case 'GET /v1/workflows':
        return denied('workflows.view') ?? this.list(url);
      case 'GET /v1/workflows/{id}':
        return denied('workflows.view') ?? this.withWorkflow(id, (w) => json(200, this.workflowBody(w)));
      case 'GET /v1/workflows/{id}/draft':
        return denied('workflows.view') ?? this.withWorkflow(id, (w) => json(200, this.draftBody(w)));
      case 'PUT /v1/workflows/{id}/draft':
        return denied('workflows.edit') ?? this.withWorkflow(id, (w) => this.saveDraft(w, request));
      // The analysis of a frozen definition is also read by who debugs a record (D67): `workflows.edit` or `traces.view`.
      case 'POST /v1/workflows/{id}/draft/analysis':
        return denied('workflows.edit', 'traces.view') ?? this.withWorkflow(id, () => this.analysis(request));
      case 'POST /v1/workflows/{id}/draft/test-runs':
        // The editor runs the tests by itself on open and after each save (E10-26); the seeded workflows have no tests.
        return denied('workflows.view') ?? this.withWorkflow(id, () => json(200, emptyTestRun(request)));
      case 'POST /v1/workflows/{id}/draft/previews':
        return denied('workflows.edit', 'simulations.run') ?? this.withWorkflow(id, (w) => this.preview(w, request));
      case 'POST /v1/workflows/{id}/draft/unit-runs':
        return denied('workflows.edit', 'simulations.run') ?? this.withWorkflow(id, (w) => this.unitRun(w, request));
      case 'GET /v1/workflows/{id}/states':
        return denied('workflows.view') ?? this.withWorkflow(id, (w) => json(200, { items: this.workflowStates(w.id) } satisfies Schemas['StateDefinitionList']));
      case 'POST /v1/workflows/{id}/states':
        return denied('workflows.edit') ?? this.withWorkflow(id, (w) => this.createState(w, request, caller));
      case 'GET /v1/states':
        return denied('states.view') ?? this.stateList(url);
      case 'GET /v1/states/{id}':
        return denied('states.view') ?? this.withState(id, (s) => json(200, s.body));
      case 'PUT /v1/states/{id}':
        return denied('workflows.edit') ?? this.withState(id, (s) => this.updateState(s, request));
      case 'GET /v1/states/{id}/values':
        return denied('states.view') ?? this.withState(id, (s) => this.valueList(s, url));
      case 'GET /v1/states/{id}/statement':
        return denied('states.view') ?? this.withState(id, (s) => this.statement(s, url));
      case 'GET /v1/states/{id}/applications':
        return denied('states.view') ?? this.withState(id, (s) => json(200, s.body.id === BUDGET_STATE_ID ? EXAMPLES.StateApplicationList : { items: [], next_cursor: null }));
      case 'POST /v1/states/{id}/adjustments':
        return denied('states.adjust') ?? this.withState(id, (s) => this.adjust(s, request, caller));
      case 'POST /v1/states/{id}/cascade-simulations':
        return denied('states.adjust', 'simulations.run') ?? this.withState(id, (s) => this.startCascade(s, request));
      case 'GET /v1/cascade-simulations/{id}':
        return denied('states.view') ?? this.cascade(id);
      case 'GET /v1/cascade-simulations/{id}/steps/{index}/records':
        return denied('traces.view', 'simulations.run') ?? this.cascadeRecords(id, second);
      case 'GET /v1/executions/{id}':
        return denied('executions.view') ?? this.withExecution(id, (e) => json(200, e));
      case 'GET /v1/executions/{id}/definition':
        return denied('traces.view') ?? this.withExecution(id, (e) => json(200, { draft_revision: e.draft_revision, workflow_version: e.workflow_version, variable_types: null, definition: this.definitionOf(e) } satisfies Schemas['ExecutionDefinition']));
      case 'GET /v1/executions/{id}/records':
        return denied('traces.view') ?? this.withExecution(id, () => json(200, recordList()));
      case 'GET /v1/executions/{id}/records/{result_key}':
        return denied('traces.view') ?? this.withExecution(id, (e) => json(200, { ...EXAMPLES.ExecutionRecordStandardBudget, execution_id: e.id }));
      default:
        this.unexpected.push(route);
        return problem({ type: 'about:blank', title: 'Rota fora da simulação', status: 501, detail: route, code: 'route_not_simulated' });
    }
  }

  // --- Workflows -------------------------------------------------------------------------------------------------------

  private withWorkflow(id: string, then: (workflow: StoredWorkflow) => RouteResponse): RouteResponse {
    const workflow = this.workflows.find((w) => w.id === id);
    return workflow ? then(workflow) : problem(EXAMPLES.NotFound);
  }

  private list(url: URL): RouteResponse {
    const name = url.searchParams.get('name')?.trim().toLocaleLowerCase('pt-BR') ?? '';
    const items = this.workflows
      .filter((w) => w.name.toLocaleLowerCase('pt-BR').includes(name))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((w) => this.summary(w));
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowList']);
  }

  private saveDraft(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const definition = body?.definition;
    if (typeof body?.revision !== 'number' || !isDefinition(definition)) return problem(EXAMPLES.InvalidData);
    if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const now = this.now();
    workflow.draft = { revision: workflow.draft.revision + 1, definition, analysis: this.analyze(definition), updatedAt: now };
    workflow.updatedAt = now;
    return json(200, this.draftBody(workflow));
  }

  private analysis(request: Request): RouteResponse {
    const definition = readJson(request)?.definition;
    return isDefinition(definition) ? json(200, this.analyze(definition)) : problem(EXAMPLES.InvalidData);
  }

  /** The check shared by the preview and "Calcular": the revision saved now. */
  private runnable(workflow: StoredWorkflow, revision: unknown): RouteResponse | null {
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    return null;
  }

  private preview(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const size = body?.sample_size ?? DEFAULT_SAMPLE;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > SAMPLE_MAX) return problem(EXAMPLES.InvalidDataPreview);
    const refused = this.runnable(workflow, body?.revision);
    if (refused) return refused;
    return json(200, previewWithStates(workflow.draft.definition, this.states.map((state) => state.body)));
  }

  private unitRun(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const key = body?.record_key;
    if (key === null || typeof key !== 'object' || Array.isArray(key)) return problem(EXAMPLES.InvalidData);
    const refused = this.runnable(workflow, body?.revision);
    if (refused) return refused;
    const run = unitRunWithStates(workflow.draft.definition, this.states.map((state) => state.body), key as Record<string, unknown>);
    return run ? json(200, run) : problem(EXAMPLES.RecordNotFound);
  }

  private summary(workflow: StoredWorkflow): Schemas['WorkflowSummary'] {
    const { draft } = workflow;
    const count = (nodes: Definition['root']['nodes']): number => nodes.reduce((total, node) => total + 1 + (node.type === 'group' ? count(node.nodes) : 0), 0);
    return {
      id: workflow.id,
      name: workflow.name,
      objective: workflow.objective,
      kind: 'batch',
      updated_at: iso(workflow.updatedAt),
      updated_by: PREPARE_LOCAL,
      draft: {
        revision: draft.revision,
        updated_at: iso(draft.updatedAt),
        updated_by: PREPARE_LOCAL,
        node_count: count(draft.definition.root.nodes),
        problem_count: draft.analysis.problems.length,
      },
      // Every workflow seeded here has its v1 published (epic 10).
      published_version: { number: 1, message: 'Primeira versão', published_at: iso(workflow.createdAt), published_by: PREPARE_LOCAL },
      open_version: null,
    };
  }

  private workflowBody(workflow: StoredWorkflow): Schemas['Workflow'] {
    return { ...this.summary(workflow), created_at: iso(workflow.createdAt), created_by: PREPARE_LOCAL, test_case_count: 0 };
  }

  private draftBody(workflow: StoredWorkflow): Schemas['Draft'] {
    const { draft } = workflow;
    return {
      workflow_id: workflow.id,
      revision: draft.revision,
      definition: draft.definition,
      ...draft.analysis,
      updated_at: iso(draft.updatedAt),
      updated_by: PREPARE_LOCAL,
    };
  }

  // --- States ----------------------------------------------------------------------------------------------------------

  private withState(id: string, then: (state: StoredState) => RouteResponse): RouteResponse {
    const state = this.states.find((s) => s.body.id === id);
    return state ? then(state) : problem(EXAMPLES.StateNotFound);
  }

  private workflowStates(workflowId: string): Schemas['StateDefinition'][] {
    return this.states
      .filter((state) => state.body.workflow?.id === workflowId)
      .map(({ body }) => definitionOf(body))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  private stateList(url: URL): RouteResponse {
    const workflowId = url.searchParams.get('workflow_id');
    const items = this.states
      .filter((state) => workflowId === null || state.body.workflow?.id === workflowId)
      .map((state) => state.body)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id));
    return json(200, { items, next_cursor: null } satisfies Schemas['StateList']);
  }

  private createState(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.name !== 'string' || body.name.trim() === '' || !isObject(body.initial_value) || typeof body.value_type !== 'string') {
      return problem(EXAMPLES.InvalidData);
    }
    const name = body.name.trim();
    if (this.states.some((state) => state.body.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return problem(EXAMPLES.StateNameTaken);
    if (this.states.filter((state) => state.body.workflow?.id === workflow.id).length >= STATES_PER_WORKFLOW) return problem(EXAMPLES.TooManyStates);
    const at = iso(this.now());
    const created = {
      ...(body as unknown as Schemas['NewState']),
      name,
      description: typeof body.description === 'string' ? body.description : null,
      id: randomUUID(),
      workflow: { id: workflow.id, name: workflow.name },
      created_by: caller.user,
      created_at: at,
      updated_at: at,
      current: null,
      keys_count: null,
      lock: null,
    } as StateBody;
    this.states.push({ body: created, values: [], lines: [] });
    return json(201, created);
  }

  private updateState(state: StoredState, request: Request): RouteResponse {
    const body = readJson(request);
    if (!body) return problem(EXAMPLES.InvalidData);
    if (state.body.lock) return problem(EXAMPLES.StateLockedByExecution as unknown as ErrorBody);
    state.body = {
      ...state.body,
      ...(typeof body.name === 'string' ? { name: body.name.trim() } : {}),
      ...(typeof body.description === 'string' || body.description === null ? { description: body.description as string | null } : {}),
      ...(isObject(body.initial_value) ? { initial_value: body.initial_value as unknown as StateBody['initial_value'] } : {}),
      updated_at: iso(this.now()),
    };
    return json(200, state.body);
  }

  private valueList(state: StoredState, url: URL): RouteResponse {
    const search = url.searchParams.get('search') ?? '';
    const items = state.values.filter((value) => keyText(value.key).startsWith(search));
    return json(200, { items, next_cursor: null } satisfies Schemas['StateValueList']);
  }

  private statement(state: StoredState, url: URL): RouteResponse {
    const origins = url.searchParams.getAll('origin');
    const key = url.searchParams.get('key');
    const keyed = key === null ? null : (JSON.parse(key) as Record<string, string>);
    const items = state.lines
      .filter((line) => origins.length === 0 || origins.includes(line.origin.kind))
      .filter((line) => keyed === null || Object.entries(keyed).every(([part, value]) => line.key?.[part] === value));
    return json(200, { items, next_cursor: null } satisfies Schemas['StatementLineList']);
  }

  /** `POST …/adjustments`: the new value as a statement line, if the version the person saw is still the current one. */
  private adjust(state: StoredState, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.expected_version !== 'number' || typeof body.value !== 'string' || typeof body.reason !== 'string' || body.reason.trim() === '') {
      return problem(EXAMPLES.InvalidData);
    }
    const scale = state.body.scale ?? 0;
    const fraction = body.value.split('.')[1] ?? '';
    if (fraction.length > scale) return problem({ ...EXAMPLES.InvalidDataAdjustment, fields: { value: `Use no máximo ${String(scale)} casas.` } });
    const current = state.body.current;
    if (state.body.lock) return problem({ ...EXAMPLES.StateLocked, execution: { id: state.body.lock.execution_id } } as unknown as ErrorBody);
    const key = isObject(body.key) ? (body.key as Record<string, string>) : null;
    const row = state.values.find((value) => keyText(value.key) === keyText(key));
    if (!row && current === null) return problem(EXAMPLES.StateNotInitialized);
    if (!row) return problem(EXAMPLES.StateKeyNotFound);
    if (body.expected_version !== row.version) {
      return problem({ ...EXAMPLES.StateVersionConflict, current: { value: row.value, version: row.version } } as unknown as ErrorBody);
    }
    const at = iso(this.now());
    const line: StatementLine = {
      id: randomUUID(),
      state_id: state.body.id,
      key,
      version: row.version + 1,
      origin: {
        kind: 'adjustment',
        execution_id: null,
        result_key: null,
        record_key: null,
        cascade_simulation_id: typeof body.cascade_simulation_id === 'string' ? body.cascade_simulation_id : null,
      },
      before: row.value,
      after: body.value,
      at,
      by: caller.user,
      reason: body.reason,
    };
    state.lines.unshift(line);
    row.value = body.value;
    row.version = line.version;
    row.updated_at = at;
    if (state.body.key.length === 0) state.body.current = { value: line.after, version: line.version, updated_at: at };
    return json(201, line);
  }

  // --- Cascade ---------------------------------------------------------------------------------------------------------

  private startCascade(state: StoredState, request: Request): RouteResponse {
    const body = readJson(request);
    if (typeof body?.from_execution_id !== 'string' || typeof body.before_value !== 'string') return problem(EXAMPLES.InvalidData);
    if (state.body.id !== BUDGET_STATE_ID) return problem(EXAMPLES.CascadeNeedsTrace);
    const done = (body.from_execution_id === FIRST_EXECUTION_ID ? EXAMPLES.CascadeSimulationFirst : EXAMPLES.CascadeSimulationSecond) as unknown as Cascade;
    const id = randomUUID();
    const finished = { ...structuredClone(done), id, before_value: body.before_value };
    this.cascades.set(id, { done: finished, polls: 0 });
    return json(202, pendingOf(finished));
  }

  private cascade(id: string): RouteResponse {
    const found = this.cascades.get(id) ?? (id === EXAMPLES.CascadeSimulationSecond.id ? { done: EXAMPLES.CascadeSimulationSecond as unknown as Cascade, polls: 1 } : undefined);
    if (!found) return problem(EXAMPLES.CascadeSimulationNotFound);
    found.polls += 1;
    // The first read finds it still running; the next one finds it done (the front asks again every 2 s).
    return json(200, found.polls === 1 ? pendingOf(found.done) : found.done);
  }

  private cascadeRecords(id: string, index: string): RouteResponse {
    if (!this.cascades.has(id) && id !== EXAMPLES.CascadeSimulationSecond.id) return problem(EXAMPLES.CascadeSimulationNotFound);
    return Number(index) >= 1 ? json(200, EXAMPLES.CascadeRecordPage) : problem(EXAMPLES.CascadeStepNotFound);
  }

  // --- Executions ------------------------------------------------------------------------------------------------------

  private withExecution(id: string, then: (execution: Execution) => RouteResponse): RouteResponse {
    const found = executionExamples().find((execution) => execution.id === id);
    return found ? then(found) : problem(EXAMPLES.NotFound);
  }

  private definitionOf(execution: Execution): Definition {
    return execution.workflow_name === CAP_WORKFLOW ? capDefinition() : budgetDefinition();
  }
}

/** The state as the workflow route gives it (`StateDefinition`: without the value and the lock). */
function definitionOf(state: StateBody): Schemas['StateDefinition'] {
  return {
    id: state.id,
    name: state.name,
    description: state.description,
    value_type: state.value_type,
    scale: state.scale,
    key: state.key,
    initial_value: state.initial_value,
    workflow: state.workflow,
    created_by: state.created_by,
    created_at: state.created_at,
    updated_at: state.updated_at,
  };
}

/** A state the examples give, with the values by key and the statement it has in them. */
function seedState(body: StateBody, kind: 'budget' | 'cap'): StoredState {
  if (kind === 'budget') {
    const values = structuredClone(EXAMPLES.StateValuesBudget.items) as StateValue[];
    const lines = structuredClone(EXAMPLES.StatementPage.items) as unknown as StatementLine[];
    return { body, values, lines };
  }
  const values = structuredClone(EXAMPLES.StateValuesCap.items) as StateValue[];
  const lines = (structuredClone(EXAMPLES.StatementPage.items) as unknown as StatementLine[]).map((line, index) => ({
    ...line,
    state_id: body.id,
    key: { cliente_id: '1' },
    version: 10 - index,
  }));
  return { body, values, lines };
}

/** The canonical text of a key, to look the row up and to search by its start (`"2"`, `"(10, 2)"`). */
function keyText(key: Readonly<Record<string, string>> | null): string {
  if (key === null) return '';
  const parts = Object.values(key);
  return parts.length === 1 ? (parts[0] ?? '') : `(${parts.join(', ')})`;
}

/** The simulation as it is when it was just started: no step simulated yet. */
function pendingOf(done: Cascade): Cascade {
  return {
    ...structuredClone(done),
    status: 'pending',
    progress: { steps_done: 0, steps_total: done.progress.steps_total },
    finished_at: null,
    steps: done.steps.map((step) => ({ ...step, simulated: null, records: null })),
    simulated_final: null,
    proposed_adjustment: null,
  };
}

/** The executions the statement, the cascade and the "Abrir estado" of the panel reach: the contract's examples. */
function executionExamples(): Execution[] {
  const first = EXAMPLES.ExecutionBudgetCampaign as unknown as Execution;
  const second: Execution = structuredClone(first);
  second.id = SECOND_EXECUTION_ID;
  second.created_at = '2026-11-27T15:00:00Z';
  second.started_at = '2026-11-27T15:00:01Z';
  second.finished_at = '2026-11-27T15:00:12Z';
  if (second.state_application) {
    second.state_application = {
      ...second.state_application,
      states: second.state_application.states.map((applied) => ({ ...applied, before: '500.00', version_before: 50, version_after: 98 })),
    };
  }
  return [first, second, EXAMPLES.ExecutionApplyingState as unknown as Execution, EXAMPLES.ExecutionAwaitingState as unknown as Execution];
}

/** The records of an execution of the budget: the one of the example's trace. */
function recordList(): Schemas['ExecutionRecordList'] {
  const key = EXAMPLES.ExecutionRecordStandardBudget.record_key;
  return {
    items: [{ result_key: createHash('sha256').update(JSON.stringify(key)).digest('hex'), record_key: key, status: 'ok', error_node_id: null, error_code: null }],
    next_cursor: null,
  };
}

/** The shape the simulation needs (the backend checks the whole schema). */
function isDefinition(value: unknown): value is Definition {
  if (value === null || typeof value !== 'object') return false;
  const definition = value as Partial<Definition>;
  return (
    definition.schema_version === 6 &&
    definition.kind === 'batch' &&
    Array.isArray(definition.root?.inputs) &&
    Array.isArray(definition.root?.nodes) &&
    Array.isArray(definition.root?.output?.fields)
  );
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

const iso = (instant: number) => new Date(instant).toISOString();

function json(status: number, body: unknown): RouteResponse {
  return { status, contentType: 'application/json', body };
}

function problem(example: ErrorBody | Schemas['DraftConflictProblem'] | Schemas['DraftRunConflictProblem'] | Schemas['UnitRunRejectedProblem']): RouteResponse {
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

/** The run of a workflow without tests (`POST …/draft/test-runs`), on the revision sent. */
function emptyTestRun(request: Request): Schemas['TestRun'] {
  const revision = readJson(request)?.revision;
  return {
    target: { kind: 'draft', revision: typeof revision === 'number' ? revision : 0, version: null },
    ran_at: new Date(simulationNow()).toISOString(),
    summary: { total: 0, passed: 0, failed: 0, invalid: 0 },
    results: [],
  };
}
