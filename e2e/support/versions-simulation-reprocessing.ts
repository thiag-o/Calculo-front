// Epic 11 simulated API: "Simular" without a file and **Reprocessar** (the published version over the period, waiting for the confirmation).
import type { Request } from '@playwright/test';
import { resolveRun, type ParameterValues } from '../epic-7/support/engine';
import { EXAMPLES } from './contract';
import { CONFIRMATION_DAYS, executionDiffOf } from './reprocessing-simulation';
import type { Definition, StoredWorkflow, StoredExecution, Caller, RouteResponse } from './versions-simulation-model';
import { json, problem, readJson, iso, versionNotPublished } from './versions-simulation-http';
import { SimulationDiffs } from './versions-simulation-diff';
import { analysisOf } from './versions-simulation-engine';
import { instancesOf } from './components-simulation-expand';

export class SimulationReprocessings extends SimulationDiffs {
  /** "Simular" without a file (E11): the draft by `revision` or a version by `version`, with the diff against the deliveries. */
  protected simulateWithoutFile(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    if (workflow.kind === 'function') return problem(EXAMPLES.FunctionNotRunnable);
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
    const overrides = this.overridesOf(body, definition, versionNumber === null);
    if ('status' in overrides) return overrides;
    const swapped = overrides.size > 0 ? analysisOf(definition, this.world(overrides)).problems : [];
    if (swapped.length > 0) return problem({ ...EXAMPLES.ExecutionDraftHasProblems, problems: swapped });
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const execution = this.run(workflow, definition, resolved.values, caller, { mode: 'simulation', revision, version: versionNumber, file: null, overrides: overrides.size > 0 ? overrides : undefined });
    execution.scope = execution.records;
    execution.diff = executionDiffOf(workflow.id, execution.records, execution.records, this.deliveries, this.scopeHash(execution.records));
    execution.body.diff_summary = execution.diff.counts;
    return json(202, execution.body);
  }

  /**
   * `component_versions` of a simulation (E12-11): only with `revision`, each `node_id` an instance of this workflow's own draft,
   * none repeated, up to 20; anything else is `invalid_data`. The versions swapped, by node id.
   */
  protected overridesOf(body: Record<string, unknown> | null | undefined, definition: Definition, onDraft: boolean): ReadonlyMap<string, number> | RouteResponse {
    const sent = body?.component_versions;
    if (sent === undefined || sent === null) return new Map<string, number>();
    const own = new Set(instancesOf(definition).map(({ node }) => node.id));
    const invalid = problem({ ...EXAMPLES.InvalidData, fields: { component_versions: 'Troque só instâncias do próprio workflow, sem repetir, até 20.' } });
    if (!onDraft || !Array.isArray(sent) || sent.length > 20) return invalid;
    const swapped = new Map<string, number>();
    for (const each of sent as unknown[]) {
      const item = each as { node_id?: unknown; version?: unknown } | null;
      if (typeof item?.node_id !== 'string' || typeof item.version !== 'number' || !own.has(item.node_id) || swapped.has(item.node_id)) return invalid;
      swapped.set(item.node_id, item.version);
    }
    return swapped;
  }

  /** **Reprocessar** (E11-4): the published version over the period of a finished execution; it waits for the confirmation. */
  protected reprocess(origin: StoredExecution, request: Request, caller: Caller): RouteResponse {
    const { body: originBody } = origin;
    if (!['batch', 'reprocessing', 'failure_retry'].includes(originBody.mode)) return problem(EXAMPLES.ExecutionNotReprocessable);
    if (!this.isFinal(this.settled(origin).body)) return problem(EXAMPLES.ExecutionNotFinished);
    const workflow = this.workflows.find((each) => each.id === originBody.workflow_id);
    if (!workflow) return problem(EXAMPLES.NotFound);
    const published = this.published(workflow);
    if (!published) return problem(EXAMPLES.NoPublishedVersion);
    const body = readJson(request) ?? {};
    if (body.version !== undefined && body.version !== published.body.number) return problem(versionNotPublished(body.version, published.body.number));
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
}

/** "18/12 às 06:02": the deadline of a reprocessing, as the alert of the backend writes it (the time of Brasília). */
export function deadlineText(instant: string): string {
  const parts = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((each) => each.type === type)?.value ?? '';
  return `${part('day')}/${part('month')} às ${part('hour')}:${part('minute')}`;
}
