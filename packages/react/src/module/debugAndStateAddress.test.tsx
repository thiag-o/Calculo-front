import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// The routes the epic 11 adds to the module with its real wiring (F198): **Depurar** at `/executions/:id/records/:resultKey/debug`
// (full screen, the canvas of the editor, the analysis for who has only `traces.view`, read-only for the Auditor) and the address
// of the screen of a state that a confirmed reprocessing opens (`?cascade=` and `?key=`, ADR 0097).

// React Flow measures the nodes and reads the zoom of the viewport; jsdom has neither layout nor DOMMatrix.
class Matrix {
  m22 = 1;
}
(globalThis as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly ??= Matrix;
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 200 },
  offsetHeight: { configurable: true, get: () => 80 },
});
(SVGElement.prototype as SVGElement & { getBBox?: () => DOMRect }).getBBox ??= () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const WORKFLOW_ID = '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f81';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const RESULT_KEY = 'a'.repeat(64);
const STATE_ID = '9f0a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b05';
const CASCADE_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b77';
const OPERATOR = ['workflows.view', 'executions.view', 'executions.trigger', 'traces.view'];
const AUDITOR = ['workflows.view', 'executions.view', 'traces.view', 'audit.view'];
const NO_TRACES = ['workflows.view', 'executions.view', 'executions.trigger'];
const MESSAGE = 'O resultado de base * 1e30 passou do limite.';
const PLACE = { description: null, rounding_mode: null, error_policy: null } as const;

const DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 6,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
  parameters: [],
  root: {
    batch_source: null,
    inputs: [],
    nodes: [
      { id: 'calc_base', type: 'calculation', name: 'Base', position: { x: 0, y: 0 }, expression: 'valor_item * quantidade', output: { name: 'base', type: 'decimal', scale: 2 }, default_value: null, ...PLACE },
      { id: 'calc_pontos', type: 'calculation', name: 'Pontos', position: { x: 300, y: 0 }, expression: 'base * 1e30', output: { name: 'pontos', type: 'decimal', scale: 2 }, default_value: null, ...PLACE },
    ],
    output: { fields: [] },
  },
};

const ANALYSIS: Schemas['Analysis'] = {
  problems: [],
  symbols: [],
  dependencies: [
    { node_id: 'calc_base', reads: ['quantidade', 'valor_item'] },
    { node_id: 'calc_pontos', reads: ['base'] },
  ],
  order: ['calc_base', 'calc_pontos'],
  components: [],
  workflow_dependencies: [],
  groups: [],
};

const EXECUTION: Schemas['Execution'] = {
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
  id: EXECUTION_ID,
  workflow_id: WORKFLOW_ID,
  workflow_name: 'Campanha de referência',
  draft_revision: 1,
  workflow_version: 2,
  component_overrides: null,
  mode: 'batch',
  status: 'completed_with_errors',
  abort_reason: null,
  cancel_requested_at: null,
  next_retry_at: null,
  parameters: {},
  now: '2026-03-02T12:00:00Z',
  trace_level: 'standard',
  error_limit_percent: '5',
  triggered_by: ANA,
  schedule: null,
  created_at: '2026-03-02T12:00:00Z',
  started_at: '2026-03-02T12:00:01Z',
  data_read_at: '2026-03-02T12:00:02Z',
  finished_at: '2026-03-02T12:00:09Z',
  total_records: 1,
  progress: { chunks_done: 1, records_done: 1 },
  totals: { read: 1, ok: 0, ok_with_warnings: 0, error: 1, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [{ node_id: 'calc_pontos', node_name: 'Pontos', code: 'numeric_overflow', count: 1, paths: [] }],
  output: { available: false, expires_at: null, rows: null },
  pre_validation: null,
  source_counts: [],
  overlap_of: null,
  reference_file: null,
  comparison: null,
  state_application: null,
  origin_execution: null,
  confirmation: null,
  diff_summary: null,
  files_read: [],
  cancellation_reason: null,
  state_reprocessing: null,
};

const RECORD_KEY = { nota_id: '22', item_seq: '2' };

const RECORD: Schemas['ExecutionRecord'] = {
  blocked_by: null,
  execution_id: EXECUTION_ID,
  trace_level: 'standard',
  record_key: RECORD_KEY,
  status: 'error',
  input_hash: 'sha256:77b0db21bf50aa',
  output_hash: null,
  outputs: {},
  trace: {
    status: 'error',
    record_key: RECORD_KEY,
    inputs: [
      { variable: 'valor_item', value: '1500.00', origin: null },
      { variable: 'quantidade', value: '2', origin: null },
    ],
    nodes: [
      { type: 'calculation', node_id: 'calc_base', status: 'ok', values: { base: '3000.00' }, matched_rule: null, warnings: [], error: null },
      { type: 'calculation', node_id: 'calc_pontos', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'numeric_overflow', message: MESSAGE } },
    ],
    outputs: {},
    input_hash: 'sha256:77b0db21bf50aa',
    output_hash: null,
    error: { node_id: 'calc_pontos', path: null, code: 'numeric_overflow', message: MESSAGE, values: { base: '3000.00' } },
    warnings: [],
  },
};

