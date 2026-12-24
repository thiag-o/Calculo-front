// Epic 13 simulated API: the closing by note (B), which uses the result of the origin (A). The answers are the contract's
// examples (contract.ts); what the flow changes is kept here: the draft of B, the run of B waiting for A, the run of A that
// ends when the test says so, the dismissals in A and the failure retry of B. The catalog has the one dataset of B's batch
// source. The session is the one of Epic2Simulation, which answers what this does not.
import type { Page, Request, Route } from '@playwright/test';
import { EXAMPLES, type Schemas } from './contract';
import { API_ROUTES, isApiCall } from './simulated-api';

export const CLOSING_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e32';
export const CLOSING_NAME = 'Campanha de referência — fechamento por nota';
export const ORIGIN_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';
export const ORIGIN_NAME = 'Campanha de referência — origem';

/** The runs of B (the closing), of A (the origin, started by B) and of the failure retry of B. */
export const CLOSING_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01';
export const ORIGIN_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d02';
export const RETRY_RUN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d08';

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
}

const json = (status: number, body: unknown): Answer => ({ status, body });
const notFound = (): Answer => ({ status: 404, body: EXAMPLES.NotFound, contentType: 'application/problem+json' });
const ref = (id: string, name: string) => ({ id, name });

export class DependenciesSimulation {
  readonly unexpected: string[] = [];
  /** The requests the shell sent to the routes of the simulation, as "METHOD /path". */
  readonly calls: string[] = [];

  private draft = structuredClone(START);
  private revision = 1;
  private originDone = false;
  private dismissed = new Set<string>();

  constructor(private readonly shellOrigin: string) {}

  async install(page: Page): Promise<void> {
    await page.route(API_ROUTES, (route) => (isApiCall(route, this.shellOrigin) ? this.respond(route) : route.fallback()));
  }

  /** The origin run ends: with the two items that had no match, and B goes on. */
  finishOrigin(): void {
    this.originDone = true;
  }

  savedDefinition(): Schemas['WorkflowDefinition'] {
    return this.draft;
  }

  /** The draft of B as it is after the dependency and the Fonte over its result: the one of the contract's example. */
  declareDependency(): void {
    this.draft = { ...structuredClone(DECLARED), parameters: START.parameters };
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
    this.calls.push(`${method} ${url.pathname}`);
    const answer = this.handle(method, url, request);
    if (!answer) {
      this.unexpected.push(`${method} ${url.pathname}`);
      await route.fulfill({ status: 501, headers: this.cors(request), body: '' });
      return;
    }
    const headers = this.cors(request);
    if (answer.body !== undefined) headers['content-type'] = answer.contentType ?? 'application/json';
    await route.fulfill({ status: answer.status, headers, body: answer.body === undefined ? undefined : JSON.stringify(answer.body) });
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
    return {
      id,
      name: this.name(id),
      objective: null,
      kind: 'batch',
      updated_at: AT,
      updated_by: ANA,
      draft: { revision: id === CLOSING_ID ? this.revision : 2, updated_at: AT, updated_by: ANA, node_count: 0, problem_count: 0 },
      published_version: { number: 1, message: 'Primeira versão', published_at: '2026-03-01T13:00:00Z', published_by: ANA },
      open_version: null,
    };
  }

  private version(id: string): Schemas['WorkflowVersion'] {
    return {
      workflow_id: id,
      workflow: ref(id, this.name(id)),
      number: 1,
      status: 'published',
      message: 'Primeira versão',
      draft_revision: 4,
      base_version: null,
      submitted_by: ANA,
      submitted_at: '2026-03-01T12:00:00Z',
      decision: { kind: 'approved', by: ANA, at: '2026-03-01T12:30:00Z', reason: null },
      published_by: ANA,
      published_at: '2026-03-01T13:00:00Z',
      superseded_by: null,
      superseded_at: null,
      test_run: { ran_at: '2026-03-01T12:00:00Z', total: 0, passed: 0, failed: 0, invalid: 0 },
      test_changes: { total: 0, client_expected_changed: 0 },
    };
  }

  private analysis(definition: Schemas['WorkflowDefinition']): Schemas['Analysis'] {
    return {
      problems: [],
      symbols: BASE_SYMBOLS,
      dependencies: [],
      order: definition.root.nodes.map((node) => node.id),
      groups: [],
      components: [],
      workflow_dependencies: (definition.dependencies ?? []).map((dependency) => ({
        alias: dependency.alias,
        workflow_id: dependency.workflow_id,
        workflow_name: this.name(dependency.workflow_id),
        version: dependency.version,
        latest_version: 1,
        newer_available: false,
      })),
    };
  }

  private draftBody(): Schemas['Draft'] {
    return {
      ...this.analysis(this.draft),
      workflow_id: CLOSING_ID,
      revision: this.revision,
      definition: this.draft,
      updated_at: AT,
      updated_by: ANA,
    };
  }

