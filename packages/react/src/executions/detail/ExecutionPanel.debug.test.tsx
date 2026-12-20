// **Depurar** in the panel (E11-22): "Depurar o primeiro" on an error group (the first record of the group with a trace), on
// each record of the list and in the trace drawer; nothing without `traces.view` or without the module's `onDebugRecord`.
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, json, problem, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const GET = `GET /v1/executions/${ID}`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const TRACES = [...OPERATOR_PERMISSIONS, 'traces.view'];
/** A custom role without `traces.view` (the initial Operator has it since the D173 of the back). */
const WITHOUT_TRACES = ['workflows.view', 'executions.view', 'executions.trigger'];

const GROUP = { node_id: 'calc_pontos', node_name: 'Pontos', code: 'numeric_overflow' as const, count: 2, paths: [] };
const KEY_GROUP = { node_id: null, node_name: null, code: 'null_record_key' as const, count: 1, paths: [] };

const RUN = completed({
  id: ID,
  status: 'completed_with_errors',
  workflow_version: 2,
  totals: { read: 600, ok: 597, ok_with_warnings: 0, error: 3, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [GROUP, KEY_GROUP],
});

function summary(resultKey: string | null, nota: string): Schemas['ExecutionRecordSummary'] {
  return { result_key: resultKey, record_key: { nota_id: nota }, status: 'error', error_node_id: 'calc_pontos', error_code: 'numeric_overflow', error_path: null, blocked_by: null };
}

const FIRST = 'a'.repeat(64);
const SECOND = 'b'.repeat(64);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setUp(permissions: readonly string[] = TRACES, withDebug = true) {
  const api = simulateApi(permissions);
  api.respond(GET, json(RUN));
  api.respond(RECORDS, json({ items: [summary(FIRST, '10'), summary(SECOND, '11')], next_cursor: null }));
  const onDebugRecord = vi.fn();
  const screen = renderScreen(<ExecutionPanel executionId={ID} onDebugRecord={withDebug ? onDebugRecord : undefined} />);
  return { ...screen, api, onDebugRecord };
}

describe('Painel: Depurar o primeiro no grupo de erro', () => {
  it('abre a depuração do primeiro registro do grupo, pedido com o status, o nó e o código', async () => {
    const { user, api, onDebugRecord } = setUp();

    await user.click(await screen.findByRole('button', { name: 'Depurar o primeiro registro de Pontos, numeric_overflow' }));

    expect(onDebugRecord).toHaveBeenCalledWith(FIRST);
    const query = new URL(api.callsTo(RECORDS).at(-1)!.url).searchParams;
    expect(query.getAll('status')).toEqual(['error']);
    expect(query.get('node_id')).toBe('calc_pontos');
    expect(query.get('code')).toBe('numeric_overflow');
  });

  it('não aparece num erro de chave, que não tem trace', async () => {
    setUp();

    await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    expect(screen.getAllByRole('button', { name: /Depurar o primeiro/ })).toHaveLength(1);
  });

  it('diz quando nenhum registro do grupo tem trace', async () => {
    const { user, api, onDebugRecord } = setUp();
    await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    api.respond(RECORDS, json({ items: [summary(null, '10')], next_cursor: null }));

    await user.click(screen.getByRole('button', { name: /Depurar o primeiro registro de Pontos/ }));

    expect(await screen.findByText('Nenhum registro deste grupo tem trace para depurar.')).toBeInTheDocument();
    expect(onDebugRecord).not.toHaveBeenCalled();
  });

  it('diz quando a lista do grupo não pôde ser lida', async () => {
    const { user, api } = setUp();
    await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    api.respond(RECORDS, problem(500, 'internal_error'));

    await user.click(screen.getByRole('button', { name: /Depurar o primeiro registro de Pontos/ }));

    expect(await screen.findByText('Não foi possível abrir o primeiro registro deste grupo. Tente de novo em instantes.')).toBeInTheDocument();
  });

  it('ignora os cliques enquanto procura o primeiro registro', async () => {
    const { user, api, onDebugRecord } = setUp();
    const button = await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    let release: () => void = () => {};
    const before = api.callsTo(RECORDS).length;
    api.respond(RECORDS, () => new Promise<Response>((resolve) => (release = () => resolve(json({ items: [summary(FIRST, '10')], next_cursor: null })))));

    await user.click(button);
    await user.click(button);
    expect(api.callsTo(RECORDS).length - before).toBe(1);

    release();
    await waitFor(() => expect(onDebugRecord).toHaveBeenCalledTimes(1));
  });

  it('enquanto procura, os botões dos grupos mostram o estado ocupado e o clique em outro grupo não passa em silêncio', async () => {
    const other = { node_id: 'calc_bonus', node_name: 'Bônus', code: 'numeric_overflow' as const, count: 1, paths: [] };
    const api = simulateApi(TRACES);
    api.respond(GET, json({ ...RUN, error_groups: [GROUP, other] }));
    api.respond(RECORDS, json({ items: [summary(FIRST, '10')], next_cursor: null }));
    const onDebugRecord = vi.fn();
    const { user } = renderScreen(<ExecutionPanel executionId={ID} onDebugRecord={onDebugRecord} />);
    const first = await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    const second = screen.getByRole('button', { name: /Depurar o primeiro registro de Bônus/ });
    let release: () => void = () => {};
    api.respond(RECORDS, () => new Promise<Response>((resolve) => (release = () => resolve(json({ items: [summary(FIRST, '10')], next_cursor: null })))));
    const before = api.callsTo(RECORDS).length;

    await user.click(first);
    // The other group's button says it is busy: the click that does nothing is announced as such, not swallowed.
    expect(second).toHaveAttribute('aria-busy', 'true');
    await user.click(second);
    expect(api.callsTo(RECORDS).length - before).toBe(1);

    release();
    await waitFor(() => expect(onDebugRecord).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(second).not.toHaveAttribute('aria-busy'));
  });

  it('sem permissão para ler os registros, a mensagem diz isso e não manda tentar de novo', async () => {
    const { user, api } = setUp();
    await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    api.respond(RECORDS, problem(403, 'no_permission'));

    await user.click(screen.getByRole('button', { name: /Depurar o primeiro registro de Pontos/ }));

    const note = await screen.findByText(/Você não tem permissão para ver os registros desta execução/);
    expect(note).toHaveTextContent('Peça acesso a um Admin.');
    expect(note).not.toHaveTextContent(/tente de novo/i);
  });

  it('a busca é abandonada quando o painel sai da tela', async () => {
    const { user, api, onDebugRecord } = setUp();
    const button = await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });
    let release: () => void = () => {};
    api.respond(RECORDS, (request) => {
      const aborted = new Promise<Response>((_, reject) => request.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
      const answered = new Promise<Response>((resolve) => (release = () => resolve(json({ items: [summary(FIRST, '10')], next_cursor: null }))));
      return Promise.race([aborted, answered]);
    });

    await user.click(button);
    cleanup();
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onDebugRecord).not.toHaveBeenCalled();
  });

  it('pelo teclado: Tab chega ao botão e Enter abre', async () => {
    const { user, onDebugRecord } = setUp();
    const button = await screen.findByRole('button', { name: /Depurar o primeiro registro de Pontos/ });

    button.focus();
    await user.keyboard('{Enter}');

    expect(onDebugRecord).toHaveBeenCalledWith(FIRST);
  });
});

