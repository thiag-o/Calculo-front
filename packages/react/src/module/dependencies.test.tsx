import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// What the epic 13 adds to the module: the panel of an execution opened on a record of the address (`?record=`, the link of a
// blocked record, E13-18 and D377), with and without permission, and the way to the panel from **Simular** of a missing result.

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01';
const ORIGIN_EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d02';
const WORKFLOW_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e32';
const ORIGIN_ID = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31';
const WORKFLOW_NAME = 'Campanha de referência — fechamento por nota';
const ORIGIN_NAME = 'Campanha de referência — origem';
const ITEM_KEY = 'b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9011';
const NOTE_KEY = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f01';
const WITH_TRACES = ['workflows.view', 'executions.view', 'traces.view'];
const SLOW = { timeout: 4000 };

function execution(id: string, partial: Partial<Schemas['Execution']> = {}): Schemas['Execution'] {
  return {
    id,
    workflow_id: WORKFLOW_ID,
    workflow_name: WORKFLOW_NAME,
    draft_revision: 4,
    workflow_version: 1,
    component_overrides: null,
    mode: 'batch',
    status: 'completed_with_errors',
    abort_reason: null,
    cancel_requested_at: null,
    next_retry_at: null,
    parameters: {},
    now: '2026-03-02T13:50:00Z',
    trace_level: 'standard',
    error_limit_percent: '50',
    triggered_by: ANA,
    schedule: null,
    created_at: '2026-03-02T13:50:00Z',
    started_at: '2026-03-02T13:50:01Z',
    data_read_at: '2026-03-02T14:02:30Z',
    finished_at: '2026-03-02T14:04:00Z',
    total_records: 20,
    progress: { chunks_done: 1, records_done: 20 },
    totals: { read: 20, ok: 18, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 2 },
    error_groups: [],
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
    parent_execution: null,
    propagated_from: null,
    dependencies: [],
    ...partial,
  };
}

const BLOCKED_BY: Schemas['BlockedBy'] = {
  node_id: 'itens',
  alias: 'campanha',
  workflow_name: ORIGIN_NAME,
  execution_id: ORIGIN_EXECUTION_ID,
  record_key: { nota_id: '5', item_seq: '3' },
  result_key: ITEM_KEY,
  blocked_records: 1,
};

function record(executionId: string, key: Record<string, string>, blockedBy: Schemas['BlockedBy'] | null): Schemas['ExecutionRecord'] {
  return {
    execution_id: executionId,
    trace_level: 'minimal',
    record_key: key,
    status: blockedBy ? 'blocked' : 'error',
    blocked_by: blockedBy,
    input_hash: 'sha256:a1b2c3',
    output_hash: null,
    outputs: null,
    trace: null,
  };
}

const ORIGIN_EXECUTION = execution(ORIGIN_EXECUTION_ID, {
  workflow_id: ORIGIN_ID,
  workflow_name: ORIGIN_NAME,
  totals: { read: 20, ok: 18, ok_with_warnings: 0, error: 2, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
});

function simulate(permissions: string[]) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    'GET /v1/notifications': json({ items: [], next_cursor: null }),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(execution(EXECUTION_ID)),
    [`GET /v1/executions/${EXECUTION_ID}/records`]: json({
      items: [{ result_key: NOTE_KEY, record_key: { nota_id: '5' }, status: 'blocked', error_node_id: 'itens', error_code: 'dependency_blocked', blocked_by: BLOCKED_BY }],
      next_cursor: null,
    }),
    [`GET /v1/executions/${EXECUTION_ID}/records/${NOTE_KEY}`]: json(record(EXECUTION_ID, { nota_id: '5' }, BLOCKED_BY)),
    [`GET /v1/executions/${ORIGIN_EXECUTION_ID}`]: json(ORIGIN_EXECUTION),
    [`GET /v1/executions/${ORIGIN_EXECUTION_ID}/records`]: json({
      items: [{ result_key: ITEM_KEY, record_key: { nota_id: '5', item_seq: '3' }, status: 'error', error_node_id: 'produto', error_code: 'no_match' }],
      next_cursor: null,
    }),
    [`GET /v1/executions/${ORIGIN_EXECUTION_ID}/records/${ITEM_KEY}`]: json(record(ORIGIN_EXECUTION_ID, { nota_id: '5', item_seq: '3' }, null)),
  });
}

/** With the drawer open, the page behind it is hidden from the reading order. */
const originHeading = (options: { hidden?: boolean } = {}) => screen.findByRole('heading', { level: 1, name: ORIGIN_NAME, ...options }, SLOW);
const drawer = () => screen.findByRole('dialog', { name: 'Trace do registro' }, SLOW);

