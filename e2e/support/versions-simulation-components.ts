// Epic 12 simulated API: the workflow function and its component (F220). The componentization of a group, the list of the
// components of the tenant, the interface of a version, the workflows that use a component, and the way a test says "someone
// published a new version of the function". How the instances run is in components-simulation-expand.ts.
import { randomUUID } from 'node:crypto';
import type { Request } from '@playwright/test';
import { EXAMPLES, type Schemas } from './contract';
import { instancesOf, sourceOutputs } from './components-simulation-expand';
import { withMultiplier } from './versions-campaign';
import { runTestsOn } from './versions-simulation-test-runs';
import type { Definition, StoredExecution, StoredWorkflow, StoredVersion, Caller, RouteResponse, Version } from './versions-simulation-model';
import { json, problem, readJson, iso } from './versions-simulation-http';
import { analysisOf } from './versions-simulation-engine';
import { onTheWire } from './versions-simulation-wire';
import { SimulationDismissals } from './versions-simulation-dismissals';

type Node = Definition['root']['nodes'][number];
type Group = Extract<Node, { type: 'group' }>;

const NAME_MAX = 200;
const LIMIT_MAX = 100;
const LIMIT_DEFAULT = 50;
const PARAMETER = /@([A-Za-z_][A-Za-z0-9_]*)/g;

/** The group with the id, at any depth, and the list of nodes that holds it. */
function findGroup(nodes: readonly Node[], id: string): { group: Group; siblings: readonly Node[] } | null {
  for (const node of nodes) {
    if (node.type !== 'group') continue;
    if (node.id === id) return { group: node, siblings: nodes };
    const inside = findGroup(node.nodes, id);
    if (inside) return inside;
  }
  return null;
}

/** The nodes with the group replaced by what `replace` says, at any depth (nothing is changed in place). */
function replaceNode(nodes: readonly Node[], id: string, replace: Node): Node[] {
  return nodes.map((node) => {
    if (node.id === id) return replace;
    return node.type === 'group' ? { ...node, nodes: replaceNode(node.nodes, id, replace) } : node;
  });
}

function flatten(nodes: readonly Node[]): Node[] {
  return nodes.flatMap((node) => [node, ...(node.type === 'group' ? flatten(node.nodes) : [])]);
}

const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

