// Epic 10 simulated API (pnpm e2e): the catalog and the "Campanha de referência — versões" (versions-campaign.ts), with its v1
// published and its five tests, the versions (send for review, approve, return, publish), the tests of the workflow (list, create,
// update with the justification, delete, history), the runs of the tests on the draft and on a version, the proposal of a test, the
// description and the text diff (with the Markdown), the batch on the published version, the configuration audit, the
// versions of the tenant (Revisões and "Precisa de você") and the bell, in memory, one per test. The answers are the contract's
// examples (contract.ts); what the examples cannot tell (the outcome of T1 for the multiplier the editor wrote) is derived in
// versions-campaign.ts. It answers the routes below and keeps the session out of it: sign-in, session and preflight go on to
// the epic 2 simulation (`route.fallback()`).
//
// Answers like the contract (../backend/contracts/openapi.yaml): optimistic revision of the draft (`409 draft_conflict`), the
// tests that must pass to send (`409 test_cases_failing`) and to approve (`409 test_cases_failing`), one open version at a time
// (`409 version_open`), the order of the decisions (`409 version_not_in_review`, `409 version_not_approved`), the justification
// when the expected output changes (`422 justification_required`), the batch only on the published version (`409
// no_published_version`, `409 published_version_changed`) and the permission of each route.
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Request, Response, Route } from '@playwright/test';
import { EXAMPLES, type Schemas, type Session } from './contract';
import { datasetBody } from './history-campaign';
import { API_ROUTES, isApiCall } from './simulated-api';
import { STATES_CATALOG, analyzeWithStates, previewWithStates, statesVariablesOf, unitRunWithStates } from './states-campaign';
import {
  VERSIONS_WORKFLOW,
  VERSIONS_WORKFLOW_ID,
  describe,
  describeMarkdown,
  diffOf,
  expectedOf,
  runTests,
  seedTestCases,
  versionsDefinition,
} from './versions-campaign';

type Definition = Schemas['WorkflowDefinition'];
type UserRef = Schemas['UserRef'];
type Analysis = Schemas['Analysis'];
type TestCase = Schemas['TestCase'];
type TestRun = Schemas['TestRun'];
type Version = Schemas['WorkflowVersion'];
type Execution = Schemas['Execution'];
type Notification = Schemas['Notification'];
type ConfigurationEvent = Schemas['ConfigurationEvent'];
type TestChange = Schemas['TestCaseChange'];

