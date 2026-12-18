import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api';
import { FluxoRoot } from '../../design-system';
import { TestRunPanel, useTestRun } from './index';
import {
  DRAFT_RUN_ROUTE,
  errorResult,
  exampleRun,
  exampleResults,
  freezeClock,
  invalidResult,
  json,
  neverAnswers,
  problem,
  problemBody,
  API,
  WORKFLOW_ID,
  renderPanel,
  runOf,
  simulateApi,
  t1Failed,
  trace,
  versionResultsRoute,
  versionRunRoute,
} from './runs.test-support';

afterEach(() => {
  vi.useRealTimers();
});

/** The item of a test in the list of results. */
function result(testName: string): HTMLElement {
  const list = screen.getByRole('list', { name: 'Resultado de cada teste' });
  const item = within(list)
    .getAllByRole('listitem')
    .find((element) => within(element).queryByText(testName));
  if (!item) throw new Error(`o teste ${testName} não está nos resultados`);
  return item;
}

async function runTests(user: ReturnType<typeof renderPanel>['user']) {
  await user.click(screen.getByRole('button', { name: 'Rodar testes' }));
}

describe('Testes › painel compacto, no rascunho', () => {
  it('antes de rodar: diz que os testes ainda não rodaram e não chama a API', () => {
    const api = simulateApi();
    renderPanel();

    expect(screen.getByText('Os testes ainda não rodaram.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rodar testes' })).toBeEnabled();
    expect(screen.queryByRole('list', { name: 'Resultado de cada teste' })).not.toBeInTheDocument();
    expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(0);
  });

  it('rodar testes envia a revisão do rascunho e mostra o resumo "4 passando · 1 falhando · rodados há 1 min"', async () => {
    freezeClock();
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const { user } = renderPanel({ kind: 'draft', revision: 31 });

    await runTests(user);

    expect(await screen.findByText('4 passando · 1 falhando · rodados há 1 min')).toBeInTheDocument();
    expect(await api.callsTo(DRAFT_RUN_ROUTE)[0]!.json()).toEqual({ revision: 31 });
    // The "Os testes ainda não rodaram" hint gives way to the summary.
    expect(screen.queryByText('Os testes ainda não rodaram.')).not.toBeInTheDocument();
  });

  it('T1 falhou: "Esperado 16,50 · Obtido 18,75" e a linha diferente marcada com ícone e a palavra "diferente"', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const { user } = renderPanel();
    await runTests(user);

    const t1 = await waitFor(() => result('PE com 2 unidades'));
    expect(within(t1).getByText('falhou')).toBeInTheDocument();
    expect(within(t1).getByText('pontos: Esperado 16,50 · Obtido 18,75')).toBeInTheDocument();

    const grid = within(t1).getByRole('table', { name: 'Esperado e obtido do teste PE com 2 unidades' });
    expect(within(grid).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Campo', 'Esperado', 'Obtido', 'Conferência']);
    const points = within(grid).getByRole('row', { name: /pontos/ });
    expect(within(points).getByText('16,50')).toBeInTheDocument();
    expect(within(points).getByText('18,75')).toBeInTheDocument();
    expect(within(points).getByText('diferente')).toBeInTheDocument();
    // The equal output is in the grid, not marked, and the booleans are said in words.
    const eligible = within(grid).getByRole('row', { name: /elegivel/ });
    expect(within(eligible).getAllByText('verdadeiro')).toHaveLength(2);
    expect(within(eligible).queryByText('diferente')).not.toBeInTheDocument();
  });

  it('os testes que passaram dizem só "passou", com a origem, e sem grade', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const { user } = renderPanel();
    await runTests(user);

    const below = await waitFor(() => result('Abaixo do mínimo'));
    expect(within(below).getByText('passou')).toBeInTheDocument();
    expect(within(below).getByText('Cliente')).toBeInTheDocument();
    expect(within(below).queryByRole('table')).not.toBeInTheDocument();
    expect(within(result('Categoria sem fator')).getByText('Configurador')).toBeInTheDocument();
  });

  it('o registro com aviso passou, mas mostra o aviso com o nó', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const { user } = renderPanel();
    await runTests(user);

    const item = await waitFor(() => result('Categoria sem fator'));
    expect(within(item).getByText('passou')).toBeInTheDocument();
    expect(within(item).getByText('Aviso do registro')).toBeInTheDocument();
    expect(within(item).getByText('calc_pontos_base')).toBeInTheDocument();
    expect(within(item).getByText(/fator é nulo: o ponto-base ficou vazio/)).toBeInTheDocument();
  });

  it('um teste invalid mostra os problemas da linha, sem grade, e o resumo conta o inválido', async () => {
    freezeClock();
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([invalidResult(), ...exampleResults().slice(0, 1)])));
    const { user } = renderPanel();
    await runTests(user);

    const item = await waitFor(() => result('SP com 12 unidades'));
    expect(within(item).getByText('inválido')).toBeInTheDocument();
    expect(within(item).getByText('A linha deste teste tem problemas')).toBeInTheDocument();
    expect(within(item).getByText('valor_iten não existe. Você quis dizer valor_item?')).toBeInTheDocument();
    expect(within(item).queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('1 passando · 1 inválido · rodados há 1 min')).toBeInTheDocument();
  });

  it('o erro do registro mostra o nó e a mensagem da API', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([errorResult()])));
    const { user } = renderPanel();
    await runTests(user);

    const item = await waitFor(() => result('Teto do item'));
    expect(within(item).getByText('falhou')).toBeInTheDocument();
    const note = within(item).getByRole('alert');
    expect(within(note).getByText('Erro no registro')).toBeInTheDocument();
    expect(within(note).getByText('calc_pontos_base')).toBeInTheDocument();
    expect(within(note).getByText(/Divisão por zero em quantidade \/ fator\./)).toBeInTheDocument();
    // The output the record never gave is "nulo".
    expect(within(item).getByText('pontos: Esperado 150,00 · Obtido nulo')).toBeInTheDocument();
  });

  it('um erro da fonte do lote (sem nó) diz "Fonte do lote"', async () => {
    const failing = { ...errorResult(), error: { node_id: null, path: null, code: 'schema_drift' as const, message: 'A coluna vl_itm não existe mais.', values: {} } };
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([failing])));
    const { user } = renderPanel();
    await runTests(user);

    const note = within(await waitFor(() => result('Teto do item'))).getByRole('alert');
    expect(within(note).getByText(/Fonte do lote/)).toBeInTheDocument();
    expect(within(note).getByText(/A coluna vl_itm não existe mais\./)).toBeInTheDocument();
  });

  it('sem testes: diz que o workflow ainda não tem testes', async () => {
    // Frozen clock: "rodou há" (and not "rodou ontem 11:00") does not depend on the machine's date (F225).
    freezeClock();
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([])));
    const { user } = renderPanel();
    await runTests(user);

    expect(await screen.findByText('Este workflow ainda não tem testes.')).toBeInTheDocument();
    expect(screen.getByText(/Nenhum teste rodou · rodou há/)).toBeInTheDocument();
  });

  it('enquanto roda, o botão fica ocupado; rodar de novo chama a API outra vez e troca o resultado', async () => {
    let release: () => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      release = () => resolve(json(exampleRun()));
    });
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, pending, json(runOf([{ ...t1Failed(), outcome: 'passed', fields: [] }])));
    const { user } = renderPanel();

    await runTests(user);
    expect(screen.getByRole('button', { name: 'Rodar testes' })).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy'));
    expect(screen.getByText(/4 passando · 1 falhando/)).toBeInTheDocument();

    await runTests(user);
    expect(await screen.findByText(/^1 passando · rodados/)).toBeInTheDocument();
    expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(2);
  });
});