  private workflowRoute(method: string, id: string, rest: string, request: Request): Answer | undefined {
    if (id !== CLOSING_ID && id !== ORIGIN_ID) return notFound();
    switch (`${method} ${rest}`) {
      case 'GET ':
        return json(200, { ...this.summary(id), created_at: AT, created_by: ANA, test_case_count: 0 } satisfies Schemas['Workflow']);
      case 'GET /draft':
        return json(200, this.draftBody());
      case 'PUT /draft': {
        const body = request.postDataJSON() as Schemas['DraftUpdate'];
        this.draft = body.definition;
        this.revision += 1;
        return json(200, this.draftBody());
      }
      case 'POST /draft/analysis':
        return json(200, this.analysis((request.postDataJSON() as { definition: Schemas['WorkflowDefinition'] }).definition));
      case 'POST /draft/test-runs':
        return json(200, {
          target: { kind: 'draft', revision: this.revision, version: null },
          ran_at: AT,
          summary: { total: 0, passed: 0, failed: 0, invalid: 0 },
          results: [],
        } satisfies Schemas['TestRun']);
      // There is no kept result of the origin for the period of the record: **Calcular** says so, with **Simular**.
      case 'POST /draft/unit-runs':
        return { status: 409, body: EXAMPLES.DependencyResultMissing, contentType: 'application/problem+json' };
      case 'GET /test-cases':
        return json(200, { items: [] } satisfies Schemas['TestCaseList']);
      case 'GET /states':
        return json(200, { items: [] } satisfies Schemas['StateDefinitionList']);
      case 'GET /usages':
        return json(200, id === ORIGIN_ID ? EXAMPLES.WorkflowUsagesDependsOn : ({ latest_version: 1, items: [] } satisfies Schemas['WorkflowUsages']));
      case 'GET /versions':
        return json(200, { items: [this.version(id)], next_cursor: null } satisfies Schemas['WorkflowVersionList']);
      case 'GET /versions/1/definition':
        return json(200, { draft_revision: 4, definition: id === CLOSING_ID ? { ...DECLARED, parameters: START.parameters } : DECLARED });
      case 'GET /versions/1/result-interface':
        return json(200, EXAMPLES.ResultInterface);
      case 'POST /execution-plan':
        return json(200, EXAMPLES.ExecutionPlanRunAndDeliver);
      case 'POST /executions':
        return json(202, this.closingRun());
      default:
        return undefined;
    }
  }

  // --- Executions ---

  /** B: waiting for A until it ends; then with the two notes blocked, which stay as they are (a finished run does not change). */
  private closingRun(): Schemas['Execution'] {
    if (this.originDone) return { ...(EXAMPLES.ExecutionDependencyCompletedWithErrors as Schemas['Execution']), derived_executions: [] };
    const waiting = EXAMPLES.ExecutionAwaitingDependencies as Schemas['Execution'];
    return {
      ...waiting,
      id: CLOSING_RUN_ID,
      dependencies: waiting.dependencies.map((dependency) => ({ ...dependency, execution: { id: ORIGIN_RUN_ID, mode: 'batch', status: 'calculating' } })),
    };
  }

  private originTotals(): Schemas['ExecutionTotals'] {
    const dismissed = this.dismissed.size;
    return { read: 60, ok: 58, ok_with_warnings: 0, error: ORIGIN_ERRORS.length - dismissed, ignored: 0, filtered: 0, dismissed, blocked: 0 };
  }

  private originRun(): Schemas['Execution'] {
    const done = EXAMPLES.ExecutionDependencyCompletedWithErrors as Schemas['Execution'];
    const left = ORIGIN_ERRORS.length - this.dismissed.size;
    return {
      ...done,
      id: ORIGIN_RUN_ID,
      workflow_id: ORIGIN_ID,
      workflow_name: ORIGIN_NAME,
      mode: 'batch',
      status: this.originDone ? 'completed_with_errors' : 'calculating',
      finished_at: this.originDone ? '2026-03-02T14:02:00Z' : null,
      total_records: 60,
      progress: { chunks_done: 1, records_done: this.originDone ? 60 : 30 },
      totals: this.originTotals(),
      error_groups: left > 0 ? [{ node_id: 'produto', node_name: 'Produto', code: 'no_match', count: left, paths: [] }] : [],
      output: { available: this.originDone, expires_at: this.originDone ? '2026-03-09T14:02:00Z' : null, rows: this.originDone ? 58 : null },
      dependencies: [],
    };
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
      output: { available: true, expires_at: '2026-03-09T15:00:00Z', rows: 2 },
      origin_execution: { id: CLOSING_RUN_ID, mode: 'batch', created_at: done.created_at },
      dependencies: done.dependencies.map((dependency) => ({ ...dependency, how: 'reused' })),
    };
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
    const origin = id === ORIGIN_RUN_ID;
    if (id !== CLOSING_RUN_ID && !origin && id !== RETRY_RUN_ID) return notFound();
    switch (`${method} ${rest}`) {
      case 'GET ':
        return json(200, origin ? this.originRun() : id === RETRY_RUN_ID ? this.retryRun() : this.closingRun());
      case 'GET /tree': {
        const tree = structuredClone(EXAMPLES.ExecutionTree) as Schemas['ExecutionTree'];
        if (!this.originDone) {
          tree.nodes[0]!.status = 'awaiting_dependencies';
          tree.nodes[1]!.status = 'calculating';
        }
        return json(200, tree);
      }
      case 'GET /definition':
        return json(200, { draft_revision: 4, workflow_version: 1, variable_types: null, components: {}, definition: DECLARED } satisfies Schemas['ExecutionDefinition']);
      case 'GET /records':
        if (origin) return json(200, this.originRecords());
        return json(200, id === RETRY_RUN_ID ? { items: [], next_cursor: null } : EXAMPLES.ExecutionRecordListBlocked);
      case 'GET /dismissals':
        return json(200, { items: [], next_cursor: null } satisfies Schemas['DismissalList']);
      case 'POST /dismissals': {
        if (!origin) return notFound();
        const keys = (request.postDataJSON() as { result_keys?: string[] }).result_keys ?? ORIGIN_ERRORS.map((each) => each.key);
        for (const key of keys) this.dismissed.add(key);
        return json(200, { dismissed: keys.length, totals: this.originTotals() } satisfies Schemas['DismissalResult']);
      }
      case 'POST /failure-retries':
        return json(202, this.retryRun());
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
