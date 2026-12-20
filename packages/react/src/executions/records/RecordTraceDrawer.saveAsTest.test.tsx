import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { WORKFLOW_ID, execution, json, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionRecords, NO_RECORDS_FILTER } from './ExecutionRecords';
import type { RenderRecordAction } from './RecordTraceDrawer';

// The action of the open record (**Salvar como teste**, E10-29) comes by render prop from the module: executions only renders it
// (ADR 0078). The wiring with `<SaveAsTest>` and its permissions is tested in `module/saveAsTest.test.tsx`.

const RUN = execution({ status: 'completed', workflow_id: WORKFLOW_ID });
const RESULT_KEY = 'a'.repeat(64);
const RECORDS = `GET /v1/executions/${RUN.id}/records`;
const RECORD = `GET /v1/executions/${RUN.id}/records/${RESULT_KEY}`;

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

function setUp(renderRecordAction?: RenderRecordAction) {
  const api = simulateApi(['workflows.view', 'executions.view', 'traces.view']);
  api.respond(
    RECORDS,
    json({ items: [{ result_key: RESULT_KEY, record_key: STORED.record_key, status: 'ok', error_node_id: null, error_code: null }], next_cursor: null }),
  );
  api.respond(RECORD, json(STORED));
  return renderScreen(
    <ExecutionRecords execution={RUN} filter={NO_RECORDS_FILTER} onFilterChange={() => undefined} renderRecordAction={renderRecordAction} />,
  );
}

async function openDrawer(user: ReturnType<typeof setUp>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' }));
  return screen.findByRole('dialog', { name: 'Trace do registro' });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Gaveta do trace: a ação do registro por render prop', () => {
  it('desenha a ação da render prop, com o workflow, a execução, a chave do resultado e o registro', async () => {
    const renderRecordAction = vi.fn<RenderRecordAction>(({ resultKey }) => <button type="button">{`Ação de ${resultKey.slice(0, 4)}`}</button>);
    const { user } = setUp(renderRecordAction);

    const drawer = await openDrawer(user);

    expect(await within(drawer).findByRole('button', { name: 'Ação de aaaa' })).toBeInTheDocument();
    expect(renderRecordAction).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowId: WORKFLOW_ID,
        executionId: RUN.id,
        resultKey: RESULT_KEY,
        record: expect.objectContaining({ record_key: STORED.record_key }),
      }),
    );
  });

  it('sem a render prop a gaveta fica como era, sem nenhuma ação', async () => {
    const { user } = setUp();

    const drawer = await openDrawer(user);

    expect(await within(drawer).findByText('ok')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: /Ação|Salvar como teste/ })).not.toBeInTheDocument();
  });
});