export class SimulationComponents extends SimulationDismissals {
  /**
   * `POST …/draft/componentizations` (E12-1): the group becomes a workflow function, and the draft gets an instance of it, with no
   * version yet. The refusals in the order of the contract.
   */
  protected componentize(workflow: StoredWorkflow, request: Request, caller: Caller): RouteResponse {
    const body = readJson(request);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (typeof body?.revision !== 'number' || typeof body.group_id !== 'string' || name === '' || name.length > NAME_MAX) {
      return problem({ ...EXAMPLES.InvalidData, fields: { name: 'Informe um nome de 1 a 200 caracteres.' } });
    }
    if (body.revision !== workflow.draft.revision) return problem({ ...EXAMPLES.DraftConflict, current_revision: workflow.draft.revision });
    const { problems } = workflow.draft.analysis;
    if (problems.length > 0) return problem({ ...EXAMPLES.ComponentizationDraftHasProblems, problems });
    const found = findGroup(workflow.draft.definition.root.nodes, body.group_id);
    if (!found) return problem(EXAMPLES.UnknownGroup);
    const parameters = [...new Set([...JSON.stringify(found.group).matchAll(PARAMETER)].map((match) => match[1] as string))];
    if (parameters.length > 0) {
      return problem({ ...EXAMPLES.GroupUsesParameters, detail: `O grupo usa ${parameters.map((each) => `@${each}`).join(', ')}. Um componente não tem parâmetros: tire o parâmetro do grupo antes de componentizar.`, parameters } as typeof EXAMPLES.GroupUsesParameters);
    }
    if (this.workflows.some((each) => plain(each.name) === plain(name))) return problem(EXAMPLES.WorkflowExists);

    const created = this.functionOf(workflow, found.group, name, typeof body.objective === 'string' ? body.objective : null, caller);
    const instance: Node = {
      id: found.group.id,
      type: 'component',
      name: found.group.name,
      description: found.group.description,
      position: found.group.position,
      // The instance of a component comes collapsed (the blocks inside are read with Expandir), as the backend writes it.
      collapsed: true,
      ref: { workflow_id: created.id, version: null },
      inputs: created.draft.definition.root.inputs.map((input) => ({ name: input.name, variable: input.name })),
      outputs: found.group.outputs.map((output) => ({ field: output, name: output })),
    };
    const at = this.now();
    const definition: Definition = { ...workflow.draft.definition, root: { ...workflow.draft.definition.root, nodes: replaceNode(workflow.draft.definition.root.nodes, found.group.id, instance) } };
    this.workflows.push(created);
    // The tests of the workflow now name what the group read inside with the instance in front (`fator` → `grp_pontuacao.fator`).
    const renamed = this.qualifyTests(workflow, found.group.id, sourceOutputs(found.group.nodes));
    workflow.draft = { revision: workflow.draft.revision + 1, definition, analysis: analysisOf(definition, this.world()), updatedAt: at, updatedBy: caller.user };
    workflow.updatedAt = at;
    workflow.updatedBy = caller.user;
    this.event(created, 'workflow_created', caller, null, { kind: 'function', name, objective: created.objective, componentized_from: { group_id: found.group.id, workflow_id: workflow.id } });
    this.event(workflow, 'workflow_group_componentized', caller, { name: found.group.name, group_id: found.group.id }, { node_id: found.group.id, function_name: name, test_cases_renamed: renamed, function_workflow_id: created.id });
    return json(201, {
      function: this.workflowBody(created),
      draft: { revision: workflow.draft.revision, problems: workflow.draft.analysis.problems },
      test_cases_renamed: renamed,
    } satisfies Schemas['ComponentizationResult']);
  }

  private qualifyTests(workflow: StoredWorkflow, instanceId: string, reads: readonly string[]): number {
    let renamed = 0;
    workflow.tests = workflow.tests.map((test) => {
      const [inputs = '', ...outputs] = test.line.split('=>');
      const line = [reads.reduce((text, read) => text.replace(new RegExp(`(^|;\\s*)${read}(\\s*=)`, 'g'), (_all, before: string, after: string) => `${before}${instanceId}.${read}${after}`), inputs), ...outputs].join('=>');
      if (line === test.line) return test;
      renamed += 1;
      return { ...test, line };
    });
    return renamed;
  }