function simulate(permissions: string[], execution: Schemas['Execution'] = EXECUTION) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(execution),
    [`GET /v1/executions/${EXECUTION_ID}/definition`]: json({ draft_revision: 1, workflow_version: 2, variable_types: null, components: {}, definition: DEFINITION } satisfies Schemas['ExecutionDefinition']),
    [`GET /v1/executions/${EXECUTION_ID}/records`]: json({
      items: [{ result_key: RESULT_KEY, record_key: RECORD_KEY, status: 'error', error_node_id: 'calc_pontos', error_code: 'numeric_overflow' }],
      next_cursor: null,
    }),
    [`GET /v1/executions/${EXECUTION_ID}/records/${RESULT_KEY}`]: json(RECORD),
    [`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`]: json(ANALYSIS),
  });
}

beforeEach(() => {
  window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 4000 };
const debugHeading = () => screen.findByRole('heading', { level: 1, name: 'Depurar o registro nota_id 22 · item_seq 2' }, SLOW);

describe('Depurar no módulo', () => {
  it('o Operador (traces.view, sem workflows.edit) abre a Depurar pelo painel, com as ligações, e volta à execução', async () => {
    const api = simulate(OPERATOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: 'Depurar nota_id 22 · item_seq 2' }, SLOW));

    await debugHeading();
    expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}/records/${RESULT_KEY}/debug`);
    // The canvas is the editor's, with the frozen definition: a block per node, the one that failed selected.
    expect(await screen.findByRole('group', { name: /^Pontos/ }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^Base/ })).toBeInTheDocument();
    // The analysis of the frozen definition came to the person who only has `traces.view` (D67).
    await waitFor(() => expect(api.calls()).toContain(`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`));
    // Full screen, like the editor: no sidebar.
    expect(screen.queryByRole('navigation', { name: 'Navegação principal' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Voltar para a execução' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Campanha de referência' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}`);
  });

  it('o Voltar para a execução volta no histórico: o painel é a entrada de antes, e nenhuma entrada nova é empilhada', async () => {
    simulate(OPERATOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);
    const idx = () => (window.history.state as { idx: number }).idx;

    await user.click(await screen.findByRole('button', { name: 'Depurar nota_id 22 · item_seq 2' }, SLOW));
    await debugHeading();
    const onDebug = idx();
    await user.click(screen.getByRole('button', { name: 'Voltar para a execução' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Campanha de referência' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}`);
    expect(idx()).toBe(onDebug - 1);
  });

  it('o Voltar da Depurar aberta direto pelo endereço (sem painel antes) troca a entrada, sem empilhar outra', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}/records/${RESULT_KEY}/debug`);
    simulate(OPERATOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);
    await debugHeading();
    const before = (window.history.state as { idx?: number } | null)?.idx ?? 0;

    await user.click(screen.getByRole('button', { name: 'Voltar para a execução' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Campanha de referência' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}`);
    expect((window.history.state as { idx?: number } | null)?.idx ?? 0).toBe(before);
  });

  it('os filtros da lista de execuções sobrevivem à ida e volta da Depurar', async () => {
    window.history.replaceState(null, '', '/executions');
    const api = simulate(OPERATOR);
    api.set({ 'GET /v1/executions': json({ items: [EXECUTION], next_cursor: null }), 'GET /v1/workflows': json({ items: [], next_cursor: null }) });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('combobox', { name: 'Status' }, SLOW));
    await user.click(await screen.findByRole('option', { name: 'Calculando' }));
    await user.click(await screen.findByRole('button', { name: /Campanha de referência, execução 6a7b8c9d/ }, SLOW));
    await user.click(await screen.findByRole('button', { name: 'Depurar nota_id 22 · item_seq 2' }, SLOW));
    await debugHeading();
    await user.click(screen.getByRole('button', { name: 'Voltar para a execução' }));
    await user.click(await screen.findByRole('button', { name: 'Voltar para execuções' }, SLOW));

    expect(await screen.findByRole('heading', { level: 1, name: 'Execuções' }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveTextContent('Calculando');
    const lists = api.simulatedFetch.mock.calls.map(([request]) => request).filter((request) => new URL(request.url).pathname === '/v1/executions');
    expect(new URL(lists.at(-1)!.url).searchParams.getAll('status')).toContain('calculating');
  });

  it('os filtros da lista voltam a zerar quando a pessoa vai a outra seção do módulo (e a ida e volta da Depurar, no StrictMode, os mantém)', async () => {
    window.history.replaceState(null, '', '/executions');
    const api = simulate(OPERATOR);
    api.set({ 'GET /v1/executions': json({ items: [EXECUTION], next_cursor: null }), 'GET /v1/workflows': json({ items: [], next_cursor: null }) });
    const user = userEvent.setup({ delay: null });
    render(
      <StrictMode>
        <FluxoCalculo apiUrl={API} navigation="url" />
      </StrictMode>,
    );
    const nav = () => screen.getByRole('navigation', { name: 'Navegação principal' });

    await user.click(await screen.findByRole('combobox', { name: 'Status' }, SLOW));
    await user.click(await screen.findByRole('option', { name: 'Calculando' }));
    await user.click(await screen.findByRole('button', { name: /Campanha de referência, execução 6a7b8c9d/ }, SLOW));
    await user.click(await screen.findByRole('button', { name: 'Depurar nota_id 22 · item_seq 2' }, SLOW));
    await debugHeading();
    await user.click(screen.getByRole('button', { name: 'Voltar para a execução' }));
    await user.click(await screen.findByRole('button', { name: 'Voltar para execuções' }, SLOW));
    expect(await screen.findByRole('combobox', { name: 'Status' }, SLOW)).toHaveTextContent('Calculando');

    await user.click(within(nav()).getByRole('link', { name: 'Workflows' }));
    await screen.findByRole('heading', { level: 1, name: 'Workflows' }, SLOW);
    await user.click(within(nav()).getByRole('link', { name: 'Execuções' }));

    expect(await screen.findByRole('combobox', { name: 'Status' }, SLOW)).not.toHaveTextContent('Calculando');
  });

  it('o Auditor abre o endereço da Depurar só para ler: sem Salvar como teste e sem nenhuma escrita', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}/records/${RESULT_KEY}/debug`);
    const api = simulate(AUDITOR);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await debugHeading();
    expect(await screen.findByRole('group', { name: /^Pontos/ }, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
    const writes = api.calls().filter((call) => !call.startsWith('GET ') && call !== `POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`);
    expect(writes).toEqual([]);
  });

  it('sem traces.view o endereço da Depurar leva de volta ao painel da execução', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}/records/${RESULT_KEY}/debug`);
    simulate(NO_TRACES);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Campanha de referência' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}`);
    expect(screen.queryByRole('heading', { name: /^Depurar o registro/ })).not.toBeInTheDocument();
  });
});

