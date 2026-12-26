import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { WORKFLOW_ID, execution, json, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionRecords, NO_RECORDS_FILTER } from './ExecutionRecords';
import type { RenderRecordTrace } from './RecordTraceDrawer';

// E11-23: the drawer hands the trace component the types frozen with the execution (`variable_types`), as symbols; without
// them (an old execution) it hands none, and the values are shown as before.

const RUN = execution({ status: 'completed', workflow_id: WORKFLOW_ID });
const RESULT_KEY = 'a'.repeat(64);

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

const DEFINITION: Schemas['ExecutionDefinition']['definition'] = {
  schema_version: 3,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
  parameters: [],
  root: {
    batch_source: null,
    inputs: [],
    nodes: [
      {
        id: 'src_itens',
        type: 'source',
        mode: 'multiple',
        name: 'Itens',
        description: null,
        position: { x: 0, y: 0 },
        dataset_id: '5b2e8d1c-1111-4222-8333-444455556666',
        list_name: 'itens',
        links: [],
        filters: [],
        order_by: [],
        no_items: 'empty_list',
        row_limit: 10000,
        current_record: 'exclude',
        outputs: [],
      },
    ],
    output: { fields: [] },
  },
};

const TYPES: Schemas['VariableTypes'] = {
  valor_item: { type: 'decimal', scale: 2 },
  quantidade: { type: 'integer', scale: null },
  data_emissao: { type: 'date', scale: null },
  aprovado: { type: 'boolean', scale: null },
  'itens.preco': { type: 'decimal', scale: 2 },
  'outra.campo': { type: 'text', scale: null },
};

function setUp(variableTypes: Schemas['VariableTypes'] | null) {
  const api = simulateApi(['workflows.view', 'executions.view', 'traces.view']);
  api.respond(
    `GET /v1/executions/${RUN.id}/records`,
    json({ items: [{ result_key: RESULT_KEY, record_key: STORED.record_key, status: 'ok', error_node_id: null, error_code: null }], next_cursor: null }),
  );
  api.respond(`GET /v1/executions/${RUN.id}/records/${RESULT_KEY}`, json(STORED));
  api.respond(`GET /v1/executions/${RUN.id}/definition`, json({ draft_revision: 1, workflow_version: null, variable_types: variableTypes, definition: DEFINITION, components: {} }));
  const renderRecordTrace = vi.fn<RenderRecordTrace>(({ symbols }) => (
    <ul aria-label="Tipos recebidos">
      {symbols.map((symbol) => (
        <li key={`${symbol.list ?? ''}.${symbol.name}`}>{`${symbol.list ? `${symbol.list}.` : ''}${symbol.name}: ${symbol.type} ${symbol.scale ?? '-'} ${symbol.cardinality}`}</li>
      ))}
    </ul>
  ));
  const view = renderScreen(
    <ExecutionRecords execution={RUN} filter={NO_RECORDS_FILTER} onFilterChange={() => undefined} renderRecordTrace={renderRecordTrace} />,
  );
  return { ...view, renderRecordTrace };
}

async function openDrawer(user: ReturnType<typeof setUp>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' }));
  return screen.findByRole('dialog', { name: 'Trace do registro' });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Gaveta do trace: os tipos congelados da execução', () => {
  it('entrega ao trace o tipo e as casas de cada variável: decimal, inteiro, data e booleano', async () => {
    const { user } = setUp(TYPES);

    const drawer = await openDrawer(user);

    const list = await within(drawer).findByRole('list', { name: 'Tipos recebidos' });
    expect(within(list).getByText('valor_item: decimal 2 linear')).toBeInTheDocument();
    expect(within(list).getByText('quantidade: integer - linear')).toBeInTheDocument();
    expect(within(list).getByText('data_emissao: date - linear')).toBeInTheDocument();
    expect(within(list).getByText('aprovado: boolean - linear')).toBeInTheDocument();
  });

  it('entrega o campo de um Múltiplo como campo da lista do bloco, e ignora o de uma lista que não existe', async () => {
    const { user, renderRecordTrace } = setUp(TYPES);

    const drawer = await openDrawer(user);

    const list = await within(drawer).findByRole('list', { name: 'Tipos recebidos' });
    expect(within(list).getByText('itens.preco: decimal 2 multiple')).toBeInTheDocument();
    expect(within(list).queryByText(/outra/)).not.toBeInTheDocument();
    const symbols = renderRecordTrace.mock.calls[0]![0].symbols;
    expect(symbols.find((symbol) => symbol.name === 'preco')).toMatchObject({ list: 'itens', node_id: 'src_itens', cardinality: 'multiple' });
  });

  it('numa execução antiga, sem tipos congelados, não entrega tipo nenhum', async () => {
    const { user } = setUp(null);

    const drawer = await openDrawer(user);

    expect(await within(drawer).findByRole('list', { name: 'Tipos recebidos' })).toBeEmptyDOMElement();
  });
});
