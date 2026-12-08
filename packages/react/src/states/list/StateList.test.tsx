import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDITOR_PERMISSIONS,
  CAP_ID,
  LOCKED_ID,
  budget,
  cap,
  locked,
  page,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/states.test-support';
import { StateList } from '.';

const LIST = 'GET /v1/states';

/** The text of every status region on screen (the empty state and loading are some too). */
const statusTexts = () => screen.getAllByRole('status').map((region) => region.textContent);

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);
const rowOf = (name: string) => screen.getByText(name, { selector: 'button, .fc-states-name' }).closest('tr')!;

describe('lista de estados', () => {
  it('mostra os dois estados do exemplo: o orçamento com "0,00 · versão 49" e o teto com "8 chaves"', async () => {
    api.respond(LIST, page([budget(), cap()]));
    renderScreen(<StateList onOpenState={() => {}} />);

    expect(await screen.findByRole('button', { name: 'Orçamento da campanha' })).toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    const budgetRow = rowOf('Orçamento da campanha');
    expect(within(budgetRow).getByText('Global · Decimal, 2 casas · Campanha de referência — orçamento')).toBeInTheDocument();
    expect(within(budgetRow).getByText('0,00')).toHaveClass('fc-mono-13');
    expect(within(budgetRow).getByText(/^versão 49 · /)).toBeInTheDocument();
    expect(budgetRow).toHaveTextContent(/0,00\s*versão 49/);

    const capRow = rowOf('Teto por cliente');
    expect(within(capRow).getByText('Por chave: cliente_id · Decimal, 2 casas · Campanha de referência — teto por cliente')).toBeInTheDocument();
    expect(within(capRow).getByText('8 chaves')).toBeInTheDocument();
    expect(within(capRow).queryByText(/versão/)).not.toBeInTheDocument();
    expect(screen.getByText('2 estados')).toBeInTheDocument();
  });

  it('mostra "● Aplicando" (âmbar, pulsando) enquanto uma execução segura a trava', async () => {
    api.respond(LIST, page([budget({ lock: { execution_id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22', acquired_at: '2026-11-27T15:00:03Z' } }), locked()]));
    renderScreen(<StateList onOpenState={() => {}} />);

    await screen.findByRole('button', { name: 'Orçamento da campanha' });
    for (const name of ['Orçamento da campanha', 'Orçamento em paralelo']) {
      const word = within(rowOf(name)).getByText('Aplicando');
      const status = word.closest('.fc-status')!;
      expect(status).toHaveClass('fc-status-amber');
      expect(status).toHaveClass('fc-status-pulsing');
    }
    // The locked state that has no value yet says both things.
    expect(within(rowOf('Orçamento em paralelo')).getByText('Ainda sem valor')).toBeInTheDocument();
  });

  it('pergunta de novo a cada 5 s enquanto há trava, e para quando a trava sai', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.respond(LIST, page([locked()]), page([locked({ lock: null, current: { value: '585.60', version: 48, updated_at: new Date().toISOString() } })]));
    renderScreen(<StateList onOpenState={() => {}} />);

    expect(await screen.findByText('Aplicando')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await screen.findByText('585,60')).toBeInTheDocument();
    expect(screen.queryByText('Aplicando')).not.toBeInTheDocument();
    const calls = api.callsTo(LIST).length;
    await vi.advanceTimersByTimeAsync(15000);
    expect(api.callsTo(LIST)).toHaveLength(calls);
  });

  it('diz "Ainda sem valor" no estado global sem valor e no estado por chave sem chave nenhuma', async () => {
    api.respond(LIST, page([budget({ current: null }), cap({ keys_count: 0 })]));
    renderScreen(<StateList onOpenState={() => {}} />);

    await screen.findByRole('button', { name: 'Orçamento da campanha' });
    expect(within(rowOf('Orçamento da campanha')).getByText('Ainda sem valor')).toBeInTheDocument();
    expect(within(rowOf('Teto por cliente')).getByText('Ainda sem valor')).toBeInTheDocument();
    expect(screen.queryByText(/versão/)).not.toBeInTheDocument();
    expect(screen.queryByText('Aplicando')).not.toBeInTheDocument();
  });

  it('vazio: "Nenhum estado ainda" com "Abrir workflows", sem o filtro', async () => {
    api.respond(LIST, page([]));
    const onOpenWorkflows = vi.fn();
    const { user } = renderScreen(<StateList onOpenState={() => {}} onOpenWorkflows={onOpenWorkflows} />);

    expect(await screen.findByText('Nenhum estado ainda')).toBeInTheDocument();
    expect(screen.getByText('Crie um bloco de Estado no editor de um workflow.')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Filtrar por nome' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir workflows' }));
    expect(onOpenWorkflows).toHaveBeenCalledTimes(1);
  });

  it('vazio sem "Abrir workflows" para quem não vê workflows', async () => {
    api = simulateApi(['states.view']);
    api.respond(LIST, page([]));
    renderScreen(<StateList onOpenWorkflows={() => {}} />);

    expect(await screen.findByText('Nenhum estado ainda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir workflows' })).not.toBeInTheDocument();
  });

  it('carregando: o esqueleto com a forma da tabela, anunciado', async () => {
    api.respond(LIST, new Promise<Response>(() => {}));
    renderScreen(<StateList />);

    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(statusTexts()).toContain('Carregando estados do tenant');
  });

  it('erro: a nota diz o que houve, com "Tentar de novo", que pergunta de novo', async () => {
    api.respond(LIST, problem(500, 'unexpected_response'), page([budget()]));
    const { user } = renderScreen(<StateList />);

    expect(await screen.findByText('Não foi possível carregar os estados')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Orçamento da campanha')).toBeInTheDocument();
  });

  it('sem permissão: diz para pedir acesso, sem "Tentar de novo"', async () => {
    api.respond(LIST, problem(403, 'no_permission'));
    renderScreen(<StateList />);

    expect(await screen.findByText(/Você não tem permissão para ver os estados/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('Filtrar por nome, sem acento nem maiúsculas, com o vazio do filtro e "Limpar filtro"', async () => {
    api.respond(LIST, page([budget(), cap()]));
    const { user } = renderScreen(<StateList onOpenState={() => {}} />);

    await screen.findByRole('button', { name: 'Orçamento da campanha' });
    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por nome' }), 'orcamento');
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Teto por cliente' })).not.toBeInTheDocument();

    await user.clear(screen.getByRole('searchbox', { name: 'Filtrar por nome' }));
    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por nome' }), 'bônus');
    expect(screen.getByText('Nenhum estado com “bônus” no nome')).toBeInTheDocument();
    expect(statusTexts()).toContain('Nenhum estado');
    await user.click(screen.getByRole('button', { name: 'Limpar filtro' }));
    // The button goes away with the filter: the focus goes to the filter field, and the total is said again.
    expect(screen.getByRole('searchbox', { name: 'Filtrar por nome' })).toHaveFocus();
    expect(rows()).toHaveLength(2);
    expect(statusTexts()).toContain('2 estados');
  });

  it('a região de status existe desde a carga, e a contagem com filtro diz que há páginas por carregar', async () => {
    api.respond(LIST, page([budget(), cap()], 'eyJuIjoiT3LDp2FtZW50byJ9'));
    const { user } = renderScreen(<StateList onOpenState={() => {}} />);

    // Before the load the line is already a status region, with the description.
    expect(statusTexts()).toContain('Os valores guardados entre execuções, por nome');
    await screen.findByRole('button', { name: 'Orçamento da campanha' });
    expect(statusTexts()).toContain('Mais de 2 estados');

    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por nome' }), 'orcamento');
    expect(statusTexts()).toContain('1 estado entre os já carregados');
    await user.clear(screen.getByRole('searchbox', { name: 'Filtrar por nome' }));
    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por nome' }), 'bônus');
    expect(statusTexts()).toContain('Nenhum estado entre os já carregados');
  });

  it('"Carregar mais" pede a página seguinte pelo cursor', async () => {
    api.respond(LIST, page([budget()], 'eyJuIjoiT3LDp2FtZW50byJ9'), page([cap()]));
    const { user } = renderScreen(<StateList onOpenState={() => {}} />);

    await screen.findByRole('button', { name: 'Orçamento da campanha' });
    expect(screen.getByText('Mais de 1 estados')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByRole('button', { name: 'Teto por cliente' })).toBeInTheDocument();
    expect(new URL(api.callsTo(LIST)[1]!.url).searchParams.get('cursor')).toBe('eyJuIjoiT3LDp2FtZW50byJ9');
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('pelo teclado: Tab passa pelos nomes, e Enter abre o estado', async () => {
    api.respond(LIST, page([budget(), cap()]));
    const onOpenState = vi.fn();
    const { user } = renderScreen(<StateList onOpenState={onOpenState} />);

    await screen.findByRole('button', { name: 'Orçamento da campanha' });
    await user.tab();
    expect(screen.getByRole('searchbox', { name: 'Filtrar por nome' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Orçamento da campanha' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Teto por cliente' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onOpenState).toHaveBeenCalledWith(CAP_ID);
  });

  it('sem onOpenState, os nomes são texto', async () => {
    api.respond(LIST, page([locked()]));
    renderScreen(<StateList />);

    await waitFor(() => expect(screen.getByText('Orçamento em paralelo')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Orçamento em paralelo' })).not.toBeInTheDocument();
    expect(LOCKED_ID).toBeTruthy();
  });

  it('o Auditor vê a mesma lista', async () => {
    api = simulateApi(AUDITOR_PERMISSIONS);
    api.respond(LIST, page([budget()]));
    renderScreen(<StateList onOpenState={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Orçamento da campanha' })).toBeInTheDocument();
  });
});
