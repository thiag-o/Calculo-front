// Support for the tests of the versions (not a test and not shipped in the package): the versions of the contract examples
// (`WorkflowVersionList`, `WorkflowVersionInReview`, `WorkflowVersionApproved`, `WorkflowVersionPublished`,
// `WorkflowVersionSuperseded`, `WorkflowVersionReturned`, `VersionListInReview`), the diff `DescriptionDiffVersion2`, the
// results `TestRunVersionResults`, the permissions of each role and the routes. The API and the providers come from the
// Description support (the same vertical).
import type { Schemas } from '../../api';
import { PUBLISHED_WORKFLOW, WORKFLOW_ID, WORKFLOW_NAME, json, type SimulatedApi } from '../description/description.test-support';

export {
  API,
  PUBLISHED_WORKFLOW,
  WORKFLOW_ID,
  WORKFLOW_NAME,
  json,
  problem,
  renderScreen,
  simulateApi,
  testQueryClient,
} from '../description/description.test-support';
export type { SimulatedApi } from '../description/description.test-support';

type Version = Schemas['WorkflowVersion'];

const CARLA = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01', name: 'Carla Dias' };
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };
const ADMIN = { id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d02', name: 'Admin de demonstração' };

/** The Configurator: sends for review, does not decide. */
export const CONFIGURATOR = ['workflows.view', 'workflows.edit', 'test_cases.edit', 'versions.submit', 'simulations.run'];
/** The Approver: approves and returns, and simulates. */
export const APPROVER = ['workflows.view', 'versions.approve', 'simulations.run', 'client_test_cases.edit'];
/** Publishes the approved versions. */
export const PUBLISHER = ['workflows.view', 'versions.publish'];
/** The Auditor: only sees. */
export const AUDITOR = ['workflows.view', 'executions.view', 'audit.view', 'traces.view'];

/** "Now" in the tests: half an hour after the publication of v2. */
export const NOW = new Date('2026-12-11T10:30:00Z');

/** v2 in review, against v1 (`WorkflowVersionInReview`). */
export const V2_IN_REVIEW: Version = {
  workflow_id: WORKFLOW_ID,
  workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
  number: 2,
  status: 'in_review',
  message: 'Ajusta multiplicador de PE para 1,25',
  draft_revision: 31,
  base_version: 1,
  submitted_by: CARLA,
  submitted_at: '2026-12-10T14:00:00Z',
  decision: null,
  published_by: null,
  published_at: null,
  superseded_by: null,
  superseded_at: null,
  test_run: { ran_at: '2026-12-10T14:00:00Z', total: 5, passed: 5, failed: 0, invalid: 0 },
  test_changes: { total: 1, client_expected_changed: 1 },
};

/** v2 approved by Bruno (`WorkflowVersionApproved`). */
export const V2_APPROVED: Version = {
  ...V2_IN_REVIEW,
  status: 'approved',
  decision: { kind: 'approved', by: BRUNO, at: '2026-12-10T14:30:00Z', reason: null },
  test_run: { ...V2_IN_REVIEW.test_run, ran_at: '2026-12-10T14:30:00Z' },
};

/** v2 published by Bruno (`WorkflowVersionPublished`). */
export const V2_PUBLISHED: Version = { ...V2_APPROVED, status: 'published', published_by: BRUNO, published_at: '2026-12-10T15:00:00Z' };

/** v2 returned by Bruno, with the reason. */
export const V2_RETURNED: Version = {
  ...V2_IN_REVIEW,
  status: 'returned',
  decision: { kind: 'returned', by: BRUNO, at: '2026-12-10T14:30:00Z', reason: 'Falta o aceite do cliente.' },
};

/** v1 published, before v2 (the initial version of prepare-local). */
export const V1_PUBLISHED: Version = {
  ...V2_IN_REVIEW,
  number: 1,
  status: 'published',
  message: 'Versão inicial criada pelo prepare-local',
  draft_revision: 12,
  base_version: null,
  submitted_by: ADMIN,
  submitted_at: '2026-12-09T10:00:00Z',
  decision: { kind: 'approved', by: ADMIN, at: '2026-12-09T10:00:01Z', reason: null },
  published_by: ADMIN,
  published_at: '2026-12-09T10:00:02Z',
  test_run: { ran_at: '2026-12-09T10:00:01Z', total: 5, passed: 5, failed: 0, invalid: 0 },
  test_changes: { total: 5, client_expected_changed: 0 },
};

/** v1 superseded by v2 (`WorkflowVersionSuperseded`). */
export const V1_SUPERSEDED: Version = { ...V1_PUBLISHED, status: 'superseded', superseded_by: 2, superseded_at: '2026-12-10T15:00:00Z' };

/** v3 returned (`WorkflowVersionReturned`). */
export const V3_RETURNED: Version = {
  ...V2_IN_REVIEW,
  number: 3,
  status: 'returned',
  message: 'Atualiza o objetivo da campanha',
  draft_revision: 33,
  base_version: 2,
  submitted_at: '2026-12-11T09:00:00Z',
  decision: { kind: 'returned', by: BRUNO, at: '2026-12-11T09:30:00Z', reason: 'Falta o aceite do cliente.' },
  test_run: { ran_at: '2026-12-11T09:00:00Z', total: 5, passed: 5, failed: 0, invalid: 0 },
  test_changes: { total: 0, client_expected_changed: 0 },
};

/** v4 in review (`VersionListInReview`), with one test of five failing at the submission. */
export const V4_IN_REVIEW: Version = {
  ...V2_IN_REVIEW,
  number: 4,
  message: 'Atualiza o objetivo com o aceite do cliente',
  draft_revision: 34,
  base_version: 2,
  submitted_at: '2026-12-11T10:00:00Z',
  test_run: { ran_at: '2026-12-11T10:00:00Z', total: 5, passed: 4, failed: 1, invalid: 0 },
  test_changes: { total: 0, client_expected_changed: 0 },
};

/** The four versions of the workflow, newest first, as the API lists them. */
export const VERSION_LIST: Schemas['WorkflowVersionList'] = { items: [V4_IN_REVIEW, V3_RETURNED, V2_PUBLISHED, V1_SUPERSEDED], next_cursor: null };

/** The workflow with v1 published and v2 open. */
export const WORKFLOW_V2_OPEN: Schemas['Workflow'] = {
  ...PUBLISHED_WORKFLOW,
  published_version: { number: 1, message: V1_PUBLISHED.message, published_at: V1_PUBLISHED.published_at!, published_by: ADMIN },
  open_version: { number: 2, status: 'in_review' },
};

const text = (value: string): Schemas['DescriptionSegment'] => ({ kind: 'text', text: value, workflow_id: null, version: null });
const fixed = (value: string): Schemas['DescriptionSegment'] => ({ kind: 'value', text: value, workflow_id: null, version: null });

/** The diff of v2 against v1 (`DescriptionDiffVersion2`), with the client's test whose expected output changed and one of the configurator. */
export const DIFF_V2: Schemas['DescriptionDiff'] = {
  from: { kind: 'version', revision: 12, version: 1 },
  to: { kind: 'version', revision: 31, version: 2 },
  changes: [
    {
      section: 'steps',
      node_id: 'td_multiplicador',
      kind: 'changed',
      segments: [text('Multiplicador, regra 4: multiplicador passou de '), fixed('1,10'), text(' para '), fixed('1,25'), text('.')],
    },
  ],
  tests: [
    {
      test_case_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e05',
      name: 'Categoria sem fator',
      origin: 'configurator',
      change: 'added',
      highlighted: false,
      justification: null,
      by: CARLA,
      at: '2026-12-10T13:00:00Z',
    },
    {
      test_case_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01',
      name: 'PE com 2 unidades',
      origin: 'client',
      change: 'expected_changed',
      highlighted: true,
      justification: 'Cliente aprovou o multiplicador de 1,25 para PE.',
      by: BRUNO,
      at: '2026-12-10T13:55:00Z',
    },
  ],
};

function passed(id: string, name: string, origin: Schemas['TestCaseOrigin']): Schemas['TestResult'] {
  return {
    test_case_id: id,
    name,
    origin,
    outcome: 'passed',
    problems: [],
    fields: [{ name: 'pontos', expected: '18.75', obtained: '18.75', equal: true }],
    record_status: 'ok',
    error: null,
    warnings: [],
    trace: null,
  };
}

/** The results saved in v2 (`TestRunVersionResults`, with two of the five tests). */
export const RESULTS_V2: Schemas['TestRun'] = {
  target: { kind: 'version', revision: 31, version: 2 },
  ran_at: '2026-12-10T14:30:00Z',
  summary: { total: 2, passed: 2, failed: 0, invalid: 0 },
  results: [passed('9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01', 'PE com 2 unidades', 'client'), passed('9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e05', 'Categoria sem fator', 'configurator')],
};

export const BASE = `/v1/workflows/${WORKFLOW_ID}`;

export function versionRoute(number: number, suffix = '') {
  return `${BASE}/versions/${number}${suffix}`;
}

/** The routes of the screen of a version: the version, its saved results, its diff and the workflow. */
export function respondVersion(api: SimulatedApi, version: Version, workflow: Schemas['Workflow'] = WORKFLOW_V2_OPEN) {
  api.respond(`GET ${BASE}`, json(workflow));
  api.respond(`GET ${versionRoute(version.number)}`, json(version));
  api.respond(`GET ${versionRoute(version.number, '/test-results')}`, json({ ...RESULTS_V2, target: { kind: 'version', revision: version.draft_revision, version: version.number } }));
  api.respond(`GET ${versionRoute(version.number, '/diff')}`, json(DIFF_V2));
}