const CSRF_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Who created the workflow in the backend: `prepare-local`, with the demonstration Admin. */
const PREPARE_LOCAL: UserRef = { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' };

interface StoredVersion {
  body: Version;
  /** The definition frozen when it was sent (a copy of the draft), and the tests as they were then. */
  definition: Definition;
  tests: TestCase[];
  /** The run recorded by the last decision (the one the screen reads), with its trace. */
  run: TestRun;
}

interface Caller {
  permissions: ReadonlySet<string>;
  user: UserRef;
}

interface RouteResponse {
  status: number;
  contentType: 'application/json' | 'application/problem+json' | 'text/markdown';
  body: unknown;
  headers?: Record<string, string>;
}

/** A request the shell sent to the routes of this simulation (method, path and body), for the tests to check what went. */
export interface ReceivedCall {
  method: string;
  path: string;
  body: unknown;
}

const KNOWN_ROUTES = ['workflows', 'formula-language', 'datasets', 'notifications', 'schedules', 'versions', 'executions', 'audit'];

export class VersionsSimulation {
  readonly unexpected: string[] = [];
  readonly calls: ReceivedCall[] = [];

  private draft: { revision: number; definition: Definition; analysis: Analysis; updatedAt: number };
  private readonly versions: StoredVersion[] = [];
  private tests: TestCase[] = seedTestCases();
  private readonly changes: TestChange[] = [];
  /** The origin of the test of each change (the snapshot of a change has only the name and the line). */
  private readonly origins = new Map<string, TestCase['origin']>();
  private readonly events: ConfigurationEvent[] = [];
  private readonly alerts: Notification[] = [];
  private readonly executions: Execution[] = [];
  private readonly sessions = new Map<BrowserContext, Promise<Caller | null>>();
  private readonly createdAt: number;

  constructor(
    private readonly shellOrigin: string,
    private readonly now: () => number = Date.now,
  ) {
    this.createdAt = this.now() - 2 * 60 * 60 * 1000;
    const definition = versionsDefinition();
    this.draft = { revision: EXAMPLES.WorkflowVersionsCampaign.draft.revision, definition, analysis: analyzeWithStates(definition, []), updatedAt: this.createdAt };
    // The v1, published by Bruno when the workflow was created: what the lots run until the v2 is published.
    const v1: Version = {
      ...(structuredClone(EXAMPLES.WorkflowVersionPublished) as unknown as Version),
      number: 1,
      message: 'Primeira versão',
      draft_revision: 12,
      base_version: null,
      submitted_at: iso(this.createdAt),
      published_at: iso(this.createdAt),
      published_by: PREPARE_LOCAL,
      submitted_by: PREPARE_LOCAL,
      decision: { kind: 'approved', by: PREPARE_LOCAL, at: iso(this.createdAt), reason: null },
      test_changes: { total: 0, client_expected_changed: 0 },
    };
    const run = runTests(this.tests, definition, { kind: 'version', revision: 12, version: 1 }, iso(this.createdAt), true);
    v1.test_run = { ran_at: run.ran_at, ...run.summary };
    this.versions.push({ body: v1, definition: structuredClone(definition), tests: structuredClone(this.tests), run });
  }

  /** The definition saved in the draft (a copy), for the tests to check what the editor wrote. */
  savedDefinition(): Definition {
    return structuredClone(this.draft.definition);
  }

  /** The versions as the API has them now (copies), newest first. */
  versionList(): Version[] {
    return structuredClone(this.versions.map((stored) => stored.body)).sort((a, b) => b.number - a.number);
  }

  /** The tests as the API has them now (a copy). */
  testList(): TestCase[] {
    return structuredClone(this.tests);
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
    // The ids in the path, in order: `{id}` (or `{test_id}`), then the number of the version.
    const ids: string[] = [];
    const key = parts.map((part, index) => {
      if (index < 3) return part;
      if (UUID.test(part)) {
        ids.push(part);
        return parts[index - 1] === 'test-cases' ? '{test_id}' : '{id}';
      }
      if (/^\d+$/.test(part) && parts[index - 1] === 'versions') {
        ids.push(part);
        return '{number}';
      }
      return part;
    });
    // `GET /v1/executions/{id}`, `GET /v1/datasets/{id}`… with an id that is not a UUID is a `422`; the ones the simulation keeps do not.
    const routeKey = `${method} ${key.join('/')}`;
    this.calls.push({ method, path: url.pathname, body: readJson(request) ?? null });
    const response = await this.authenticated(method, request, context, (caller) => this.handle(routeKey, ids, url, request, caller));
    await route.fulfill({
      status: response.status,
      headers: {
        'access-control-allow-origin': request.headers().origin ?? this.shellOrigin,
        'access-control-allow-credentials': 'true',
        'access-control-expose-headers': 'Content-Disposition',
        vary: 'Origin',
        ...(response.body === undefined ? {} : { 'content-type': response.contentType }),
        ...response.headers,
      },
      body: response.body === undefined ? undefined : typeof response.body === 'string' ? response.body : JSON.stringify(response.body),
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

  private handle(route: string, ids: string[], url: URL, request: Request, caller: Caller): RouteResponse {
    const can = (...permissions: string[]) => permissions.some((permission) => caller.permissions.has(permission));
    const denied = (...permissions: string[]) => (can(...permissions) ? null : problem(EXAMPLES.NoPermission));
    const [id = '', second = ''] = ids;
    const number = Number(second);
    const workflowId = (then: () => RouteResponse) => (id === VERSIONS_WORKFLOW_ID ? then() : problem(EXAMPLES.NotFound));
    const version = (then: (stored: StoredVersion) => RouteResponse) =>
      workflowId(() => {
        const stored = this.versions.find((each) => each.body.number === number);
        return stored ? then(stored) : problem(EXAMPLES.VersionNotFound);
      });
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
      case 'GET /v1/schedules':
        return json(200, { items: [], next_cursor: null });
      case 'GET /v1/notifications':
        return json(200, this.notifications());
      case 'GET /v1/workflows':
        return denied('workflows.view') ?? this.list(url);
      case 'GET /v1/workflows/{id}':
        return denied('workflows.view') ?? workflowId(() => json(200, this.workflowBody()));
      case 'GET /v1/workflows/{id}/draft':
        return denied('workflows.view') ?? workflowId(() => json(200, this.draftBody()));
      case 'PUT /v1/workflows/{id}/draft':
        return denied('workflows.edit') ?? workflowId(() => this.saveDraft(request));
      case 'POST /v1/workflows/{id}/draft/analysis':
        return denied('workflows.edit') ?? workflowId(() => this.analysis(request));
      case 'POST /v1/workflows/{id}/draft/previews':
        return denied('workflows.edit', 'simulations.run') ?? workflowId(() => this.preview(request));
      case 'POST /v1/workflows/{id}/draft/unit-runs':
        return denied('workflows.edit', 'simulations.run') ?? workflowId(() => this.unitRun(this.draft.definition, request, this.draft.revision));
      case 'GET /v1/workflows/{id}/states':
        return denied('workflows.view') ?? workflowId(() => json(200, { items: [] } satisfies Schemas['StateDefinitionList']));
      // --- Tests of the workflow ---
      case 'GET /v1/workflows/{id}/test-cases':
        return denied('workflows.view') ?? workflowId(() => json(200, { items: this.tests, next_cursor: null }));
      case 'POST /v1/workflows/{id}/test-cases':
        return denied('test_cases.edit') ?? workflowId(() => this.createTest(request, caller));
      case 'PUT /v1/workflows/{id}/test-cases/{test_id}':
        return workflowId(() => this.updateTest(ids[1] ?? '', request, caller));
      case 'DELETE /v1/workflows/{id}/test-cases/{test_id}':
        return workflowId(() => this.deleteTest(ids[1] ?? '', request, caller));
      case 'GET /v1/workflows/{id}/reference-files':
        return denied('workflows.view') ?? workflowId(() => json(200, { items: [] }));
      case 'GET /v1/workflows/{id}/test-cases/{test_id}/changes':
        return denied('workflows.view') ?? workflowId(() => json(200, { items: this.changes.filter((change) => change.test_case_id === ids[1]).reverse(), next_cursor: null }));
      case 'POST /v1/workflows/{id}/test-cases/line-analysis':
        return denied('test_cases.edit', 'client_test_cases.edit') ?? workflowId(() => json(200, { ...structuredClone(EXAMPLES.TestLineAnalysis), problems: [] }));
      case 'POST /v1/workflows/{id}/test-cases/proposals':
        return denied('test_cases.edit') ?? workflowId(() => json(200, EXAMPLES.TestCaseProposalRecord));
      case 'POST /v1/workflows/{id}/draft/test-runs':
        return denied('workflows.view') ?? workflowId(() => this.draftTestRun(request));
      // --- Versions ---
      case 'GET /v1/workflows/{id}/versions':
        return denied('workflows.view') ?? workflowId(() => json(200, { items: this.versionList(), next_cursor: null } satisfies Schemas['WorkflowVersionList']));
      case 'POST /v1/workflows/{id}/versions':
        return denied('versions.submit') ?? workflowId(() => this.submit(request, caller));
      case 'GET /v1/workflows/{id}/versions/{number}':
        return denied('workflows.view') ?? version((stored) => json(200, stored.body));
      case 'GET /v1/workflows/{id}/versions/{number}/definition':
        return denied('workflows.view') ?? version((stored) => json(200, { draft_revision: stored.body.draft_revision, definition: stored.definition } satisfies Schemas['WorkflowVersionDefinition']));
      case 'GET /v1/workflows/{id}/versions/{number}/test-results':
        return denied('workflows.view') ?? version((stored) => json(200, { ...stored.run, results: stored.run.results.map((result) => ({ ...result, trace: null })) }));
      case 'POST /v1/workflows/{id}/versions/{number}/test-runs':
        return denied('workflows.view') ?? version((stored) => json(200, this.versionRun(stored, true)));
      case 'POST /v1/workflows/{id}/versions/{number}/approval':
        return denied('versions.approve') ?? version((stored) => this.approve(stored, caller));
      case 'POST /v1/workflows/{id}/versions/{number}/return':
        return denied('versions.approve') ?? version((stored) => this.giveBack(stored, request, caller));
      case 'POST /v1/workflows/{id}/versions/{number}/publication':
        return denied('versions.publish') ?? version((stored) => this.publish(stored, caller));
      case 'POST /v1/workflows/{id}/versions/{number}/unit-runs':
        return denied('workflows.edit', 'simulations.run') ?? version((stored) => this.unitRun(stored.definition, request, null));
      case 'GET /v1/workflows/{id}/versions/{number}/description':
        return denied('workflows.view') ?? version((stored) => json(200, describe(stored.definition, versionTarget(stored.body), stored.tests)));
      case 'GET /v1/workflows/{id}/versions/{number}/description/markdown':
        return denied('workflows.view') ?? version((stored) => markdown(describeMarkdown(stored.definition, versionTarget(stored.body))));
      case 'GET /v1/workflows/{id}/versions/{number}/diff':
        return denied('workflows.view') ?? version((stored) => json(200, this.versionDiff(stored)));
      case 'GET /v1/workflows/{id}/draft/description':
        return denied('workflows.view') ?? workflowId(() => json(200, describe(this.draft.definition, this.draftTarget(), this.tests)));
      case 'GET /v1/workflows/{id}/draft/description/markdown':
        return denied('workflows.view') ?? workflowId(() => markdown(describeMarkdown(this.draft.definition, this.draftTarget())));
      case 'GET /v1/workflows/{id}/draft/diff':
        return denied('workflows.view') ?? workflowId(() => json(200, this.draftDiff()));
      case 'GET /v1/versions':
        return denied('workflows.view') ?? this.tenantVersions(url);
      // --- Executions (the batch on the published version) ---
      case 'POST /v1/workflows/{id}/executions':
        return denied('executions.trigger') ?? workflowId(() => this.trigger(request, caller));
      case 'GET /v1/executions':
        return denied('executions.view') ?? json(200, { items: [...this.executions].reverse(), next_cursor: null } satisfies Schemas['ExecutionList']);
      case 'GET /v1/executions/{id}': {
        const found = this.executions.find((each) => each.id === id);
        return denied('executions.view') ?? (found ? json(200, found) : problem(EXAMPLES.NotFound));
      }
      case 'GET /v1/audit/configuration-events':
        return denied('audit.view') ?? this.auditEvents(url);
      default:
        this.unexpected.push(route);
        return problem({ type: 'about:blank', title: 'Rota fora da simulação', status: 501, detail: route, code: 'route_not_simulated' });
    }
  }

  // --- Workflow and draft ----------------------------------------------------------------------------------------------------

  private published(): StoredVersion | undefined {
    return this.versions.find((stored) => stored.body.status === 'published');
  }

  private open(): StoredVersion | undefined {
    return this.versions.find((stored) => stored.body.status === 'in_review' || stored.body.status === 'approved');
  }

  private list(url: URL): RouteResponse {
    const name = url.searchParams.get('name')?.trim().toLocaleLowerCase('pt-BR') ?? '';
    const items = VERSIONS_WORKFLOW.toLocaleLowerCase('pt-BR').includes(name) ? [this.summary()] : [];
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowList']);
  }

  private summary(): Schemas['WorkflowSummary'] {
    const count = (nodes: Definition['root']['nodes']): number => nodes.reduce((total, node) => total + 1 + (node.type === 'group' ? count(node.nodes) : 0), 0);
    const published = this.published()?.body;
    const open = this.open()?.body;
    return {
      id: VERSIONS_WORKFLOW_ID,
      name: VERSIONS_WORKFLOW,
      objective: EXAMPLES.WorkflowVersionsCampaign.objective,
      kind: 'batch',
      updated_at: iso(this.draft.updatedAt),
      updated_by: PREPARE_LOCAL,
      draft: {
        revision: this.draft.revision,
        updated_at: iso(this.draft.updatedAt),
        updated_by: PREPARE_LOCAL,
        node_count: count(this.draft.definition.root.nodes),
        problem_count: this.draft.analysis.problems.length,
      },
      published_version:
        published?.published_at && published.published_by
          ? { number: published.number, message: published.message, published_at: published.published_at, published_by: published.published_by }
          : null,
      open_version: open ? { number: open.number, status: open.status === 'approved' ? 'approved' : 'in_review' } : null,
    };
  }

  private workflowBody(): Schemas['Workflow'] {
    return { ...this.summary(), created_at: iso(this.createdAt), created_by: PREPARE_LOCAL, test_case_count: this.tests.length };
  }

  private draftBody(): Schemas['Draft'] {
    return {
      workflow_id: VERSIONS_WORKFLOW_ID,
      revision: this.draft.revision,
      definition: this.draft.definition,
      ...this.draft.analysis,
      updated_at: iso(this.draft.updatedAt),
      updated_by: PREPARE_LOCAL,
    };
  }

  private draftTarget(): Schemas['DefinitionTarget'] {
    return { kind: 'draft', revision: this.draft.revision, version: null };
  }

  private saveDraft(request: Request): RouteResponse {
    const body = readJson(request);
    const definition = body?.definition;
    if (typeof body?.revision !== 'number' || !isDefinition(definition)) return problem(EXAMPLES.InvalidData);
    if (body.revision !== this.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: this.draft.revision });
    this.draft = { revision: this.draft.revision + 1, definition, analysis: analyzeWithStates(definition, []), updatedAt: this.now() };
    return json(200, this.draftBody());
  }

  private analysis(request: Request): RouteResponse {
    const definition = readJson(request)?.definition;
    return isDefinition(definition) ? json(200, analyzeWithStates(definition, [])) : problem(EXAMPLES.InvalidData);
  }

  private runnable(revision: unknown): RouteResponse | null {
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== this.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: this.draft.revision });
    return null;
  }

  private preview(request: Request): RouteResponse {
    const body = readJson(request);
    const refused = this.runnable(body?.revision);
    return refused ?? json(200, previewWithStates(this.draft.definition, []));
  }

  /** "Calcular" on the draft (`revision` checked) or on a version (`revision` null: the version is frozen). */
  private unitRun(definition: Definition, request: Request, revision: number | null): RouteResponse {
    const body = readJson(request);
    const key = body?.record_key;
    if (key === null || typeof key !== 'object' || Array.isArray(key)) return problem(EXAMPLES.InvalidData);
    const refused = revision === null ? null : this.runnable(body?.revision);
    if (refused) return refused;
    const run = unitRunWithStates(definition, [], key as Record<string, unknown>);
    return run ? json(200, run) : problem(EXAMPLES.RecordNotFound);
  }

  // --- Tests ---------------------------------------------------------------------------------------------------------------

  private draftTestRun(request: Request): RouteResponse {
    const revision = readJson(request)?.revision;
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== this.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: this.draft.revision });
    return json(200, runTests(this.tests, this.draft.definition, this.draftTarget(), iso(this.now()), true));
  }

  private versionRun(stored: StoredVersion, withTrace: boolean): TestRun {
    return runTests(stored.tests, stored.definition, versionTarget(stored.body), iso(this.now()), withTrace);
  }

  private mayEdit(test: TestCase, caller: Caller): RouteResponse | null {
    const permission = test.origin === 'client' ? 'client_test_cases.edit' : 'test_cases.edit';
    if (caller.permissions.has(permission)) return null;
    return problem(test.origin === 'client' ? EXAMPLES.NoPermissionClientTestCase : EXAMPLES.NoPermission);
  }

  private createTest(request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.name !== 'string' || body.name.trim() === '' || typeof body.line !== 'string' || !body.line.includes('=>')) return problem(EXAMPLES.InvalidData);
    const name = body.name.trim();
    if (this.tests.some((test) => test.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return problem(EXAMPLES.TestCaseNameTaken);
    const at = iso(this.now());
    const created: TestCase = {
      id: randomUUID(),
      workflow_id: VERSIONS_WORKFLOW_ID,
      name,
      origin: 'configurator',
      line: body.line,
      source_file: null,
      revision: 1,
      created_by: caller.user,
      created_at: at,
      updated_by: caller.user,
      updated_at: at,
    };
    this.tests.push(created);
    this.tests.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    this.record(created, 'created', null, caller, false, null, 'workflow_test_case_created');
    return json(201, created);
  }

  private updateTest(testId: string, request: Request, caller: Caller): RouteResponse {
    const test = this.tests.find((each) => each.id === testId);
    if (!test) return problem(EXAMPLES.TestCaseNotFound);
    const refused = this.mayEdit(test, caller);
    if (refused) return refused;
    const body = readJson(request);
    if (typeof body?.expected_revision !== 'number' || typeof body.name !== 'string' || typeof body.line !== 'string' || !body.line.includes('=>')) return problem(EXAMPLES.InvalidData);
    if (body.expected_revision !== test.revision) return problem(EXAMPLES.TestCaseConflict);
    const before = structuredClone(test);
    const changed = !sameOutputs(before.line, body.line);
    const justification = typeof body.justification === 'string' && body.justification.trim() !== '' ? body.justification.trim() : null;
    if (changed && justification === null) return problem(EXAMPLES.JustificationRequired);
    test.name = body.name.trim();
    test.line = body.line;
    test.revision += 1;
    test.updated_by = caller.user;
    test.updated_at = iso(this.now());
    this.record(test, 'updated', before, caller, changed, changed ? justification : null, 'workflow_test_case_updated');
    return json(200, test);
  }

  private deleteTest(testId: string, request: Request, caller: Caller): RouteResponse {
    const test = this.tests.find((each) => each.id === testId);
    if (!test) return problem(EXAMPLES.TestCaseNotFound);
    const refused = this.mayEdit(test, caller);
    if (refused) return refused;
    const justification = readJson(request)?.justification;
    if (typeof justification !== 'string' || justification.trim() === '') return problem(EXAMPLES.JustificationRequired);
    this.tests = this.tests.filter((each) => each.id !== testId);
    this.record(test, 'deleted', test, caller, false, justification.trim(), 'workflow_test_case_deleted');
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  /** Writes the change to the history of the test and the event to the configuration audit. */
  private record(test: TestCase, kind: TestChange['kind'], before: TestCase | null, caller: Caller, expectedChanged: boolean, justification: string | null, type: ConfigurationEvent['type']): void {
    const at = iso(this.now());
    const snapshot = (value: TestCase) => ({ test_case_id: value.id, name: value.name, origin: value.origin, line: value.line });
    const change: TestChange = {
      id: randomUUID(),
      test_case_id: test.id,
      kind,
      before: before ? snapshot(before) : null,
      after: kind === 'deleted' ? null : snapshot(test),
      expected_changed: expectedChanged,
      justification,
      by: caller.user,
      at,
    };
    this.changes.push(change);
    this.origins.set(change.id, test.origin);
    this.events.unshift({
      id: randomUUID(),
      occurred_at: at,
      type,
      entity: 'workflow',
      entity_id: VERSIONS_WORKFLOW_ID,
      entity_label: test.name,
      user: caller.user,
      detail: { before: change.before, after: change.after ? { ...change.after, expected_changed: expectedChanged, justification } : null },
    } as ConfigurationEvent);
  }

  // --- Versions --------------------------------------------------------------------------------------------------------------

  private submit(request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.revision !== 'number' || typeof body.message !== 'string' || body.message.trim() === '' || body.message.length > 200) return problem(EXAMPLES.InvalidData);
    if (body.revision !== this.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: this.draft.revision });
    const open = this.open();
    if (open) return problem({ ...EXAMPLES.VersionOpen, detail: `A versão ${String(open.body.number)} ainda está em revisão (ou aprovada sem publicar). Decida-a antes de enviar outra.`, open_version: { number: open.body.number, status: open.body.status === 'approved' ? 'approved' : 'in_review' } });
    if (this.draft.analysis.problems.length > 0) return problem(EXAMPLES.VersionDraftHasProblems);
    const run = runTests(this.tests, this.draft.definition, this.draftTarget(), iso(this.now()), true);
    if (run.summary.failed + run.summary.invalid > 0) {
      return problem({
        ...EXAMPLES.TestCasesFailing,
        test_run: { ...run.summary, failing_test_case_ids: run.results.filter((result) => result.outcome !== 'passed').map((result) => result.test_case_id) },
      });
    }
    const base = this.published()?.body ?? null;
    const at = iso(this.now());
    const number = Math.max(...this.versions.map((stored) => stored.body.number)) + 1;
    const created: Version = {
      ...(structuredClone(EXAMPLES.WorkflowVersionInReview) as unknown as Version),
      number,
      status: 'in_review',
      message: body.message.trim(),
      draft_revision: this.draft.revision,
      base_version: base?.number ?? null,
      submitted_by: caller.user,
      submitted_at: at,
      decision: null,
      test_run: { ran_at: at, ...run.summary },
      test_changes: this.testChangesSince(base),
    };
    this.versions.push({ body: created, definition: structuredClone(this.draft.definition), tests: structuredClone(this.tests), run: { ...run, target: { kind: 'version', revision: this.draft.revision, version: number } } });
    this.alert('version_submitted', 'Versão enviada para revisão', `${caller.user.name} enviou a versão ${String(number)} de ${VERSIONS_WORKFLOW}.`, number);
    this.event('workflow_version_submitted', caller, { number, status: 'in_review' }, null);
    return json(201, created);
  }

  /** The changes to the tests since the version the new one is based on was published: what the reviewer must look at. */
  private testChangesSince(base: Version | null): NonNullable<Version['test_changes']> {
    const since = base?.published_at ?? '';
    const made = this.changes.filter((change) => change.at > since);
    const client = made.filter((change) => change.expected_changed && this.originOf(change) === 'client').length;
    return { total: made.length, client_expected_changed: client };
  }

  private originOf(change: TestChange): TestCase['origin'] {
    return this.origins.get(change.id) ?? 'configurator';
  }

  private approve(stored: StoredVersion, caller: Caller): RouteResponse {
    if (stored.body.status !== 'in_review') return problem(EXAMPLES.VersionNotInReview);
    const run = this.versionRun(stored, true);
    if (run.summary.failed + run.summary.invalid > 0) return problem(EXAMPLES.TestCasesFailingApproval);
    const at = iso(this.now());
    stored.run = run;
    stored.body = { ...stored.body, status: 'approved', decision: { kind: 'approved', by: caller.user, at, reason: null }, test_run: { ran_at: at, ...run.summary } };
    this.event('workflow_version_approved', caller, { number: stored.body.number, status: 'in_review' }, { number: stored.body.number, status: 'approved', tests: { total: run.summary.total, passed: run.summary.passed } });
    return json(200, stored.body);
  }

  private giveBack(stored: StoredVersion, request: Request, caller: Caller): RouteResponse {
    const reason = readJson(request)?.reason;
    if (typeof reason !== 'string' || reason.trim() === '' || reason.length > 500) return problem(EXAMPLES.InvalidData);
    if (stored.body.status !== 'in_review') return problem(EXAMPLES.VersionNotInReview);
    stored.body = { ...stored.body, status: 'returned', decision: { kind: 'returned', by: caller.user, at: iso(this.now()), reason: reason.trim() } };
    this.alert('version_returned', 'Versão devolvida', `A versão ${String(stored.body.number)} de ${VERSIONS_WORKFLOW} foi devolvida: ${reason.trim()}`, stored.body.number);
    this.event('workflow_version_returned', caller, { number: stored.body.number, status: 'in_review' }, { number: stored.body.number, status: 'returned', reason: reason.trim() });
    return json(200, stored.body);
  }

  private publish(stored: StoredVersion, caller: Caller): RouteResponse {
    if (stored.body.status !== 'approved') return problem(EXAMPLES.VersionNotApproved);
    const at = iso(this.now());
    const previous = this.published();
    if (previous) previous.body = { ...previous.body, status: 'superseded', superseded_by: stored.body.number, superseded_at: at };
    stored.body = { ...stored.body, status: 'published', published_by: caller.user, published_at: at };
    this.event('workflow_version_published', caller, { published: previous?.body.number ?? null }, { published: stored.body.number });
    return json(200, stored.body);
  }

  private versionDiff(stored: StoredVersion): Schemas['DescriptionDiff'] {
    const base = stored.body.base_version === null ? undefined : this.versions.find((each) => each.body.number === stored.body.base_version);
    return diffOf(
      base ? { definition: base.definition, target: versionTarget(base.body) } : null,
      { definition: stored.definition, target: versionTarget(stored.body) },
      this.testDiff(base?.body.published_at ?? '', stored.body.submitted_at),
    );
  }

  private draftDiff(): Schemas['DescriptionDiff'] {
    const base = this.published();
    return diffOf(
      base ? { definition: base.definition, target: versionTarget(base.body) } : null,
      { definition: this.draft.definition, target: this.draftTarget() },
      this.testDiff(base?.body.published_at ?? '', iso(this.now())),
    );
  }

  /** The tests that changed after `since` (the publication of the base) up to `until`, the client ones with a new expected output highlighted. */
  private testDiff(since: string, until: string): Schemas['DescriptionDiff']['tests'] {
    return this.changes
      .filter((change) => change.at > since && change.at <= until)
      .map((change) => {
        const origin = this.originOf(change);
        const test = change.after ?? change.before;
        const kind: Schemas['DiffTestChange']['change'] =
          change.kind === 'deleted' ? 'removed' : change.kind === 'updated' ? (change.expected_changed ? 'expected_changed' : change.before?.name !== change.after?.name ? 'renamed' : 'inputs_changed') : 'added';
        return {
          test_case_id: change.test_case_id,
          name: test?.name ?? '',
          origin,
          change: kind,
          highlighted: origin === 'client' && change.expected_changed,
          justification: change.justification,
          by: change.by,
          at: change.at,
        };
      });
  }

  private tenantVersions(url: URL): RouteResponse {
    const wanted = url.searchParams.getAll('status');
    const items = this.versionList().filter((each) => wanted.length === 0 || wanted.includes(each.status));
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowVersionList']);
  }

  /** The bell: the alerts the flow made, then the contract's example ones (the version returned, the delivery that stalled…). */
  private notifications(): Schemas['NotificationList'] {
    const examples = structuredClone(EXAMPLES.NotificationListVersions) as unknown as Schemas['NotificationList'];
    const items = [...this.alerts, ...examples.items];
    return { ...examples, items, unread_count: items.filter((item) => !item.read).length };
  }

  // --- Alerts, audit, batch ----------------------------------------------------------------------------------------------------

  private alert(kind: Notification['kind'], title: string, detail: string, versionNumber: number): void {
    this.alerts.unshift({
      id: randomUUID(),
      kind,
      title,
      detail,
      created_at: iso(this.now()),
      read: false,
      workflow: { id: VERSIONS_WORKFLOW_ID, name: VERSIONS_WORKFLOW },
      execution: null,
      schedule: null,
      version_number: versionNumber,
    });
  }

  private event(type: ConfigurationEvent['type'], caller: Caller, before: Record<string, unknown> | null, after: Record<string, unknown> | null): void {
    this.events.unshift({
      id: randomUUID(),
      occurred_at: iso(this.now()),
      type,
      entity: 'workflow',
      entity_id: VERSIONS_WORKFLOW_ID,
      entity_label: null,
      user: caller.user,
      detail: { before, after },
    } as ConfigurationEvent);
  }

  private auditEvents(url: URL): RouteResponse {
    const types = url.searchParams.getAll('type');
    const entityId = url.searchParams.get('entity_id');
    const seeded = structuredClone(EXAMPLES.ConfigurationEventList.items) as unknown as ConfigurationEvent[];
    const items = [...this.events, ...seeded]
      .filter((event) => (types.length === 0 ? event.type !== 'workflow_draft_saved' : types.includes(event.type)))
      .filter((event) => entityId === null || event.entity_id === entityId);
    return json(200, { items, next_cursor: null } satisfies Schemas['ConfigurationEventList']);
  }

  private trigger(request: Request, caller: Caller): RouteResponse {
    const published = this.published();
    if (!published) return problem(EXAMPLES.NoPublishedVersion);
    const body = readJson(request);
    if (typeof body?.version !== 'number') return problem(EXAMPLES.InvalidData);
    if (body.version !== published.body.number) return problem({ ...EXAMPLES.PublishedVersionChanged, current_version: published.body.number });
    const at = iso(this.now());
    const execution: Execution = {
      ...(structuredClone(EXAMPLES.ExecutionAbortedCatalogChanged) as unknown as Execution),
      id: randomUUID(),
      workflow_version: published.body.number,
      draft_revision: published.body.draft_revision,
      status: 'completed',
      abort_reason: null,
      triggered_by: caller.user,
      parameters: typeof body.parameters === 'object' && body.parameters !== null ? (body.parameters as Execution['parameters']) : {},
      created_at: at,
      started_at: at,
      data_read_at: at,
      finished_at: at,
      error_groups: [],
      source_counts: [],
    };
    this.executions.push(execution);
    return json(201, execution);
  }
}

function versionTarget(version: Version): Schemas['DefinitionTarget'] {
  return { kind: 'version', revision: version.draft_revision, version: version.number };
}

/** Whether two lines expect the same: the outputs after the `=>`, in any order. */
function sameOutputs(before: string, after: string): boolean {
  const a = expectedOf(before);
  const b = expectedOf(after);
  return a.size === b.size && [...a].every(([name, value]) => b.get(name) === value);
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

function markdown({ text, filename }: { text: string; filename: string }): RouteResponse {
  return { status: 200, contentType: 'text/markdown', body: text, headers: { 'content-disposition': `attachment; filename="${filename}"` } };
}

/** A problem+json body: the contract's example, whatever its own members (`open_version`, `test_run`, `current_version`…). */
type ProblemExample = { type: string; title: string; status: number; detail: string; code: string; [member: string]: unknown };

function problem(example: ProblemExample): RouteResponse {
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
