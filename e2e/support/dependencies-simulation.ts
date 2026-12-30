// Epic 13 simulated API: the closing by note (B), which uses the result of the origin (A). The answers are the contract's
// examples (contract.ts); what the flow changes is kept here: the draft of B, the run of B waiting for A, the run of A that
// ends when the test says so, the dismissals in A and the failure retry of B. The catalog has the one dataset of B's batch
// source. The session is the one of Epic2Simulation, which answers what this does not. Since F252 it also answers the other
// flows of the epic: the second batch that reuses the result, the v2 of the origin, the version of B that pins it, the origin
// that aborts, the cancellation while waiting, the simulations and the dependency cycle in the draft of A. The executions and
// the plan are in dependencies-simulation-runs.ts; the versions in dependencies-simulation-versions.ts.
import type { Page, Request, Route } from '@playwright/test';
import { EXAMPLES, type Schemas } from './contract';
import { API_ROUTES, isApiCall } from './simulated-api';
import { stubDependents } from './propagation-stub';
import {
  CLOSING_CSV,
  CLOSING_ID,
  CLOSING_NAME,
  CLOSING_RUN_ID,
  closingNotes,
  deliveredCsv,
  resultKey,
  retriedNotes,
  type Note,
  DependencyRuns,
  ORIGIN_ID,
  ORIGIN_NAME,
  ORIGIN_RUN_ID,
  PERIOD,
  RETRY_RUN_ID,
  type Run,
} from './dependencies-simulation-runs';
import { DependencyVersions } from './dependencies-simulation-versions';

export { CLOSING_CSV, CLOSING_ID, CLOSING_NAME, CLOSING_RUN_ID, ORIGIN_ID, ORIGIN_NAME, ORIGIN_RUN_ID, PERIOD, RETRY_RUN_ID };

export const DATASET_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e11';
const ITEM_KEYS = {
  '5': 'b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9011',
  '14': 'b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9012',
} as const;
const ORIGIN_ERRORS = [
  { note: '5', item: '3', key: ITEM_KEYS['5'] },
  { note: '14', item: '1', key: ITEM_KEYS['14'] },
];

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const AT = '2026-03-02T13:40:00Z';

const DATASET: Schemas['Dataset'] = {
  id: DATASET_ID,
  name: 'Campanha: notas',
  type: 'excel',
  connection_id: null,
  schema_name: null,
  object_name: null,
  sql: null,
  excel_file_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e99',
  sheet: 'notas',
  columns: [
    { name: 'nota_id', source_type: 'numeric', type: 'integer', scale: null, nullable: false },
    { name: 'emissao', source_type: 'date', type: 'date', scale: null, nullable: false },
  ],
  columns_refreshed_at: AT,
};