describe('Testes › painel compacto, "Ver trace"', () => {
  it('chama a render prop com o trace do teste e o resultado, e desenha o que ela devolve numa gaveta', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([t1Failed()])));
    const renderTrace = vi.fn(({ result: tested }: { result: { name: string } }) => <p>{`Trace de ${tested.name}`}</p>);
    const { user } = renderPanel({ kind: 'draft', revision: 31 }, renderTrace);
    await runTests(user);

    await user.click(await screen.findByRole('button', { name: 'Ver trace' }));

    const drawer = await screen.findByRole('dialog', { name: 'Trace do teste' });
    expect(within(drawer).getByText('Trace de PE com 2 unidades')).toBeInTheDocument();
    expect(renderTrace).toHaveBeenCalledWith(expect.objectContaining({ trace: trace(), result: expect.objectContaining({ name: 'PE com 2 unidades' }) }));

    // Esc closes it and the focus goes back to "Ver trace".
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Ver trace' })).toHaveFocus();
  });

  it('o botão Fechar da gaveta fecha', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([t1Failed()])));
    const { user } = renderPanel({ kind: 'draft', revision: 31 }, () => <p>Trace</p>);
    await runTests(user);

    await user.click(await screen.findByRole('button', { name: 'Ver trace' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Trace do teste' })).getByRole('button', { name: 'Fechar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sem a render prop não há "Ver trace"', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(runOf([t1Failed()])));
    const { user } = renderPanel();
    await runTests(user);

    await screen.findByText('falhou');
    expect(screen.queryByRole('button', { name: 'Ver trace' })).not.toBeInTheDocument();
  });

  it('o teste que passou também tem "Ver trace" quando a rodada traz o trace', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const { user } = renderPanel({ kind: 'draft', revision: 31 }, () => <p>Trace</p>);
    await runTests(user);

    await screen.findByText('Abaixo do mínimo');
    expect(screen.getAllByRole('button', { name: 'Ver trace' })).toHaveLength(5);
  });
});

