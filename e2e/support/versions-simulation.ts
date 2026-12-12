// Epic 10 simulated API (pnpm e2e): the catalog of the campaign and the "Campanha de referência — versões"
// (versions-campaign.ts), with its v1 published and its five tests, plus the workflows a test creates (a new one, or a copy
// made through the API with the tests imported and its v1 published). For each workflow: the draft, the versions (send for
// review, approve, return, publish), the tests (list, create, update with the justification, delete, history, import of the
// file of the client), the runs of the tests on the draft and on a version, the proposal of a test, the description and the
// text diff (with the Markdown), the reference files and the simulation on the draft or on a version, the batch on the
// published version with its CSV and its records; and, for the tenant, the configuration audit, the versions (Revisões and
// "Precisa de você") and the bell. In memory, one per test. The preview, "Calcular", the batch and the comparison are the
// epic 7 engine's over the campaign (e2e/epic-7/support/engine.ts); what the engine cannot tell (the outcome of a test, the
// description) comes from the contract's examples (versions-campaign.ts). It answers the routes below and keeps the session
// out of it: sign-in, session and preflight go on to the epic 2 simulation (`route.fallback()`).
//
// Answers like the contract (../backend/contracts/openapi.yaml): optimistic revision of the draft (`409 draft_conflict`), the
// tests that must pass to send (`409 test_cases_failing`) and to approve (`409 test_cases_failing`), one open version at a time
// (`409 version_open`), the order of the decisions (`409 version_not_in_review`, `409 version_not_approved`), the justification
// when the expected output changes (`422 justification_required`), the import all or nothing (`422 invalid_test_file`), the
// batch only on the published version (`409 no_published_version`, `409 published_version_changed`) and the permission of each
// route. What the simulation decides where the contract does not say (only the simulated mode depends on it): an execution
// ends at once (the panel sees it final at its first read), and the problems of a line of the import file are this
// simulation's (a value of the wrong type for an input of the campaign, a name repeated).
import { createHash, randomUUID } from 'node:crypto';
import type { BrowserContext, Page, Request, Response, Route } from '@playwright/test';
import { FACTORS, type CatalogDataset } from '../epic-5/support/campaign';
import { epic7VariablesOf } from '../epic-7/support/campaign';
import {
  EPIC7_CATALOG,
  analysisOf as engineAnalysis,
  compare,
  previewOf as enginePreview,
  readReferenceFile,
  resolveRun,
  runBatch as engineBatch,
  sourceCounts,
  unitRunOf as engineUnitRun,
  type BatchRecord,
  type Comparison,
  type ParameterValues,
  type ReadReferenceFile,
} from '../epic-7/support/engine';
import { EXAMPLES, type Schemas, type Session } from './contract';
import {
  CORRECTED_FILE_NAME,
  FAILURES_WORKFLOW,
  FAILURES_WORKFLOW_ID,
  REPEATED_EXCEL_FILE_ID,
  CORRECTED_FACTORS_COLUMNS,
  REPEATED_FACTORS,
  REPEATED_FILE_NAME,
  asCampaignFactors,
  failuresDefinition,
  readsRepeatedFactors,
  withRepeatedFactor,
} from './failures-campaign';
import { notificationPage } from './needs-action';
import {
  CONFIRMATION_DAYS,
  deliveryId,
  diffPage,
  executionDiffOf,
  isDiffClass,
  outputsOf,
  readCorrectedFiles,
  readCorrectedSheet,
  type Deliveries,
  type Delivery,
  type Dismissals,
  type StoredDiff,
} from './reprocessing-simulation';
import { simulationNow } from './simulation-clock';
import { API_ROUTES, isApiCall } from './simulated-api';
import {
  PREPARE_LOCAL_MESSAGE,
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
const RESULT_KEY = /^[0-9a-f]{64}$/;
const NAME_MAX = 200;
const RECORDS_PAGE = 50;
const OUTPUT_DAYS = 7;

// The epic 7 engine reads only its own catalog: the "— falhas" is read over the sheet of the campaign (failures-campaign.ts).
const analysisOf = (definition: Schemas['WorkflowDefinition']) => engineAnalysis(asCampaignFactors(definition));
const previewOf = (definition: Schemas['WorkflowDefinition'], values: ParameterValues, size: number) => enginePreview(asCampaignFactors(definition), values, size);
const unitRunOf = (definition: Schemas['WorkflowDefinition'], values: ParameterValues, key: Readonly<Record<string, unknown>>) =>
  engineUnitRun(asCampaignFactors(definition), values, key);
const runBatch = (definition: Schemas['WorkflowDefinition'], values: ParameterValues, tenantId: string, workflowId: string) =>
  engineBatch(asCampaignFactors(definition), values, tenantId, workflowId);
/** Who created the seeded workflow in the backend: `prepare-local`, with the demonstration Admin. */
const PREPARE_LOCAL: UserRef = { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' };
/** The input types of the campaign a test line may give (for the problems of a line of the import file). */
const INPUT_TYPES: Readonly<Record<string, 'number' | 'text'>> = {
  valor_item: 'number',
  quantidade: 'number',
  fator: 'number',
  teto_pontos_item: 'number',
  uf: 'text',
  categoria: 'text',
  cod_produto: 'text',
};

const EMPTY_DEFINITION: Definition = {
  schema_version: 6,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
  parameters: [],
  root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
};

interface StoredVersion {
  body: Version;
  /** The definition frozen when it was sent (a copy of the draft), and the tests as they were then. */
  definition: Definition;
  tests: TestCase[];
  /** The run recorded by the last decision (the one the screen reads), with its trace. */
  run: TestRun;
}

interface StoredReferenceFile {
  body: Omit<Schemas['ReferenceFile'], 'last_comparison'>;
  read: ReadReferenceFile;
}

interface StoredWorkflow {
  id: string;
  name: string;
  objective: string | null;
  createdAt: number;
  createdBy: UserRef;
  updatedAt: number;
  updatedBy: UserRef;
  draft: { revision: number; definition: Definition; analysis: Analysis; updatedAt: number; updatedBy: UserRef };
  versions: StoredVersion[];
  tests: TestCase[];
  changes: TestChange[];
  /** The origin of the test of each change (the snapshot of a change has only the name and the line). */
  origins: Map<string, TestCase['origin']>;
  files: StoredReferenceFile[];
}

interface StoredExecution {
  body: Execution;
  definition: Definition;
  records: BatchRecord[];
  comparison: Comparison | null;
  csv: string | null;
  /** The diff against the deliveries (a simulation or a reprocessing), made when the run ended. */
  diff: StoredDiff | null;
  /** The keys a reprocessing was asked for (`result_keys`); null: every key of the origin. */
  scope: readonly BatchRecord[];
  /** A confirmed reprocessing that is still `delivering`: the next read settles it. */
  settling: boolean;
  dismissals: Dismissals;
}

interface Caller {
  permissions: ReadonlySet<string>;
  user: UserRef;
  tenantId: string;
}

interface RouteResponse {
  status: number;
  contentType: 'application/json' | 'application/problem+json' | 'text/markdown' | 'text/csv';
  body: unknown;
  headers?: Record<string, string>;
}

/** A request the shell sent to the routes of this simulation (method, path and body), for the tests to check what went. */
export interface ReceivedCall {
  method: string;
  path: string;
  body: unknown;
}

/**
 * What a flow adds to the simulation of the epic 10. The routes of the epic 11 that follow the contract (the `409
 * scope_already_delivered` of a batch over a delivered scope, the `variable_types` of the frozen definition, `GET /v1/states`,
 * `POST /v1/executions/{id}/cancel` and the expiry of a reprocessing) answer in every world, with or without these options.
 */
export interface VersionsSimulationOptions {
  /**
   * Seeds only the "Campanha de referência — falhas" (epic 11), with its v1 published, and its dataset with the repeated row
   * (failures-campaign.ts). Off by default: the workflow and the dataset do not show on the screens of the epics 7 to 10.
   */
  failures?: boolean;
}

const KNOWN_ROUTES = ['workflows', 'formula-language', 'datasets', 'notifications', 'schedules', 'versions', 'executions', 'audit', 'states'];

export class VersionsSimulation {
  readonly unexpected: string[] = [];
  readonly calls: ReceivedCall[] = [];

  private readonly workflows: StoredWorkflow[] = [];
  private readonly events: ConfigurationEvent[] = [];
  private readonly alerts: Notification[] = [];
  private readonly executions: StoredExecution[] = [];
  private readonly sessions = new Map<BrowserContext, Promise<Caller | null>>();
  /** `workflow_id:result_key` → what was last delivered in a CSV (its revision and values). */
  private readonly deliveries: Deliveries = new Map();
  /** The catalog served: the epic 7 one and, with the "— falhas", its repeated sheet (failures-campaign.ts). */
  private readonly catalog: readonly CatalogDataset[];

  constructor(
    private readonly shellOrigin: string,
    private readonly now: () => number = simulationNow,
    options: VersionsSimulationOptions = {},
  ) {
    this.catalog = options.failures ? [...EPIC7_CATALOG, REPEATED_FACTORS] : EPIC7_CATALOG;
    const createdAt = this.now() - 2 * 60 * 60 * 1000;
    const definition = versionsDefinition();
    const seeded: StoredWorkflow = {
      id: VERSIONS_WORKFLOW_ID,
      name: VERSIONS_WORKFLOW,
      objective: EXAMPLES.WorkflowVersionsCampaign.objective,
      createdAt,
      createdBy: PREPARE_LOCAL,
      updatedAt: createdAt,
      updatedBy: PREPARE_LOCAL,
      draft: { revision: EXAMPLES.WorkflowVersionsCampaign.draft.revision, definition, analysis: analysisOf(definition), updatedAt: createdAt, updatedBy: PREPARE_LOCAL },
      versions: [],
      // Written when `prepare-local` made the workflow, before any run (the examples' dates are later than the clock of the test).
      tests: seedTestCases().map((test) => ({ ...test, created_at: iso(createdAt), updated_at: iso(createdAt) })),
      changes: [],
      origins: new Map(),
      files: [],
    };
    // The v1, published by `prepare-local` when the workflow was created: what the lots run until the v2 is published.
    const v1: Version = {
      ...(structuredClone(EXAMPLES.WorkflowVersionPublished) as unknown as Version),
      workflow_id: seeded.id,
      workflow: { id: seeded.id, name: seeded.name },
      number: 1,
      message: PREPARE_LOCAL_MESSAGE,
      draft_revision: seeded.draft.revision,
      base_version: null,
      submitted_at: iso(createdAt),
      published_at: iso(createdAt),
      published_by: PREPARE_LOCAL,
      submitted_by: PREPARE_LOCAL,
      decision: { kind: 'approved', by: PREPARE_LOCAL, at: iso(createdAt), reason: null },
      superseded_by: null,
      superseded_at: null,
      test_changes: { total: 0, client_expected_changed: 0 },
    };
    const run = runTests(seeded.tests, definition, { kind: 'version', revision: seeded.draft.revision, version: 1 }, iso(createdAt), true);
    v1.test_run = { ran_at: run.ran_at, ...run.summary };
    seeded.versions.push({ body: v1, definition: structuredClone(definition), tests: structuredClone(seeded.tests), run });
    this.workflows.push(seeded);
    if (options.failures) this.workflows.push(this.seedFailures(createdAt, v1));
  }

  /** The "Campanha de referência — falhas" (epic 11), made by `prepare-local` with its v1 published and no tests. */
  private seedFailures(createdAt: number, model: Version): StoredWorkflow {
    const definition = failuresDefinition();
    const revision = 1;
    const workflow: StoredWorkflow = {
      id: FAILURES_WORKFLOW_ID,
      name: FAILURES_WORKFLOW,
      objective: 'A campanha de referência com o Excel de fatores com uma categoria repetida (épico 11).',
      createdAt,
      createdBy: PREPARE_LOCAL,
      updatedAt: createdAt,
      updatedBy: PREPARE_LOCAL,
      draft: { revision, definition, analysis: analysisOf(definition), updatedAt: createdAt, updatedBy: PREPARE_LOCAL },
      versions: [],
      tests: [],
      changes: [],
      origins: new Map(),
      files: [],
    };
    const v1: Version = { ...structuredClone(model), workflow_id: workflow.id, workflow: { id: workflow.id, name: workflow.name }, draft_revision: revision };
    const run = runTests([], definition, { kind: 'version', revision, version: 1 }, iso(createdAt), true);
    v1.test_run = { ran_at: run.ran_at, ...run.summary };
    workflow.versions.push({ body: v1, definition: structuredClone(definition), tests: [], run });
    return workflow;
  }

  /** The definition saved in the draft of the seeded workflow (a copy), for the tests to check what the editor wrote. */
  savedDefinition(): Definition {
    return structuredClone(this.seeded().draft.definition);
  }

  /** The versions of a workflow (the seeded one by default) as the API has them now (copies), newest first. */
  versionList(workflowId: string = VERSIONS_WORKFLOW_ID): Version[] {
    const workflow = this.workflows.find((each) => each.id === workflowId);
    return workflow ? this.versionsOf(workflow) : [];
  }

  /** The tests of a workflow (the seeded one by default) as the API has them now (a copy). */
  testList(workflowId: string = VERSIONS_WORKFLOW_ID): TestCase[] {
    return structuredClone(this.workflows.find((each) => each.id === workflowId)?.tests ?? []);
  }

  async install(page: Page): Promise<void> {
    const context = page.context();
    page.on('response', (response) => this.watchSession(response, context));
    await page.route(API_ROUTES, (route) => (isApiCall(route, this.shellOrigin) ? this.respond(route, context) : route.fallback()));
  }

  private seeded(): StoredWorkflow {
    return this.workflows.find((each) => each.id === VERSIONS_WORKFLOW_ID)!;
  }

  private versionsOf(workflow: StoredWorkflow): Version[] {
    return structuredClone(workflow.versions.map((stored) => stored.body)).sort((a, b) => b.number - a.number);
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
        .then((session: Session) => ({
          permissions: new Set(session.permissions),
          user: { id: session.user.id, name: session.user.name },
          tenantId: session.current_tenant?.id ?? '',
        }))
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
    // The ids in the path, in order: `{id}`, then `{test_id}`, `{file_id}`, `{result_key}` or the number of the version.
    const ids: string[] = [];
    const key = parts.map((part, index) => {
      if (index < 3) return part;
      const before = parts[index - 1];
      if (before === 'records' && RESULT_KEY.test(part)) {
        ids.push(part);
        return '{result_key}';
      }
      if (UUID.test(part)) {
        ids.push(part);
        return before === 'test-cases' ? '{test_id}' : before === 'reference-files' ? '{file_id}' : '{id}';
      }
      if (/^\d+$/.test(part) && before === 'versions') {
        ids.push(part);
        return '{number}';
      }
      return part;
    });
    const routeKey = `${method} ${key.join('/')}`;
    this.calls.push({ method, path: url.pathname, body: isMultipart(request) ? null : (readJson(request) ?? null) });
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
    const workflow = (then: (stored: StoredWorkflow) => RouteResponse) => {
      const found = this.workflows.find((each) => each.id === id);
      return found ? then(found) : problem(EXAMPLES.NotFound);
    };
    const version = (then: (stored: StoredVersion, owner: StoredWorkflow) => RouteResponse) =>
      workflow((owner) => {
        const stored = owner.versions.find((each) => each.body.number === Number(second));
        return stored ? then(stored, owner) : problem(EXAMPLES.VersionNotFound);
      });
    const execution = (then: (stored: StoredExecution) => RouteResponse) => {
      const found = this.executions.find((each) => each.body.id === id);
      return found ? then(found) : problem(EXAMPLES.NotFound);
    };
    switch (route) {
      case 'GET /v1/formula-language':
        return denied('workflows.view') ?? json(200, EXAMPLES.FormulaLanguage);
      case 'GET /v1/datasets':
        return denied('connections.view') ?? json(200, { items: this.catalog.map(datasetBody) } satisfies Schemas['DatasetList']);
      case 'GET /v1/datasets/{id}': {
        const found = this.catalog.find((each) => each.id === id);
        return denied('connections.view') ?? (found ? json(200, datasetBody(found)) : problem(EXAMPLES.NotFound));
      }
      case 'GET /v1/datasets/{id}/variables': {
        const found = this.catalog.find((each) => each.id === id);
        // The repeated sheet has the columns of the campaign's, with the same variables (failures-campaign.ts).
        return denied('connections.view') ?? (found ? json(200, { items: epic7VariablesOf(found === REPEATED_FACTORS ? FACTORS : found) } satisfies Schemas['VariableList']) : problem(EXAMPLES.NotFound));
      }
      case 'GET /v1/states':
        // The search of Ctrl K reads the states of the tenant (E11-25); the workflows of this simulation have none.
        return denied('states.view') ?? json(200, { items: [], next_cursor: null } satisfies Schemas['StateList']);
      case 'GET /v1/schedules':
        return denied('executions.view') ?? json(200, { items: [], next_cursor: null } satisfies Schemas['ScheduleList']);
      case 'GET /v1/notifications':
        return json(200, this.notifications(url, can('versions.approve')));
      case 'POST /v1/notifications/read':
        return { status: 204, contentType: 'application/json', body: undefined };
      case 'GET /v1/workflows':
        return denied('workflows.view') ?? this.list(url);
      case 'POST /v1/workflows':
        return denied('workflows.edit') ?? this.create(request, caller);
      case 'GET /v1/workflows/{id}':
        return denied('workflows.view') ?? workflow((stored) => json(200, this.workflowBody(stored)));
      case 'PUT /v1/workflows/{id}':
        return denied('workflows.edit') ?? workflow((stored) => this.rename(stored, request, caller));
      case 'DELETE /v1/workflows/{id}':
        return denied('workflows.edit') ?? workflow((stored) => this.remove(stored));
      case 'GET /v1/workflows/{id}/draft':
        return denied('workflows.view') ?? workflow((stored) => json(200, this.draftBody(stored)));
      case 'PUT /v1/workflows/{id}/draft':
        return denied('workflows.edit') ?? workflow((stored) => this.saveDraft(stored, request, caller));
      case 'POST /v1/workflows/{id}/draft/analysis':
        // The analysis of a frozen definition is read by who debugs a record too (D67).
        return denied('workflows.edit', 'traces.view') ?? workflow(() => this.analysis(request));
      case 'POST /v1/workflows/{id}/draft/previews':
        return denied('workflows.edit', 'simulations.run') ?? workflow((stored) => this.preview(stored, request));
      case 'POST /v1/workflows/{id}/draft/unit-runs':
        return denied('workflows.edit', 'simulations.run') ?? workflow((stored) => this.draftUnitRun(stored, request));
      case 'GET /v1/workflows/{id}/states':
        return denied('workflows.view') ?? workflow(() => json(200, { items: [] } satisfies Schemas['StateDefinitionList']));
      // --- Tests of the workflow ---
      case 'GET /v1/workflows/{id}/test-cases':
        return denied('workflows.view') ?? workflow((stored) => json(200, { items: stored.tests, next_cursor: null }));
      case 'POST /v1/workflows/{id}/test-cases':
        return denied('test_cases.edit') ?? workflow((stored) => this.createTest(stored, request, caller));
      case 'PUT /v1/workflows/{id}/test-cases/{test_id}':
        return workflow((stored) => this.updateTest(stored, second, request, caller));
      case 'DELETE /v1/workflows/{id}/test-cases/{test_id}':
        return workflow((stored) => this.deleteTest(stored, second, request, caller));
      case 'GET /v1/workflows/{id}/test-cases/{test_id}/changes':
        return denied('workflows.view') ?? workflow((stored) => json(200, { items: stored.changes.filter((change) => change.test_case_id === second).reverse(), next_cursor: null }));
      case 'POST /v1/workflows/{id}/test-cases/imports':
        return denied('test_cases.edit') ?? workflow((stored) => this.importTests(stored, request, caller));
      case 'POST /v1/workflows/{id}/test-cases/line-analysis':
        return denied('test_cases.edit', 'client_test_cases.edit') ?? workflow(() => json(200, { ...structuredClone(EXAMPLES.TestLineAnalysis), problems: [] }));
      case 'POST /v1/workflows/{id}/test-cases/proposals':
        return denied('test_cases.edit') ?? workflow((stored) => this.propose(stored, request, can));
      case 'POST /v1/workflows/{id}/draft/test-runs':
        return denied('workflows.view') ?? workflow((stored) => this.draftTestRun(stored, request));
      // --- Reference files and the simulation ---
      case 'GET /v1/workflows/{id}/reference-files':
        return denied('workflows.view') ?? workflow((stored) => json(200, { items: this.filesOf(stored) } satisfies Schemas['ReferenceFileList']));
      case 'POST /v1/workflows/{id}/reference-files':
        return denied('test_cases.edit') ?? workflow((stored) => this.upload(stored, request, caller));
      case 'DELETE /v1/workflows/{id}/reference-files/{file_id}':
        return denied('test_cases.edit') ?? workflow((stored) => this.deleteFile(stored, second));
      case 'POST /v1/workflows/{id}/reference-files/{file_id}/simulations':
        return denied('simulations.run') ?? workflow((stored) => this.simulate(stored, second, request, caller));
      // --- Versions ---
      case 'GET /v1/workflows/{id}/versions':
        return denied('workflows.view') ?? workflow((stored) => json(200, { items: this.versionsOf(stored), next_cursor: null } satisfies Schemas['WorkflowVersionList']));
      case 'POST /v1/workflows/{id}/versions':
        return denied('versions.submit') ?? workflow((stored) => this.submit(stored, request, caller));
      case 'GET /v1/workflows/{id}/versions/{number}':
        return denied('workflows.view') ?? version((stored) => json(200, stored.body));
      case 'GET /v1/workflows/{id}/versions/{number}/definition':
        return denied('workflows.view') ?? version((stored) => json(200, { draft_revision: stored.body.draft_revision, definition: stored.definition } satisfies Schemas['WorkflowVersionDefinition']));
      case 'GET /v1/workflows/{id}/versions/{number}/test-results':
        return denied('workflows.view') ?? version((stored) => json(200, { ...stored.run, results: stored.run.results.map((result) => ({ ...result, trace: null })) }));
      case 'POST /v1/workflows/{id}/versions/{number}/test-runs':
        return denied('workflows.view') ?? version((stored) => json(200, this.versionRun(stored, true)));
      case 'POST /v1/workflows/{id}/versions/{number}/approval':
        return denied('versions.approve') ?? version((stored, owner) => this.approve(owner, stored, caller));
      case 'POST /v1/workflows/{id}/versions/{number}/return':
        return denied('versions.approve') ?? version((stored, owner) => this.giveBack(owner, stored, request, caller));
      case 'POST /v1/workflows/{id}/versions/{number}/publication':
        return denied('versions.publish') ?? version((stored, owner) => this.publish(owner, stored, caller));
      case 'POST /v1/workflows/{id}/versions/{number}/unit-runs':
        return denied('workflows.edit', 'simulations.run') ?? version((stored) => this.unitRun(stored.definition, request));
      case 'GET /v1/workflows/{id}/versions/{number}/description':
        return denied('workflows.view') ?? version((stored, owner) => json(200, describe(stored.definition, versionTarget(stored.body), stored.tests, owner)));
      case 'GET /v1/workflows/{id}/versions/{number}/description/markdown':
        return denied('workflows.view') ?? version((stored, owner) => markdown(describeMarkdown(stored.definition, versionTarget(stored.body), owner)));
      case 'GET /v1/workflows/{id}/versions/{number}/diff':
        return denied('workflows.view') ?? version((stored, owner) => json(200, this.versionDiff(owner, stored)));
      case 'GET /v1/workflows/{id}/draft/description':
        return denied('workflows.view') ?? workflow((stored) => json(200, describe(stored.draft.definition, draftTarget(stored), stored.tests, stored)));
      case 'GET /v1/workflows/{id}/draft/description/markdown':
        return denied('workflows.view') ?? workflow((stored) => markdown(describeMarkdown(stored.draft.definition, draftTarget(stored), stored)));
      case 'GET /v1/workflows/{id}/draft/diff':
        return denied('workflows.view') ?? workflow((stored) => json(200, this.draftDiff(stored)));
      case 'GET /v1/versions':
        return denied('workflows.view') ?? this.tenantVersions(url);
      // --- Executions (the batch on the published version, the simulation) ---
      case 'POST /v1/workflows/{id}/executions':
        return denied('executions.trigger') ?? workflow((stored) => this.trigger(stored, request, caller));
      case 'GET /v1/executions':
        return denied('executions.view') ?? this.executionList(url);
      case 'GET /v1/executions/{id}':
        return denied('executions.view') ?? execution((stored) => json(200, this.settled(stored).body));
      case 'GET /v1/executions/{id}/definition':
        return execution((stored) =>
          this.traceDenied(stored, can) ??
          json(200, { draft_revision: stored.body.draft_revision, workflow_version: stored.body.workflow_version, variable_types: variableTypesOf(stored.definition), definition: stored.definition } satisfies Schemas['ExecutionDefinition']),
        );
      case 'GET /v1/executions/{id}/output':
        return denied('executions.view') ?? execution((stored) => this.output(this.settled(stored)));
      case 'GET /v1/executions/{id}/records':
        return execution((stored) => this.traceDenied(stored, can) ?? this.records(stored, url));
      case 'GET /v1/executions/{id}/records/{result_key}':
        return execution((stored) => this.traceDenied(stored, can) ?? this.record(stored, second));
      case 'GET /v1/executions/{id}/comparison/records':
        return denied('simulations.run', 'traces.view') ?? execution((stored) => this.comparisonRecords(stored, url));
      // --- Epic 11: simulation without a file, reprocessing, diff, confirmation, failure retry and dismissals ---
      case 'POST /v1/workflows/{id}/simulations':
        return denied('simulations.run') ?? workflow((stored) => this.simulateWithoutFile(stored, request, caller));
      case 'POST /v1/executions/{id}/reprocessings':
        return denied('executions.reprocess') ?? execution((stored) => this.reprocess(stored, request, caller));
      case 'GET /v1/executions/{id}/diff':
        return denied('executions.view') ?? execution((stored) => this.diff(stored));
      case 'GET /v1/executions/{id}/diff/records':
        return denied('simulations.run', 'traces.view') ?? execution((stored) => this.diffRecords(stored, url));
      case 'POST /v1/executions/{id}/cancel':
        // A reprocessing waiting for the confirmation is cancelled by who triggers executions, as a batch (E6-21, D63).
        return denied(...cancelPermission(this.executions.find((each) => each.body.id === id)?.body)) ?? execution((stored) => this.cancel(stored));
      case 'POST /v1/executions/{id}/confirmation':
        return denied('executions.reprocess') ?? execution((stored) => this.confirm(stored, caller));
      case 'POST /v1/executions/{id}/failure-retries':
        return denied('executions.reprocess') ?? execution((stored) => this.retryFailures(stored, request, caller));
      case 'GET /v1/executions/{id}/dismissals':
        return denied('executions.view') ?? execution((stored) => json(200, { items: [...stored.dismissals.values()], next_cursor: null } satisfies Schemas['DismissalList']));
      case 'POST /v1/executions/{id}/dismissals':
        return denied('errors.ignore') ?? execution((stored) => this.dismiss(stored, request, caller));
      case 'GET /v1/audit/configuration-events':
        return denied('audit.view') ?? this.auditEvents(url);
      default:
        this.unexpected.push(route);
        return problem({ type: 'about:blank', title: 'Rota fora da simulação', status: 501, detail: route, code: 'route_not_simulated' });
    }
  }

  // --- Workflow and draft ----------------------------------------------------------------------------------------------------

  private published(workflow: StoredWorkflow): StoredVersion | undefined {
    return workflow.versions.find((stored) => stored.body.status === 'published');
  }

  private open(workflow: StoredWorkflow): StoredVersion | undefined {
    return workflow.versions.find((stored) => stored.body.status === 'in_review' || stored.body.status === 'approved');
  }

  private list(url: URL): RouteResponse {
    const name = url.searchParams.get('name')?.trim().toLocaleLowerCase('pt-BR') ?? '';
    const items = this.workflows
      .filter((each) => each.name.toLocaleLowerCase('pt-BR').includes(name))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((each) => this.summary(each));
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowList']);
  }

  private create(request: Request, caller: Caller): RouteResponse {
    const sent = readJson(request)?.name;
    const name = typeof sent === 'string' ? sent.trim() : '';
    if (name === '' || name.length > NAME_MAX) return problem({ ...EXAMPLES.InvalidData, fields: { name: 'Informe um nome de 1 a 200 caracteres.' } });
    if (this.workflows.some((each) => each.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return problem(EXAMPLES.WorkflowExists);
    const at = this.now();
    const definition = structuredClone(EMPTY_DEFINITION);
    const created: StoredWorkflow = {
      id: randomUUID(),
      name,
      objective: null,
      createdAt: at,
      createdBy: caller.user,
      updatedAt: at,
      updatedBy: caller.user,
      draft: { revision: 1, definition, analysis: analysisOf(definition), updatedAt: at, updatedBy: caller.user },
      versions: [],
      tests: [],
      changes: [],
      origins: new Map(),
      files: [],
    };
    this.workflows.push(created);
    return json(201, this.workflowBody(created));
  }

  private rename(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const objective = body?.objective;
    if (name === '' || name.length > NAME_MAX || (objective !== null && typeof objective !== 'string')) return problem(EXAMPLES.InvalidData);
    if (this.workflows.some((each) => each !== workflow && each.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return problem(EXAMPLES.WorkflowExists);
    workflow.name = name;
    workflow.objective = typeof objective === 'string' && objective.trim() !== '' ? objective.trim() : null;
    workflow.updatedAt = this.now();
    workflow.updatedBy = caller.user;
    return json(200, this.workflowBody(workflow));
  }

  private remove(workflow: StoredWorkflow): RouteResponse {
    if (this.executions.some((each) => each.body.workflow_id === workflow.id)) return problem(EXAMPLES.WorkflowHasExecutions);
    if (workflow.versions.length > 0) return problem(EXAMPLES.WorkflowHasVersions);
    this.workflows.splice(this.workflows.indexOf(workflow), 1);
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  private summary(workflow: StoredWorkflow): Schemas['WorkflowSummary'] {
    const count = (nodes: Definition['root']['nodes']): number => nodes.reduce((total, node) => total + 1 + (node.type === 'group' ? count(node.nodes) : 0), 0);
    const published = this.published(workflow)?.body;
    const open = this.open(workflow)?.body;
    return {
      id: workflow.id,
      name: workflow.name,
      objective: workflow.objective,
      kind: 'batch',
      updated_at: iso(workflow.updatedAt),
      updated_by: workflow.updatedBy,
      draft: {
        revision: workflow.draft.revision,
        updated_at: iso(workflow.draft.updatedAt),
        updated_by: workflow.draft.updatedBy,
        node_count: count(workflow.draft.definition.root.nodes),
        problem_count: workflow.draft.analysis.problems.length,
      },
      published_version:
        published?.published_at && published.published_by
          ? { number: published.number, message: published.message, published_at: published.published_at, published_by: published.published_by }
          : null,
      open_version: open ? { number: open.number, status: open.status === 'approved' ? 'approved' : 'in_review' } : null,
    };
  }

  private workflowBody(workflow: StoredWorkflow): Schemas['Workflow'] {
    return { ...this.summary(workflow), created_at: iso(workflow.createdAt), created_by: workflow.createdBy, test_case_count: workflow.tests.length };
  }

  private draftBody(workflow: StoredWorkflow): Schemas['Draft'] {
    const { draft } = workflow;
    return { workflow_id: workflow.id, revision: draft.revision, definition: draft.definition, ...draft.analysis, updated_at: iso(draft.updatedAt), updated_by: draft.updatedBy };
  }

  private saveDraft(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const definition = body?.definition;
    if (typeof body?.revision !== 'number' || !isDefinition(definition)) return problem(EXAMPLES.InvalidData);
    if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const at = this.now();
    workflow.draft = { revision: workflow.draft.revision + 1, definition, analysis: analysisOf(definition), updatedAt: at, updatedBy: caller.user };
    workflow.updatedAt = at;
    workflow.updatedBy = caller.user;
    return json(200, this.draftBody(workflow));
  }

  private analysis(request: Request): RouteResponse {
    const definition = readJson(request)?.definition;
    return isDefinition(definition) ? json(200, analysisOf(definition)) : problem(EXAMPLES.InvalidData);
  }

  /** The checks shared by the preview and "Calcular" on the draft: the revision saved now, without problems. */
  private runnable(workflow: StoredWorkflow, revision: unknown): RouteResponse | null {
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const { problems } = workflow.draft.analysis;
    if (problems.length > 0) return problem({ ...EXAMPLES.PreviewDraftHasProblems, problems });
    return null;
  }

  private preview(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const size = body?.sample_size ?? 20;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > 100) return problem(EXAMPLES.InvalidDataPreview);
    const refused = this.runnable(workflow, body?.revision);
    if (refused) return refused;
    const { definition } = workflow.draft;
    if (!definition.root.batch_source) return problem(EXAMPLES.NoBatchSource);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    return json(200, previewOf(definition, resolved.values, size));
  }

  private draftUnitRun(workflow: StoredWorkflow, request: Request): RouteResponse {
    const refused = this.runnable(workflow, readJson(request)?.revision);
    return refused ?? this.unitRun(workflow.draft.definition, request);
  }

  /** "Calcular" by the key of a record, on the draft (`revision` checked first) or on a version (frozen, no `revision`). */
  private unitRun(definition: Definition, request: Request): RouteResponse {
    const body = readJson(request);
    const key = body?.record_key;
    if (!isObject(key) || !definition.root.batch_source) return problem(EXAMPLES.InvalidData);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const trace = unitRunOf(definition, resolved.values, key);
    return trace ? json(200, trace) : problem(EXAMPLES.RecordNotFound);
  }

  // --- Tests ---------------------------------------------------------------------------------------------------------------

  private draftTestRun(workflow: StoredWorkflow, request: Request): RouteResponse {
    const revision = readJson(request)?.revision;
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    return json(200, runTests(workflow.tests, workflow.draft.definition, draftTarget(workflow), iso(this.now()), true));
  }

  private versionRun(stored: StoredVersion, withTrace: boolean): TestRun {
    return runTests(stored.tests, stored.definition, versionTarget(stored.body), iso(this.now()), withTrace);
  }

  private mayEdit(test: TestCase, caller: Caller): RouteResponse | null {
    const permission = test.origin === 'client' ? 'client_test_cases.edit' : 'test_cases.edit';
    if (caller.permissions.has(permission)) return null;
    return problem(test.origin === 'client' ? EXAMPLES.NoPermissionClientTestCase : EXAMPLES.NoPermission);
  }

  private newTest(workflow: StoredWorkflow, name: string, line: string, origin: TestCase['origin'], sourceFile: TestCase['source_file'], caller: Caller): TestCase {
    const at = iso(this.now());
    return {
      id: randomUUID(),
      workflow_id: workflow.id,
      name,
      origin,
      line,
      source_file: sourceFile,
      revision: 1,
      created_by: caller.user,
      created_at: at,
      updated_by: caller.user,
      updated_at: at,
    };
  }

  private nameTaken(workflow: StoredWorkflow, name: string): boolean {
    return workflow.tests.some((test) => test.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
  }

  private createTest(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.name !== 'string' || body.name.trim() === '' || typeof body.line !== 'string' || !body.line.includes('=>')) return problem(EXAMPLES.InvalidData);
    const name = body.name.trim();
    if (this.nameTaken(workflow, name)) return problem(EXAMPLES.TestCaseNameTaken);
    const created = this.newTest(workflow, name, body.line, 'configurator', null, caller);
    workflow.tests.push(created);
    workflow.tests.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    this.track(workflow, created, 'created', null, caller, false, null, 'workflow_test_case_created');
    return json(201, created);
  }

  private updateTest(workflow: StoredWorkflow, testId: string, request: Request, caller: Caller): RouteResponse {
    const test = workflow.tests.find((each) => each.id === testId);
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
    this.track(workflow, test, 'updated', before, caller, changed, changed ? justification : null, 'workflow_test_case_updated');
    return json(200, test);
  }

  private deleteTest(workflow: StoredWorkflow, testId: string, request: Request, caller: Caller): RouteResponse {
    const test = workflow.tests.find((each) => each.id === testId);
    if (!test) return problem(EXAMPLES.TestCaseNotFound);
    const refused = this.mayEdit(test, caller);
    if (refused) return refused;
    const justification = readJson(request)?.justification;
    if (typeof justification !== 'string' || justification.trim() === '') return problem(EXAMPLES.JustificationRequired);
    workflow.tests = workflow.tests.filter((each) => each.id !== testId);
    this.track(workflow, test, 'deleted', test, caller, false, justification.trim(), 'workflow_test_case_deleted');
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  /**
   * `POST …/test-cases/imports` (E10-9): one test per line (`teste "nome" <entradas> => <saídas>`, the empty lines and the ones
   * starting with `#` ignored), all or nothing. Every line with a problem is listed (`422 invalid_test_file`) and nothing is
   * saved; otherwise every test is born `client`, with the name and the SHA-256 of the file.
   */
  private importTests(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const part = readMultipartFile(request);
    if (!part || part.name === '') return problem({ ...EXAMPLES.InvalidData, fields: { file: 'Envie o arquivo no campo file.' } });
    const text = part.content.toString('utf8').replace(/^﻿/, '');
    const errors: Schemas['TestFileError'][] = [];
    const parsed: { name: string; line: string }[] = [];
    text.split(/\r?\n/).forEach((raw, index) => {
      const number = index + 1;
      const content = raw.trim();
      if (content === '' || content.startsWith('#')) return;
      const match = /^teste\s+"([^"]+)"\s+(.+)$/.exec(content);
      if (!match || !match[2]!.includes('=>')) {
        errors.push({ line: number, problems: null, message: 'A linha não está no formato teste "nome" entradas => saídas.' });
        return;
      }
      const name = match[1]!.trim();
      const line = match[2]!.trim();
      const repeated = parsed.find((each) => each.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
      if (repeated) {
        errors.push({ line: number, problems: null, message: `O nome ${name} já aparece em outra linha do arquivo.` });
        return;
      }
      if (this.nameTaken(workflow, name)) {
        errors.push({ line: number, problems: null, message: `Já existe um teste com o nome ${name}.` });
        return;
      }
      const problems = lineProblems(line);
      if (problems.length > 0) {
        errors.push({ line: number, problems, message: null });
        return;
      }
      parsed.push({ name, line });
    });
    if (errors.length > 0) return problem({ ...EXAMPLES.InvalidTestFile, errors: errors.slice(0, 100) });
    const sourceFile = { name: part.name, sha256: createHash('sha256').update(part.content).digest('hex') };
    const items = parsed.map(({ name, line }) => this.newTest(workflow, name, line, 'client', sourceFile, caller));
    for (const test of items) {
      workflow.tests.push(test);
      this.track(workflow, test, 'imported', null, caller, false, null, null);
    }
    workflow.tests.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    this.event(workflow, 'workflow_test_cases_imported', caller, null, { count: items.length, file_name: sourceFile.name, sha256: sourceFile.sha256 });
    return json(201, { items, source_file: sourceFile } satisfies Schemas['TestCaseImport']);
  }

  /**
   * `POST …/test-cases/proposals` (E10-11): the line of a test from a real record, nothing saved. From the "Calcular" of the
   * draft (`draft_record`) or from the stored trace of an execution (`execution_record`): the inputs the record read and,
   * after the `=>`, every output as it came out.
   */
  private propose(workflow: StoredWorkflow, request: Request, can: (...permissions: string[]) => boolean): RouteResponse {
    const source = readJson(request)?.source;
    if (!isObject(source)) return problem(EXAMPLES.InvalidData);
    let trace: Schemas['UnitRunTrace'] | null = null;
    if (source.kind === 'draft_record') {
      if (!can('workflows.edit', 'simulations.run')) return problem(EXAMPLES.NoPermission);
      if (source.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
      if (!isObject(source.record_key)) return problem(EXAMPLES.InvalidData);
      const { definition } = workflow.draft;
      const resolved = resolveRun(definition.parameters ?? [], source.parameters, new Date(this.now()));
      if (!resolved.ok) return problem(resolved.problem);
      trace = unitRunOf(definition, resolved.values, source.record_key);
      if (!trace) return problem(EXAMPLES.RecordNotFound);
    } else if (source.kind === 'execution_record') {
      if (!can('traces.view')) return problem(EXAMPLES.NoPermission);
      const execution = this.executions.find((each) => each.body.id === source.execution_id && each.body.workflow_id === workflow.id);
      if (!execution) return problem(EXAMPLES.NotFound);
      trace = execution.records.find((record) => record.resultKey === source.result_key)?.trace ?? null;
      if (!trace) return problem(EXAMPLES.ExecutionRecordNotFound);
    } else {
      return problem(EXAMPLES.InvalidData);
    }
    if (trace.status !== 'ok' && trace.status !== 'ok_with_warnings') return problem(EXAMPLES.RecordNotOk);
    return json(200, proposalOf(trace));
  }

  /** Writes the change to the history of the test and, unless it is part of an import, the event to the configuration audit. */
  private track(
    workflow: StoredWorkflow,
    test: TestCase,
    kind: TestChange['kind'],
    before: TestCase | null,
    caller: Caller,
    expectedChanged: boolean,
    justification: string | null,
    type: ConfigurationEvent['type'] | null,
  ): void {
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
    workflow.changes.push(change);
    workflow.origins.set(change.id, test.origin);
    if (type === null) return;
    this.events.unshift({
      id: randomUUID(),
      occurred_at: at,
      type,
      entity: 'workflow',
      entity_id: workflow.id,
      entity_label: test.name,
      user: caller.user,
      detail: { before: change.before, after: change.after ? { ...change.after, expected_changed: expectedChanged, justification } : null },
    } as ConfigurationEvent);
  }

  // --- Versions --------------------------------------------------------------------------------------------------------------

  private submit(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (typeof body?.revision !== 'number' || typeof body.message !== 'string' || body.message.trim() === '' || body.message.length > 200) return problem(EXAMPLES.InvalidData);
    if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const open = this.open(workflow);
    if (open) {
      return problem({
        ...EXAMPLES.VersionOpen,
        detail: `A versão ${String(open.body.number)} ainda está em revisão (ou aprovada sem publicar). Decida-a antes de enviar outra.`,
        open_version: { number: open.body.number, status: open.body.status === 'approved' ? 'approved' : 'in_review' },
      });
    }
    if (workflow.draft.analysis.problems.length > 0) return problem(EXAMPLES.VersionDraftHasProblems);
    const run = runTests(workflow.tests, workflow.draft.definition, draftTarget(workflow), iso(this.now()), true);
    if (run.summary.failed + run.summary.invalid > 0) {
      return problem({
        ...EXAMPLES.TestCasesFailing,
        test_run: { ...run.summary, failing_test_case_ids: run.results.filter((result) => result.outcome !== 'passed').map((result) => result.test_case_id) },
      });
    }
    const base = this.published(workflow)?.body ?? null;
    const at = iso(this.now());
    const number = Math.max(0, ...workflow.versions.map((stored) => stored.body.number)) + 1;
    const created: Version = {
      ...(structuredClone(EXAMPLES.WorkflowVersionInReview) as unknown as Version),
      workflow_id: workflow.id,
      workflow: { id: workflow.id, name: workflow.name },
      number,
      status: 'in_review',
      message: body.message.trim(),
      draft_revision: workflow.draft.revision,
      base_version: base?.number ?? null,
      submitted_by: caller.user,
      submitted_at: at,
      decision: null,
      published_by: null,
      published_at: null,
      superseded_by: null,
      superseded_at: null,
      test_run: { ran_at: at, ...run.summary },
      test_changes: this.testChangesSince(workflow, base),
    };
    workflow.versions.push({
      body: created,
      definition: structuredClone(workflow.draft.definition),
      tests: structuredClone(workflow.tests),
      run: { ...run, target: { kind: 'version', revision: workflow.draft.revision, version: number } },
    });
    this.alert(workflow, 'version_submitted', 'Versão para revisão', `Versão ${String(number)} de ${workflow.name} enviada para revisão por ${caller.user.name}.`, number);
    this.event(workflow, 'workflow_version_submitted', caller, null, { number, status: 'in_review' });
    return json(201, created);
  }

  /** The changes to the tests since the version the new one is based on was published: what the reviewer must look at. */
  private testChangesSince(workflow: StoredWorkflow, base: Version | null): NonNullable<Version['test_changes']> {
    const since = base?.published_at ?? '';
    const made = workflow.changes.filter((change) => change.at > since && change.kind !== 'imported');
    const client = made.filter((change) => change.expected_changed && this.originOf(workflow, change) === 'client').length;
    return { total: made.length, client_expected_changed: client };
  }

  private originOf(workflow: StoredWorkflow, change: TestChange): TestCase['origin'] {
    return workflow.origins.get(change.id) ?? 'configurator';
  }

  private approve(workflow: StoredWorkflow, stored: StoredVersion, caller: Caller): RouteResponse {
    if (stored.body.status !== 'in_review') return problem(EXAMPLES.VersionNotInReview);
    const run = this.versionRun(stored, true);
    if (run.summary.failed + run.summary.invalid > 0) return problem(EXAMPLES.TestCasesFailingApproval);
    const at = iso(this.now());
    stored.run = run;
    stored.body = { ...stored.body, status: 'approved', decision: { kind: 'approved', by: caller.user, at, reason: null }, test_run: { ran_at: at, ...run.summary } };
    this.event(workflow, 'workflow_version_approved', caller, { number: stored.body.number, status: 'in_review' }, {
      number: stored.body.number,
      status: 'approved',
      tests: { total: run.summary.total, passed: run.summary.passed },
    });
    return json(200, stored.body);
  }

  private giveBack(workflow: StoredWorkflow, stored: StoredVersion, request: Request, caller: Caller): RouteResponse {
    const reason = readJson(request)?.reason;
    if (typeof reason !== 'string' || reason.trim() === '' || reason.length > 500) return problem(EXAMPLES.InvalidData);
    if (stored.body.status !== 'in_review') return problem(EXAMPLES.VersionNotInReview);
    stored.body = { ...stored.body, status: 'returned', decision: { kind: 'returned', by: caller.user, at: iso(this.now()), reason: reason.trim() } };
    this.alert(workflow, 'version_returned', 'Versão devolvida', `A versão ${String(stored.body.number)} de ${workflow.name} foi devolvida: ${reason.trim()}`, stored.body.number);
    this.event(workflow, 'workflow_version_returned', caller, { number: stored.body.number, status: 'in_review' }, { number: stored.body.number, status: 'returned', reason: reason.trim() });
    return json(200, stored.body);
  }

  private publish(workflow: StoredWorkflow, stored: StoredVersion, caller: Caller): RouteResponse {
    if (stored.body.status !== 'approved') return problem(EXAMPLES.VersionNotApproved);
    const at = iso(this.now());
    const previous = this.published(workflow);
    if (previous) previous.body = { ...previous.body, status: 'superseded', superseded_by: stored.body.number, superseded_at: at };
    stored.body = { ...stored.body, status: 'published', published_by: caller.user, published_at: at };
    this.event(workflow, 'workflow_version_published', caller, { published: previous?.body.number ?? null }, { published: stored.body.number });
    return json(200, stored.body);
  }

  private versionDiff(workflow: StoredWorkflow, stored: StoredVersion): Schemas['DescriptionDiff'] {
    const base = stored.body.base_version === null ? undefined : workflow.versions.find((each) => each.body.number === stored.body.base_version);
    return diffOf(
      base ? { definition: base.definition, target: versionTarget(base.body) } : null,
      { definition: stored.definition, target: versionTarget(stored.body) },
      this.testDiff(workflow, base?.body.published_at ?? '', stored.body.submitted_at),
    );
  }

  private draftDiff(workflow: StoredWorkflow): Schemas['DescriptionDiff'] {
    const base = this.published(workflow);
    return diffOf(
      base ? { definition: base.definition, target: versionTarget(base.body) } : null,
      { definition: workflow.draft.definition, target: draftTarget(workflow) },
      this.testDiff(workflow, base?.body.published_at ?? '', iso(this.now())),
    );
  }

  /** The tests that changed after `since` (the publication of the base) up to `until`, the client ones with a new expected output highlighted. */
  private testDiff(workflow: StoredWorkflow, since: string, until: string): Schemas['DescriptionDiff']['tests'] {
    return workflow.changes
      .filter((change) => change.at > since && change.at <= until && change.kind !== 'imported')
      .map((change) => {
        const origin = this.originOf(workflow, change);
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
    const items = this.workflows
      .flatMap((workflow) => this.versionsOf(workflow))
      .filter((each) => wanted.length === 0 || wanted.includes(each.status))
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowVersionList']);
  }

  /**
   * The bell: the alerts the flow made, then the contract's example ones (the version returned, the delivery that stalled…).
   * With `needs_action=true`, only the pending ones: a `version_submitted` while its version is in review here, for who approves.
   */
  private notifications(url: URL, approves: boolean): Schemas['NotificationList'] {
    for (const stored of this.executions) this.expire(stored);
    const examples = structuredClone(EXAMPLES.NotificationListVersions) as unknown as Schemas['NotificationList'];
    // The contract's examples have dates written in the contract; their relative time ("há 3 h") would depend on the clock
    // of the test. They are placed at a fixed distance before the clock of the simulation, in the same order (F224).
    // To the minute: the sub-minute drift of a frozen clock does not change the "há N min" of the page.
    const exampleBase = Math.floor(this.now() / 60_000) * 60_000;
    const exampleItems = [...examples.items]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((item, index) => ({ ...item, created_at: iso(exampleBase - (index + 1) * EXAMPLE_ALERT_SPACING_MS) }));
    const items = [...this.alerts, ...exampleItems];
    const versionInReview = (alert: Notification) =>
      approves &&
      this.workflows.some(
        (workflow) =>
          workflow.id === alert.workflow.id &&
          workflow.versions.some((each) => each.body.number === alert.version_number && each.body.status === 'in_review'),
      );
    // A reprocessing of this simulation waits while it is `awaiting_confirmation`; one of the examples (not here) counts as waiting.
    const executionAwaiting = (alert: Notification) => {
      const found = this.executions.find((each) => each.body.id === alert.execution?.id);
      return found ? found.body.status === 'awaiting_confirmation' : true;
    };
    return notificationPage({ ...examples, items, unread_count: items.filter((item) => !item.read).length }, url, { versionInReview, executionAwaiting });
  }

  // --- Alerts and audit ------------------------------------------------------------------------------------------------------

  private alert(workflow: StoredWorkflow, kind: Notification['kind'], title: string, detail: string, versionNumber: number): void {
    // A new alert is always newer than the last one, even within the same millisecond.
    const last = this.alerts[0]?.created_at;
    this.alerts.unshift({
      id: randomUUID(),
      kind,
      title,
      detail,
      created_at: iso(Math.max(this.now(), last ? Date.parse(last) + 1 : 0)),
      read: false,
      workflow: { id: workflow.id, name: workflow.name },
      execution: null,
      schedule: null,
      version_number: versionNumber,
    });
  }

  /** An alert of an execution (epic 11): the reprocessing waiting for the confirmation, or the one that expired. */
  private executionAlert(workflow: StoredWorkflow, executionId: string, kind: Notification['kind'], title: string, detail: string): void {
    const last = this.alerts[0]?.created_at;
    this.alerts.unshift({
      id: randomUUID(),
      kind,
      title,
      detail,
      created_at: iso(Math.max(this.now(), last ? Date.parse(last) + 1 : 0)),
      read: false,
      workflow: { id: workflow.id, name: workflow.name },
      execution: { id: executionId },
      schedule: null,
      version_number: null,
    });
  }

  private event(workflow: StoredWorkflow, type: ConfigurationEvent['type'], caller: Caller, before: Record<string, unknown> | null, after: Record<string, unknown> | null): void {
    this.writeEvent({ type, entity: 'workflow', entity_id: workflow.id, entity_label: null }, caller, { before, after });
  }

  /** The event of an execution (E11-4, E11-7): entity `execution`, the id of the execution, only the `after` of the contract. */
  private executionEvent(execution: StoredExecution, type: ConfigurationEvent['type'], caller: Caller, after: Record<string, unknown>): void {
    this.writeEvent({ type, entity: 'execution', entity_id: execution.body.id, entity_label: null }, caller, { before: null, after });
  }

  private writeEvent(target: Pick<ConfigurationEvent, 'type' | 'entity' | 'entity_id' | 'entity_label'>, caller: Caller, detail: { before: Record<string, unknown> | null; after: Record<string, unknown> | null }): void {
    // Newest first, even within the same millisecond: the list of the audit is ordered by the instant.
    const last = this.events[0]?.occurred_at;
    this.events.unshift({
      id: randomUUID(),
      occurred_at: iso(Math.max(this.now(), last ? Date.parse(last) + 1 : 0)),
      ...target,
      user: caller.user,
      detail,
    } as ConfigurationEvent);
  }

  private auditEvents(url: URL): RouteResponse {
    const types = url.searchParams.getAll('type');
    const entities = url.searchParams.getAll('entity');
    const entityId = url.searchParams.get('entity_id');
    const seeded = structuredClone(EXAMPLES.ConfigurationEventList.items) as unknown as ConfigurationEvent[];
    const items = [...this.events, ...seeded]
      .filter((event) => (types.length === 0 ? event.type !== 'workflow_draft_saved' : types.includes(event.type)))
      .filter((event) => entities.length === 0 || entities.includes(event.entity))
      .filter((event) => entityId === null || event.entity_id === entityId);
    return json(200, { items, next_cursor: null } satisfies Schemas['ConfigurationEventList']);
  }

  // --- Reference files and executions -------------------------------------------------------------------------------------

  private filesOf(workflow: StoredWorkflow): Schemas['ReferenceFile'][] {
    return [...workflow.files]
      .sort((a, b) => b.body.uploaded_at.localeCompare(a.body.uploaded_at))
      .map((file) => {
        const last = this.executions
          .filter((each) => each.body.reference_file?.id === file.body.id)
          .sort((a, b) => b.body.created_at.localeCompare(a.body.created_at))[0];
        return {
          ...file.body,
          last_comparison: last
            ? { execution_id: last.body.id, status: last.body.status, equal_percent: last.body.comparison?.equal_percent ?? null, finished_at: last.body.finished_at }
            : null,
        };
      });
  }

  private upload(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const part = readMultipartFile(request);
    if (!part || part.name === '' || part.name.length > 255) return problem({ ...EXAMPLES.InvalidData, fields: { file: 'Envie o arquivo no campo file, com um nome de até 255 caracteres.' } });
    const { definition, analysis } = workflow.draft;
    if (!definition.root.batch_source) return problem(EXAMPLES.ReferenceFileNoBatchSource);
    const read = readReferenceFile(part.content.toString('utf8'), definition, analysis);
    if ('errors' in read) return problem({ ...EXAMPLES.InvalidReferenceFile, fields: read.errors });
    const file: StoredReferenceFile = {
      read,
      body: {
        id: randomUUID(),
        workflow_id: workflow.id,
        name: part.name,
        size_bytes: part.content.length,
        sha256: createHash('sha256').update(part.content).digest('hex'),
        records: read.lines.length,
        key_columns: read.keyColumns,
        field_columns: read.fieldColumns,
        has_status: read.hasStatus,
        uploaded_by: caller.user,
        uploaded_at: iso(this.now()),
      },
    };
    workflow.files.push(file);
    return json(201, this.filesOf(workflow).find((each) => each.id === file.body.id));
  }

  private deleteFile(workflow: StoredWorkflow, fileId: string): RouteResponse {
    const file = workflow.files.find((each) => each.body.id === fileId);
    if (!file) return problem(EXAMPLES.NotFound);
    workflow.files.splice(workflow.files.indexOf(file), 1);
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  /** "Simular" with a reference file (E7-11), on the saved draft (`revision`) or on a version (`version`, E10-30). */
  private simulate(workflow: StoredWorkflow, fileId: string, request: Request, caller: Caller): RouteResponse {
    const file = workflow.files.find((each) => each.body.id === fileId);
    if (!file) return problem(EXAMPLES.NotFound);
    const body = readJson(request);
    let definition: Definition;
    let revision: number;
    let versionNumber: number | null = null;
    if (typeof body?.version === 'number') {
      const stored = workflow.versions.find((each) => each.body.number === body.version);
      if (!stored) return problem(EXAMPLES.VersionNotFound);
      definition = stored.definition;
      revision = stored.body.draft_revision;
      versionNumber = stored.body.number;
    } else {
      if (typeof body?.revision !== 'number') return problem(EXAMPLES.InvalidData);
      if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
      if (workflow.draft.analysis.problems.length > 0) return problem({ ...EXAMPLES.ExecutionDraftHasProblems, problems: workflow.draft.analysis.problems });
      definition = workflow.draft.definition;
      revision = workflow.draft.revision;
    }
    if (!definition.root.batch_source) return problem(EXAMPLES.ExecutionNoBatchSource);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const execution = this.run(workflow, definition, resolved.values, caller, { mode: 'simulation', revision, version: versionNumber, file });
    return json(202, execution.body);
  }

  /** "Executar lote" (E10-16): the published version, by its number; the body carries no `revision`. */
  private trigger(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (body && 'revision' in body) return problem({ ...EXAMPLES.InvalidData, fields: { revision: 'Este campo não é aceito.' } });
    const published = this.published(workflow);
    if (!published) return problem(EXAMPLES.NoPublishedVersion);
    if (typeof body?.version !== 'number') return problem({ ...EXAMPLES.InvalidData, fields: { version: 'Informe o número da versão publicada.' } });
    if (body.version !== published.body.number) return problem({ ...EXAMPLES.PublishedVersionChanged, current_version: published.body.number });
    if (!published.definition.root.batch_source) return problem(EXAMPLES.ExecutionNoBatchSource);
    const resolved = resolveRun(published.definition.parameters ?? [], body.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const overlapping = this.overlapping(workflow, resolved.values);
    if (overlapping.length > 0 && body.confirm_overlap !== true) {
      return problem({
        ...EXAMPLES.ScopeAlreadyDelivered,
        overlapping: overlapping.slice(0, 5).map((each) => ({
          id: each.id,
          status: each.status,
          created_at: each.created_at,
          finished_at: each.finished_at,
          triggered_by: each.triggered_by,
          schedule: each.schedule,
        })),
      });
    }
    const execution = this.run(workflow, published.definition, resolved.values, caller, {
      mode: 'batch',
      revision: published.body.draft_revision,
      version: published.body.number,
      file: null,
    });
    const newest = overlapping[0];
    if (newest) execution.body.overlap_of = { id: newest.id, created_at: newest.created_at };
    return json(202, execution.body);
  }

  /**
   * The executions that delivered the same scope (E7-6, E11-18): the batches and the confirmed reprocessings of the workflow
   * with the same parameters that ended with a CSV, newest first. A simulation, a pending or cancelled reprocessing and a
   * failure retry (only some keys) do not count.
   */
  private overlapping(workflow: StoredWorkflow, values: ParameterValues): Execution[] {
    const scope = JSON.stringify(values);
    return this.executions
      .map((each) => this.settled(each).body)
      .filter((each) => each.workflow_id === workflow.id && (each.mode === 'batch' || each.mode === 'reprocessing'))
      .filter((each) => each.status === 'completed' || each.status === 'completed_with_errors')
      .filter((each) => JSON.stringify(each.parameters) === scope)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  }

  /** A batch or a simulation, run to its end at once: the records, the totals and the CSV (a batch) or the comparison (a simulation). */
  private run(
    workflow: StoredWorkflow,
    source: Definition,
    values: ParameterValues,
    caller: Caller,
    origin: {
      mode: Schemas['ExecutionMode'];
      revision: number;
      version: number | null;
      file: StoredReferenceFile | null;
      only?: ReadonlySet<string>;
      /** A failure retry with `fatores.xlsx` in place of the repeated sheet: the items of the repeated category find one row. */
      corrected?: boolean;
    },
  ): StoredExecution {
    const definition = structuredClone(source);
    const repeated = readsRepeatedFactors(definition);
    const calculated = runBatch(definition, values, caller.tenantId, workflow.id).records;
    const all = repeated && !origin.corrected ? calculated.map(withRepeatedFactor) : calculated;
    // A reprocessing by key and a failure retry run only the keys they were asked for.
    const only = origin.only;
    const records = only ? all.filter((record) => record.resultKey !== null && only.has(record.resultKey)) : all;
    const at = iso(this.now());
    const count = (status: Schemas['UnitRunStatus']) => records.filter((record) => record.status === status).length;
    const totals = { read: records.length, ok: count('ok'), ok_with_warnings: count('ok_with_warnings'), error: count('error'), ignored: count('ignored'), filtered: count('filtered'), dismissed: 0 };
    const execution: StoredExecution = {
      definition,
      records,
      comparison: origin.file ? compare(records, origin.file.read, caller.tenantId, workflow.id) : null,
      csv: null,
      diff: null,
      scope: [],
      settling: false,
      dismissals: new Map(),
      body: {
        id: randomUUID(),
        workflow_id: workflow.id,
        workflow_name: workflow.name,
        draft_revision: origin.revision,
        workflow_version: origin.version,
        mode: origin.mode,
        status: totals.error > 0 ? 'completed_with_errors' : 'completed',
        abort_reason: null,
        cancel_requested_at: null,
        parameters: values,
        now: at,
        trace_level: definition.settings.trace_level ?? 'standard',
        error_limit_percent: definition.settings.error_limit_percent ?? '5',
        triggered_by: caller.user,
        schedule: null,
        created_at: at,
        started_at: at,
        data_read_at: at,
        finished_at: at,
        next_retry_at: null,
        total_records: records.length,
        progress: { chunks_done: 1, records_done: records.length },
        totals,
        error_groups: errorGroups(records, definition),
        output: { available: false, expires_at: null, rows: null },
        pre_validation: null,
        source_counts: sourceCounts(definition, records),
        overlap_of: null,
        reference_file: origin.file ? { id: origin.file.body.id, name: origin.file.body.name } : null,
        comparison: null,
        state_application: null,
        origin_execution: null,
        confirmation: null,
        diff_summary: null,
        files_read: repeated ? [repeatedFileRead(origin.corrected === true)] : [],
        cancellation_reason: null,
        state_reprocessing: null,
      },
    };
    if (execution.comparison) execution.body.comparison = execution.comparison.summary;
    if (origin.mode === 'batch') {
      const delivered = records.filter((record) => record.status === 'ok' || record.status === 'ok_with_warnings');
      execution.csv = this.csv(execution, delivered);
      execution.body.output = { available: true, expires_at: iso(this.now() + OUTPUT_DAYS * 24 * 60 * 60 * 1000), rows: delivered.length };
    }
    this.executions.push(execution);
    return execution;
  }

  /** Delivers `delivered` (a new revision of each key) and writes the CSV of the contract (`GET …/output`) for them. */
  private csv(execution: StoredExecution, delivered: readonly BatchRecord[]): string {
    const { body } = execution;
    const rows = delivered.map((record) => {
      const id = deliveryId(body.workflow_id, record.resultKey ?? '');
      const warnings = [...new Set(record.trace?.warnings.map((warning) => warning.code) ?? [])].join('|');
      const delivery = {
        revision: (this.deliveries.get(id)?.revision ?? 0) + 1,
        status: record.status,
        outputs: outputsOf(record),
        recordKey: record.recordKey,
        executionId: body.id,
        workflowVersion: body.workflow_version,
        warnings,
      };
      this.deliveries.set(id, delivery);
      return { resultKey: record.resultKey ?? '', delivery };
    });
    return csvOf(execution.definition, execution.body, rows);
  }

  /**
   * The whole CSV of the scope of a confirmed reprocessing: every key delivered in it, with its revision now. The version and the
   * run are the reprocessing's in every line, the equal ones too; only the revision is per key (OutputLayout.row of the back).
   */
  private scopeCsv(execution: StoredExecution): string {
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

  /** The records, the trace and the frozen definition: `traces.view`; in a simulation, also `simulations.run`. */
  private traceDenied(execution: StoredExecution, can: (...permissions: string[]) => boolean): RouteResponse | null {
    const allowed = execution.body.mode === 'simulation' ? can('traces.view', 'simulations.run') : can('traces.view');
    return allowed ? null : problem(EXAMPLES.NoPermission);
  }

  // --- Epic 11: simulation without a file, reprocessing, diff, confirmation, failure retry, dismissals ---------------------

  /** The execution a settled `delivering` reprocessing became: delivered, with its CSV, at the first read after the confirmation. */
  private settled(stored: StoredExecution): StoredExecution {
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
  private expire(stored: StoredExecution): void {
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
  private syncDerived(stored: StoredExecution): void {
    const originId = stored.body.origin_execution?.id;
    const origin = this.executions.find((each) => each.body.id === originId);
    if (!origin?.body.derived_executions) return;
    origin.body.derived_executions = origin.body.derived_executions.map((each) => (each.id === stored.body.id ? { ...each, status: stored.body.status } : each));
  }

  private scopeHash(records: readonly BatchRecord[]): string {
    return createHash('sha256').update(records.map((record) => record.resultKey ?? '').join(',')).digest('hex');
  }

  /** "Simular" without a file (E11): the draft by `revision` or a version by `version`, with the diff against the deliveries. */
  private simulateWithoutFile(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    let definition: Definition;
    let revision: number;
    let versionNumber: number | null = null;
    if (typeof body?.version === 'number') {
      const stored = workflow.versions.find((each) => each.body.number === body.version);
      if (!stored) return problem(EXAMPLES.VersionNotFound);
      definition = stored.definition;
      revision = stored.body.draft_revision;
      versionNumber = stored.body.number;
    } else {
      if (typeof body?.revision !== 'number') return problem(EXAMPLES.InvalidData);
      if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
      if (workflow.draft.analysis.problems.length > 0) return problem({ ...EXAMPLES.ExecutionDraftHasProblems, problems: workflow.draft.analysis.problems });
      definition = workflow.draft.definition;
      revision = workflow.draft.revision;
    }
    if (!definition.root.batch_source) return problem(EXAMPLES.ExecutionNoBatchSource);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const execution = this.run(workflow, definition, resolved.values, caller, { mode: 'simulation', revision, version: versionNumber, file: null });
    execution.scope = execution.records;
    execution.diff = executionDiffOf(workflow.id, execution.records, execution.records, this.deliveries, this.scopeHash(execution.records));
    execution.body.diff_summary = execution.diff.counts;
    return json(202, execution.body);
  }

  private isFinal(body: Execution): boolean {
    return body.status === 'completed' || body.status === 'completed_with_errors' || body.status === 'aborted';
  }

  /** **Reprocessar** (E11-4): the published version over the period of a finished execution; it waits for the confirmation. */
  private reprocess(origin: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body: originBody } = origin;
    if (!['batch', 'reprocessing', 'failure_retry'].includes(originBody.mode)) return problem(EXAMPLES.ExecutionNotReprocessable);
    if (!this.isFinal(this.settled(origin).body)) return problem(EXAMPLES.ExecutionNotFinished);
    const workflow = this.workflows.find((each) => each.id === originBody.workflow_id);
    if (!workflow) return problem(EXAMPLES.NotFound);
    const published = this.published(workflow);
    if (!published) return problem(EXAMPLES.NoPublishedVersion);
    const body = readJson(request) ?? {};
    if (body.version !== undefined && body.version !== published.body.number) return problem({ ...EXAMPLES.PublishedVersionChanged, current_version: published.body.number });
    let only: ReadonlySet<string> | undefined;
    if (body.result_keys !== undefined) {
      const keys = body.result_keys;
      if (!Array.isArray(keys) || keys.length === 0 || keys.some((key) => typeof key !== 'string')) return problem(EXAMPLES.InvalidData);
      const known = new Set(origin.records.map((record) => record.resultKey));
      const unknown = (keys as string[]).filter((key) => !known.has(key));
      if (unknown.length > 0) return problem({ ...EXAMPLES.UnknownRecords, result_keys: unknown });
      only = new Set(keys as string[]);
    }
    // A reprocessing past its deadline expires here first: it is no longer pending (`settled` does the same on reading).
    const pending = this.executions.find((each) => {
      if (each.body.mode !== 'reprocessing' || each.body.workflow_id !== workflow.id) return false;
      this.expire(each);
      return each.body.status === 'awaiting_confirmation';
    });
    if (pending) return problem({ ...EXAMPLES.ReprocessingPending, pending_execution: { id: pending.body.id, created_at: pending.body.created_at } });
    if (!published.definition.root.batch_source) return problem(EXAMPLES.ExecutionNoBatchSource);

    const execution = this.run(workflow, published.definition, originBody.parameters as ParameterValues, caller, {
      mode: 'reprocessing',
      revision: published.body.draft_revision,
      version: published.body.number,
      file: null,
      only,
    });
    execution.scope = only ? origin.records.filter((record) => record.resultKey !== null && only.has(record.resultKey)) : origin.records;
    execution.diff = executionDiffOf(workflow.id, execution.records, execution.scope, this.deliveries, this.scopeHash(execution.scope));
    execution.body = {
      ...execution.body,
      status: 'awaiting_confirmation',
      finished_at: null,
      origin_execution: { id: originBody.id, mode: originBody.mode, created_at: originBody.created_at },
      confirmation: { expires_at: iso(this.now() + CONFIRMATION_DAYS * 24 * 60 * 60 * 1000), confirmed_by: null, confirmed_at: null },
      diff_summary: execution.diff.counts,
    };
    originBody.derived_executions = [...(originBody.derived_executions ?? []), { id: execution.body.id, mode: 'reprocessing', status: execution.body.status, created_at: execution.body.created_at }];
    const counts = execution.diff.counts;
    const deadline = deadlineText(execution.body.confirmation!.expires_at);
    this.executionAlert(
      workflow,
      execution.body.id,
      'reprocessing_awaiting_confirmation',
      'Reprocessamento aguardando confirmação',
      `O reprocessamento de ${workflow.name} está pronto: ${String(counts.changed)} ${counts.changed === 1 ? 'muda' : 'mudam'}, ${String(counts.equal)} ${counts.equal === 1 ? 'igual' : 'iguais'}. Confirme até ${deadline}.`,
    );
    return json(202, execution.body);
  }

  private diff(stored: StoredExecution): RouteResponse {
    const { diff, body } = stored;
    if (!diff) return problem(EXAMPLES.DiffNotFound);
    return json(200, {
      execution_id: body.id,
      mode: body.mode,
      status: body.status,
      against: { scope_hash: diff.scopeHash, delivered_keys: diff.deliveredKeys },
      counts: diff.counts,
      old_values: 'available',
      state_notice: null,
    } satisfies Schemas['ExecutionDiff']);
  }

  private diffRecords(stored: StoredExecution, url: URL): RouteResponse {
    if (!stored.diff) return problem(EXAMPLES.DiffNotFound);
    const classes = url.searchParams.getAll('class');
    if (!classes.every(isDiffClass)) return problem(EXAMPLES.InvalidDataDiffClass);
    const page = diffPage(stored.diff, classes, url.searchParams.get('cursor'));
    return page ? json(200, page) : problem(EXAMPLES.InvalidCursor);
  }

  /**
   * The cancel of an execution of this simulation: only a reprocessing still waiting for the confirmation can be cancelled
   * (the batches end at once here), right away and with nothing delivered.
   */
  private cancel(stored: StoredExecution): RouteResponse {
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
  private confirm(stored: StoredExecution, caller: Caller): RouteResponse {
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

  /** **Reprocessar falhas** (E11-9): only the keys that failed, on the frozen definition of the origin; JSON or with the corrected files. */
  private retryFailures(origin: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body: originBody } = origin;
    if (!['batch', 'reprocessing', 'failure_retry'].includes(originBody.mode)) return problem(EXAMPLES.ExecutionNotReprocessable);
    if (!this.isFinal(this.settled(origin).body)) return problem(EXAMPLES.ExecutionNotFinished);
    const workflow = this.workflows.find((each) => each.id === originBody.workflow_id);
    if (!workflow) return problem(EXAMPLES.NotFound);
    const failed = origin.records.filter((record) => record.status === 'error' && record.resultKey !== null && !origin.dismissals.has(record.resultKey));
    if (failed.length === 0) return problem(EXAMPLES.NoFailedRecords);
    const files = isMultipart(request) ? readCorrectedFiles(request.headers()['content-type'] ?? '', request.postDataBuffer()) : [];
    // The corrected sheet is read: without the columns the Fonte block asks for it is refused as unreadable; with them, the run
    // reads the category in one row only if no key repeats in it (failures-campaign.ts).
    let corrected = false;
    for (const file of files.filter((each) => each.datasetId === REPEATED_FACTORS.id)) {
      const sheet = readCorrectedSheet(file.content, CORRECTED_FACTORS_COLUMNS, 'categoria');
      if ('missing' in sheet) return problem({ ...EXAMPLES.ExcelFileUnreadable, fields: { [`files[${file.datasetId}]`]: `Falta a coluna ${sheet.missing.join(', ')}.` } });
      corrected ||= sheet.corrected;
    }

    const execution = this.run(workflow, origin.definition, originBody.parameters as ParameterValues, caller, {
      mode: 'failure_retry',
      revision: originBody.draft_revision,
      version: originBody.workflow_version,
      file: null,
      only: new Set(failed.map((record) => record.resultKey!)),
      corrected,
    });
    const delivered = execution.records.filter((record) => record.status === 'ok' || record.status === 'ok_with_warnings');
    execution.csv = this.csv(execution, delivered);
    execution.body = {
      ...execution.body,
      origin_execution: { id: originBody.id, mode: originBody.mode, created_at: originBody.created_at },
      output: { available: true, expires_at: iso(this.now() + OUTPUT_DAYS * 24 * 60 * 60 * 1000), rows: delivered.length },
      // Without a corrected file, the files the run read (the same as the origin's).
      files_read: files.length === 0 ? execution.body.files_read : files.flatMap((file) => {
        const dataset = this.catalog.find((each) => each.id === file.datasetId);
        if (!dataset) return [];
        return [
          {
            dataset_id: dataset.id,
            dataset_name: dataset.name,
            excel_file_id: datasetBody(dataset).excel_file_id ?? randomUUID(),
            file_name: file.fileName,
            sha256: createHash('sha256').update(`${file.fileName}:${file.bytes}`).digest('hex'),
            corrected: true,
          },
        ];
      }),
    };
    originBody.derived_executions = [...(originBody.derived_executions ?? []), { id: execution.body.id, mode: 'failure_retry', status: execution.body.status, created_at: execution.body.created_at }];
    return json(202, execution.body);
  }

  /** **Ignorar** (E11-12): marks failed records as dismissed, with the justification; they leave the errors and the totals follow. */
  private dismiss(stored: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body } = stored;
    if (body.mode === 'simulation') return problem(EXAMPLES.ExecutionNotReprocessable);
    if (!this.isFinal(this.settled(stored).body)) return problem(EXAMPLES.ExecutionNotFinished);
    const input = readJson(request);
    const justification = typeof input?.justification === 'string' ? input.justification.trim() : '';
    if (justification === '') return problem({ ...EXAMPLES.InvalidData, fields: { justification: 'Escreva a justificativa.' } });
    const group = input?.error_group;
    let targets: BatchRecord[];
    if (Array.isArray(input?.result_keys)) {
      const keys = input.result_keys as string[];
      const found = keys.map((key) => stored.records.find((record) => record.resultKey === key));
      const unknown = keys.filter((_, index) => !found[index]);
      if (unknown.length > 0) return problem({ ...EXAMPLES.UnknownRecords, result_keys: unknown });
      const notFailed = found.filter((record) => record!.status !== 'error' || stored.dismissals.has(record!.resultKey!));
      if (notFailed.length > 0) return problem({ ...EXAMPLES.RecordNotFailed, result_keys: notFailed.map((record) => record!.resultKey!) });
      targets = found as BatchRecord[];
    } else if (isObject(group)) {
      targets = stored.records.filter((record) => record.status === 'error' && record.resultKey !== null && !stored.dismissals.has(record.resultKey) && record.errorCode === group.code && record.errorNodeId === (group.node_id ?? null));
    } else {
      return problem(EXAMPLES.InvalidData);
    }
    // A group with no record left to dismiss: `409 record_not_failed` with no key, and nothing is written, not even the event
    // (dismissals.py, `_keys_of_group`).
    if (isObject(group) && !Array.isArray(input?.result_keys) && targets.length === 0) return problem({ ...EXAMPLES.RecordNotFailed, result_keys: [] });
    const at = iso(this.now());
    for (const record of targets) {
      stored.dismissals.set(record.resultKey!, { result_key: record.resultKey!, record_key: Object.fromEntries(Object.entries(record.recordKey).map(([name, value]) => [name, value ?? ''])), justification, dismissed_by: caller.user, dismissed_at: at });
    }
    body.totals = { ...body.totals, error: body.totals.error - targets.length, dismissed: body.totals.dismissed + targets.length };
    body.error_groups = body.error_groups
      .map((each) => ({ ...each, count: each.count - targets.filter((record) => record.errorCode === each.code && record.errorNodeId === each.node_id).length }))
      .filter((each) => each.count > 0);
    if (body.totals.error === 0 && body.status === 'completed_with_errors') body.status = 'completed';
    this.executionEvent(stored, 'execution_records_dismissed', caller, { count: targets.length, justification, error_group: isObject(group) && !Array.isArray(input?.result_keys) ? { node_id: group.node_id ?? null, code: group.code } : null });
    return json(200, { dismissed: targets.length, totals: body.totals } satisfies Schemas['DismissalResult']);
  }

  private executionList(url: URL): RouteResponse {
    const workflowId = url.searchParams.get('workflow_id');
    const mode = url.searchParams.get('mode');
    const statuses = url.searchParams.getAll('status');
    const items = this.executions
      .filter((each) => workflowId === null || each.body.workflow_id === workflowId)
      .filter((each) => mode === null || each.body.mode === mode)
      .filter((each) => statuses.length === 0 || statuses.includes(each.body.status))
      .map((each) => this.settled(each).body)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    return json(200, { items, next_cursor: null } satisfies Schemas['ExecutionList']);
  }

  private output(execution: StoredExecution): RouteResponse {
    if (!execution.body.output.available) return problem(EXAMPLES.OutputNotAvailable);
    return { status: 200, contentType: 'text/csv', body: execution.csv ?? '', headers: { 'content-disposition': `attachment; filename="execution-${execution.body.id}.csv"` } };
  }

  private records(execution: StoredExecution, url: URL): RouteResponse {
    const statuses = url.searchParams.getAll('status');
    const nodeId = url.searchParams.get('node_id');
    const withoutNode = url.searchParams.get('without_node') === 'true';
    const code = url.searchParams.get('code');
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    // A record ignored with a justification (E11-12) is listed as `dismissed`, no longer as an error.
    const statusOf = (record: BatchRecord): Schemas['ExecutionRecordStatus'] =>
      record.resultKey !== null && execution.dismissals.has(record.resultKey) ? 'dismissed' : record.status;
    const matching = execution.records
      .filter((record) => statuses.length === 0 || statuses.includes(statusOf(record)))
      .filter((record) => nodeId === null || record.errorNodeId === nodeId)
      .filter((record) => !withoutNode || (record.errorCode !== null && record.errorNodeId === null))
      .filter((record) => code === null || record.errorCode === code);
    const items = matching.slice(offset, offset + RECORDS_PAGE).map((record) => ({
      result_key: record.resultKey,
      record_key: record.recordKey,
      status: statusOf(record),
      error_node_id: record.errorNodeId,
      error_code: record.errorCode,
    }));
    const next = offset + RECORDS_PAGE < matching.length ? writeCursor(offset + RECORDS_PAGE) : null;
    return json(200, { items, next_cursor: next } satisfies Schemas['ExecutionRecordList']);
  }

  private record(execution: StoredExecution, resultKey: string): RouteResponse {
    const record = execution.records.find((each) => each.resultKey === resultKey);
    if (!record?.trace) return problem(EXAMPLES.ExecutionRecordNotFound);
    const { trace } = record;
    const minimal = execution.body.trace_level === 'minimal';
    return json(200, {
      execution_id: execution.body.id,
      trace_level: execution.body.trace_level,
      record_key: trace.record_key ?? {},
      status: trace.status,
      input_hash: trace.input_hash,
      output_hash: trace.output_hash,
      outputs: minimal ? null : trace.outputs,
      trace: minimal ? null : trace,
    } satisfies Schemas['ExecutionRecord']);
  }

  private comparisonRecords(execution: StoredExecution, url: URL): RouteResponse {
    if (!execution.comparison || execution.body.comparison === null) return problem(EXAMPLES.ComparisonNotAvailable);
    const outcomes = url.searchParams.getAll('outcome');
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    const matching = execution.comparison.records.filter((record) => outcomes.length === 0 || outcomes.includes(record.outcome));
    const next = offset + RECORDS_PAGE < matching.length ? writeCursor(offset + RECORDS_PAGE) : null;
    return json(200, { items: matching.slice(offset, offset + RECORDS_PAGE), next_cursor: next } satisfies Schemas['ComparisonRecordList']);
  }
}

/** Who cancels an execution: `simulations.run` for a simulation, `executions.trigger` for the others (as the epic 7 simulation). */
function cancelPermission(execution: Execution | undefined): string[] {
  return [execution?.mode === 'simulation' ? 'simulations.run' : 'executions.trigger'];
}

function versionTarget(version: Version): Schemas['DefinitionTarget'] {
  return { kind: 'version', revision: version.draft_revision, version: version.number };
}

function draftTarget(workflow: StoredWorkflow): Schemas['DefinitionTarget'] {
  return { kind: 'draft', revision: workflow.draft.revision, version: null };
}

/** Whether two lines expect the same: the outputs after the `=>`, in any order. */
function sameOutputs(before: string, after: string): boolean {
  const a = expectedOf(before);
  const b = expectedOf(after);
  return a.size === b.size && [...a].every(([name, value]) => b.get(name) === value);
}

/** The problems of the inputs of a line of the import file: a value of the wrong type for an input of the campaign. */
function lineProblems(line: string): Schemas['TestLineProblem'][] {
  const inputs = line.split('=>')[0] ?? '';
  const problems: Schemas['TestLineProblem'][] = [];
  let offset = 0;
  for (const part of inputs.split(';')) {
    const [rawName = '', ...rest] = part.split('=');
    const name = rawName.trim();
    const value = rest.join('=').trim();
    const start = offset + part.indexOf(value);
    offset += part.length + 1;
    const type = INPUT_TYPES[name];
    if (!type || value === '' || value === 'nulo') continue;
    const isText = value.startsWith('"');
    if (type === 'text' && !isText) {
      problems.push({ code: 'test_value_type_mismatch', message: `${name} é texto; o valor é um número.`, start, end: start + value.length, suggestion: null });
    } else if (type === 'number' && isText) {
      problems.push({ code: 'test_value_type_mismatch', message: `${name} é decimal; o valor é um texto.`, start, end: start + value.length, suggestion: null });
    }
  }
  return problems;
}

/** The line of a test from the trace of a record (E10-11): the inputs it read, then every output, as the language writes them. */
function proposalOf(trace: Schemas['UnitRunTrace']): Schemas['TestCaseProposal'] {
  const literal = (value: Schemas['Value']): string => {
    if (value === null) return 'nulo';
    if (typeof value === 'boolean') return value ? 'verdadeiro' : 'falso';
    if (typeof value === 'string') return /^-?\d+(\.\d+)?$/.test(value) ? value : `"${value}"`;
    return JSON.stringify(value);
  };
  const key = trace.record_key ?? {};
  const inputs = trace.inputs.map((input) => `${input.variable} = ${literal(input.value as Schemas['Value'])}`);
  const outputs = Object.entries(trace.outputs).map(([name, value]) => `${name} = ${literal(value)}`);
  const name = `Registro ${Object.entries(key).map(([part, value]) => `${part} ${String(value)}`).join(', ')}`;
  return { name, line: `${inputs.join('; ')} => ${outputs.join('; ')}`, warnings: [] };
}

/** The errors summed by node and code, from the largest; the node name from the frozen definition. */
function errorGroups(records: readonly BatchRecord[], definition: Definition): Schemas['ErrorGroup'][] {
  const groups = new Map<string, Schemas['ErrorGroup']>();
  const names = new Map<string, string>();
  const walk = (nodes: Definition['root']['nodes']) => {
    for (const node of nodes) {
      names.set(node.id, node.name);
      if (node.type === 'group') walk(node.nodes);
    }
  };
  walk(definition.root.nodes);
  for (const record of records) {
    if (record.status !== 'error' || record.errorCode === null) continue;
    const key = `${record.errorNodeId ?? ''}:${record.errorCode}`;
    const group = groups.get(key) ?? { node_id: record.errorNodeId, node_name: record.errorNodeId ? (names.get(record.errorNodeId) ?? null) : null, code: record.errorCode, count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

/**
 * The types of the catalog variables frozen with the execution (E11-1): every variable the batch source and the Fonte blocks
 * read, with its type and places, as the analysis of the definition gives them.
 */
function variableTypesOf(definition: Definition): Schemas['ExecutionDefinition']['variable_types'] {
  const read = analysisOf(definition).symbols.filter((symbol) => symbol.origin === 'batch_source' || symbol.origin === 'source');
  return Object.fromEntries(read.flatMap((symbol) => (symbol.type === null ? [] : [[symbol.name, { type: symbol.type, scale: symbol.scale }]])));
}

/** The Excel file a run of the "— falhas" read: the repeated sheet, or the corrected `fatores.xlsx` of a failure retry. */
function repeatedFileRead(corrected: boolean): Schemas['FileRead'] {
  const fileName = corrected ? CORRECTED_FILE_NAME : REPEATED_FILE_NAME;
  return {
    dataset_id: REPEATED_FACTORS.id,
    dataset_name: REPEATED_FACTORS.name,
    excel_file_id: REPEATED_EXCEL_FILE_ID,
    file_name: fileName,
    sha256: createHash('sha256').update(fileName).digest('hex'),
    corrected,
  };
}

function datasetBody(dataset: CatalogDataset): Schemas['Dataset'] {
  return {
    id: dataset.id,
    name: dataset.name,
    type: dataset.type,
    connection_id: dataset.connection ? '7c5c0000-0000-4000-8000-00000000c0' + (dataset.connection.startsWith('SQL') ? '02' : '01') : null,
    schema_name: dataset.schema,
    object_name: dataset.object,
    sql: null,
    excel_file_id: dataset.type === 'excel' ? (dataset.id === REPEATED_FACTORS.id ? REPEATED_EXCEL_FILE_ID : '7c5e0000-0000-4000-8000-0000000000e1') : null,
    sheet: dataset.sheet,
    columns: dataset.columns.map((column) => ({ name: column.name, source_type: column.sourceType, type: column.type, scale: column.scale, nullable: false })),
    columns_refreshed_at: '2026-11-20T12:00:00Z',
  };
}

/** The shape the simulation needs (the backend checks the whole schema). */
function isDefinition(value: unknown): value is Definition {
  if (!isObject(value)) return false;
  const definition = value as Partial<Definition>;
  return (
    definition.schema_version === 6 &&
    definition.kind === 'batch' &&
    Array.isArray(definition.root?.inputs) &&
    Array.isArray(definition.root?.nodes) &&
    Array.isArray(definition.root?.output?.fields)
  );
}

function csvValue(value: Schemas['Value']): string {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The CSV of the contract: RFC 4180, `\r\n`, with the `run_id` and the `workflow_version` of the execution in every line. */
function csvOf(definition: Definition, run: Pick<Execution, 'id' | 'workflow_version'>, rows: readonly { resultKey: string; delivery: Delivery }[]): string {
  const keys = definition.root.batch_source?.key ?? [];
  const fields = definition.root.output.fields.map((field) => field.name);
  const lines = [['result_key', 'revision', 'run_id', 'workflow_version', 'status', ...keys, ...fields, '_warnings']];
  for (const { resultKey, delivery } of rows) {
    lines.push([
      resultKey,
      String(delivery.revision),
      run.id,
      String(run.workflow_version ?? ''),
      delivery.status,
      ...keys.map((name) => delivery.recordKey[name] ?? ''),
      ...fields.map((name) => csvValue(delivery.outputs[name] ?? null)),
      delivery.warnings,
    ]);
  }
  return lines.map((line) => line.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function csvField(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The cursor of a page: the position of its first item, as an opaque text. */
function writeCursor(offset: number): string {
  return Buffer.from(`p:${offset}`, 'utf8').toString('base64url');
}

/** The position of a cursor (0 without one); `null` for a cursor this simulation did not make. */
function readCursor(cursor: string | null): number | null {
  if (cursor === null) return 0;
  const match = /^p:(\d+)$/.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  return match ? Number(match[1]) : null;
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** "18/12 às 06:02": the deadline of a reprocessing, as the alert of the backend writes it (the time of Brasília). */
export function deadlineText(instant: string): string {
  const parts = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((each) => each.type === type)?.value ?? '';
  return `${part('day')}/${part('month')} às ${part('hour')}:${part('minute')}`;
}

/** Distance between the contract's example alerts, counted back from the clock of the simulation. */
const EXAMPLE_ALERT_SPACING_MS = 45 * 60 * 1000;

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

function isMultipart(request: Request): boolean {
  return (request.headers()['content-type'] ?? '').startsWith('multipart/form-data');
}

function readJson(request: Request): Record<string, unknown> | undefined {
  if (isMultipart(request)) return undefined;
  try {
    const body: unknown = request.postDataJSON();
    return isObject(body) ? body : undefined;
  } catch {
    return undefined;
  }
}

/** The `file` part of a `multipart/form-data` body: its file name and its bytes. */
function readMultipartFile(request: Request): { name: string; content: Buffer } | null {
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/.exec(request.headers()['content-type'] ?? '');
  const body = request.postDataBuffer();
  const mark = boundary?.[1] ?? boundary?.[2];
  if (!mark || !body) return null;
  const text = body.toString('latin1');
  for (const part of text.split(`--${mark}`)) {
    const split = part.indexOf('\r\n\r\n');
    if (split < 0) continue;
    const headers = part.slice(0, split);
    if (!/name="file"/.test(headers)) continue;
    const name = /filename="([^"]*)"/.exec(headers)?.[1] ?? '';
    const content = part.slice(split + 4).replace(/\r\n$/, '');
    return { name: Buffer.from(name, 'latin1').toString('utf8'), content: Buffer.from(content, 'latin1') };
  }
  return null;
}
