import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// The epic 8 inside <FluxoCalculo>, by role (F149): a batch of the "Campanha de referência — histórico" with the Multiple Fonte
// block. The Auditor sees the counts of the block in the panel and, in the drawer, the trace of a record with the items the
// execution kept, all for reading: no "Executar lote", no "Cancelar execução", no write call. The editor itself has its own tests;
// the screens of the epic (properties, canvas, preview, "Calcular") are tested in `editor/` and proved by `e2e/support/history-campaign.spec.ts`.

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const WORKFLOW_ID = '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f80';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';
const RESULT_KEY = 'b'.repeat(64);
const SCORES = 'Pontuações anteriores';

const AUDITOR = ['workflows.view', 'connections.view', 'executions.view', 'traces.view', 'audit.view'];

const DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 5,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'full', pre_validation_alert_percent: '1' },
  parameters: [],
  root: {
    batch_source: null,
    inputs: [],
    nodes: [
      {
        id: 'pontuacoes',
        type: 'source',
        name: SCORES,
        description: null,
        position: { x: 0, y: 0 },
        mode: 'multiple',
        dataset_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e08',
        list_name: 'pontuacoes',
        links: [{ variable: 'cliente_id', column_variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c81' }],
        filters: [],
        order_by: [{ variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c82', direction: 'asc' }],
        no_items: 'empty_list',
        row_limit: 10_000,
        current_record: 'exclude',
        outputs: [
          { variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c84', name: 'valor_compra' },
          { variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c85', name: 'taxa' },
          { variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c86', name: 'data_compra' },
        ],
      },
    ],
    output: { fields: [] },
  },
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
  source_counts: [
    {
      node_id: 'pontuacoes',
      node_name: SCORES,
      mode: 'multiple',
      found: 29,
      no_match: null,
      multiple_rows: null,
      kept: null,
      filtered: null,
      no_items: 19,
      item_limit_exceeded: 0,
      items: 47,
      max_items: 2,
      avg_items: '0.98',
    },
  ],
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
  nodes: [
    {
      type: 'source',
      node_id: 'pontuacoes',
      status: 'ok',
      mode: 'multiple',
      values: {},
      rows_found: 2,
      items_count: 2,
      items_hash: 'sha256:dc59cd34ab4cbe494c82f383bae5cd596b11dd11f384ba7a7355582fc355172f',
      items_truncated: false,
      items: [
        { valor_compra: '200.00', taxa: '0.0500', data_compra: '2026-01-10' },
        { valor_compra: '100.00', taxa: '0.1000', data_compra: null },
      ],
      warnings: [],
      error: null,
    },
  ],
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

const DATASET_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e08';

function variable(id: string, name: string, type: Schemas['DataType'], scale: number | null = null): Schemas['Variable'] {
  return { id, dataset_id: DATASET_ID, column: name, name, type, scale };
}

const CATALOG: Schemas['Variable'][] = [
  variable('5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c84', 'valor_compra', 'decimal', 2),
  variable('5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c85', 'taxa', 'decimal', 4),
  variable('5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c86', 'data_compra', 'date'),
];

function simulateAuditor(catalog: Schemas['Variable'][] = CATALOG) {
  return simulateApi({
    [`GET /v1/datasets/${DATASET_ID}/variables`]: json({ items: catalog } satisfies Schemas['VariableList']),
    'GET /v1/session': json(sessionWith(AUDITOR)),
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
    }),
  });
}

describe('Épico 8 no casca, por papel', () => {
  it('o Auditor vê as contagens do Múltiplo no painel e os itens do registro no trace, só para leitura', async () => {
    const api = simulateAuditor();
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Campanha de referência — histórico' }, { timeout: 4000 })).toBeInTheDocument();
    // Reading only: nobody triggers or cancels from here.
    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar execução' })).not.toBeInTheDocument();

    const counts = await screen.findByRole('list', { name: `Contagens de ${SCORES}` }, { timeout: 4000 });
    expect(counts).toHaveTextContent('29 com itens');
    expect(counts).toHaveTextContent('19 sem itens');
    expect(counts).toHaveTextContent('média de 0,98 item por registro');
    expect(counts).toHaveTextContent('máximo de 2');

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 1 · item_seq 1' }, { timeout: 4000 }));
    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const items = await within(drawer).findByRole('region', { name: `Itens de ${SCORES}` }, { timeout: 4000 });
    // The types come from the catalog, as in the editor's "Calcular": decimal and date in the Brazilian pattern, null as "vazio".
    await within(items).findByText('200,00');
    expect(items).toHaveTextContent('100,00');
    expect(items).toHaveTextContent('10/01/2026');
    expect(items).toHaveTextContent('vazio');
    expect(drawer).toHaveTextContent('2 itens');

    const writes = api.calls().filter((call) => !call.startsWith('GET '));
    expect(writes, 'o Auditor não grava nada').toEqual([]);
  });

  it('uma variável que saiu do catálogo deixa o item como a API escreveu, sem erro', async () => {
    simulateAuditor(CATALOG.filter((item) => item.name !== 'valor_compra'));
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 1 · item_seq 1' }, { timeout: 4000 }));
    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const items = await within(drawer).findByRole('region', { name: `Itens de ${SCORES}` }, { timeout: 4000 });
    await within(items).findByText('10/01/2026');
    expect(items).toHaveTextContent('200.00');
    expect(items).toHaveTextContent('0,05');
  });
});
