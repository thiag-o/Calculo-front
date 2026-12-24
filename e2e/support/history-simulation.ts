// Epic 8 simulated API (pnpm e2e): the catalog of the "Campanha de referência — histórico" and its two workflows ("Campanha de
// referência", before the history, and "Campanha de referência — histórico", with the Multiple block and its rules), with the
// draft, the analysis, the preview and "Calcular" by record, in memory, one per test. The analysis reads the names each
// formula writes (history-campaign.ts); the preview and "Calcular" answer with the contract's examples of the history campaign,
// in the node ids of the saved draft. It answers only `/v1/workflows...`, `/v1/formula-language`, `/v1/datasets...`, the bell
// and the schedules; the others (session, sign-in, preflight) go on to the epic 2 simulation, which keeps the session
// (`route.fallback()`).
//
// Answers like the contract (../backend/contracts/openapi.yaml): optimistic revision of the draft (`409 draft_conflict`), the
// preview and "Calcular" only on the saved draft (`409 draft_conflict` for an older revision), `404 record_not_found`,
// `workflows.edit` on the mutations, `workflows.edit` or `simulations.run` on the preview and "Calcular", and `connections.view`
// on the catalog.
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Request, Response, Route } from '@playwright/test';
import { EXAMPLES, type ErrorBody, type Schemas, type Session } from './contract';
import { notificationPage } from './needs-action';
import {
  analyze,
  BASE_WORKFLOW,
  baseDefinition,
  datasetBody,
  HISTORY_CATALOG,
  HISTORY_WORKFLOW,
  historyDefinition,
  historyPreview,
  historyUnitRun,
  variablesOf,
} from './history-campaign';
import { API_ROUTES, isApiCall } from './simulated-api';
import { simulationNow } from './simulation-clock';

type Definition = Schemas['WorkflowDefinition'];
type UserRef = Schemas['UserRef'];
type Analysis = Schemas['Analysis'];

