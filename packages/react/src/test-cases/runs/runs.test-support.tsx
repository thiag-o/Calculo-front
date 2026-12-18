// Support for the tests of the test runs (not a test and not shipped in the package): the run of the contract example
// `TestRunDraftT1Failed` (4 passed and T1 failed with 16.50 against 18.75) and its variants, the routes of the run and the
// render of the compact panel and of the Testes screen with the render prop of the trace. The API, the tests and the
// providers come from the support of the tests section.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { API, CONFIGURATOR_TEST, TESTS, WORKFLOW_ID, T1 } from '../cases/cases.test-support';
import { TestCases } from '../TestCases';
import { TestRunPanel, type TestRunPanelProps } from './index';
import type { RenderTestTrace } from './TraceDrawer';

export { API, WORKFLOW_ID, json, problem, problemBody, simulateApi, savedDraft } from '../cases/cases.test-support';

export const DRAFT_RUN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/draft/test-runs`;

export function versionRunRoute(number: number) {
  return `POST /v1/workflows/${WORKFLOW_ID}/versions/${number}/test-runs`;
}

export function versionResultsRoute(number: number) {
  return `GET /v1/workflows/${WORKFLOW_ID}/versions/${number}/test-results`;
}

/** When the example run ran; the tests say "now" is a minute later. */
export const RAN_AT = '2026-12-10T14:00:00Z';
export const NOW = new Date('2026-12-10T14:01:00Z');

type TestResult = Schemas['TestResult'];
type TestRun = Schemas['TestRun'];

/** A trace of a record without nodes: enough for the render prop, which the screen of the test does not draw. */
export function trace(status: Schemas['UnitRunStatus'] = 'ok'): NonNullable<TestResult['trace']> {
  return { status, record_key: null, inputs: [], nodes: [], outputs: {}, input_hash: 'a'.repeat(64), output_hash: 'b'.repeat(64), error: null, warnings: [] };
}

/** A test that passed, with the saved outputs of its line. */
export function passed(testName: string, id: string, origin: TestResult['origin'], withTrace = true): TestResult {
  return {
    test_case_id: id,
    name: testName,
    origin,
    outcome: 'passed',
    problems: [],
    fields: [
      { name: 'pontos', expected: '0.00', obtained: '0.00', equal: true },
      { name: 'elegivel', expected: false, obtained: false, equal: true },
    ],
    record_status: 'ok',
    error: null,
    warnings: [],
    trace: withTrace ? trace() : null,
  };
}

const [BELOW_MINIMUM, , , SP_12, CEILING] = TESTS;

/** T1 "PE com 2 unidades" failed: it expected 16.50 and got 18.75 (the contract example). */
export function t1Failed(withTrace = true): TestResult {
  return {
    ...passed(T1.name, T1.id, 'client', withTrace),
    outcome: 'failed',
    fields: [
      { name: 'pontos', expected: '16.50', obtained: '18.75', equal: false },
      { name: 'elegivel', expected: true, obtained: true, equal: true },
    ],
  };
}

/** "Categoria sem fator" passed with a warning of the record (`ok_with_warnings`). */
export function withWarning(withTrace = true): TestResult {
  return {
    ...passed(CONFIGURATOR_TEST.name, CONFIGURATOR_TEST.id, 'configurator', withTrace),
    record_status: 'ok_with_warnings',
    warnings: [{ node_id: 'calc_pontos_base', path: null, code: 'null_result', message: 'fator é nulo: o ponto-base ficou vazio e foi usado 0.', values: {} }],
  };
}

/** The 5 results of the example, by name: 4 passed and T1 failed. */
export function exampleResults(withTrace = true): TestResult[] {
  return [
    passed(BELOW_MINIMUM!.name, BELOW_MINIMUM!.id, 'client', withTrace),
    withWarning(withTrace),
    t1Failed(withTrace),
    passed(SP_12!.name, SP_12!.id, 'client', withTrace),
    passed(CEILING!.name, CEILING!.id, 'client', withTrace),
  ];
}

/** A run with the summary computed from its results. */
export function runOf(results: TestResult[], target: TestRun['target'] = { kind: 'draft', revision: 31, version: null }, ranAt = RAN_AT): TestRun {
  const count = (outcome: TestResult['outcome']) => results.filter((result) => result.outcome === outcome).length;
  return {
    target,
    ran_at: ranAt,
    summary: { total: results.length, passed: count('passed'), failed: count('failed'), invalid: count('invalid') },
    results,
  };
}

/** The run of the contract example `TestRunDraftT1Failed`: "4 passando · 1 falhando". */
export function exampleRun(withTrace = true, target?: TestRun['target']): TestRun {
  return runOf(exampleResults(withTrace), target);
}

/** The test whose line has a problem: nothing ran (`invalid`). */
export function invalidResult(): TestResult {
  return {
    ...passed(SP_12!.name, SP_12!.id, 'client', false),
    outcome: 'invalid',
    problems: [{ code: 'test_unknown_input', message: 'valor_iten não existe. Você quis dizer valor_item?', start: 0, end: 10, suggestion: 'valor_item' }],
    fields: [],
    record_status: null,
    trace: null,
  };
}

/** The test whose record failed: the error carries the node. */
export function errorResult(): TestResult {
  return {
    ...passed(CEILING!.name, CEILING!.id, 'client', false),
    outcome: 'failed',
    fields: [{ name: 'pontos', expected: '150.00', obtained: null, equal: false }],
    record_status: 'error',
    error: { node_id: 'calc_pontos_base', path: null, code: 'division_by_zero', message: 'Divisão por zero em quantidade / fator.', values: { fator: '0.00' } },
    trace: null,
  };
}

function providers(queryClient: ReturnType<typeof createQueryClient>, children: ReactNode) {
  return (
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>
  );
}

/** Renders the compact panel with the API (cookie mode) and the product QueryClient, without retrying failed queries. */
export function renderPanel(target: TestRunPanelProps['target'] = { kind: 'draft', revision: 31 }, renderTrace?: RenderTestTrace) {
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(providers(queryClient, <TestRunPanel workflowId={WORKFLOW_ID} target={target} renderTrace={renderTrace} />));
  return { user, queryClient };
}

/** The clock of the tests of the summary: only `Date` is faked, the timers and the promises stay real. */
export function freezeClock() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
}

/** Renders the Testes screen with the render prop of the trace; `showWorkflow` shows another workflow on the same screen. */
export function renderScreen(renderTrace?: RenderTestTrace) {
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  const screenOf = (workflowId: string) =>
    providers(queryClient, <TestCases workflowId={workflowId} onOpenExecution={() => {}} renderTrace={renderTrace} />);
  const { rerender } = render(screenOf(WORKFLOW_ID));
  return { user, queryClient, showWorkflow: (workflowId: string) => rerender(screenOf(workflowId)) };
}

/** A route that never answers: the request only ends when it is aborted (the deadline of the run, a cancellation). */
export function neverAnswers(): (request: Request) => Promise<Response> {
  return (request) =>
    new Promise<Response>((_resolve, reject) => {
      request.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
}
