// D202: with the storage (S3) down, the routes that read the trace answer `503 storage_unavailable`. The list of records and the
// drawer of one trace show the text of the API and **Tentar de novo** asks for the same thing again.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { WORKFLOW_ID, execution, json, problem, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionRecords, NO_RECORDS_FILTER } from './ExecutionRecords';

const RUN = execution({ status: 'completed', workflow_id: WORKFLOW_ID });
const RESULT_KEY = 'a'.repeat(64);
const RECORDS = `GET /v1/executions/${RUN.id}/records`;
const RECORD = `GET /v1/executions/${RUN.id}/records/${RESULT_KEY}`;
const DOWN = 'O armazenamento está fora do ar. Tente de novo em instantes.';

const STORED: Schemas['ExecutionRecord'] = {
  blocked_by: null,
  execution_id: RUN.id,
  trace_level: 'standard',
  record_key: { nota_id: '10', item_seq: '2' },
  status: 'ok',
  input_hash: 'sha256:77b0db21bf50aa',
  output_hash: 'sha256:1c2d3e4f5a6b7c',
  outputs: { pontos: '45.68' },
  trace: {
    status: 'ok',
    record_key: { nota_id: '10', item_seq: '2' },
    inputs: [],
    nodes: [],
    outputs: { pontos: '45.68' },
    input_hash: 'sha256:77b0db21bf50aa',
    output_hash: 'sha256:1c2d3e4f5a6b7c',
    error: null,
    warnings: [],
  },
};

const LIST = json({
  items: [{ result_key: RESULT_KEY, record_key: STORED.record_key, status: 'ok', error_node_id: null, error_code: null }],
  next_cursor: null,
});

const down = () => problem(503, 'storage_unavailable', { detail: DOWN });

function setUp() {
  const api = simulateApi(['workflows.view', 'executions.view', 'traces.view']);
  const screen = renderScreen(<ExecutionRecords execution={RUN} filter={NO_RECORDS_FILTER} onFilterChange={() => undefined} />);
  return { ...screen, api };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Registros com o armazenamento fora do ar (503 storage_unavailable)', () => {
  it('a lista mostra o texto da API e Tentar de novo lê a mesma lista de novo', async () => {
    const { api, user } = setUp();
    api.respond(RECORDS, down(), LIST);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar os registros');
    expect(alert).toHaveTextContent(DOWN);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' })).toBeInTheDocument();
    const calls = api.callsTo(RECORDS);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });

  it('a gaveta do trace mostra o texto da API, a lista fica, e Tentar de novo lê o mesmo trace de novo', async () => {
    const { api, user } = setUp();
    api.respond(RECORDS, LIST);
    api.respond(RECORD, down(), json(STORED));

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' }));
    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const alert = await within(drawer).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar o trace');
    expect(alert).toHaveTextContent(DOWN);
    await user.click(within(drawer).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(within(drawer).queryByRole('alert')).not.toBeInTheDocument());
    expect(within(drawer).getByText('45.68')).toBeInTheDocument();
    const calls = api.callsTo(RECORD);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });
});