function stateBody(name: string, key: Schemas['State']['key']): Schemas['State'] {
  return {
    id: STATE_ID,
    name,
    description: null,
    value_type: 'decimal',
    scale: 2,
    key,
    initial_value: { kind: 'fixed', value: '1000.00' },
    workflow: { id: WORKFLOW_ID, name: 'Campanha de referência' },
    created_by: ANA,
    created_at: '2026-11-27T13:00:00Z',
    updated_at: '2026-11-27T13:00:00Z',
    current: { value: '0.00', version: 49, updated_at: '2026-11-27T14:05:12Z' },
    keys_count: null,
    lock: null,
  };
}

function reprocessed(states: NonNullable<Schemas['Execution']['state_reprocessing']>['states']): Schemas['Execution'] {
  return { ...EXECUTION, status: 'completed', mode: 'reprocessing', error_groups: [], totals: { ...EXECUTION.totals, ok: 1, error: 0 }, state_reprocessing: { states, kept_records: { failed: 0, not_in_result: 0 } } };
}

const CASCADE: Schemas['CascadeSimulation'] = {
  id: CASCADE_ID,
  state_id: STATE_ID,
  state_name: 'Orçamento da campanha',
  key: null,
  from_execution: { id: EXECUTION_ID, created_at: '2026-12-11T09:00:00Z' },
  before_value: '500.00',
  status: 'completed',
  progress: { steps_done: 1, steps_total: 1 },
  created_by: ANA,
  created_at: '2026-12-11T09:05:00Z',
  finished_at: '2026-12-11T09:05:10Z',
  base: { value: '480.00', version: 4 },
  steps: [],
  simulated_final: '412.30',
  proposed_adjustment: { value: '412.30', delta: '-67.70' },
  stale: false,
  failure: null,
  origin: { kind: 'reprocessing', execution_id: EXECUTION_ID },
};

