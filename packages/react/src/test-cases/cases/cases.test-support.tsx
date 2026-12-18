// Support for the tests of the Testes do workflow section (not a test and not shipped in the package): the tests of the
// contract example `TestCaseList` (4 of the client and 1 of the configurator), the history `TestCaseChangeList`, the import
// `TestCaseImport`, the names of `TestLineAnalysis`, the routes of the section and the permissions of each role. The API,
// the upload and the screen come from the reference files support (the same Testes screen).
import { screen, within } from '@testing-library/react';
import type { Schemas } from '../../api';
import { WORKFLOW_ID, json, savedDraft } from '../reference-files/reference-files.test-support';

export {
  API,
  WORKFLOW_ID,
  json,
  problem,
  problemBody,
  renderTestCases,
  simulateApi,
  simulateUploads,
  savedDraft,
} from '../reference-files/reference-files.test-support';

/** The Configurator: edits the tests of the configurator, not those of the client. */
export const CONFIGURATOR = ['workflows.view', 'workflows.edit', 'test_cases.edit', 'simulations.run', 'executions.view'];
/** The Approver: only `client_test_cases.edit` among the test permissions (E10-8). */
export const APPROVER = ['workflows.view', 'client_test_cases.edit', 'versions.approve', 'simulations.run', 'executions.view'];
/** Edits every test: of the configurator and of the client. */
export const ALL_TESTS = ['workflows.view', 'workflows.edit', 'test_cases.edit', 'client_test_cases.edit'];
/** The Auditor: only sees. */
export const VIEWER = ['workflows.view', 'executions.view'];

export const LIST_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/test-cases`;
export const CREATE_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/test-cases`;
export const ANALYSIS_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/test-cases/line-analysis`;
export const DRAFT_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/draft`;
export const LANGUAGE_ROUTE = 'GET /v1/formula-language';

export function updateRoute(testId: string) {
  return `PUT /v1/workflows/${WORKFLOW_ID}/test-cases/${testId}`;
}

export function deleteRoute(testId: string) {
  return `DELETE /v1/workflows/${WORKFLOW_ID}/test-cases/${testId}`;
}

export function changesRoute(testId: string) {
  return `GET /v1/workflows/${WORKFLOW_ID}/test-cases/${testId}/changes`;
}

const ADMIN = { id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d02', name: 'Admin de demonstração' };
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };

/** The file of the tests of the client (contract example `TestCaseList`). */
export const CLIENT_FILE = { name: 'test_cases_versions.txt', sha256: '4d17ccffba98dfd54c4bcb64dcb07998b625f9fa0d1a5ea021fa1ee7bc7405eb' };

function testCase(id: string, name: string, origin: Schemas['TestCaseOrigin'], line: string, extra: Partial<Schemas['TestCase']> = {}): Schemas['TestCase'] {
  return {
    id,
    workflow_id: WORKFLOW_ID,
    name,
    origin,
    line,
    source_file: origin === 'client' ? CLIENT_FILE : null,
    revision: 1,
    created_by: ADMIN,
    created_at: '2026-12-09T09:50:00Z',
    updated_by: ADMIN,
    updated_at: '2026-12-09T09:50:00Z',
    ...extra,
  };
}

const T1_INPUTS = 'valor_item = 300.00; quantidade = 2; uf = "PE"; fator = 0.05; teto_pontos_item = 150.00';

/** T1 "PE com 2 unidades", of the client, at revision 2 (contract example). */
export const T1 = testCase('9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01', 'PE com 2 unidades', 'client', `${T1_INPUTS} => pontos = 18.75; elegivel = verdadeiro`, {
  revision: 2,
  updated_by: BRUNO,
  updated_at: '2026-12-10T13:55:00Z',
});
/** T1 with only an input changed (`quantidade = 3`): the expected output is the same. */
export const T1_INPUT_CHANGED = T1.line.replace('quantidade = 2', 'quantidade = 3');
/** T1 with the expected `pontos` changed (and spaces moved: the comparison does not care). */
export const T1_OUTPUT_CHANGED = `${T1_INPUTS} => elegivel = verdadeiro;pontos = 20.00`;

/** The configurator test "Categoria sem fator" (contract example `TestCaseConfigurator`). */
export const CONFIGURATOR_TEST = testCase(
  '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e05',
  'Categoria sem fator',
  'configurator',
  'valor_item = 100.00; quantidade = 1; uf = "RS"; fator = nulo; teto_pontos_item = 150.00 => pontos = 0.00; elegivel = verdadeiro',
  { created_at: '2026-12-09T09:51:00Z', updated_at: '2026-12-09T09:51:00Z' },
);

/** The 5 tests of the contract example `TestCaseList`, by name: 4 of the client and 1 of the configurator. */
export const TESTS: Schemas['TestCase'][] = [
  testCase(
    '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e03',
    'Abaixo do mínimo',
    'client',
    'valor_item = 19.90; quantidade = 1; uf = "SP"; fator = 0.05; teto_pontos_item = 150.00 => pontos = 0.00; elegivel = falso',
  ),
  CONFIGURATOR_TEST,
  T1,
  testCase(
    '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e02',
    'SP com 12 unidades',
    'client',
    'valor_item = 300.00; quantidade = 12; uf = "SP"; fator = 0.05; teto_pontos_item = 150.00 => pontos = 18.00; elegivel = verdadeiro',
  ),
  testCase(
    '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e04',
    'Teto do item',
    'client',
    'valor_item = 5000.00; quantidade = 1; uf = "PE"; fator = 0.05; teto_pontos_item = 150.00 => pontos = 150.00; elegivel = verdadeiro',
  ),
];

