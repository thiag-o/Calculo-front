import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { json, problem } from '../api/executions.test-support';
import { KEYS, RUN, failedRecord, setUpDebug } from './debug.test-support';
import { MAX_SEARCH_PAGES } from './useGroupNavigation';

// Tentativa 2 da F195: the navigation stays while the next record loads (focus, arrows, announcement), the analysis that
// failed is not asked again for each record and can be tried again, the list of the group that failed or that never finds
// the record, and the canvas with the analysis still on the way.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RECORDS = `GET /v1/executions/${RUN.id}/records`;
const ANALYSIS = `POST /v1/workflows/${RUN.workflow_id}/draft/analysis`;

/** The answer of the analysis with every field of the contract, typed by it: a new field breaks the typecheck here. The
 *  editor's helper is not imported (this vertical cannot), so the shape stays local. */
function emptyAnalysis(): Schemas['Analysis'] {
  return { problems: [], symbols: [], dependencies: [], order: [], groups: [], components: [], workflow_dependencies: [] };
}

function held() {
  let release: (response: Response) => void = () => {};
  const answer = new Promise<Response>((resolve) => {
    release = resolve;
  });
  return { answer, release };
}

function status(): HTMLElement {
  return within(screen.getByRole('group', { name: 'Registros do mesmo erro' })).getByRole('status');
}

