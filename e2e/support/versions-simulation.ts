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
import type { BrowserContext, Page, Request, Response, Route } from '@playwright/test';
import { FACTORS } from '../epic-5/support/campaign';
import { epic7VariablesOf } from '../epic-7/support/campaign';
import { EXAMPLES, type Schemas, type Session } from './contract';
import { REPEATED_FACTORS } from './failures-campaign';
import { API_ROUTES, isApiCall } from './simulated-api';
import { describe, describeMarkdown } from './versions-campaign';
import { type Execution, type StoredVersion, type StoredWorkflow, type StoredExecution, type Caller, type RouteResponse, type ReceivedCall, versionTarget, draftTarget } from './versions-simulation-model';
import { json, problem, markdown, isMultipart, readJson } from './versions-simulation-http';
import { onTheWire } from './versions-simulation-wire';
import { datasetBody, qualifiedInputsOf, variableTypesOf } from './versions-simulation-engine';
import { SimulationPropagation } from './versions-simulation-propagation';

export type { ReceivedCall } from './versions-simulation-model';
export type { VersionsSimulationOptions } from './versions-simulation-state';
export { deadlineText } from './versions-simulation-reprocessing';

const CSRF_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESULT_KEY = /^[0-9a-f]{64}$/;

const KNOWN_ROUTES = ['workflows', 'formula-language', 'datasets', 'notifications', 'schedules', 'versions', 'executions', 'audit', 'states', 'components'];

export class VersionsSimulation extends SimulationPropagation {
  readonly unexpected: string[] = [];
  readonly calls: ReceivedCall[] = [];

  private readonly sessions = new Map<BrowserContext, Promise<Caller | null>>();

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

  /** `line-analysis`: the names of the campaign; what the instances of the draft read inside come qualified (epic 12). */
  private lineAnalysis(workflow: StoredWorkflow): Schemas['TestLineAnalysis'] {
    const base = structuredClone(EXAMPLES.TestLineAnalysis) as Schemas['TestLineAnalysis'];
    const { plain, qualified, hiddenOutputs } = qualifiedInputsOf(workflow.draft.definition, this.world());
    return {
      problems: [],
      names: {
        ...base.names,
        inputs: [...base.names.inputs.filter((input) => !plain.includes(input.name)), ...qualified],
        outputs: base.names.outputs.filter((output) => !hiddenOutputs.includes(output.name)),
      },
    };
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
        return denied('workflows.view') ?? workflow((stored) => json(200, { items: stored.tests } satisfies Schemas['TestCaseList']));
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
        return denied('test_cases.edit', 'client_test_cases.edit') ?? workflow((stored) => json(200, this.lineAnalysis(stored)));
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
      case 'GET /v1/workflows/{id}/versions': {
        const statuses = url.searchParams.getAll('status');
        return denied('workflows.view') ?? workflow((stored) => json(200, { items: this.versionsOf(stored).filter((each) => statuses.length === 0 || statuses.includes(each.status)), next_cursor: null } satisfies Schemas['WorkflowVersionList']));
      }
      case 'POST /v1/workflows/{id}/versions':
        return denied('versions.submit') ?? workflow((stored) => this.submit(stored, request, caller));
      case 'GET /v1/workflows/{id}/versions/{number}':
        return denied('workflows.view') ?? version((stored) => json(200, stored.body));
      case 'GET /v1/workflows/{id}/versions/{number}/definition':
        return denied('workflows.view') ?? version((stored) => json(200, { draft_revision: stored.body.draft_revision, definition: onTheWire(stored.definition) } satisfies Schemas['WorkflowVersionDefinition']));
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
      // --- Epic 12: workflow function and components ---
      case 'POST /v1/workflows/{id}/draft/componentizations':
        return denied('workflows.edit') ?? workflow((stored) => this.componentize(stored, request, caller));
      case 'GET /v1/components':
        return denied('workflows.view') ?? this.components(url);
      case 'GET /v1/workflows/{id}/versions/{number}/interface':
        return denied('workflows.view') ?? version((stored, owner) => this.interfaceRoute(owner, stored));
      case 'GET /v1/workflows/{id}/usages':
        return denied('workflows.view') ?? workflow((stored) => this.usages(stored));
      case 'GET /v1/versions':
        return denied('workflows.view') ?? this.tenantVersions(url);
      // --- Executions (the batch on the published version, the simulation) ---
      case 'POST /v1/workflows/{id}/executions':
        return denied('executions.trigger') ?? workflow((stored) => this.trigger(stored, request, caller));
      case 'POST /v1/workflows/{id}/execution-plan':
        return workflow((stored) => this.executionPlan(stored, request, can));
      case 'GET /v1/executions':
        return denied('executions.view') ?? this.executionList(url);
      case 'GET /v1/executions/{id}':
        return denied('executions.view') ?? execution((stored) => json(200, this.read(stored)));
      case 'GET /v1/executions/{id}/definition':
        return execution((stored) =>
          this.traceDenied(stored, can) ??
          json(200, { draft_revision: stored.body.draft_revision, workflow_version: stored.body.workflow_version, variable_types: variableTypesOf(stored.definition), components: this.frozenComponents(stored), definition: onTheWire(stored.definition) } satisfies Schemas['ExecutionDefinition']),
        );
      // --- Epic 14: the dependents of an execution, the propagation to them and the refused cascade ---
      case 'GET /v1/executions/{id}/dependents':
        return denied('executions.view') ?? execution((stored) => this.dependents(stored));
      case 'POST /v1/executions/{id}/propagations':
        return denied('executions.reprocess') ?? execution((stored) => this.propagate(stored, request, caller));
      case 'GET /v1/executions/{id}/tree':
        return denied('executions.view') ?? execution((stored) => this.tree(stored));
      case 'POST /v1/states/{id}/cascade-simulations':
        return denied('states.adjust', 'simulations.run') ?? problem(EXAMPLES.CascadeListUnavailable);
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
}

/** Who cancels an execution: `simulations.run` for a simulation, `executions.trigger` for the others (as the epic 7 simulation). */
function cancelPermission(execution: Execution | undefined): string[] {
  return [execution?.mode === 'simulation' ? 'simulations.run' : 'executions.trigger'];
}