export function testList(items: readonly Schemas['TestCase'][] = TESTS): Response {
  return json({ items });
}

/** The history of T1 (contract example `TestCaseChangeList`): imported with 16.50, then changed to 18.75 with the justification. */
export const T1_CHANGES: Schemas['TestCaseChangeList'] = {
  items: [
    {
      id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e02',
      test_case_id: T1.id,
      kind: 'updated',
      before: { name: T1.name, line: `${T1_INPUTS} => pontos = 16.50; elegivel = verdadeiro` },
      after: { name: T1.name, line: T1.line },
      expected_changed: true,
      justification: 'Cliente aprovou o multiplicador de 1,25 para PE.',
      by: BRUNO,
      at: '2026-12-10T13:55:00Z',
    },
    {
      id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e01',
      test_case_id: T1.id,
      kind: 'imported',
      before: null,
      after: { name: T1.name, line: `${T1_INPUTS} => pontos = 16.50; elegivel = verdadeiro` },
      expected_changed: false,
      justification: null,
      by: ADMIN,
      at: '2026-12-09T09:50:00Z',
    },
  ],
  next_cursor: null,
};

/** The names of the contract example `TestLineAnalysis`, shortened to the campaign's inputs and outputs. */
export const NAMES: Schemas['TestLineNames'] = {
  inputs: [
    { name: 'valor_item', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], component_path: null },
    { name: 'quantidade', type: 'integer', scale: null, cardinality: 'linear', fields: [], component_path: null },
    { name: 'uf', type: 'text', scale: null, cardinality: 'linear', fields: [], component_path: null },
    { name: 'fator', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], component_path: null },
    { name: 'teto_pontos_item', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], component_path: null },
  ],
  parameters: [{ name: 'periodo', type: 'period', scale: null, list: false }],
  states: [],
  outputs: [
    { name: 'pontos', type: 'decimal', scale: 2 },
    { name: 'elegivel', type: 'boolean', scale: null },
  ],
};

/** The formula language (`GET /v1/formula-language`) with the literals of a line. */
export const LANGUAGE: Schemas['FormulaLanguage'] = {
  functions: [
    {
      name: 'DATA',
      aliases: [],
      internal_name: 'date',
      signature: 'DATA(ano, mês, dia)',
      description: 'Uma data, a partir de três números inteiros.',
      kind: 'scalar',
      contexts: ['calculation', 'decision_condition', 'decision_result'],
    },
  ],
  keywords: ['verdadeiro', 'falso', 'nulo', 'e', 'em', 'entre', 'onde'],
  operators: ['+', '-', '*', '/', '^'],
  where: { keyword: 'onde', connector: 'e', operators: ['=', '<>', '>', '>=', '<', '<=', 'entre', 'em'] },
};

/** `test_too_many_decimals` of the contract example `InvalidTestLine`, on `pontos = 16.505` of a line. */
export function tooManyDecimals(line: string): Schemas['TestLineProblem'] {
  const start = [...line.slice(0, line.indexOf('pontos'))].length;
  return { code: 'test_too_many_decimals', message: 'pontos tem 2 casas; o valor tem 3.', start, end: start + 'pontos = 16.505'.length, suggestion: null };
}

/** The answer of the line analysis: the names, and the problems `problemsOf(line)` gives (none by default). */
export function analysis(problemsOf: (line: string) => Schemas['TestLineProblem'][] = () => []) {
  return async (request: Request) => {
    const body = (await request.json()) as Schemas['NewTestLineAnalysis'];
    return json({ problems: problemsOf(body.line), names: NAMES });
  };
}

/**
 * The routes of the line editor: the saved draft at `revision`, the formula language and the analysis. Monaco does not
 * load in jsdom, so the editor is the plain text field ("Linha do teste").
 */
export function respondEditor(api: { respond: (route: string, ...responses: (Response | ((request: Request) => Promise<Response>))[]) => void }, revision = 31) {
  api.respond(DRAFT_ROUTE, json(savedDraft(revision)));
  api.respond(LANGUAGE_ROUTE, json(LANGUAGE));
  api.respond(ANALYSIS_ROUTE, analysis());
}

/** The row of a test in the list. */
export function row(name: string): HTMLElement {
  const list = screen.getByRole('list', { name: 'Testes do workflow' });
  const item = within(list)
    .getAllByRole('listitem')
    .find((element) => within(element).queryByRole('button', { name, expanded: false }) || within(element).queryByRole('button', { name, expanded: true }));
  if (!item) throw new Error(`o teste ${name} não está na lista`);
  return item;
}

/** The "…" of a test. */
export function actionsButton(name: string): HTMLElement {
  return screen.getByRole('button', { name: `Mais ações para o teste ${name}` });
}

/** The section "Testes do workflow". */
export function section(): HTMLElement {
  return screen.getByRole('region', { name: 'Testes do workflow' });
}