  /** The workflow function a group becomes: its blocks, the Input derived from what they read and the Output the group had. */
  private functionOf(origin: StoredWorkflow, group: Group, name: string, objective: string | null, caller: Caller): StoredWorkflow {
    const face = origin.draft.analysis.groups.find((each) => each.node_id === group.id);
    const types = new Map(origin.draft.analysis.symbols.map((symbol) => [symbol.name, symbol]));
    const definition: Definition = {
      schema_version: 8,
      kind: 'function',
      settings: structuredClone(origin.draft.definition.settings),
      parameters: [],
      root: {
        batch_source: null,
        inputs: (face?.inputs ?? []).map((input) => ({ name: input, cardinality: 'linear', type: types.get(input)?.type ?? 'text', scale: types.get(input)?.scale ?? null })),
        nodes: structuredClone(group.nodes),
        output: { fields: group.outputs.map((output) => ({ name: output, variable: output })) },
      },
    };
    const at = this.now();
    return {
      id: randomUUID(),
      kind: 'function',
      name,
      objective,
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
  }

  /** `GET /v1/components` (E12-11): the functions with a published version, by name; `name` ignores case and accents. */
  protected components(url: URL): RouteResponse {
    const limit = url.searchParams.get('limit');
    const amount = limit === null ? LIMIT_DEFAULT : Number(limit);
    if (!Number.isInteger(amount) || amount < 1 || amount > LIMIT_MAX) return problem(EXAMPLES.InvalidDataComponentsLimit);
    const wanted = plain(url.searchParams.get('name') ?? '');
    const items = this.workflows
      .filter((each) => each.kind === 'function' && plain(each.name).includes(wanted))
      .flatMap((each): Schemas['ComponentSummary'][] => {
        const published = this.published(each);
        if (!published?.body.published_at) return [];
        const { inputs, outputs } = this.interfaceOf(each, published);
        return [
          {
            workflow_id: each.id,
            name: each.name,
            objective: each.objective,
            published_version: { number: published.body.number, message: published.body.message, published_at: published.body.published_at },
            inputs_count: inputs.length,
            outputs_count: outputs.length,
          },
        ];
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .slice(0, amount);
    return json(200, { items, next_cursor: null } satisfies Schemas['ComponentSummaryList']);
  }

  /** `GET …/versions/{n}/interface`: the inputs and outputs of the frozen version; a batch workflow has none (`not_a_function`). */
  protected interfaceRoute(workflow: StoredWorkflow, stored: StoredVersion): RouteResponse {
    if (workflow.kind !== 'function') return problem(EXAMPLES.NotAFunction);
    return json(200, { workflow_id: workflow.id, version: stored.body.number, ...this.interfaceOf(workflow, stored) } satisfies Schemas['ComponentInterface']);
  }

  private interfaceOf(workflow: StoredWorkflow, stored: StoredVersion): Pick<Schemas['ComponentInterface'], 'inputs' | 'outputs'> {
    const { definition } = stored;
    const analysis = analysisOf(definition, this.world());
    const kinds = new Map(flatten(definition.root.nodes).map((node) => [node.id, node.type]));
    const feeding = new Set(analysis.dependencies.filter((each) => kinds.get(each.node_id) === 'source').flatMap((each) => each.reads));
    const symbol = (name: string) => analysis.symbols.find((each) => each.name === name);
    return {
      inputs: definition.root.inputs.map((input) => ({
        name: input.name,
        type: input.cardinality === 'linear' ? input.type : null,
        scale: input.cardinality === 'linear' ? (input.scale ?? null) : null,
        cardinality: input.cardinality,
        fields: input.cardinality === 'multiple' ? input.fields : [],
        feeds_source: feeding.has(input.name),
      })),
      outputs: definition.root.output.fields.map((field) => ({ name: field.name, type: symbol(field.variable)?.type ?? 'text', scale: symbol(field.variable)?.scale ?? null })),
    };
  }

  /** `GET …/usages` (E12-16): the workflows whose draft or published version pins this function, one item per instance. */
  protected usages(workflow: StoredWorkflow): RouteResponse {
    const latest = this.published(workflow)?.body.number ?? null;
    if (workflow.kind !== 'function') return json(200, { latest_version: null, items: [] } satisfies Schemas['WorkflowUsages']);
    const items = this.workflows
      .filter((each) => each.id !== workflow.id)
      .flatMap((each): Schemas['WorkflowUsage'][] => {
        const ofDraft = instancesOf(each.draft.definition).filter(({ node }) => node.ref.workflow_id === workflow.id);
        const publishedDefinition = this.published(each)?.definition;
        const ofPublished = publishedDefinition ? instancesOf(publishedDefinition).filter(({ node }) => node.ref.workflow_id === workflow.id) : [];
        const ids = [...new Set([...ofDraft, ...ofPublished].map(({ node }) => node.id))];
        return ids.map((nodeId) => ({
          workflow: { id: each.id, name: each.name, kind: each.kind ?? 'batch' },
          relation: 'contains' as const,
          alias: null,
          node_id: nodeId,
          node_name: [...ofDraft, ...ofPublished].find(({ node }) => node.id === nodeId)?.node.name ?? nodeId,
          draft_version: ofDraft.find(({ node }) => node.id === nodeId)?.node.ref.version ?? null,
          published_version: ofPublished.find(({ node }) => node.id === nodeId)?.node.ref.version ?? null,
        }));
      })
      .sort((a, b) => a.workflow.name.localeCompare(b.workflow.name, 'pt-BR') || a.node_id.localeCompare(b.node_id));
    return json(200, { latest_version: latest, items } satisfies Schemas['WorkflowUsages']);
  }

  /** The versions the instances of an execution ran, frozen with it (`components`, by node id of the instance). */
  protected frozenComponents(execution: StoredExecution): Schemas['ExecutionDefinition']['components'] {
    const overrides = new Map((execution.body.component_overrides ?? []).map((each) => [each.node_id, each.version]));
    const world = this.world();
    return Object.fromEntries(
      instancesOf(execution.definition).flatMap(({ node }) => {
        const found = world.resolve(node.ref.workflow_id, overrides.get(node.id) ?? node.ref.version);
        if (!found || found.number === null) return [];
        const types = analysisOf(found.definition).symbols.filter((symbol) => (symbol.origin === 'batch_source' || symbol.origin === 'source') && symbol.type !== null);
        return [[node.id, { workflow_id: found.workflowId, workflow_name: found.name, version: found.number, definition: onTheWire(found.definition), variable_types: Object.fromEntries(types.map((symbol) => [symbol.name, { type: symbol.type!, scale: symbol.scale }])) }]];
      }),
    );
  }

  /**
   * For a test: "someone published a new version of the function". The next number is published at once, with what the draft
   * of the function has after `edit` (the draft takes the change too), and the one published before becomes `superseded`.
   * Returns the number. The tests of the function, if any, are run on it as in the version sent for review.
   */
  publishFunctionVersion(workflowId: string, message: string, edit: (definition: Definition) => Definition = (definition) => definition): number {
    const workflow = this.workflows.find((each) => each.id === workflowId);
    if (!workflow) throw new Error(`Workflow ${workflowId} não existe na simulação.`);
    const at = this.now();
    const definition = edit(structuredClone(workflow.draft.definition));
    workflow.draft = { revision: workflow.draft.revision + 1, definition, analysis: analysisOf(definition, this.world()), updatedAt: at, updatedBy: workflow.draft.updatedBy };
    const previous = this.published(workflow);
    const number = Math.max(0, ...workflow.versions.map((stored) => stored.body.number)) + 1;
    const by = workflow.draft.updatedBy;
    if (previous) previous.body = { ...previous.body, status: 'superseded', superseded_by: number, superseded_at: iso(at) };
    const body: Version = {
      ...(structuredClone(EXAMPLES.WorkflowVersionPublished) as unknown as Version),
      workflow_id: workflow.id,
      workflow: { id: workflow.id, name: workflow.name },
      number,
      status: 'published',
      message,
      draft_revision: workflow.draft.revision,
      base_version: previous?.body.number ?? null,
      submitted_by: by,
      submitted_at: iso(at),
      decision: { kind: 'approved', by, at: iso(at), reason: null },
      published_by: by,
      published_at: iso(at),
      superseded_by: null,
      superseded_at: null,
      test_changes: { total: 0, client_expected_changed: 0 },
    };
    const run = runTestsOn(workflow.tests, definition, { kind: 'version', revision: workflow.draft.revision, version: number }, iso(at), true);
    body.test_run = { ran_at: run.ran_at, ...run.summary };
    workflow.versions.push({ body, definition: structuredClone(definition), tests: structuredClone(workflow.tests), run });
    return number;
  }

  /** The id of the workflow with this name, for a test to find what the flow created. */
  workflowIdNamed(name: string): string {
    const found = this.workflows.find((each) => each.name === name);
    if (!found) throw new Error(`Não há workflow "${name}" na simulação.`);
    return found.id;
  }

  /** "A new version of the function" with the multiplier of rule 4 changed (the usual one of the roteiro of the epic). */
  publishFunctionVersionWithMultiplier(workflowId: string, message: string, multiplier: string): number {
    return this.publishFunctionVersion(workflowId, message, (definition) => withMultiplier(definition, multiplier));
  }
}