describe('Painel: Depurar na linha e na gaveta', () => {
  it('cada registro calculado tem Depurar', async () => {
    const { user, onDebugRecord } = setUp();

    await user.click(await screen.findByRole('button', { name: 'Depurar nota_id 11' }));

    expect(onDebugRecord).toHaveBeenCalledWith(SECOND);
  });

  it('a gaveta do trace tem Depurar', async () => {
    const { user, api, onDebugRecord } = setUp();
    api.respond(
      `GET /v1/executions/${ID}/records/${FIRST}`,
      json({ execution_id: ID, trace_level: 'minimal', record_key: { nota_id: '10' }, status: 'error', input_hash: 'sha256:aa', output_hash: null, outputs: null, trace: null }),
    );

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10' }));
    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' });
    await user.click(await within(drawer).findByRole('button', { name: 'Depurar' }));

    expect(onDebugRecord).toHaveBeenCalledWith(FIRST);
  });

  it('sem traces.view, nenhum Depurar aparece', async () => {
    setUp(WITHOUT_TRACES);

    await screen.findByText('Erros agrupados');
    expect(screen.getByText('Pontos')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Depurar/ })).not.toBeInTheDocument();
  });

  it('sem o onDebugRecord do módulo, a tela fica como era', async () => {
    setUp(TRACES, false);

    await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10' });
    expect(screen.queryByRole('button', { name: /Depurar/ })).not.toBeInTheDocument();
  });
});
