// The panel of an execution with what epic 8 brings (E8-24): the Multiple block in "Fontes", the Multiple node in the trace
// drawer (count and hash; the items only in the full level) and the `no_items` error in the error groups.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, json, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const GET = `GET /v1/executions/${ID}`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const RESULT_KEY = 'a'.repeat(64);
const RECORD = `GET /v1/executions/${ID}/records/${RESULT_KEY}`;
const DEFINITION = `GET /v1/executions/${ID}/definition`;
const STANDARD_NOTE = 'Os itens só ficam guardados no nível de trace completo.';
const OPEN_TRACE = 'Abrir o trace de nf_id 10 · item_seq 1';

const TRACE_PERMISSIONS = [...OPERATOR_PERMISSIONS, 'traces.view'];

type Execution = Schemas['Execution'];
type TraceItems = Schemas['TraceSourceNode']['items'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(TRACE_PERMISSIONS);
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function finished(partial: Partial<Execution> = {}): Execution {
  return completed({ id: ID, ...partial });
}

function renderPanel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  return renderScreen(<ExecutionPanel executionId={ID} {...props} />);
}

function dotOf(word: HTMLElement): string | undefined {
  const status = word.closest('.fc-status')!;
  return Array.from(status.classList).find((cssClass) => cssClass.startsWith('fc-status-') && cssClass !== 'fc-status-pulsing');
}

/** The Multiple block of the contract example (`Pontuações anteriores`), with what each test changes. */
function multiple(partial: Partial<Schemas['SourceCount']> = {}): Schemas['SourceCount'] {
  return {
    node_id: 'pontuacoes',
    node_name: 'Pontuações anteriores',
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
    ...partial,
  };
}

/**
 * The first wait of a test is for the whole screen (the session, then the execution): with the machine busy it took more than the 1 s
 * of the default. The wait is still for the same sign on the screen, only with room to arrive (the general timeouts do not change).
 */
const LOADED = { timeout: 4000 };

describe('Painel da execução (épico 8): Fontes com o bloco Múltiplo', () => {
  it('o exemplo do contrato: com itens, sem itens, acima do limite, média e máximo', async () => {
    api.respond(GET, json(finished({ source_counts: [multiple()] })));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Fontes' }, LOADED);
    const list = within(section).getByRole('list', { name: 'Contagens de Pontuações anteriores' });
    expect(within(section).getByText('Múltiplo')).toBeInTheDocument();
    expect(dotOf(within(list).getByText('29 com itens'))).toBe('fc-status-green');
    expect(dotOf(within(list).getByText('19 sem itens'))).toBe('fc-status-amber');
    expect(dotOf(within(list).getByText('0 acima do limite'))).toBe('fc-status-gray');
    expect(within(list).getByText('média de 0,98 item por registro')).toBeInTheDocument();
    expect(within(list).getByText('máximo de 2')).toBeInTheDocument();
  });

  it('sem itens em zero fica cinza e acima do limite maior que zero fica na cor de aviso (D111)', async () => {
    api.respond(GET, json(finished({ source_counts: [multiple({ found: 1200, no_items: 0, item_limit_exceeded: 3 })] })));
    renderPanel();

    const list = await screen.findByRole('list', { name: 'Contagens de Pontuações anteriores' });
    expect(dotOf(within(list).getByText('1.200 com itens'))).toBe('fc-status-green');
    expect(dotOf(within(list).getByText('0 sem itens'))).toBe('fc-status-gray');
    expect(dotOf(within(list).getByText('3 acima do limite'))).toBe('fc-status-amber');
  });

  it('sem nenhum registro no bloco, a média e o máximo são um traço e os pontos ficam cinza', async () => {
    api.respond(GET, json(finished({ source_counts: [multiple({ found: 0, no_items: 0, items: 0, max_items: null, avg_items: null })] })));
    renderPanel();

    const list = await screen.findByRole('list', { name: 'Contagens de Pontuações anteriores' });
    expect(dotOf(within(list).getByText('0 com itens'))).toBe('fc-status-gray');
    expect(within(list).getByText('média de — item por registro')).toBeInTheDocument();
    expect(within(list).getByText('máximo de —')).toBeInTheDocument();
  });
});

describe('Painel da execução (épico 8): erros agrupados', () => {
  it('o no_items cai no grupo do bloco Múltiplo e filtra os registros pelo código', async () => {
    api.respond(
      GET,
      json(finished({ status: 'completed_with_errors', error_groups: [{ node_id: 'pontuacoes', node_name: 'Pontuações anteriores', code: 'no_items', count: 19, paths: [] }] })),
    );
    const failed = { result_key: 'b'.repeat(64), record_key: { nf_id: '11', item_seq: '1' }, status: 'error' as const, error_node_id: 'pontuacoes', error_code: 'no_items' as const };
    api.respond(RECORDS, (request) => json({ items: new URL(request.url).searchParams.has('code') ? [failed] : [], next_cursor: null }));
    const { user } = renderPanel();

    const group = await screen.findByRole('button', { name: 'Pontuações anteriores, no_items: 19 registros. Filtrar os registros' });
    expect(group).toHaveTextContent('Pontuações anteriores');
    expect(group).toHaveTextContent('no_items');
    await user.click(group);
    await waitFor(() => expect(new URL(api.callsTo(RECORDS).at(-1)!.url).searchParams.get('code')).toBe('no_items'));
    expect(await screen.findByText('nf_id 11 · item_seq 1')).toBeInTheDocument();
  });
});