beforeEach(() => {
  window.history.replaceState(null, '', `/executions/${ORIGIN_EXECUTION_ID}`);
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('o registro da origem pelo endereço', () => {
  it('o link do registro bloqueado abre a execução da origem já no registro certo', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
    const api = simulate(WITH_TRACES);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 5' }, SLOW));
    await user.click(await within(await drawer()).findByRole('button', { name: `Abrir o registro nota_id 5 · item_seq 3 de ${ORIGIN_NAME}` }, SLOW));

    await originHeading({ hidden: true });
    expect(window.location.pathname).toBe(`/executions/${ORIGIN_EXECUTION_ID}`);
    expect(new URLSearchParams(window.location.search).get('record')).toBe(ITEM_KEY);
    await waitFor(() => expect(api.calls()).toContain(`GET /v1/executions/${ORIGIN_EXECUTION_ID}/records/${ITEM_KEY}`));
    expect(await within(await drawer()).findByText('item_seq 3', { exact: false }, SLOW)).toBeInTheDocument();
  });

  it('o endereço com ?record= abre o painel com a gaveta do registro', async () => {
    window.history.replaceState(null, '', `/executions/${ORIGIN_EXECUTION_ID}?record=${ITEM_KEY}`);
    const api = simulate(WITH_TRACES);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await drawer();
    expect(api.calls()).toContain(`GET /v1/executions/${ORIGIN_EXECUTION_ID}/records/${ITEM_KEY}`);
  });

  it('sem traces.view o endereço abre só o painel, sem pedir o registro', async () => {
    window.history.replaceState(null, '', `/executions/${ORIGIN_EXECUTION_ID}?record=${ITEM_KEY}`);
    const api = simulate(['workflows.view', 'executions.view']);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await originHeading();
    expect(screen.queryByRole('dialog', { name: 'Trace do registro' })).not.toBeInTheDocument();
    expect(api.calls()).not.toContain(`GET /v1/executions/${ORIGIN_EXECUTION_ID}/records/${ITEM_KEY}`);
  });

  it('sem executions.view o endereço leva à tela inicial, sem pedir a execução', async () => {
    window.history.replaceState(null, '', `/executions/${ORIGIN_EXECUTION_ID}?record=${ITEM_KEY}`);
    const api = simulate(['workflows.view', 'traces.view']);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Início' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/home');
    expect(api.calls()).not.toContain(`GET /v1/executions/${ORIGIN_EXECUTION_ID}`);
  });

  it.each(['abc', `${ITEM_KEY}0`, `${ITEM_KEY.slice(0, -1)}%2F`])('um ?record= que não é um result_key (%s) é ignorado', async (value) => {
    window.history.replaceState(null, '', `/executions/${ORIGIN_EXECUTION_ID}?record=${value}`);
    const api = simulate(WITH_TRACES);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await originHeading();
    await screen.findByRole('button', { name: /^Abrir o trace de/ }, SLOW);
    expect(screen.queryByRole('dialog', { name: 'Trace do registro' })).not.toBeInTheDocument();
    expect(api.calls().filter((call) => call.startsWith(`GET /v1/executions/${ORIGIN_EXECUTION_ID}/records/`))).toEqual([]);
  });
});

describe('Simular pela falta de resultado na tela da versão', () => {
  const DEFINITION = {
    schema_version: 8,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
    parameters: [],
    dependencies: [],
    root: { batch_source: null, inputs: [{ name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 }], nodes: [], output: { fields: [{ name: 'pontos', variable: 'pontos' }] } },
  };
  const SIMULATION = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d09';
  const VERSION = {
    workflow_id: WORKFLOW_ID,
    workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
    number: 1,
    status: 'published',
    message: 'Primeira versão',
    draft_revision: 4,
    base_version: null,
    submitted_by: ANA,
    submitted_at: '2026-03-01T12:00:00Z',
    decision: null,
    published_by: ANA,
    published_at: '2026-03-01T13:00:00Z',
    superseded_by: null,
    superseded_at: null,
    test_run: { ran_at: '2026-03-01T12:00:00Z', total: 0, passed: 0, failed: 0, invalid: 0 },
    test_changes: { total: 0, client_expected_changed: 0 },
  };

  it('a simulação da origem leva ao painel da execução', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions/1`);
    const api = simulate(['workflows.view', 'executions.view', 'simulations.run']);
    api.set({
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/1`]: json(VERSION),
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`]: json({ draft_revision: 4, definition: DEFINITION }),
      [`POST /v1/workflows/${WORKFLOW_ID}/versions/1/unit-runs`]: json(
        {
          type: 'about:blank',
          title: 'Conflito',
          status: 409,
          detail: `Não há resultado de ${ORIGIN_NAME} para estes parâmetros. Simule ou execute ${ORIGIN_NAME} antes.`,
          code: 'dependency_result_missing',
          dependency: { alias: 'campanha', workflow_id: ORIGIN_ID, workflow_name: ORIGIN_NAME, version: 1, parameters: {} },
        },
        409,
      ),
      [`GET /v1/workflows/${ORIGIN_ID}/versions/1/definition`]: json({ draft_revision: 2, definition: DEFINITION }),
      [`POST /v1/workflows/${ORIGIN_ID}/execution-plan`]: json({ items: [] }),
      [`POST /v1/workflows/${ORIGIN_ID}/simulations`]: json(execution(SIMULATION, { workflow_id: ORIGIN_ID, workflow_name: ORIGIN_NAME, mode: 'simulation', status: 'pending' }), 202),
      [`GET /v1/executions/${SIMULATION}`]: json(execution(SIMULATION, { workflow_id: ORIGIN_ID, workflow_name: ORIGIN_NAME, mode: 'simulation' })),
    });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }, SLOW), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    // The screen of the version has its own **Simular** (reference file): the one of the missing result is in its notice.
    const notice = (await screen.findByText(/^Não há resultado de/, undefined, SLOW)).closest<HTMLElement>('.fc-missing-result');
    await user.click(within(notice!).getByRole('button', { name: 'Simular' }));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' }, SLOW);
    await within(dialog).findByText('Versão 1', {}, SLOW);
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(window.location.pathname).toBe(`/executions/${SIMULATION}`), SLOW);
    expect(await originHeading()).toBeInTheDocument();
  });
});
