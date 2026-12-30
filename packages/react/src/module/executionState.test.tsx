import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// The Estado block in the trace drawer of an execution, with the real wiring of the module (F161, D58): the drawer draws the
// state once, with the version, and the "Calcular" note ("O Calcular não altera o estado.") does not show in a stored trace.

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const RESULT_KEY = 'c'.repeat(64);
const STATE_ID = '9f0a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b05';
const AUDITOR = ['workflows.view', 'executions.view', 'traces.view'];

function definition(type: Schemas['DataType'], scale: number | null): Schemas['WorkflowDefinition'] {
  return {
    schema_version: 6,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'full', pre_validation_alert_percent: '1' },
    parameters: [],
    root: {
      batch_source: null,
      inputs: [],
      nodes: [
        {
          id: 'teto',
          type: 'state',
          name: 'Teto',
          description: null,
          position: { x: 0, y: 0 },
          state_id: STATE_ID,
          key: [],
          update: 'estado',
          outputs: [{ name: 'teto_depois', type, scale, expression: 'estado_depois' }],
          rounding_mode: null,
        },
      ],
      output: { fields: [] },
    },
  };
}

const EXECUTION: Schemas['Execution'] = {
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
  id: EXECUTION_ID,
  workflow_id: '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f81',
  workflow_name: 'Campanha de referência — teto por cliente',
  draft_revision: 1,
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

function trace(before: string, after: string): Schemas['UnitRunTrace'] {
  return {
    status: 'ok',
    record_key: { cliente_id: '10', item_seq: '2' },
    inputs: [],
    nodes: [
      {
        type: 'state',
        node_id: 'teto',
        status: 'ok',
        state: { state_id: STATE_ID, state_name: 'Teto por cliente', key: { cliente_id: '10', item_seq: '2' }, before, after, version: 27, initial: false, applied: true },
        values: { teto_depois: after },
        warnings: [],
        error: null,
      },
    ],
    outputs: {},
    input_hash: 'sha256:77b0db21bf50aa',
    output_hash: 'sha256:1c2d3e4f5a6b7c',
    error: null,
    warnings: [],
  };
}

function simulate(type: Schemas['DataType'], scale: number | null, stored: Schemas['UnitRunTrace']) {
  simulateApi({
    'GET /v1/session': json(sessionWith(AUDITOR)),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(EXECUTION),
    [`GET /v1/executions/${EXECUTION_ID}/definition`]: json({ draft_revision: 1, workflow_version: null, variable_types: null, components: {}, definition: definition(type, scale) } satisfies Schemas['ExecutionDefinition']),
    [`GET /v1/executions/${EXECUTION_ID}/records`]: json({
      items: [{ result_key: RESULT_KEY, record_key: stored.record_key, status: 'ok', error_node_id: null, error_code: null }],
      next_cursor: null,
    }),
    [`GET /v1/executions/${EXECUTION_ID}/records/${RESULT_KEY}`]: json({
      execution_id: EXECUTION_ID,
      trace_level: 'full',
      record_key: stored.record_key,
      status: 'ok',
      input_hash: stored.input_hash,
      output_hash: stored.output_hash,
      outputs: stored.outputs,
      trace: stored,
    }),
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

async function openDrawer() {
  const user = userEvent.setup({ delay: null });
  render(<FluxoCalculo apiUrl={API} navigation="url" />);
  await user.click(await screen.findByRole('button', { name: 'Abrir o trace de cliente_id 10 · item_seq 2' }, { timeout: 4000 }));
  const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
  await within(drawer).findByRole('region', { name: 'Blocos' }, { timeout: 4000 });
  return drawer;
}

describe('Gaveta do trace: o bloco de Estado com o componente do editor', () => {
  it('mostra o Estado uma vez só, com a versão, e sem a nota do Calcular', async () => {
    simulate('decimal', 2, trace('29.95', '0.00'));
    const drawer = await openDrawer();

    expect(within(drawer).getAllByText('Teto por cliente')).toHaveLength(1);
    expect(within(drawer).getAllByText('29,95 → 0,00')).toHaveLength(1);
    expect(within(drawer).getByText('versão 27')).toBeInTheDocument();
    expect(within(drawer).queryByText(/Antes 29,95/)).not.toBeInTheDocument();
    expect(within(drawer).queryByText('O Calcular não altera o estado.')).not.toBeInTheDocument();
  });

  it('um estado de texto com cara de número fica como a API mandou: o tipo vem da definição', async () => {
    simulate('text', null, trace('1.5', '2.5'));
    const drawer = await openDrawer();

    expect(within(drawer).getByText('1.5 → 2.5')).toBeInTheDocument();
  });
});