const VARIABLES: Schemas['Variable'][] = [
  { id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c71', dataset_id: DATASET_ID, column: 'nota_id', name: 'nota_id', type: 'integer', scale: null },
  { id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c72', dataset_id: DATASET_ID, column: 'emissao', name: 'emissao', type: 'date', scale: null },
];

const DECLARED = EXAMPLES.DraftWithDependency.definition as Schemas['WorkflowDefinition'];

/** The draft of B before the dependency: the batch source over the notes, and no block yet. */
const START: Schemas['WorkflowDefinition'] = {
  ...structuredClone(DECLARED),
  parameters: (DECLARED.parameters ?? []).map((parameter) => ({ ...parameter, default: { kind: 'relative', value: 'previous_month' } })),
  dependencies: [],
  root: { ...structuredClone(DECLARED.root), nodes: [], output: { fields: [] } },
};

const BASE_SYMBOLS: Schemas['Symbol'][] = [
  { name: 'nota_id', type: 'integer', scale: null, cardinality: 'linear', list: null, origin: 'batch_source', node_id: null, group_id: null, scope: null },
  { name: 'emissao', type: 'date', scale: null, cardinality: 'linear', list: null, origin: 'batch_source', node_id: null, group_id: null, scope: null },
];

interface Answer {
  status: number;
  body?: unknown;
  contentType?: string;
  /** Sent as it is (the CSV), instead of JSON. */
  text?: string;
  headers?: Record<string, string>;
}

const json = (status: number, body: unknown): Answer => ({ status, body });
const problem = (status: number, body: unknown): Answer => ({ status, body, contentType: 'application/problem+json' });
const notFound = (): Answer => problem(404, EXAMPLES.NotFound);

const csvAnswer = (text: string): Answer => ({
  status: 200,
  text,
  contentType: 'text/csv; charset=utf-8',
  headers: { 'content-disposition': 'attachment; filename="resultado.csv"', 'access-control-expose-headers': 'Content-Disposition' },
});

/** The definition of A: the items of the period, with no dependency. Its draft is where the cycle is tried. */
const ORIGIN_DEFINITION: Schemas['WorkflowDefinition'] = structuredClone(START);

/** A record of the note 1 calculated with the kept result of the origin (94.28 and 3 items, `expected_dependency.csv`). */
function calculatedRecord(recordKey: Schemas['RecordKey']): Schemas['UnitRunTrace'] {
  const calculation = (node_id: string, name: string, value: string) => ({
    type: 'calculation' as const,
    node_id,
    status: 'ok' as const,
    values: { [name]: value },
    matched_rule: null,
    warnings: [],
    error: null,
  });
  return {
    status: 'ok',
    record_key: recordKey,
    inputs: [],
    nodes: [calculation('calc_pontos_nota', 'pontos_nota', '94.28'), calculation('calc_itens_pontuados', 'itens_pontuados', '3')],
    outputs: { pontos_nota: '94.28', itens_pontuados: '3' },
    input_hash: 'sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a',
    output_hash: 'sha256:44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8b',
    error: null,
    warnings: [],
  };
}

export class DependenciesSimulation {
  readonly unexpected: string[] = [];
  /** The requests the shell sent to the routes of the simulation, as "METHOD /path". */

  private readonly drafts = new Map([
    [CLOSING_ID, { definition: structuredClone(START), revision: 1 }],
    [ORIGIN_ID, { definition: structuredClone(ORIGIN_DEFINITION), revision: 2 }],
  ]);
  private readonly runs = new DependencyRuns();
  private readonly versions = new DependencyVersions(
    (id) => this.name(id),
    { [CLOSING_ID]: { ...structuredClone(DECLARED), parameters: START.parameters }, [ORIGIN_ID]: DECLARED },
  );
  private dismissed = new Set<string>();

  constructor(private readonly shellOrigin: string) {}

  async install(page: Page): Promise<void> {
    await page.route(API_ROUTES, (route) => (isApiCall(route, this.shellOrigin) ? this.respond(route) : route.fallback()));
    await stubDependents(page, this.shellOrigin);
  }

  /** The runs of the origin end, with the two items that had no match, and B goes on. */
  finishOrigin(): void {
    this.runs.finishOrigin();
  }

  /** The runs of the origin abort (too many errors), and the runs of B waiting for them abort too. */
  abortOrigin(): void {
    this.runs.abortOrigin();
  }

  /** "Someone published the v2 of the origin": B's pinned v1 gets the notice of the newer version. */
  publishOriginV2(): void {
    this.versions.publishOriginV2(DECLARED);
  }

  /** The executions of a workflow, newest first: what the lists of executions would show. */
  runsOf(workflowId: string): Run[] {
    const workflow = workflowId === ORIGIN_ID ? 'origin' : 'closing';
    return [...this.runs.runs.values()].filter((run) => run.workflow === workflow).reverse();
  }

  /** The saved draft of B. */
  savedDefinition(): Schemas['WorkflowDefinition'] {
    return this.drafts.get(CLOSING_ID)!.definition;
  }

  /** The draft of B as it is after the dependency and the Fonte over its result: the one of the contract's example. */
  declareDependency({ withoutPeriod = false }: { withoutPeriod?: boolean } = {}): void {
    const definition: Schemas['WorkflowDefinition'] = { ...structuredClone(DECLARED), parameters: START.parameters };
    if (withoutPeriod) for (const dependency of definition.dependencies ?? []) dependency.parameters = [];
    this.drafts.set(CLOSING_ID, { definition, revision: 1 });
  }

  private async respond(route: Route): Promise<void> {
    const request = route.request();
    const method = request.method().toUpperCase();
    const url = new URL(request.url());
    // The session and its preflight are the epic 2 simulation's.
    if (method === 'OPTIONS' || url.pathname.startsWith('/v1/session')) {
      await route.fallback();
      return;
    }
    const answer = this.handle(method, url, request);
    if (!answer) {
      this.unexpected.push(`${method} ${url.pathname}`);
      await route.fulfill({ status: 501, headers: this.cors(request), body: '' });
      return;
    }
    const headers = { ...this.cors(request), ...answer.headers };
    if (answer.body !== undefined || answer.text !== undefined) headers['content-type'] = answer.contentType ?? 'application/json';
    const body = answer.text ?? (answer.body === undefined ? undefined : JSON.stringify(answer.body));
    await route.fulfill({ status: answer.status, headers, body });
  }

  private cors(request: Request): Record<string, string> {
    return { 'access-control-allow-origin': request.headers()['origin'] ?? this.shellOrigin, 'access-control-allow-credentials': 'true', vary: 'Origin' };
  }

  private handle(method: string, url: URL, request: Request): Answer | undefined {
    const path = url.pathname.replace(/^\/v1/, '');
    const route = `${method} ${path}`;
    const workflow = /^\/workflows\/([^/]+)(\/.*)?$/.exec(path);
    if (workflow) return this.workflowRoute(method, workflow[1]!, workflow[2] ?? '', request);
    const execution = /^\/executions\/([^/]+)(\/.*)?$/.exec(path);
    if (execution) return this.executionRoute(method, execution[1]!, execution[2] ?? '', request);
    switch (route) {
      case 'GET /workflows':
        return json(200, { items: [this.summary(CLOSING_ID), this.summary(ORIGIN_ID)], next_cursor: null } satisfies Schemas['WorkflowList']);
      case 'GET /formula-language':
        return json(200, EXAMPLES.FormulaLanguage);
      case 'GET /connections':
        return json(200, { items: [] } satisfies Schemas['ConnectionList']);
      case 'GET /excel-files':
        return json(200, { items: [] } satisfies Schemas['ExcelFileList']);
      case 'GET /datasets':
        return json(200, { items: [DATASET] } satisfies Schemas['DatasetList']);
      case `GET /datasets/${DATASET_ID}`:
        return json(200, DATASET);
      // The dataset of B and of A: it is not removed, and the answer says who uses it.
      case `DELETE /datasets/${DATASET_ID}`:
        return { status: 409, body: EXAMPLES.DatasetInUse, contentType: 'application/problem+json' };
      case `GET /datasets/${DATASET_ID}/variables`:
        return json(200, { items: VARIABLES } satisfies Schemas['VariableList']);
      case 'GET /states':
        return json(200, { items: [], next_cursor: null } satisfies Schemas['StateList']);
      case 'GET /schedules':
        return json(200, { items: [], next_cursor: null } satisfies Schemas['ScheduleList']);
      case 'GET /notifications':
        return json(200, { items: [], next_cursor: null, unread_count: 0 } satisfies Schemas['NotificationList']);
      case 'GET /versions':
        return json(200, { items: [], next_cursor: null } satisfies Schemas['WorkflowVersionList']);
      default:
        return undefined;
    }
  }

  // --- Workflows ---

  private name(id: string): string {
    return id === ORIGIN_ID ? ORIGIN_NAME : CLOSING_NAME;
  }

  private summary(id: string): Schemas['WorkflowSummary'] {
    const draft = this.drafts.get(id)!;
    const { version } = this.versions.published(id);
    const open = this.versions.open(id)?.version;
    return {
      id,
      name: this.name(id),
      objective: null,
      kind: 'batch',
      updated_at: AT,
      updated_by: ANA,
      draft: { revision: draft.revision, updated_at: AT, updated_by: ANA, node_count: 0, problem_count: 0 },
      published_version: { number: version.number, message: version.message, published_at: version.published_at ?? AT, published_by: ANA },
      open_version: open ? { number: open.number, status: open.status } : null,
    };
  }

  /** The problems of a definition: a required parameter of the origin without a value, or a dependency cycle. */
  private problems(workflowId: string, definition: Schemas['WorkflowDefinition']): Schemas['Analysis']['problems'] {
    const problems: Schemas['Analysis']['problems'] = [];
    (definition.dependencies ?? []).forEach((dependency, index) => {
      if (workflowId === ORIGIN_ID && dependency.workflow_id === CLOSING_ID) {
        const [cycle] = (EXAMPLES.AnalysisDependencyCycle as Schemas['Analysis']).problems;
        problems.push({ ...cycle!, path: `dependencies[${index}].version` });
      }
      if (dependency.workflow_id === ORIGIN_ID && !dependency.parameters.some((parameter) => parameter.name === 'periodo')) {
        const [missing] = (EXAMPLES.AnalysisDependencyParameterMissing as Schemas['Analysis']).problems;
        problems.push({ ...missing!, path: `dependencies[${index}].parameters` });
      }
    });
    return problems;
  }

  /** The symbols of the definition: the batch source, the lists and outputs of the Fonte blocks and the calculations. */
  private symbols(definition: Schemas['WorkflowDefinition']): Schemas['Symbol'][] {
    const symbols: Schemas['Symbol'][] = [...BASE_SYMBOLS];
    const base = { scale: null, list: null, group_id: null, scope: null };
    for (const node of definition.root.nodes) {
      if (node.type === 'source' && node.mode === 'multiple') {
        symbols.push({ ...base, name: node.list_name, type: null, cardinality: 'multiple', origin: 'source', node_id: node.id });
        for (const output of node.outputs) {
          const decimal = output.name.startsWith('pontos');
          symbols.push({ ...base, name: output.name, type: decimal ? 'decimal' : 'integer', scale: decimal ? 2 : null, cardinality: 'multiple', list: node.list_name, origin: 'source', node_id: node.id });
        }
      }
      if (node.type === 'calculation') {
        symbols.push({ ...base, name: node.output.name, type: node.output.type, scale: node.output.type === 'decimal' ? 2 : null, cardinality: 'linear', origin: 'calculation', node_id: node.id });
      }
    }
    return symbols;
  }

  private analysis(workflowId: string, definition: Schemas['WorkflowDefinition']): Schemas['Analysis'] {
    return {
      problems: this.problems(workflowId, definition),
      symbols: this.symbols(definition),
      dependencies: [],
      order: definition.root.nodes.map((node) => node.id),
      groups: [],
      components: [],
      workflow_dependencies: (definition.dependencies ?? []).map((dependency) => {
        const latest = this.versions.published(dependency.workflow_id).version.number;
        return {
          alias: dependency.alias,
          workflow_id: dependency.workflow_id,
          workflow_name: this.name(dependency.workflow_id),
          version: dependency.version,
          latest_version: latest,
          newer_available: dependency.version !== null && latest > dependency.version,
        };
      }),
    };
  }

  private draftBody(id: string): Schemas['Draft'] {
    const draft = this.drafts.get(id)!;
    return { ...this.analysis(id, draft.definition), workflow_id: id, revision: draft.revision, definition: draft.definition, updated_at: AT, updated_by: ANA };
  }

  /** The version of the origin the dependency of a definition pins; 1 without a dependency. */
  private pinned(definition: Schemas['WorkflowDefinition']): number {
    return definition.dependencies?.[0]?.version ?? 1;
  }

  private planItem(mode: 'batch' | 'simulation', version: number): Schemas['ExecutionPlan'] {
    const action = this.runs.planFor(mode, version);
    const example = (
      action === 'reuse' ? EXAMPLES.ExecutionPlanReuse : action === 'run_only' ? EXAMPLES.ExecutionPlanRunOnly : EXAMPLES.ExecutionPlanRunAndDeliver
    ) as Schemas['ExecutionPlan'];
    return { items: example.items.map((item) => ({ ...item, version })) };
  }

  private workflowRoute(method: string, id: string, rest: string, request: Request): Answer | undefined {
    if (id !== CLOSING_ID && id !== ORIGIN_ID) return notFound();
    const version = /^\/versions\/(\d+)(\/[a-z-]+)?$/.exec(rest);
    if (version) return this.versionRoute(method, id, Number(version[1]), version[2] ?? '');
    switch (`${method} ${rest}`) {
      case 'GET ':
        return json(200, { ...this.summary(id), created_at: AT, created_by: ANA, test_case_count: 0 } satisfies Schemas['Workflow']);
      case 'GET /draft':
        return json(200, this.draftBody(id));
      case 'PUT /draft': {
        const body = request.postDataJSON() as Schemas['DraftUpdate'];
        this.drafts.set(id, { definition: body.definition, revision: this.drafts.get(id)!.revision + 1 });
        return json(200, this.draftBody(id));
      }
      case 'POST /draft/analysis':
        return json(200, this.analysis(id, (request.postDataJSON() as { definition: Schemas['WorkflowDefinition'] }).definition));
      case 'POST /draft/test-runs':
        return json(200, {
          target: { kind: 'draft', revision: this.drafts.get(id)!.revision, version: null },
          ran_at: AT,
          summary: { total: 0, passed: 0, failed: 0, invalid: 0 },
          results: [],
        } satisfies Schemas['TestRun']);
      // Like the back: first a required parameter without value and without default is refused; then, without a kept result
      // of the origin for the period of the record, **Calcular** says so, with **Simular**.
      case 'POST /draft/unit-runs': {
        const { definition } = this.drafts.get(id)!;
        const body = request.postDataJSON() as { record_key?: Schemas['RecordKey']; parameters?: Record<string, unknown> };
        const missing = (definition.parameters ?? []).filter(({ name, required, default: fallback }) => required && !fallback && body.parameters?.[name] === undefined);
        if (missing.length > 0) {
          const fields = Object.fromEntries(missing.map(({ name }) => [name, 'Parâmetro obrigatório sem valor.']));
          return problem(422, { ...EXAMPLES.MissingParameter, fields });
        }
        if (!this.runs.hasResult(this.pinned(definition))) return problem(409, EXAMPLES.DependencyResultMissing);
        return json(200, calculatedRecord(body.record_key ?? { nota_id: '1' }));
      }
      case 'GET /draft/diff':
        return json(200, this.versions.draftDiff(id, this.versions.published(id).version.number, this.drafts.get(id)!.revision));
      case 'GET /reference-files':
        return json(200, { items: [] } satisfies Schemas['ReferenceFileList']);
      case 'GET /test-cases':
        return json(200, { items: [] } satisfies Schemas['TestCaseList']);
      case 'GET /states':
        return json(200, { items: [] } satisfies Schemas['StateDefinitionList']);
      case 'GET /usages':
        return json(200, id === ORIGIN_ID ? EXAMPLES.WorkflowUsagesDependsOn : ({ latest_version: 1, items: [] } satisfies Schemas['WorkflowUsages']));
      case 'GET /versions':
        return json(200, { items: this.versions.list(id).map((entry) => entry.version).reverse(), next_cursor: null } satisfies Schemas['WorkflowVersionList']);
      case 'POST /versions': {
        const body = request.postDataJSON() as Schemas['NewWorkflowVersion'];
        return json(201, this.versions.submit(id, body.message, this.drafts.get(id)!.definition, body.revision));
      }
      case 'POST /execution-plan': {
        if (id === ORIGIN_ID) return json(200, { items: [] } satisfies Schemas['ExecutionPlan']);
        const body = request.postDataJSON() as { mode?: 'batch' | 'simulation'; version?: number };
        const definition = body.version === undefined ? this.drafts.get(id)!.definition : this.versions.find(id, body.version)!.definition;
        return json(200, this.planItem(body.mode ?? 'batch', this.pinned(body.mode === 'simulation' ? definition : this.versions.published(id).definition)));
      }
      case 'POST /executions': {
        const body = request.postDataJSON() as { confirm_overlap?: boolean };
        if (this.runs.alreadyDelivered() && !body.confirm_overlap) return problem(409, EXAMPLES.ScopeAlreadyDelivered);
        return json(202, this.runs.closingExecution(this.runs.trigger('batch', this.pinned(this.versions.published(id).definition))));
      }
      case 'POST /simulations': {
        const body = request.postDataJSON() as { version?: number };
        if (id === ORIGIN_ID) return json(202, this.runs.originExecution(this.runs.simulateOrigin(body.version ?? 1), this.dismissed.size));
        const definition = body.version === undefined ? this.drafts.get(id)!.definition : this.versions.find(id, body.version)!.definition;
        return json(202, this.runs.closingExecution(this.runs.trigger('simulation', this.pinned(definition))));
      }
      default:
        return undefined;
    }
  }

  private versionRoute(method: string, id: string, number: number, rest: string): Answer | undefined {
    const entry = this.versions.find(id, number);
    if (!entry) return notFound();
    switch (`${method} ${rest}`) {
      case 'GET ':
        return json(200, entry.version);
      case 'GET /definition':
        return json(200, { draft_revision: entry.version.draft_revision, definition: entry.definition } satisfies Schemas['WorkflowVersionDefinition']);
      case 'GET /result-interface':
        return json(200, { ...(EXAMPLES.ResultInterface as Schemas['ResultInterface']), version: number });
      case 'GET /test-results':
        return json(200, {
          target: { kind: 'version', revision: entry.version.draft_revision, version: number },
          ran_at: AT,
          summary: { total: 0, passed: 0, failed: 0, invalid: 0 },
          results: [],
        } satisfies Schemas['TestRun']);
      case 'GET /diff':
        return json(200, this.versions.diff(id, number));
      case 'GET /description':
        return json(200, EXAMPLES.DescriptionDependencyLink);
      case 'POST /approval':
        return json(200, this.versions.approve(id, number));
      case 'POST /publication':
        return json(200, this.versions.publish(id, number));
      default:
        return undefined;
    }
  }

  // --- Executions ---

  private run(id: string): Run | undefined {
    return this.runs.runs.get(id);
  }

  private retryRun(): Schemas['Execution'] {
    const done = EXAMPLES.ExecutionDependencyCompletedWithErrors as Schemas['Execution'];
    return {
      ...done,
      id: RETRY_RUN_ID,
      mode: 'failure_retry',
      status: 'completed',
      total_records: 2,
      progress: { chunks_done: 1, records_done: 2 },
      totals: { read: 2, ok: 2, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
      error_groups: [],
      output: { available: true, expires_at: null, rows: 2 },
      origin_execution: { id: CLOSING_RUN_ID, mode: 'batch', created_at: done.created_at },
      dependencies: done.dependencies.map((dependency) => ({ ...dependency, how: 'reused' })),
    };
  }

  private execution(run: Run): Schemas['Execution'] {
    return run.workflow === 'origin' ? this.runs.originExecution(run, this.dismissed.size) : this.runs.closingExecution(run);
  }

  private csv(run: Run): Answer {
    const child = run.child ? this.run(run.child.id) : undefined;
    const text =
      run.workflow === 'origin'
        ? 'result_key,revision,run_id,workflow_version,status,nota_id,item_seq,pontos,elegivel,_warnings\r\n'
        : deliveredCsv(run.id, closingNotes(child?.version ?? 1));
    return csvAnswer(text);
  }

  /** The records of the closing (or of its retry) in the statuses asked for, in the order of the batch. */
  private closingRecords(notes: readonly Note[], statuses: readonly string[]): Schemas['ExecutionRecordList'] {
    const blocked = EXAMPLES.ExecutionRecordListBlocked.items as Schemas['ExecutionRecordList']['items'];
    const items = notes
      .filter((each) => statuses.length === 0 || statuses.includes(each.status))
      .map((each) =>
        each.status === 'blocked'
          ? blocked.find((item) => item.record_key?.nota_id === each.note)!
          : { result_key: resultKey(each.note), record_key: { nota_id: each.note }, status: 'ok' as const, error_node_id: null, error_code: null, error_path: null, blocked_by: null },
      );
    return { items, next_cursor: null };
  }

  private originRecords(): Schemas['ExecutionRecordList'] {
    return {
      items: ORIGIN_ERRORS.map(({ note, item, key }) => ({
        result_key: key,
        record_key: { nota_id: note, item_seq: item },
        status: 'error',
        error_node_id: 'produto',
        error_code: 'no_match',
        error_path: null,
        blocked_by: null,
      })),
      next_cursor: null,
    };
  }

  private originRecord(key: string): Answer {
    const found = ORIGIN_ERRORS.find((each) => each.key === key);
    if (!found) return notFound();
    return json(200, {
      execution_id: ORIGIN_RUN_ID,
      trace_level: 'minimal',
      record_key: { nota_id: found.note, item_seq: found.item },
      status: 'error',
      blocked_by: null,
      input_hash: 'sha256:c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f901122',
      output_hash: null,
      outputs: null,
      trace: null,
    } satisfies Schemas['ExecutionRecord']);
  }

  private executionRoute(method: string, id: string, rest: string, request: Request): Answer | undefined {
    const retry = id === RETRY_RUN_ID;
    const run = this.run(id);
    if (!run && !retry) return notFound();
    const origin = run?.workflow === 'origin';
    switch (`${method} ${rest}`) {
      case 'GET ':
        return json(200, retry ? this.retryRun() : this.execution(run!));
      case 'GET /tree':
        return json(200, this.runs.tree(retry ? this.run(CLOSING_RUN_ID)! : run!));
      case 'GET /definition':
        return json(200, { draft_revision: 4, workflow_version: 1, variable_types: null, components: {}, definition: DECLARED } satisfies Schemas['ExecutionDefinition']);
      case 'GET /records':
        if (origin) return json(200, this.originRecords());
        return json(200, this.closingRecords(retry ? retriedNotes() : closingNotes(1), new URL(request.url()).searchParams.getAll('status')));
      case 'GET /output':
        if (!retry) return this.csv(run!);
        return csvAnswer(deliveredCsv(RETRY_RUN_ID, retriedNotes()));
      case 'GET /dismissals':
        return json(200, { items: [], next_cursor: null } satisfies Schemas['DismissalList']);
      case 'POST /dismissals': {
        if (!origin) return notFound();
        const keys = (request.postDataJSON() as { result_keys?: string[] }).result_keys ?? ORIGIN_ERRORS.map((each) => each.key);
        for (const key of keys) this.dismissed.add(key);
        return json(200, { dismissed: keys.length, totals: this.runs.originTotals(this.dismissed.size) } satisfies Schemas['DismissalResult']);
      }
      case 'POST /failure-retries':
        return json(202, this.retryRun());
      case 'POST /cancel': {
        const cancelled = run ? this.runs.cancel(run.id) : undefined;
        return cancelled ? json(202, this.execution(cancelled)) : problem(409, EXAMPLES.NotAwaitingDecision);
      }
      default:
        break;
    }
    const record = /^\/records\/([0-9a-f]{64})$/.exec(rest);
    if (method !== 'GET' || !record) return undefined;
    if (origin) return this.originRecord(record[1]!);
    // Any blocked record of B answers as the example, with the key of the list line.
    const line = EXAMPLES.ExecutionRecordListBlocked.items.find((item) => item.result_key === record[1]);
    return line ? json(200, { ...EXAMPLES.ExecutionRecordBlocked, record_key: line.record_key, blocked_by: line.blocked_by }) : notFound();
  }
}