describe('Depurar: a navegação enquanto o próximo registro carrega', () => {
  it('o foco fica no botão, as setas seguem funcionando e a posição nova é anunciada', async () => {
    const next = held();
    const { user, onOpenRecord } = setUpDebug({ routed: true, others: { [KEYS[2]]: next.answer } });
    await screen.findByRole('button', { name: 'Bloco Pontos' });
    await screen.findByText('2 de 3');

    await user.click(screen.getByRole('button', { name: 'Próximo' }));

    // The record 3 is on the way: the navigation stays, with the focus where it was.
    expect(onOpenRecord).toHaveBeenLastCalledWith(KEYS[2]);
    expect(screen.getByText('Carregando o registro')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Próximo' })).toHaveFocus();
    expect(status()).toHaveTextContent('Registro 3 de 3 do erro numeric_overflow em calc_pontos');

    // The arrows still go: back to the record 2 (in the cache), before the 3 arrives.
    await user.keyboard('{ArrowLeft}');
    expect(onOpenRecord).toHaveBeenLastCalledWith(KEYS[1]);
    expect(await screen.findByText('2 de 3')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Registro 2 de 3');

    await act(async () => next.release(json(failedRecord(KEYS[2]))));
  });

  it('quando o registro chega, a tela mostra o dele, com a navegação no mesmo lugar', async () => {
    const next = held();
    const { user } = setUpDebug({ routed: true, others: { [KEYS[2]]: next.answer } });
    await screen.findByText('2 de 3');

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    await act(async () => next.release(json(failedRecord(KEYS[2]))));

    expect(await screen.findByRole('heading', { level: 1, name: 'Depurar o registro nota_id 33 · item_seq 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Próximo' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Próximo' })).toHaveAccessibleDescription('Este é o último registro do grupo.');
  });
});

describe('Depurar: a análise da definição', () => {
  it('enquanto a análise vem, o canvas e o painel já aparecem sem as ligações', async () => {
    const analysis = held();
    const { canvas } = setUpDebug({ analysis: analysis.answer as unknown as Response });

    await screen.findByRole('button', { name: 'Bloco Pontos' });
    expect(canvas.last().analysis).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Bloco selecionado' })).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível ler as ligações/)).not.toBeInTheDocument();

    await act(async () => analysis.release(json(emptyAnalysis())));
    await waitFor(() => expect(canvas.last().analysis).not.toBeNull());
  });

  it('a que falhou não é pedida de novo a cada registro; Tentar de novo a lê outra vez', async () => {
    const { user, api, canvas } = setUpDebug({ routed: true, analysis: problem(403, 'no_permission'), others: { [KEYS[2]]: json(failedRecord(KEYS[2])) } });
    await screen.findByText(/Não foi possível ler as ligações/);
    expect(api.callsTo(ANALYSIS)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    await screen.findByText('3 de 3');
    await screen.findByRole('button', { name: 'Bloco Pontos' });
    expect(api.callsTo(ANALYSIS)).toHaveLength(1);
    expect(screen.getByText(/Não foi possível ler as ligações/)).toBeInTheDocument();

    api.respond(ANALYSIS, json(emptyAnalysis()));
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(screen.queryByText(/Não foi possível ler as ligações/)).not.toBeInTheDocument());
    expect(canvas.last().analysis).not.toBeNull();
  });
});

describe('Depurar: o foco do Tentar de novo da análise', () => {
  it('quando a análise volta e o aviso sai, o foco vai para o canvas, e não para a página', async () => {
    const { user, api } = setUpDebug({ analysis: problem(403, 'no_permission') });
    await screen.findByText(/Não foi possível ler as ligações/);
    api.respond(ANALYSIS, json(emptyAnalysis()));

    const retry = screen.getByRole('button', { name: 'Tentar de novo' });
    await user.click(retry);

    await waitFor(() => expect(screen.queryByText(/Não foi possível ler as ligações/)).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'Canvas do registro' })).toHaveFocus();
  });

  it('se a análise falha de novo, o foco fica no botão', async () => {
    const { user } = setUpDebug({ analysis: problem(403, 'no_permission') });
    await screen.findByText(/Não foi possível ler as ligações/);

    const retry = screen.getByRole('button', { name: 'Tentar de novo' });
    await user.click(retry);

    await waitFor(() => expect(retry).not.toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toHaveFocus();
  });
});

describe('Depurar: a lista do grupo', () => {
  it('se falhar, Anterior e Próximo dizem por quê e Tentar de novo a lê outra vez', async () => {
    const { user, api } = setUpDebug();
    api.respond(RECORDS, problem(500, 'internal_error'), json({ items: KEYS.map((key) => ({ result_key: key, record_key: failedRecord(key).record_key, status: 'error', error_node_id: 'calc_pontos', error_code: 'numeric_overflow' })), next_cursor: null }));
    await screen.findByRole('button', { name: 'Bloco Pontos' });

    const nav = screen.getByRole('group', { name: 'Registros do mesmo erro' });
    await waitFor(() => expect(within(nav).getByRole('button', { name: 'Próximo' })).toHaveAccessibleDescription('Não foi possível carregar os registros do grupo.'));
    expect(within(nav).getByRole('button', { name: 'Anterior' })).toHaveAccessibleDescription('Não foi possível carregar os registros do grupo.');

    await user.click(within(nav).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(nav).findByText('2 de 3')).toBeInTheDocument();
  });

  it('a falha da página seguinte não desabilita o Anterior: a posição é conhecida; só o Próximo espera, com o motivo', async () => {
    const { user, api } = setUpDebug({ resultKey: KEYS[2] });
    const items = KEYS.map((key) => ({ result_key: key, record_key: failedRecord(key).record_key, status: 'error', error_node_id: 'calc_pontos', error_code: 'numeric_overflow' }));
    api.respond(RECORDS, json({ items, next_cursor: 'mais' }), problem(500, 'internal_error'));
    await screen.findByRole('button', { name: 'Bloco Pontos' });
    const nav = screen.getByRole('group', { name: 'Registros do mesmo erro' });
    await within(nav).findByText('3 de 3');

    await user.click(within(nav).getByRole('button', { name: 'Próximo' }));

    await within(nav).findByRole('button', { name: 'Tentar de novo' });
    expect(within(nav).getByText('3 de 3')).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Anterior' })).not.toHaveAttribute('aria-disabled');
    expect(within(nav).getByRole('button', { name: 'Próximo' })).toHaveAccessibleDescription('Não foi possível carregar os registros do grupo.');
  });

  it(`procura o registro por até ${MAX_SEARCH_PAGES} páginas e depois diz que a posição é desconhecida`, async () => {
    const { api } = setUpDebug();
    const elsewhere = { items: [{ result_key: 'f'.repeat(64), record_key: { nota_id: '99' }, status: 'error', error_node_id: 'calc_pontos', error_code: 'numeric_overflow' }], next_cursor: 'mais' };
    api.respond(RECORDS, json(elsewhere));
    await screen.findByRole('button', { name: 'Bloco Pontos' });

    const nav = screen.getByRole('group', { name: 'Registros do mesmo erro' });
    expect(await within(nav).findByText('posição desconhecida', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(api.callsTo(RECORDS)).toHaveLength(MAX_SEARCH_PAGES + 1);
    expect(within(nav).getByRole('button', { name: 'Próximo' })).toHaveAccessibleDescription('Este registro não foi achado na lista do grupo.');
    expect(within(nav).getByRole('button', { name: 'Anterior' })).toHaveAttribute('aria-disabled', 'true');
  });
});