describe('Painel da execução (épico 8): gaveta do trace com o bloco Múltiplo', () => {
  const FROZEN = {
    draft_revision: 5,
    components: {},
    definition: {
      schema_version: 5,
      kind: 'batch',
      settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
      parameters: [],
      root: {
        batch_source: null,
        inputs: [],
        nodes: [
          {
            id: 'grupo',
            type: 'group',
            name: 'Pontuação',
            description: null,
            position: { x: 0, y: 0 },
            collapsed: false,
            outputs: [],
            nodes: [
              {
                id: 'pontuacoes',
                type: 'source',
                name: 'Pontuações anteriores',
                description: null,
                position: { x: 0, y: 0 },
                mode: 'multiple',
              },
            ],
          },
        ],
        output: { fields: [] },
      },
    },
  };

  function trace(items: TraceItems): Schemas['UnitRunTrace'] {
    const source = {
      type: 'source',
      node_id: 'pontuacoes',
      status: 'ok',
      values: {},
      rows_found: 2,
      mode: 'multiple',
      items_count: 2,
      items_hash: 'sha256:9f8e7d6c5b4a',
      items_truncated: items === null ? null : false,
      items,
      warnings: [],
      error: null,
    };
    return {
      status: 'ok',
      record_key: { nf_id: '10', item_seq: '1' },
      inputs: [],
      nodes: [{ type: 'group', node_id: 'grupo', status: 'ok', inputs: {}, inputs_truncated: {}, outputs: {}, nodes: [source] }],
      outputs: { pontos: '1500.00' },
      input_hash: 'sha256:77b0db21bf50aa',
      output_hash: 'sha256:1c2d3e4f5a6b7c',
      error: null,
      warnings: [],
    } as Schemas['UnitRunTrace'];
  }

  function stored(level: Schemas['TraceLevel'], items: TraceItems): Schemas['ExecutionRecord'] {
    return {
      blocked_by: null,
      execution_id: ID,
      trace_level: level,
      record_key: { nf_id: '10', item_seq: '1' },
      status: 'ok',
      input_hash: 'sha256:77b0db21bf50aa',
      output_hash: 'sha256:1c2d3e4f5a6b7c',
      outputs: { pontos: '1500.00' },
      trace: trace(items),
    };
  }

  function answer(record: Schemas['ExecutionRecord']) {
    api.respond(GET, json(finished()));
    api.respond(
      RECORDS,
      json({ items: [{ result_key: RESULT_KEY, record_key: { nf_id: '10', item_seq: '1' }, status: 'ok', error_node_id: null, error_code: null }], next_cursor: null }),
    );
    api.respond(RECORD, json(record));
    api.respond(DEFINITION, json(FROZEN));
  }

  it('no nível Padrão: a contagem e o hash dos itens, com a nota de que os itens só ficam no completo', async () => {
    answer(stored('standard', null));
    const renderRecordTrace = vi.fn(() => <p>trace do editor</p>);
    const { user } = renderPanel({ renderRecordTrace });
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const section = await within(drawer).findByRole('region', { name: 'Itens dos blocos Múltiplo' });
    const block = within(section).getByLabelText('Itens de Pontuações anteriores');
    expect(block).toHaveTextContent('Itens2 itens');
    expect(block).toHaveTextContent('Hash dos itenssha256:9f8e7d6c5b4a');
    expect(within(section).getByText(STANDARD_NOTE)).toBeInTheDocument();
  });

  it('no nível Completo: a contagem e o hash, sem a nota; os itens vão ao componente do trace', async () => {
    const items = [{ pontos: '200.00' }, { pontos: '100.00' }];
    answer(stored('full', items));
    const renderRecordTrace = vi.fn(() => <p>trace do editor</p>);
    const { user } = renderPanel({ renderRecordTrace });
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    const section = await within(drawer).findByRole('region', { name: 'Itens dos blocos Múltiplo' });
    expect(within(section).getByLabelText('Itens de Pontuações anteriores')).toHaveTextContent('Hash dos itenssha256:9f8e7d6c5b4a');
    expect(within(drawer).queryByText(STANDARD_NOTE)).not.toBeInTheDocument();
    expect(renderRecordTrace).toHaveBeenCalledWith(expect.objectContaining({ trace: expect.objectContaining({ nodes: expect.any(Array) }) }));
  });

  it('sem o componente do trace, o bloco Múltiplo aparece com o id do bloco e a nota do nível', async () => {
    answer(stored('standard', null));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: OPEN_TRACE }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    expect(await within(drawer).findByLabelText('Itens de pontuacoes')).toHaveTextContent('2 itens');
    expect(within(drawer).getByText(STANDARD_NOTE)).toBeInTheDocument();
  });
});
