// Epic 10/11 simulated API: the state of one test (workflows, events, alerts, executions, deliveries, catalog) and its seeding
// (the "Campanha de referência — versões" and, with `failures`, the "— falhas"). The first link of the chain that
// versions-simulation.ts closes: each module adds the routes of one subject over the same `this`.
import type { CatalogDataset } from '../epic-5/support/campaign';
import { EPIC7_CATALOG } from '../epic-7/support/engine';
import { EXAMPLES } from './contract';
import { FAILURES_WORKFLOW, FAILURES_WORKFLOW_ID, REPEATED_FACTORS, failuresDefinition } from './failures-campaign';
import type { Deliveries } from './reprocessing-simulation';
import { simulationNow } from './simulation-clock';
import { PREPARE_LOCAL_MESSAGE, VERSIONS_WORKFLOW, VERSIONS_WORKFLOW_ID, runTests, seedTestCases, versionsDefinition } from './versions-campaign';
import type { Definition, UserRef, TestCase, Version, Notification, ConfigurationEvent, StoredVersion, StoredWorkflow, StoredExecution } from './versions-simulation-model';
import { iso } from './versions-simulation-http';
import { analysisOf, type ComponentWorld } from './versions-simulation-engine';

/** Who created the seeded workflow in the backend: `prepare-local`, with the demonstration Admin. */
const PREPARE_LOCAL: UserRef = { id: '7d0c1f6e-0000-4000-8000-0000000000a1', name: 'Administradora Demonstração' };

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

export class SimulationState {
  protected readonly workflows: StoredWorkflow[] = [];
  protected readonly events: ConfigurationEvent[] = [];
  protected readonly alerts: Notification[] = [];
  protected readonly executions: StoredExecution[] = [];

  /** `workflow_id:result_key` → what was last delivered in a CSV (its revision and values). */
  protected readonly deliveries: Deliveries = new Map();
  /** The catalog served: the epic 7 one and, with the "— falhas", its repeated sheet (failures-campaign.ts). */
  protected readonly catalog: readonly CatalogDataset[];

  constructor(
    protected readonly shellOrigin: string,
    protected readonly now: () => number = simulationNow,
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
  protected seedFailures(createdAt: number, model: Version): StoredWorkflow {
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

  /** What the engine needs to run instances of components (epic 12): the versions of the functions as they are now. */
  protected world(overrides?: ReadonlyMap<string, number>): ComponentWorld {
    return {
      overrides,
      resolve: (workflowId, number) => {
        const owner = this.workflows.find((each) => each.id === workflowId);
        if (!owner) return undefined;
        if (number === null) return { workflowId, name: owner.name, number: null, definition: owner.draft.definition };
        const stored = owner.versions.find((each) => each.body.number === number);
        return stored ? { workflowId, name: owner.name, number, definition: stored.definition } : undefined;
      },
      latest: (workflowId) => {
        const owner = this.workflows.find((each) => each.id === workflowId);
        return owner ? (this.published(owner)?.body.number ?? null) : null;
      },
      nameOf: (workflowId) => this.workflows.find((each) => each.id === workflowId)?.name,
    };
  }

  protected seeded(): StoredWorkflow {
    return this.workflows.find((each) => each.id === VERSIONS_WORKFLOW_ID)!;
  }

  protected versionsOf(workflow: StoredWorkflow): Version[] {
    return structuredClone(workflow.versions.map((stored) => stored.body)).sort((a, b) => b.number - a.number);
  }

  protected published(workflow: StoredWorkflow): StoredVersion | undefined {
    return workflow.versions.find((stored) => stored.body.status === 'published');
  }

  protected open(workflow: StoredWorkflow): StoredVersion | undefined {
    return workflow.versions.find((stored) => stored.body.status === 'in_review' || stored.body.status === 'approved');
  }
}
