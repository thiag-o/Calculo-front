// Epic 10/11 simulated API: workflows and their draft (list, create, rename, remove, save), the analysis, the preview and "Calcular".
import { randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { runUnit } from '../epic-4/support/engine';
import { resolveRun } from '../epic-7/support/engine';
import { EXAMPLES, type Schemas } from './contract';
import type { Definition, StoredWorkflow, Caller, RouteResponse } from './versions-simulation-model';
import { json, problem, readJson, isObject, iso } from './versions-simulation-http';
import { analysisOf, previewOf, unitRunOf } from './versions-simulation-engine';
import { SimulationAudit } from './versions-simulation-audit';
import { onTheWire } from './versions-simulation-wire';

const NAME_MAX = 200;

// A function made by "Novo workflow" has only the two settings every version had: the backend does not add the later ones (rehearsal 2
// of the epic 12). The one made by Componentizar has the five of the workflow it came from.
const EMPTY_FUNCTION_DEFINITION: Definition = {
  schema_version: 8,
  kind: 'function',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  parameters: [],
  root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
};

const EMPTY_DEFINITION: Definition = {
  schema_version: 8,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
  parameters: [],
  root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
};

export class SimulationWorkflows extends SimulationAudit {
  protected list(url: URL): RouteResponse {
    const name = url.searchParams.get('name')?.trim().toLocaleLowerCase('pt-BR') ?? '';
    const kind = url.searchParams.get('kind');
    const items = this.workflows
      .filter((each) => kind === null || (each.kind ?? 'batch') === kind)
      .filter((each) => each.name.toLocaleLowerCase('pt-BR').includes(name))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((each) => this.summary(each));
    return json(200, { items, next_cursor: null } satisfies Schemas['WorkflowList']);
  }

  protected create(request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const sent = body?.name;
    const kind = body?.kind === 'function' ? 'function' : 'batch';
    const name = typeof sent === 'string' ? sent.trim() : '';
    if (name === '' || name.length > NAME_MAX) return problem({ ...EXAMPLES.InvalidData, fields: { name: 'Informe um nome de 1 a 200 caracteres.' } });
    if (this.workflows.some((each) => each.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) return problem(EXAMPLES.WorkflowExists);
    const at = this.now();
    const definition = structuredClone(kind === 'function' ? EMPTY_FUNCTION_DEFINITION : EMPTY_DEFINITION);
    const created: StoredWorkflow = {
      id: randomUUID(),
      kind,
      name,
      objective: null,
      createdAt: at,
      createdBy: caller.user,
      updatedAt: at,
      updatedBy: caller.user,
      draft: { revision: 1, definition, analysis: analysisOf(definition, this.world()), updatedAt: at, updatedBy: caller.user },
      versions: [],
      tests: [],
      changes: [],
      origins: new Map(),
      files: [],
    };
    this.workflows.push(created);
    return json(201, this.workflowBody(created));
  }

  protected rename(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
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

  protected remove(workflow: StoredWorkflow): RouteResponse {
    if (this.executions.some((each) => each.body.workflow_id === workflow.id)) return problem(EXAMPLES.WorkflowHasExecutions);
    if (workflow.versions.length > 0) return problem(EXAMPLES.WorkflowHasVersions);
    this.workflows.splice(this.workflows.indexOf(workflow), 1);
    return { status: 204, contentType: 'application/json', body: undefined };
  }

  protected summary(workflow: StoredWorkflow): Schemas['WorkflowSummary'] {
    const count = (nodes: Definition['root']['nodes']): number => nodes.reduce((total, node) => total + 1 + (node.type === 'group' ? count(node.nodes) : 0), 0);
    const published = this.published(workflow)?.body;
    const open = this.open(workflow)?.body;
    return {
      id: workflow.id,
      name: workflow.name,
      objective: workflow.objective,
      kind: workflow.kind ?? 'batch',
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

  protected workflowBody(workflow: StoredWorkflow): Schemas['Workflow'] {
    return { ...this.summary(workflow), created_at: iso(workflow.createdAt), created_by: workflow.createdBy, test_case_count: workflow.tests.length };
  }

  protected draftBody(workflow: StoredWorkflow): Schemas['Draft'] {
    const { draft } = workflow;
    return { workflow_id: workflow.id, revision: draft.revision, definition: onTheWire(draft.definition), ...analysisOf(draft.definition, this.world()), updated_at: iso(draft.updatedAt), updated_by: draft.updatedBy };
  }

  protected saveDraft(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const definition = body?.definition;
    if (typeof body?.revision !== 'number' || !isDefinition(definition)) return problem(EXAMPLES.InvalidData);
    if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const at = this.now();
    workflow.draft = { revision: workflow.draft.revision + 1, definition: { ...definition, schema_version: 8 }, analysis: analysisOf(definition, this.world()), updatedAt: at, updatedBy: caller.user };
    workflow.updatedAt = at;
    workflow.updatedBy = caller.user;
    return json(200, this.draftBody(workflow));
  }

  protected analysis(request: Request): RouteResponse {
    const definition = readJson(request)?.definition;
    return isDefinition(definition) ? json(200, analysisOf(definition, this.world())) : problem(EXAMPLES.InvalidData);
  }

  /** The checks shared by the preview and "Calcular" on the draft: the revision saved now, without problems. */
  protected runnable(workflow: StoredWorkflow, revision: unknown): RouteResponse | null {
    if (typeof revision !== 'number') return problem(EXAMPLES.InvalidData);
    if (revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const { problems } = workflow.draft.analysis;
    if (problems.length > 0) return problem({ ...EXAMPLES.PreviewDraftHasProblems, problems });
    return null;
  }

  protected preview(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const size = body?.sample_size ?? 20;
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > 100) return problem(EXAMPLES.InvalidDataPreview);
    const refused = this.runnable(workflow, body?.revision);
    if (refused) return refused;
    const { definition } = workflow.draft;
    if (!definition.root.batch_source) return problem(EXAMPLES.NoBatchSource);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    return json(200, previewOf(definition, resolved.values, size, this.world()));
  }

  protected draftUnitRun(workflow: StoredWorkflow, request: Request): RouteResponse {
    const body = readJson(request);
    const refused = this.runnable(workflow, body?.revision);
    if (refused) return refused;
    // A workflow without records (a function) is calculated by typed inputs (`inputs`, no `record_key`): the blocks of the root only
    // (the epic 4 engine); the Fonte blocks of a function are read by the real API only (epic 12 runs them in real mode).
    const { definition, analysis } = workflow.draft;
    if (!definition.root.batch_source && isObject(body?.inputs) && !isObject(body?.record_key)) {
      return json(200, runUnit(definition, analysis, body.inputs as Record<string, Schemas['Value']>));
    }
    return this.unitRun(definition, request);
  }

  /** "Calcular" by the key of a record, on the draft (`revision` checked first) or on a version (frozen, no `revision`). */
  protected unitRun(definition: Definition, request: Request): RouteResponse {
    const body = readJson(request);
    const key = body?.record_key;
    if (!isObject(key) || !definition.root.batch_source) return problem(EXAMPLES.InvalidData);
    const resolved = resolveRun(definition.parameters ?? [], body?.parameters, new Date(this.now()));
    if (!resolved.ok) return problem(resolved.problem);
    const trace = unitRunOf(definition, resolved.values, key, this.world());
    return trace ? json(200, trace) : problem(EXAMPLES.RecordNotFound);
  }
}

/** The shape the simulation needs (the backend checks the whole schema). */
function isDefinition(value: unknown): value is Definition {
  if (!isObject(value)) return false;
  const definition = value as Partial<Definition>;
  return (
    (definition.schema_version === 7 || definition.schema_version === 8) &&
    (definition.kind === 'batch' || definition.kind === 'function') &&
    Array.isArray(definition.root?.inputs) &&
    Array.isArray(definition.root?.nodes) &&
    Array.isArray(definition.root?.output?.fields)
  );
}
