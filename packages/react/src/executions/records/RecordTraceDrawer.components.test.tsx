import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { WORKFLOW_ID, execution, json, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionRecords, NO_RECORDS_FILTER } from './ExecutionRecords';
import type { RenderRecordTrace } from './RecordTraceDrawer';

// E12-30: the drawer of a record whose workflow ran a component hands the trace component the versions the execution froze
// (`components`, by the path of the instance), so the blocks inside it are named and typed as in the Calcular.

const RUN = execution({ status: 'completed', workflow_id: WORKFLOW_ID });
const RESULT_KEY = 'a'.repeat(64);
const KEY = { nota_id: '10', item_seq: '2' };
const FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21';

const SETTINGS = { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' } as const;
const EMPTY_ROOT = { batch_source: null, inputs: [], nodes: [], output: { fields: [] } };

const STORED: Schemas['ExecutionRecord'] = {
  blocked_by: null,
  execution_id: RUN.id,
  trace_level: 'standard',
  record_key: KEY,
  status: 'error',
  input_hash: 'sha256:5f1a3c7e9b',
  output_hash: null,
  outputs: {},
  trace: {
    status: 'error',
    record_key: KEY,
    inputs: [{ variable: 'grp_pontuacao.fator', value: '0.05', origin: null }],
    nodes: [
      {
        type: 'component',
        node_id: 'grp_pontuacao',
        status: 'error',
        component: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1 },
        inputs: {},
        inputs_truncated: {},
        outputs: {},
        nodes: [{ type: 'calculation', node_id: 'calc_pontos', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'null_result', message: 'Resultado nulo.' } }],
      },
    ],
    outputs: {},
    input_hash: 'sha256:5f1a3c7e9b',
    output_hash: null,
    error: { node_id: 'grp_pontuacao', path: ['grp_pontuacao', 'calc_pontos'], code: 'null_result', message: 'Resultado nulo.', values: {} },
    warnings: [],
  },
};

const COMPONENTS: Schemas['ExecutionDefinition']['components'] = {
  grp_pontuacao: {
    workflow_id: FUNCTION_ID,
    workflow_name: 'Pontuação da campanha',
    version: 1,
    definition: { schema_version: 7, kind: 'function', settings: SETTINGS, parameters: [], root: EMPTY_ROOT },
    variable_types: { fator: { type: 'decimal', scale: 2 } },
  },
};

function setUp(components: Schemas['ExecutionDefinition']['components']) {
  const api = simulateApi(['workflows.view', 'executions.view', 'traces.view']);
  api.respond(
    `GET /v1/executions/${RUN.id}/records`,
    json({ items: [{ result_key: RESULT_KEY, record_key: KEY, status: 'error', error_node_id: 'grp_pontuacao', error_path: ['grp_pontuacao', 'calc_pontos'], error_code: 'null_result' }], next_cursor: null }),
  );
  api.respond(`GET /v1/executions/${RUN.id}/records/${RESULT_KEY}`, json(STORED));
  api.respond(
    `GET /v1/executions/${RUN.id}/definition`,
    json({ draft_revision: 1, workflow_version: 2, variable_types: {}, definition: { schema_version: 7, kind: 'batch', settings: SETTINGS, parameters: [], root: EMPTY_ROOT }, components }),
  );
  const renderRecordTrace = vi.fn<RenderRecordTrace>(({ components: frozen, trace }) => (
    <ul aria-label="Componentes recebidos">
      {Object.entries(frozen).map(([path, component]) => (
        <li key={path}>{`${path}: ${component.workflow_name} v${component.version} (${trace.nodes.length} nó)`}</li>
      ))}
    </ul>
  ));
  const view = renderScreen(<ExecutionRecords execution={RUN} filter={NO_RECORDS_FILTER} onFilterChange={() => undefined} renderRecordTrace={renderRecordTrace} />);
  return { ...view, renderRecordTrace };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Gaveta do trace: os componentes congelados da execução', () => {
  it('entrega ao trace os componentes pelo caminho da instância, com o registro guardado', async () => {
    const { user } = setUp(COMPONENTS);

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const list = await within(drawer).findByRole('list', { name: 'Componentes recebidos' });
    expect(within(list).getByText('grp_pontuacao: Pontuação da campanha v1 (1 nó)')).toBeInTheDocument();
  });

  it('sem componentes na execução, entrega o mapa vazio', async () => {
    const { user, renderRecordTrace } = setUp({});

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' }));

    await within(await screen.findByRole('dialog', { name: 'Trace do registro' })).findByRole('list', { name: 'Componentes recebidos' });
    expect(renderRecordTrace.mock.calls[0]![0].components).toEqual({});
  });
});