describe('Testes › painel compacto, erros da rodada', () => {
  it('409 draft_has_problems: o texto da API e os problemas do rascunho', async () => {
    const api = simulateApi();
    api.respond(
      DRAFT_RUN_ROUTE,
      problem(409, 'draft_has_problems', {
        detail: 'Corrija os problemas do rascunho antes de rodar os testes.',
        problems: [
          { code: 'unknown_parameter', message: '@categoria não é um parâmetro deste fluxo. Você quis dizer @categorias?', path: 'root.nodes[0]', node_id: 'produto', start: null, end: null, suggestion: 'categorias' },
        ],
      }),
    );
    const { user } = renderPanel();
    await runTests(user);

    const note = await screen.findByRole('alert');
    expect(within(note).getByText('Não foi possível rodar os testes')).toBeInTheDocument();
    expect(within(note).getByText('Corrija os problemas do rascunho antes de rodar os testes.')).toBeInTheDocument();
    expect(within(note).getByText('@categoria não é um parâmetro deste fluxo. Você quis dizer @categorias?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rodar testes' })).toBeEnabled();
  });

  it('409 draft_conflict: o texto da API', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, problem(409, 'draft_conflict', { detail: 'O rascunho mudou: está na revisão 32.', current_revision: 32 }));
    const { user } = renderPanel();
    await runTests(user);

    expect(await screen.findByText('O rascunho mudou: está na revisão 32.')).toBeInTheDocument();
  });

  it('403: diz que falta permissão, sem o texto do servidor', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, problem(403, 'no_permission'));
    const { user } = renderPanel();
    await runTests(user);

    expect(await screen.findByText('Você não tem permissão para rodar os testes deste workflow. Peça acesso a um Admin.')).toBeInTheDocument();
  });

  it('erro sem problem+json: a frase de sempre', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, new Response('falhou', { status: 500 }));
    const { user } = renderPanel();
    await runTests(user);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('depois de um erro, rodar de novo com sucesso tira o erro e mostra o resultado', async () => {
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, problem(409, 'draft_has_problems', { detail: 'Corrija os problemas.', problems: [] }), json(exampleRun()));
    const { user } = renderPanel();
    await runTests(user);
    await screen.findByText('Corrija os problemas.');

    await runTests(user);

    expect(await screen.findByText(/4 passando · 1 falhando/)).toBeInTheDocument();
    expect(screen.queryByText('Corrija os problemas.')).not.toBeInTheDocument();
  });
});

