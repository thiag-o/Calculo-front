// **Abrir componente** of the notice of **Salvar como teste** in the trace drawer of an execution: it is the module that gives
// the route (the editor of the function), so the test draws the whole module, through its public interface.
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { Executions, FluxoCalculo } from '../../module';
import { API, DRAFT_ROUTE, WORKFLOW_ID, json, respondEditor, savedDraft, simulateApi } from './save-as-test.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const FUNCTION_ID = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e01';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';
const RESULT_KEY = 'b'.repeat(64);
const PERSON = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const CAN_SAVE = ['workflows.view', 'executions.view', 'traces.view', 'test_cases.edit'];

const DRAFT: Schemas['Draft'] = {
  ...savedDraft(31, [], [
    {
      code: 'component_without_version',
      message: 'Publique o componente Pontuação manual e escolha a versão.',
      path: 'root.nodes[0].ref.version',
      node_id: 'grp_pontuacao',
      start: null,
      end: null,
      suggestion: null,
    },
  ]),
  components: [
    { node_id: 'grp_pontuacao', workflow_id: FUNCTION_ID, workflow_name: 'Pontuação manual', version: null, latest_version: null, newer_available: false },
  ],
};

const TRACE: Schemas['UnitRunTrace'] = {
  status: 'ok',
  record_key: { nota_id: '1' },
  inputs: [],
  nodes: [],
  outputs: { pontos: '23.34' },
  input_hash: 'sha256:aa',
  output_hash: 'sha256:bb',
  error: null,
  warnings: [],
};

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
  workflow_name: 'Campanha de referência',
  draft_revision: 31,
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
  triggered_by: PERSON,
  schedule: null,
  created_at: '2026-03-02T12:00:00Z',
  started_at: '2026-03-02T12:00:01Z',
  data_read_at: '2026-03-02T12:00:02Z',
  finished_at: '2026-03-02T12:00:09Z',
  total_records: 1,
  progress: { chunks_done: 1, records_done: 1 },
  totals: { read: 1, ok: 1, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [],
  output: { available: true, expires_at: '2026-03-09T12:00:09Z', rows: 1 },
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

beforeEach(() => {
  window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function simulate(permissions: string[]) {
  const api = simulateApi(permissions);
  respondEditor(api);
  api.respond(DRAFT_ROUTE, json(DRAFT));
  api.respond('GET /v1/executions', json({ items: [EXECUTION], next_cursor: null }));
  api.respond(`GET /v1/executions/${EXECUTION_ID}`, json(EXECUTION));
  api.respond(
    `GET /v1/executions/${EXECUTION_ID}/definition`,
    json({ draft_revision: 31, workflow_version: null, variable_types: null, components: {}, definition: DEFINITION } satisfies Schemas['ExecutionDefinition']),
  );
  api.respond(
    `GET /v1/executions/${EXECUTION_ID}/records`,
    json({ items: [{ result_key: RESULT_KEY, record_key: TRACE.record_key, status: 'ok', error_node_id: null, error_code: null }], next_cursor: null }),
  );
  api.respond(
    `GET /v1/executions/${EXECUTION_ID}/records/${RESULT_KEY}`,
    json({
      execution_id: EXECUTION_ID,
      trace_level: 'full',
      record_key: TRACE.record_key,
      status: 'ok',
      input_hash: TRACE.input_hash,
      output_hash: TRACE.output_hash,
      outputs: TRACE.outputs,
      trace: TRACE,
    }),
  );
  api.respond(`POST /v1/workflows/${WORKFLOW_ID}/test-cases/proposals`, json({ name: 'Registro nota_id 1', line: 'nota_id = 1 => pontos = 23.34', warnings: [] }));
  return api;
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 1' }, { timeout: 4000 }));
  const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
  await user.click(await within(drawer).findByRole('button', { name: 'Salvar como teste' }, { timeout: 4000 }));
  const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
  await within(dialog).findByText('Publique Pontuação manual e escolha a versão para usar os testes.', undefined, { timeout: 4000 });
  return dialog;
}

describe('Gaveta do trace: Abrir componente no aviso do Salvar como teste', () => {
  it('no módulo, leva ao editor da função', async () => {
    simulate(CAN_SAVE);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole('button', { name: 'Abrir componente' }));

    expect(window.location.pathname).toBe(`/workflows/${FUNCTION_ID}/editor`);
  });

  it('sem workflows.view não há o botão', async () => {
    simulate(CAN_SAVE.filter((code) => code !== 'workflows.view'));
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const dialog = await openDialog(user);

    expect(within(dialog).queryByRole('button', { name: 'Abrir componente' })).not.toBeInTheDocument();
  });

  it('no <Executions> avulso, sem rota de workflows, não há o botão', async () => {
    simulate(CAN_SAVE);
    const user = userEvent.setup({ delay: null });
    render(<Executions apiUrl={API} />);
    await user.click(await screen.findByRole('button', { name: /Campanha de referência/ }, { timeout: 4000 }));

    const dialog = await openDialog(user);

    expect(within(dialog).queryByRole('button', { name: 'Abrir componente' })).not.toBeInTheDocument();
  });
});
