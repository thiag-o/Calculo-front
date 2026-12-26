import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_ROUTE, LIST_ROUTE, T1, TESTS, row, testList } from '../cases/cases.test-support';
import {
  DRAFT_RUN_ROUTE,
  WORKFLOW_ID,
  exampleRun,
  freezeClock,
  json,
  neverAnswers,
  problem,
  renderScreen,
  runOf,
  savedDraft,
  simulateApi,
  t1Failed,
} from './runs.test-support';

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const OTHER_WORKFLOW_ID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

afterEach(() => {
  vi.useRealTimers();
});

/** A simulated API with the 5 tests of the example, the saved draft at revision 31 and the example run. */
function respondRun() {
  const api = simulateApi();
  api.respond(LIST_ROUTE, testList());
  api.respond(DRAFT_ROUTE, json(savedDraft(31)));
  api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
  return api;
}

async function runTests(user: ReturnType<typeof renderScreen>['user']) {
  await user.click(screen.getByRole('button', { name: 'Rodar testes' }));
}

describe('Testes › Rodar testes na tela', () => {
  // The screen reads the saved draft once when it opens, only for the notice of a component without a version (D324).
  it('antes de rodar: o botão e a frase, o rascunho lido só uma vez e nada rodado', async () => {
    const api = respondRun();
    renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });

    expect(screen.getByText('Os testes ainda não rodaram.')).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(DRAFT_ROUTE)).toHaveLength(1));
    expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(0);
  });

  it('lê a revisão do rascunho salvo na hora, roda com ela e mostra o resumo no topo', async () => {
    freezeClock();
    const api = respondRun();
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });

    await runTests(user);

    expect(await screen.findByText('4 passando · 1 falhando · rodados há 1 min')).toBeInTheDocument();
    expect(await api.callsTo(DRAFT_RUN_ROUTE)[0]!.json()).toEqual({ revision: 31 });
    // The summary is in the top of the screen, beside the title (not in the tests section).
    const top = screen.getByRole('heading', { name: 'Testes', level: 1 }).closest('header')!;
    expect(within(top).getByText(/4 passando/)).toBeInTheDocument();
  });

  it('cada linha mostra o resultado do seu teste: T1 falhou com "Esperado 16,50 · Obtido 18,75"', async () => {
    const api = respondRun();
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });

    await runTests(user);

    const t1 = await waitFor(() => {
      const item = row('PE com 2 unidades');
      within(item).getByText('falhou');
      return item;
    });
    expect(within(t1).getByText('pontos: Esperado 16,50 · Obtido 18,75')).toBeInTheDocument();
    expect(within(t1).getByText('diferente')).toBeInTheDocument();
    expect(within(row('Abaixo do mínimo')).getByText('passou')).toBeInTheDocument();
    expect(within(row('Teto do item')).getByText('passou')).toBeInTheDocument();
    // The line of the test stays where it was.
    expect(within(t1).getByText(T1.line)).toBeInTheDocument();
    expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(1);
  });

  it('um teste alterado depois da rodada não mostra o resultado velho', async () => {
    const api = simulateApi();
    const changedLater = TESTS.map((test) => (test.id === T1.id ? { ...test, updated_at: '2026-12-10T14:30:00Z' } : test));
    api.respond(LIST_ROUTE, testList(changedLater));
    api.respond(DRAFT_ROUTE, json(savedDraft(31)));
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });

    await runTests(user);

    await waitFor(() => within(row('Abaixo do mínimo')).getByText('passou'));
    const t1 = row('PE com 2 unidades');
    expect(within(t1).getByText('Alterado depois da última rodada')).toBeInTheDocument();
    expect(within(t1).queryByText('falhou')).not.toBeInTheDocument();
  });

  it('"Ver trace" de uma linha chama a render prop com o trace do teste', async () => {
    respondRun();
    const renderTrace = vi.fn(({ result }: { result: { name: string } }) => <p>{`Trace de ${result.name}`}</p>);
    const { user } = renderScreen(renderTrace);
    await screen.findByRole('list', { name: 'Testes do workflow' });
    await runTests(user);

    const t1 = await waitFor(() => {
      const item = row('PE com 2 unidades');
      within(item).getByText('falhou');
      return item;
    });
    await user.click(within(t1).getByRole('button', { name: 'Ver trace' }));

    expect(await screen.findByText('Trace de PE com 2 unidades')).toBeInTheDocument();
    expect(renderTrace).toHaveBeenCalledWith(expect.objectContaining({ result: expect.objectContaining({ test_case_id: T1.id }) }));
  });

  it('409 draft_has_problems: o texto da API no topo, e a lista de testes continua', async () => {
    const api = respondRun();
    api.respond(DRAFT_RUN_ROUTE, problem(409, 'draft_has_problems', { detail: 'Corrija os problemas do rascunho antes de rodar os testes.', problems: [] }));
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });

    await runTests(user);

    expect(await screen.findByText('Corrija os problemas do rascunho antes de rodar os testes.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Testes do workflow' })).toBeInTheDocument();
    expect(within(row('PE com 2 unidades')).queryByText('falhou')).not.toBeInTheDocument();
  });

  it('o rascunho que não dá para ler: o erro da API, e nenhuma rodada é pedida', async () => {
    const api = respondRun();
    api.respond(DRAFT_ROUTE, problem(404, 'not_found', { detail: 'Workflow não encontrado.' }));
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });

    await runTests(user);

    expect(await screen.findByText('Este workflow não existe mais. Ele pode ter sido removido por outra pessoa.')).toBeInTheDocument();
    expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(0);
  });

  it('rodar de novo lê a revisão de novo: o rascunho mudou e a rodada vai com a revisão nova', async () => {
    const api = respondRun();
    api.respond(DRAFT_ROUTE, json(savedDraft(31)), json(savedDraft(32)));
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()), json(runOf([t1Failed()], { kind: 'draft', revision: 32, version: null })));
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });
    await runTests(user);
    await screen.findByText(/4 passando/);

    await runTests(user);

    await waitFor(() => expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(2));
    expect(await api.callsTo(DRAFT_RUN_ROUTE)[1]!.json()).toEqual({ revision: 32 });
    expect(await screen.findByText(/^0 passando · 1 falhando/)).toBeInTheDocument();
  });

  it('trocar de workflow começa do zero: sem o resumo e sem os resultados do anterior', async () => {
    const api = respondRun();
    api.respond(`GET /v1/workflows/${OTHER_WORKFLOW_ID}/test-cases`, testList([]));
    api.respond(`GET /v1/workflows/${OTHER_WORKFLOW_ID}/reference-files`, json({ items: [] }));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/reference-files`, json({ items: [] }));
    const { user, showWorkflow } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });
    await runTests(user);
    await screen.findByText(/4 passando/);

    showWorkflow(OTHER_WORKFLOW_ID);

    await screen.findByText('Os testes ainda não rodaram.');
    expect(screen.queryByText(/4 passando/)).not.toBeInTheDocument();
  });

  it('sem resposta da rodada em 60 s, aborta a chamada e mostra "A rodada demorou demais. Rode de novo." com o botão livre', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = respondRun();
    api.respond(DRAFT_RUN_ROUTE, neverAnswers());
    const { user } = renderScreen();
    await screen.findByRole('list', { name: 'Testes do workflow' });
    await runTests(user);
    await waitFor(() => expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(1));

    await vi.advanceTimersByTimeAsync(60_000);

    expect(await screen.findByText('A rodada demorou demais. Rode de novo.')).toBeInTheDocument();
    expect(api.callsTo(DRAFT_RUN_ROUTE)[0]!.signal.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy');
  });
});