const CSRF_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAMPLE_MAX = 100;
const DEFAULT_SAMPLE = 20;
/** Who created the workflows in the backend: `prepare-local`, with the demonstration Admin. */
const PREPARE_LOCAL: UserRef = { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' };

interface StoredWorkflow {
  id: string;
  name: string;
  objective: string | null;
  createdAt: number;
  updatedAt: number;
  draft: { revision: number; definition: Definition; analysis: Analysis; updatedAt: number };
}

interface Caller {
  permissions: ReadonlySet<string>;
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

export class HistorySimulation {
  readonly unexpected: string[] = [];
  readonly calls: ReceivedCall[] = [];

  private readonly workflows: StoredWorkflow[] = [];
  private readonly sessions = new Map<BrowserContext, Promise<Caller | null>>();

  constructor(
    private readonly shellOrigin: string,
    private readonly now: () => number = simulationNow,
  ) {
    const created = this.now() - 60 * 60 * 1000;
    const add = (name: string, objective: string, definition: Definition, revision: number) =>
      this.workflows.push({
        id: randomUUID(),
        name,
        objective,
        createdAt: created,
        updatedAt: created,
        draft: { revision, definition, analysis: analyze(definition), updatedAt: created },
      });
    add(BASE_WORKFLOW, 'Pontos por item de nota fiscal: a campanha de referência dos épicos 5 a 9.', baseDefinition(), 1);
    add(HISTORY_WORKFLOW, 'A campanha de referência com o histórico de pontuações do cliente (épico 8).', historyDefinition(), 2);
  }

  /** The definition saved in the draft of a workflow (a copy), for the tests to check what the editor wrote. */
  savedDefinition(name: string): Definition | undefined {
    const found = this.workflows.find((workflow) => workflow.name === name);
    return found ? structuredClone(found.draft.definition) : undefined;
  }

  async install(page: Page): Promise<void> {
    const context = page.context();
    page.on('response', (response) => this.watchSession(response, context));
    await page.route(API_ROUTES, (route) => (isApiCall(route, this.shellOrigin) ? this.respond(route, context) : route.fallback()));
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
        .then((session: Session) => ({ permissions: new Set(session.permissions) }))
        .catch(() => null),
    );
  }

  private async respond(route: Route, context: BrowserContext): Promise<void> {
    const request = route.request();
    const method = request.method().toUpperCase();
    const url = new URL(request.url());
    const parts = url.pathname.split('/');
    if (method === 'OPTIONS' || !['workflows', 'formula-language', 'datasets', 'notifications', 'schedules'].includes(parts[2] ?? '')) {
      await route.fallback();
      return;
    }
    let id: string | undefined;
    if (parts.length >= 4) {
      id = parts[3];
      parts[3] = '{id}';
    }
    const key = `${method} ${parts.join('/')}`;
    this.calls.push({ method, path: url.pathname, body: readJson(request) ?? null });
    const response =
      id !== undefined && !UUID.test(id)
        ? problem(EXAMPLES.InvalidDataId)
        : await this.authenticated(method, request, context, (caller) => this.handle(key, id ?? '', url, request, caller));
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
    if (CSRF_METHODS.has(method)) {
      const cookies = await context.cookies(new URL(request.url()).origin);
      const session = cookies.find((cookie) => cookie.name === 'fc_session');
      const csrf = cookies.find((cookie) => cookie.name === 'fc_csrf');
      if (!session) return problem(EXAMPLES.NoSession);
      if (csrf === undefined || request.headers()['x-csrf-token'] !== csrf.value) return problem(EXAMPLES.InvalidCsrf);
    }
    return then(caller);
  }

  private handle(route: string, id: string, url: URL, request: Request, caller: Caller): RouteResponse {
    const can = (...permissions: string[]) => permissions.some((permission) => caller.permissions.has(permission));
    const view = can('workflows.view') ? null : problem(EXAMPLES.NoPermission);
    const edit = can('workflows.edit') ? null : problem(EXAMPLES.NoPermission);
    const run = can('workflows.edit', 'simulations.run') ? null : problem(EXAMPLES.NoPermission);
    const catalog = can('connections.view') ? null : problem(EXAMPLES.NoPermission);
    switch (route) {
      case 'GET /v1/formula-language':
        return view ?? json(200, EXAMPLES.FormulaLanguage);
      case 'GET /v1/datasets':
        return catalog ?? json(200, { items: HISTORY_CATALOG.map(datasetBody) } satisfies Schemas['DatasetList']);
      case 'GET /v1/datasets/{id}': {
        const found = HISTORY_CATALOG.find((each) => each.id === id);
        return catalog ?? (found ? json(200, datasetBody(found)) : problem(EXAMPLES.NotFound));
      }
      case 'GET /v1/datasets/{id}/variables': {
        const found = HISTORY_CATALOG.find((each) => each.id === id);
        return catalog ?? (found ? json(200, { items: variablesOf(found) } satisfies Schemas['VariableList']) : problem(EXAMPLES.NotFound));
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
        return view ?? this.list(url);
      // The Overview of a batch workflow reads its uses (C9): nothing uses these.
      case 'GET /v1/workflows/{id}/usages':
        return view ?? json(200, { latest_version: null, items: [] } satisfies Schemas['WorkflowUsages']);
      case 'GET /v1/workflows/{id}':
        return view ?? this.withWorkflow(id, (w) => json(200, this.workflowBody(w)));
      case 'GET /v1/workflows/{id}/draft':
        return view ?? this.withWorkflow(id, (w) => json(200, this.draftBody(w)));
      case 'PUT /v1/workflows/{id}/draft':
        return edit ?? this.withWorkflow(id, (w) => this.saveDraft(w, request));
      // The analysis of a frozen definition is also read by who debugs a record (D67): `workflows.edit` or `traces.view`.
      case 'POST /v1/workflows/{id}/draft/analysis':
        return (can('workflows.edit', 'traces.view') ? null : problem(EXAMPLES.NoPermission)) ?? this.withWorkflow(id, () => this.analysis(request));
      case 'POST /v1/workflows/{id}/draft/test-runs':
        // The editor runs the tests by itself on open and after each save (E10-26); the seeded workflows have no tests.
        return view ?? this.withWorkflow(id, () => json(200, emptyTestRun(request)));
      case 'POST /v1/workflows/{id}/draft/previews':
        return run ?? this.withWorkflow(id, (w) => this.preview(w, request));
      case 'POST /v1/workflows/{id}/draft/unit-runs':
        return run ?? this.withWorkflow(id, (w) => this.unitRun(w, request));
      default:
        this.unexpected.push(route);
        return problem({ type: 'about:blank', title: 'Rota fora da simulação', status: 501, detail: route, code: 'route_not_simulated' });
    }
  }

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
    workflow.draft = { revision: workflow.draft.revision + 1, definition: { ...definition, schema_version: 8 }, analysis: analyze(definition), updatedAt: now };
    workflow.updatedAt = now;
    return json(200, this.draftBody(workflow));
  }

  private analysis(request: Request): RouteResponse {
    const definition = readJson(request)?.definition;
    return isDefinition(definition) ? json(200, analyze(definition)) : problem(EXAMPLES.InvalidData);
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
    return this.runnable(workflow, body?.revision) ?? json(200, historyPreview(workflow.draft.definition));
  }

  private unitRun(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const key = body?.record_key;
    if (key === null || typeof key !== 'object' || Array.isArray(key)) return problem(EXAMPLES.InvalidData);
    const refused = this.runnable(workflow, body?.revision);
    if (refused) return refused;
    const run = historyUnitRun(workflow.draft.definition, key as Record<string, unknown>);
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
}

/** The shape the simulation needs (the backend checks the whole schema). */
function isDefinition(value: unknown): value is Definition {
  if (value === null || typeof value !== 'object') return false;
  const definition = value as Partial<Definition>;
  return (
    (definition.schema_version === 7 || definition.schema_version === 8) &&
    definition.kind === 'batch' &&
    Array.isArray(definition.root?.inputs) &&
    Array.isArray(definition.root?.nodes) &&
    Array.isArray(definition.root?.output?.fields)
  );
}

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
    return body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : undefined;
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