describe('Testes › painel compacto, numa versão', () => {
  const version = { kind: 'version' as const, number: 2 };
  const stored = runOf(exampleResults(false).map((item) => ({ ...item, outcome: 'passed' as const, fields: [] })), { kind: 'version', revision: 31, version: 2 });

  it('abre com os resultados gravados na versão, sem "Ver trace", e sem rodar nada', async () => {
    freezeClock();
    const api = simulateApi();
    api.respond(versionResultsRoute(2), json(stored));
    renderPanel(version, () => <p>Trace</p>);

    expect(await screen.findByText('5 passando · rodados há 1 min')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver trace' })).not.toBeInTheDocument();
    expect(api.callsTo(versionRunRoute(2))).toHaveLength(0);
  });

  it('Rodar testes roda na versão, sem corpo, e passa a mostrar o trace', async () => {
    const api = simulateApi();
    api.respond(versionResultsRoute(2), json(stored));
    api.respond(versionRunRoute(2), json(exampleRun(true, { kind: 'version', revision: 31, version: 2 })));
    const { user } = renderPanel(version, () => <p>Trace</p>);
    await screen.findByText(/5 passando/);

    await runTests(user);

    expect(await screen.findByText(/4 passando · 1 falhando/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Ver trace' })).toHaveLength(5);
    expect(await api.callsTo(versionRunRoute(2))[0]!.text()).toBe('');
  });

  it('enquanto os resultados gravados chegam: carregando, e Rodar testes espera', async () => {
    let release: () => void = () => {};
    const api = simulateApi();
    api.respond(
      versionResultsRoute(2),
      new Promise<Response>((resolve) => {
        release = () => resolve(json(stored));
      }),
    );
    renderPanel(version);

    expect(screen.getByRole('status', { name: '' })).toBeInTheDocument();
    expect(screen.getByText('Carregando o resultado dos testes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rodar testes' })).toHaveAttribute('aria-disabled', 'true');
    release();
    expect(await screen.findByText(/5 passando/)).toBeInTheDocument();
  });

  it('404 version_not_found nos resultados gravados: o texto da API e "Tentar de novo"', async () => {
    const api = simulateApi();
    api.respond(versionResultsRoute(2), problem(404, 'version_not_found', { detail: 'Este workflow não tem essa versão.' }), json(stored));
    const { user } = renderPanel(version);

    expect(await screen.findByText('Este workflow não tem essa versão.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText(/5 passando/)).toBeInTheDocument();
  });

  it('um 404 da rodada mostra o texto da API e mantém os resultados gravados', async () => {
    const api = simulateApi();
    api.respond(versionResultsRoute(2), json(stored));
    api.respond(versionRunRoute(2), problem(404, 'version_not_found', problemBody(404, 'version_not_found', { detail: 'Este workflow não tem essa versão.' })));
    const { user } = renderPanel(version);
    await screen.findByText(/5 passando/);

    await runTests(user);

    expect(await screen.findByText('Este workflow não tem essa versão.')).toBeInTheDocument();
    // The saved results stay on screen.
    expect(screen.getByText(/5 passando/)).toBeInTheDocument();
  });
});

describe('Testes › painel compacto, prazo da rodada', () => {
  const DEADLINE_MESSAGE = 'A rodada demorou demais. Rode de novo.';

  it('a rodada do rascunho sem resposta em 60 s é abortada: mostra a mensagem e libera Rodar testes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, neverAnswers());
    const { user } = renderPanel({ kind: 'draft', revision: 31 });
    await runTests(user);
    await waitFor(() => expect(screen.getByRole('button', { name: /Rodar testes/ })).toHaveAttribute('aria-busy', 'true'));

    await vi.advanceTimersByTimeAsync(59_000);
    expect(screen.queryByText(DEADLINE_MESSAGE)).not.toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(await screen.findByText(DEADLINE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByText('Não foi possível rodar os testes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rodar testes' })).not.toHaveAttribute('aria-busy');
    expect(api.callsTo(DRAFT_RUN_ROUTE)[0]!.signal.aborted).toBe(true);
  });

  it('rodar de novo depois do prazo limpa a mensagem e manda outra chamada', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, neverAnswers(), json(exampleRun()));
    const { user } = renderPanel({ kind: 'draft', revision: 31 });
    await runTests(user);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await screen.findByText(DEADLINE_MESSAGE)).toBeInTheDocument();

    await runTests(user);

    expect(await screen.findByText(/4 passando · 1 falhando/)).toBeInTheDocument();
    expect(screen.queryByText(DEADLINE_MESSAGE)).not.toBeInTheDocument();
    expect(api.callsTo(DRAFT_RUN_ROUTE)).toHaveLength(2);
  });

  it('a rodada da versão não tem prazo: depois de 5 minutos segue no ar, sem mensagem e sem abortar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = simulateApi();
    api.respond(versionResultsRoute(2), json(runOf([])));
    api.respond(versionRunRoute(2), neverAnswers());
    const { user } = renderPanel({ kind: 'version', number: 2 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rodar testes' })).toBeEnabled());
    await runTests(user);
    await waitFor(() => expect(screen.getByRole('button', { name: /Rodar testes/ })).toHaveAttribute('aria-busy', 'true'));

    await vi.advanceTimersByTimeAsync(5 * 60_000);

    expect(screen.queryByText(DEADLINE_MESSAGE)).not.toBeInTheDocument();
    expect(screen.queryByText('Não foi possível rodar os testes')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rodar testes/ })).toHaveAttribute('aria-busy', 'true');
    expect(api.callsTo(versionRunRoute(2))[0]!.signal.aborted).toBe(false);
  });
});

describe('Testes › painel compacto, sem o botão (hideRunButton)', () => {
  it('não mostra Rodar testes, mas mostra o resumo e os resultados da rodada feita por outro (mesma revisão)', async () => {
    freezeClock();
    const api = simulateApi();
    api.respond(DRAFT_RUN_ROUTE, json(exampleRun()));
    const queryClient = createQueryClient();
    queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
    // Whoever runs the tests elsewhere (the bar of the editor) with the same target.
    function Runner() {
      const { runTests } = useTestRun(WORKFLOW_ID, { kind: 'draft', revision: 31 });
      return (
        <button type="button" onClick={() => void runTests()}>
          Rodar de fora
        </button>
      );
    }
    render(
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>
            <Runner />
            <TestRunPanel workflowId={WORKFLOW_ID} target={{ kind: 'draft', revision: 31 }} hideRunButton />
          </QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>,
    );

    expect(screen.getByText('Os testes ainda não rodaram.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rodar testes' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Rodar de fora' }));

    expect(await screen.findByText('4 passando · 1 falhando · rodados há 1 min')).toBeInTheDocument();
    expect(result('PE com 2 unidades')).toHaveTextContent('falhou');
    expect(screen.queryByRole('button', { name: 'Rodar testes' })).not.toBeInTheDocument();
  });
});
