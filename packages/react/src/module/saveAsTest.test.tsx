import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// **Salvar como teste** in the trace drawer of the execution panel (F173, E10-29): the module wires `<SaveAsTest>` into the
// drawer by `renderRecordAction` (executions never imports `test-cases`, ADR 0078), with `traces.view` and `test_cases.edit`.

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const WORKFLOW_ID = '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f80';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';
const RESULT_KEY = 'b'.repeat(64);
const LINE = 'nota_id = 1; item_seq = 1 => pontos = 23.34';

const CAN_SAVE = ['workflows.view', 'executions.view', 'traces.view', 'test_cases.edit'];

const DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 5,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'full', pre_validation_alert_percent: '1' },
  parameters: [],
  root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
};

const EXECUTION: Schemas['Execution'] = {
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
  id: EXECUTION_ID,
  workflow_id: WORKFLOW_ID,
  workflow_name: 'Campanha de referência — histórico',
  draft_revision: 3,
  workflow_version: null,
  component_overrides: null,
  mode: 'batch',
  status: 'completed',
  abort_reason: null,
  cancel_requested_at: null,
  next_retry_at: null,
  parameters: {},
  now: '2026-03-02T12:00:00Z',
  trace_level: 'full',
  error_limit_percent: '5',
  triggered_by: ANA,
  schedule: null,
  created_at: '2026-03-02T12:00:00Z',
  started_at: '2026-03-02T12:00:01Z',
  data_read_at: '2026-03-02T12:00:02Z',
  finished_at: '2026-03-02T12:00:09Z',
  total_records: 48,
  progress: { chunks_done: 1, records_done: 48 },
  totals: { read: 48, ok: 48, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [],
  output: { available: true, expires_at: '2026-03-09T12:00:09Z', rows: 48 },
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

const TRACE: Schemas['UnitRunTrace'] = {
  status: 'ok',
  record_key: { nota_id: '1', item_seq: '1' },
  inputs: [],
  nodes: [],
  outputs: { pontos: '23.34' },
  input_hash: 'sha256:ead748f4e1f508dbf64974226346981ddea256db7e297cb2c7797dcd267104c5',
  output_hash: 'sha256:0c1b0d59173b2a1ee5605f14b570c24fcc28484c03079482b1ffcee9a2398d1a',
  error: null,
  warnings: [],
};

beforeEach(() => {
  window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function simulate(permissions: string[], record: Record<string, unknown> = {}) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(EXECUTION),
    [`GET /v1/executions/${EXECUTION_ID}/definition`]: json({ draft_revision: 3, workflow_version: null, variable_types: null, components: {}, definition: DEFINITION } satisfies Schemas['ExecutionDefinition']),
    [`GET /v1/executions/${EXECUTION_ID}/records`]: json({
      items: [{ result_key: RESULT_KEY, record_key: TRACE.record_key, status: 'ok', error_node_id: null, error_code: null }],
      next_cursor: null,
    }),
    [`GET /v1/executions/${EXECUTION_ID}/records/${RESULT_KEY}`]: json({
      execution_id: EXECUTION_ID,
      trace_level: 'full',
      record_key: TRACE.record_key,
      status: 'ok',
      input_hash: TRACE.input_hash,
      output_hash: TRACE.output_hash,
      outputs: TRACE.outputs,
      trace: TRACE,
      ...record,
    }),
    [`POST /v1/workflows/${WORKFLOW_ID}/test-cases/proposals`]: json({ name: 'Registro nota_id 1, item_seq 1', line: LINE, warnings: [] }),
  });
}

async function openDrawer(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 1 · item_seq 1' }, { timeout: 4000 }));
  return screen.findByRole('dialog', { name: 'Trace do registro' });
}

describe('Gaveta do trace no módulo: Salvar como teste', () => {
  it('com traces.view e test_cases.edit: a ação pede a proposta do registro da execução e abre o diálogo', async () => {
    const api = simulate(CAN_SAVE);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const drawer = await openDrawer(user);
    await user.click(await within(drawer).findByRole('button', { name: 'Salvar como teste' }, { timeout: 4000 }));

    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue('Registro nota_id 1, item_seq 1');
    const request = api.simulatedFetch.mock.calls.map(([req]) => req).find((req) => req.method === 'POST' && req.url.endsWith('/test-cases/proposals'))!;
    expect(await request.clone().json()).toEqual({ source: { kind: 'execution_record', execution_id: EXECUTION_ID, result_key: RESULT_KEY } });
  });

  it('com traces.view e sem test_cases.edit a ação não aparece (a sessão já resolvida)', async () => {
    simulate(['workflows.view', 'executions.view', 'traces.view']);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const drawer = await openDrawer(user);

    // The trace of the record is drawn: the session is there, and still no action.
    expect(await within(drawer).findByText('ok')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
  });

  it('sem traces.view não há gaveta nem ação', async () => {
    simulate(['workflows.view', 'executions.view', 'test_cases.edit']);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Campanha de referência — histórico' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Abrir o trace de/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
  });

  it('um registro com erro deixa a ação desabilitada, com o motivo, e não pede a proposta', async () => {
    const api = simulate(CAN_SAVE, { status: 'error' });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const drawer = await openDrawer(user);
    const action = await within(drawer).findByRole('button', { name: 'Salvar como teste' }, { timeout: 4000 });

    expect(action).toHaveAttribute('aria-disabled', 'true');
    expect(action).toHaveAccessibleDescription('Só um registro calculado sem erro vira teste.');
    await user.click(action);
    expect(api.simulatedFetch.mock.calls.some(([req]) => req.url.endsWith('/test-cases/proposals'))).toBe(false);
  });

  it('um trace só com hashes (minimal) deixa a ação desabilitada, com o motivo', async () => {
    simulate(CAN_SAVE, { trace_level: 'minimal', trace: null });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const drawer = await openDrawer(user);
    const action = await within(drawer).findByRole('button', { name: 'Salvar como teste' }, { timeout: 4000 });

    expect(action).toHaveAttribute('aria-disabled', 'true');
    expect(action).toHaveAccessibleDescription('O trace deste registro guardou só os hashes: sem os valores, não dá para montar o teste.');
  });
});
