// Epic 10/11 simulated API: the batch on the published version, the run of an execution to its end, its CSV, records and comparison.
import { createHash, randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { FACTORS } from '../epic-5/support/campaign';
import { compare, preValidation, resolveRun, sourceCounts, type BatchRecord, type ParameterValues } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import { CORRECTED_FILE_NAME, REPEATED_EXCEL_FILE_ID, REPEATED_FACTORS, REPEATED_FILE_NAME, readsRepeatedFactors, withRepeatedFactor } from './failures-campaign';
import { deliveryId, outputsOf } from './reprocessing-simulation';
import { type Definition, type Execution, type StoredReferenceFile, type StoredWorkflow, type StoredExecution, type Caller, type RouteResponse, OUTPUT_DAYS } from './versions-simulation-model';
import { json, problem, readJson, readCursor, writeCursor, iso } from './versions-simulation-http';
import { csvOf } from './versions-simulation-csv';
import { datasetBody, runBatch } from './versions-simulation-engine';
import { SimulationNotifications } from './versions-simulation-notifications';

const RECORDS_PAGE = 50;

export class SimulationExecutions extends SimulationNotifications {
  /**
   * The plan of the origins (epic 13, D351): read only. A definition without dependencies has no item; with them, the answer
   * is the example of the contract for the mode. The batch reads the published version; the simulation, the draft.
   */
  protected executionPlan(workflow: StoredWorkflow, request: Request, can: (...permissions: string[]) => boolean): RouteResponse {
    const simulation = readJson(request)?.mode === 'simulation';
    if (!can(simulation ? 'simulations.run' : 'executions.trigger')) return problem(EXAMPLES.NoPermission);
    const definition = simulation ? workflow.draft.definition : this.published(workflow)?.definition;
    if (!definition?.dependencies?.length) return json(200, EXAMPLES.ExecutionPlanEmpty);
    return json(200, simulation ? EXAMPLES.ExecutionPlanRunOnly : EXAMPLES.ExecutionPlanRunAndDeliver);
  }

  /** "Executar lote" (E10-16): the published version, by its number; the body carries no `revision`. */
  protected trigger(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (body && 'revision' in body) return problem({ ...EXAMPLES.InvalidData, fields: { revision: 'Este campo não é aceito.' } });
    if (workflow.kind === 'function') return problem(EXAMPLES.FunctionNotRunnable);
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
    return json(202, this.born(execution));
  }

  /**
   * The executions that delivered the same scope (E7-6, E11-18): the batches and the confirmed reprocessings of the workflow
   * with the same parameters that ended with a CSV, newest first. A simulation, a pending or cancelled reprocessing and a
   * failure retry (only some keys) do not count.
   */
  protected overlapping(workflow: StoredWorkflow, values: ParameterValues): Execution[] {
    const scope = JSON.stringify(values);
    return this.executions
      .map((each) => this.current(each))
      .filter((each) => each.workflow_id === workflow.id && (each.mode === 'batch' || each.mode === 'reprocessing'))
      .filter((each) => each.status === 'completed' || each.status === 'completed_with_errors')
      .filter((each) => JSON.stringify(each.parameters) === scope)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  }

  /** A batch or a simulation, run to its end at once: the records, the totals and the CSV (a batch) or the comparison (a simulation). */
  protected run(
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
      /** "Simular com a v2" (E12-11): the version each instance runs in this simulation, by the node id of the instance. */
      overrides?: ReadonlyMap<string, number>;
      /** A failure retry with `fatores.xlsx` in place of the repeated sheet: the items of the repeated category find one row. */
      corrected?: boolean;
    },
  ): StoredExecution {
    const definition = structuredClone(source);
    const repeated = readsRepeatedFactors(definition);
    const batch = runBatch(definition, values, caller.tenantId, workflow.id, this.world(origin.overrides));
    const calculated = batch.records;
    // A batch and a simulation take their time; a reprocessing and a failure retry are not in the rehearsal and end at once.
    const takesTime = origin.mode === 'batch' || origin.mode === 'simulation';
    const all = repeated && !origin.corrected ? calculated.map(withRepeatedFactor) : calculated;
    // A reprocessing by key and a failure retry run only the keys they were asked for.
    const only = origin.only;
    const records = only ? all.filter((record) => record.resultKey !== null && only.has(record.resultKey)) : all;
    const at = iso(this.now());
    const count = (status: Schemas['UnitRunStatus']) => records.filter((record) => record.status === status).length;
    const totals = { read: records.length, ok: count('ok'), ok_with_warnings: count('ok_with_warnings'), error: count('error'), ignored: count('ignored'), filtered: count('filtered'), dismissed: 0, blocked: count('blocked') };
    const execution: StoredExecution = {
      definition,
      records,
      comparison: origin.file ? compare(records, origin.file.read, caller.tenantId, workflow.id) : null,
      csv: null,
      diff: null,
      scope: [],
      settling: false,
      phases: takesTime ? { since: this.now(), reads: 0 } : null,
      dismissals: new Map(),
      body: {
        id: randomUUID(),
        workflow_id: workflow.id,
        workflow_name: workflow.name,
        draft_revision: origin.revision,
        workflow_version: origin.version,
        component_overrides: origin.overrides ? [...origin.overrides].map(([node_id, version]) => ({ node_id, version })) : null,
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
        parent_execution: null,
        propagated_from: null,
        dependencies: [],
        output: { available: false, expires_at: null, rows: null },
        pre_validation: takesTime ? preValidation({ ...batch, records }, definition.settings.pre_validation_alert_percent ?? '1') : null,
        source_counts: sourceCounts(definition, records),
        overlap_of: null,
        reference_file: origin.file ? { id: origin.file.body.id, name: origin.file.body.name } : null,
        comparison: null,
        state_application: null,
        origin_execution: null,
        confirmation: null,
        diff_summary: null,
        files_read: repeated ? [repeatedFileRead(origin.corrected === true)] : takesTime && readsFactors(records) ? [factorsFileRead()] : [],
        derived_executions: [],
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
  protected csv(execution: StoredExecution, delivered: readonly BatchRecord[]): string {
    const { body } = execution;
    const previous = new Map<string, ReturnType<typeof this.deliveries.get>>();
    execution.undeliver = () => {
      for (const [id, delivery] of previous) {
        if (delivery) this.deliveries.set(id, delivery);
        else this.deliveries.delete(id);
      }
    };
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
      previous.set(id, this.deliveries.get(id));
      this.deliveries.set(id, delivery);
      return { resultKey: record.resultKey ?? '', delivery };
    });
    return csvOf(execution.definition, execution.body, rows);
  }

  /** The records, the trace and the frozen definition: `traces.view`; in a simulation, also `simulations.run`. */
  protected traceDenied(execution: StoredExecution, can: (...permissions: string[]) => boolean): RouteResponse | null {
    const allowed = execution.body.mode === 'simulation' ? can('traces.view', 'simulations.run') : can('traces.view');
    return allowed ? null : problem(EXAMPLES.NoPermission);
  }

  protected executionList(url: URL): RouteResponse {
    const workflowId = url.searchParams.get('workflow_id');
    const mode = url.searchParams.get('mode');
    const statuses = url.searchParams.getAll('status');
    const items = this.executions
      .filter((each) => workflowId === null || each.body.workflow_id === workflowId)
      .filter((each) => mode === null || each.body.mode === mode)
      // As the back: the filter is by the phase the execution is in, and the list does not move on the ones it leaves out.
      .map((stored) => ({ stored, seen: this.current(stored) }))
      .filter(({ seen }) => statuses.length === 0 || statuses.includes(seen.status))
      .map(({ stored, seen }) => {
        this.advance(stored);
        return seen;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    return json(200, { items, next_cursor: null } satisfies Schemas['ExecutionList']);
  }

  protected output(execution: StoredExecution): RouteResponse {
    if (!this.current(execution).output.available) return problem(EXAMPLES.OutputNotAvailable);
    return { status: 200, contentType: 'text/csv', body: execution.csv ?? '', headers: { 'content-disposition': `attachment; filename="execution-${execution.body.id}.csv"` } };
  }

  /** Whether the records of the run are kept already: at the end, or in `comparing` (the calculation confirmed them). */
  protected hasRecords(stored: StoredExecution): boolean {
    const { status } = this.current(stored);
    return !stored.phases || status === 'comparing';
  }

  protected records(execution: StoredExecution, url: URL): RouteResponse {
    const statuses = url.searchParams.getAll('status');
    const nodeId = url.searchParams.get('node_id');
    const withoutNode = url.searchParams.get('without_node') === 'true';
    const code = url.searchParams.get('code');
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    // A record ignored with a justification (E11-12) is listed as `dismissed`, no longer as an error.
    const statusOf = (record: BatchRecord): Schemas['ExecutionRecordStatus'] =>
      record.resultKey !== null && execution.dismissals.has(record.resultKey) ? 'dismissed' : record.status;
    const matching = (this.hasRecords(execution) ? execution.records : [])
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
      error_path: record.trace?.error?.path ?? null,
      blocked_by: null,
    }));
    const next = offset + RECORDS_PAGE < matching.length ? writeCursor(offset + RECORDS_PAGE) : null;
    return json(200, { items, next_cursor: next } satisfies Schemas['ExecutionRecordList']);
  }

  protected record(execution: StoredExecution, resultKey: string): RouteResponse {
    const record = this.hasRecords(execution) ? execution.records.find((each) => each.resultKey === resultKey) : undefined;
    if (!record?.trace) return problem(EXAMPLES.ExecutionRecordNotFound);
    const { trace } = record;
    const minimal = execution.body.trace_level === 'minimal';
    return json(200, {
      execution_id: execution.body.id,
      trace_level: execution.body.trace_level,
      blocked_by: null,
      record_key: trace.record_key ?? {},
      status: trace.status,
      input_hash: trace.input_hash,
      output_hash: trace.output_hash,
      outputs: minimal ? null : trace.outputs,
      trace: minimal ? null : trace,
    } satisfies Schemas['ExecutionRecord']);
  }

  protected comparisonRecords(execution: StoredExecution, url: URL): RouteResponse {
    this.current(execution);
    // The comparison is written at the end of the `comparing`.
    if (execution.phases || !execution.comparison || execution.body.comparison === null) return problem(EXAMPLES.ComparisonNotAvailable);
    const outcomes = url.searchParams.getAll('outcome');
    const offset = readCursor(url.searchParams.get('cursor'));
    if (offset === null) return problem(EXAMPLES.InvalidCursor);
    const matching = execution.comparison.records.filter((record) => outcomes.length === 0 || outcomes.includes(record.outcome));
    const next = offset + RECORDS_PAGE < matching.length ? writeCursor(offset + RECORDS_PAGE) : null;
    return json(200, { items: matching.slice(offset, offset + RECORDS_PAGE), next_cursor: next } satisfies Schemas['ComparisonRecordList']);
  }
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
    const group = groups.get(key) ?? { node_id: record.errorNodeId, node_name: record.errorNodeId ? (names.get(record.errorNodeId) ?? null) : null, code: record.errorCode, count: 0, paths: [] };
    group.count += 1;
    // A failure inside a component brings its internal path (epic 12): the distinct ones, instance first.
    const path = record.trace?.error?.path ?? null;
    if (path && !group.paths.some((each) => each.join('/') === path.join('/'))) group.paths.push([...path]);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

/** Whether the records read the sheet of the factors of the campaign (in a Fonte of the workflow or inside a function it uses). */
function readsFactors(records: readonly BatchRecord[]): boolean {
  return records.some((record) => record.trace?.inputs.some((input) => input.origin?.dataset === FACTORS.name));
}

/** The Excel of the factors as the backend froze it in the run (file name and hash of the rehearsal 2 of the epic 12). */
function factorsFileRead(): Schemas['FileRead'] {
  return {
    dataset_id: FACTORS.id,
    dataset_name: FACTORS.name,
    excel_file_id: datasetBody(FACTORS).excel_file_id!,
    file_name: 'campanha-fatores.xlsx',
    sha256: '25cbcee746c8acb3b0d8406825e799ade4acd699a49e23d457e12577556e00b5',
    corrected: false,
    initial_value_only: false,
  };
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
    initial_value_only: false,
  };
}