describe('O endereço da tela do estado aberto pelo painel', () => {
  const states = ['workflows.view', 'executions.view', 'states.view'];

  it('Ver proposta abre /states/:id com ?cascade= da simulação que o reprocessamento criou', async () => {
    const api = simulate(states, reprocessed([{ state_id: STATE_ID, state_name: 'Orçamento da campanha', keyed: false, cascade_simulation_id: CASCADE_ID, keys_changed: null, keys_changed_count: 0 }]));
    api.set({
      [`GET /v1/cascade-simulations/${CASCADE_ID}`]: json(CASCADE),
      [`GET /v1/states/${STATE_ID}`]: json(stateBody('Orçamento da campanha', [])),
    });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: 'Ver proposta de Orçamento da campanha' }, SLOW));

    await waitFor(() => expect(window.location.pathname).toBe(`/states/${STATE_ID}`));
    expect(new URLSearchParams(window.location.search).get('cascade')).toBe(CASCADE_ID);
  });

  it('Simular cascata de uma chave que mudou dispara a cascata do reprocessamento e abre /states/:id com ?cascade= da nova simulação', async () => {
    const api = simulate(
      [...states, 'simulations.run'],
      reprocessed([{ state_id: STATE_ID, state_name: 'Teto por cliente', keyed: true, cascade_simulation_id: null, keys_changed: [{ key: { cliente_id: '11' } }], keys_changed_count: 1 }]),
    );
    const page = json({ items: [], next_cursor: null });
    const started: Schemas['CascadeSimulation'] = { ...CASCADE, id: '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b99', key: { cliente_id: '11' }, status: 'pending' };
    api.set({
      [`GET /v1/states/${STATE_ID}`]: json({ ...stateBody('Teto por cliente', [{ name: 'cliente_id', type: 'text', scale: null }]), keys_count: 3 }),
      [`GET /v1/states/${STATE_ID}/statement`]: page,
      [`GET /v1/states/${STATE_ID}/values`]: page,
      [`GET /v1/states/${STATE_ID}/applications`]: page,
      [`POST /v1/states/${STATE_ID}/cascade-simulations`]: json(started, 202),
      [`GET /v1/cascade-simulations/${started.id}`]: json({ ...started, status: 'completed' }),
    });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const list = await screen.findByRole('list', { name: 'Chaves que mudaram em Teto por cliente' }, SLOW);
    await user.click(within(list).getByRole('button', { name: /^Simular cascata da chave/ }));

    await waitFor(() => expect(window.location.pathname).toBe(`/states/${STATE_ID}`));
    expect(new URLSearchParams(window.location.search).get('cascade')).toBe(started.id);
    // The key goes in the body, from the reprocessing, with no value before; the dialog of the state is not opened.
    const start = api.simulatedFetch.mock.calls.map(([request]) => request).find((request) => request.method === 'POST' && new URL(request.url).pathname === `/v1/states/${STATE_ID}/cascade-simulations`);
    expect(await start!.json()).toEqual({ from_execution_id: EXECUTION_ID, key: { cliente_id: '11' } });
    expect(screen.queryByRole('dialog', { name: 'Simular cascata' })).not.toBeInTheDocument();
  });

  it('Abrir estado, sem destino, abre /states/:id sem parâmetros', async () => {
    simulate(states, { ...EXECUTION, state_application: { applied: true, lock: { status: 'not_needed', waiting_since: null, acquired_at: null, released_at: null, waiting_for: null }, progress: { chunks_done: 1, records_done: 1 }, states: [{ state_id: STATE_ID, state_name: 'Orçamento da campanha', node_id: 'orcamento', keyed: false, before: '500.00', after: '480.00', initial: false, version_before: 3, version_after: 4, keys_touched: null, records_applied: 1 }] } });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: /^Abrir estado/ }, SLOW));

    await waitFor(() => expect(window.location.pathname).toBe(`/states/${STATE_ID}`));
    expect(window.location.search).toBe('');
  });
});
