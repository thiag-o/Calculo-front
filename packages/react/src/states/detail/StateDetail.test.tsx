import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  AUDITOR_PERMISSIONS,
  BUDGET_ID,
  BUDGET_WORKFLOW_ID,
  CAP_ID,
  CAP_VALUES,
  DATASET_ID,
  LOCKED_ID,
  OPERATOR_PERMISSIONS,
  budget,
  cap,
  catalogDatasets,
  catalogVariables,
  firstExecutionStatement,
  json,
  locked,
  page,
  problem,
  renderScreen,
  simulateApi,
  statementLine,
  type SimulatedApi,
} from '../api/states.test-support';
import { StateDetail } from '.';

const BUDGET = `GET /v1/states/${BUDGET_ID}`;
const CAP = `GET /v1/states/${CAP_ID}`;
const LOCKED = `GET /v1/states/${LOCKED_ID}`;
const DATASETS = 'GET /v1/datasets';
const VARIABLES = `GET /v1/datasets/${DATASET_ID}/variables`;

/** The text of every status region on screen (the empty state and loading are some too). */
const statusTexts = () => screen.getAllByRole('status').map((region) => region.textContent);

let api: SimulatedApi;

function prepare(permissions: readonly string[] = ADMIN_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(BUDGET, json(budget()));
  api.respond(CAP, json(cap()));
  api.respond(LOCKED, json(locked()));
  api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
  api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
  api.respond(`GET /v1/states/${LOCKED_ID}/statement`, page([]));
  api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
  api.respond(DATASETS, catalogDatasets());
  api.respond(VARIABLES, catalogVariables());
}

beforeEach(() => prepare());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const box = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!;
const statementRows = () =>
  within(within(screen.getByRole('region', { name: 'Tabela do extrato' })).getByRole('table')).getAllByRole('row').slice(1);
const valuesTable = () => within(screen.getByRole('heading', { name: 'Valores por chave' }).closest('section')!).getByRole('table');
const valueRows = () => within(valuesTable()).getAllByRole('row').slice(1);

describe('tela do orçamento (global)', () => {
  it('mostra o nome, a forma, o workflow, o valor atual, o valor inicial e o extrato da primeira execução', async () => {
    const onOpenWorkflow = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} onOpenWorkflow={onOpenWorkflow} onOpenExecution={() => {}} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' })).toBeInTheDocument();
    expect(screen.getByText(/^Global · Decimal, 2 casas · usado por/)).toBeInTheDocument();
    expect(screen.getByText('Pontos que a campanha ainda pode conceder.')).toBeInTheDocument();

    const current = box('Valor atual');
    expect(within(current).getByText('0,00')).toHaveClass('fc-state-value');
    expect(within(current).getByText(/^versão 49 · atualizado /)).toBeInTheDocument();
    expect(within(current).queryByText('Aplicando')).not.toBeInTheDocument();

    const initial = box('Valor inicial');
    expect(await within(initial).findByText('De campanha.campanhas, orcamento_total, onde id = 1')).toBeInTheDocument();
    expect(within(initial).getByText('Usado só enquanto o estado (ou a chave) ainda não tem valor.')).toBeInTheDocument();

    // Global: no table of values per key.
    expect(screen.queryByRole('heading', { name: 'Valores por chave' })).not.toBeInTheDocument();
    await waitFor(() => expect(statementRows()).toHaveLength(49));

    await user.click(screen.getByRole('button', { name: 'Campanha de referência — orçamento' }));
    expect(onOpenWorkflow).toHaveBeenCalledWith(BUDGET_WORKFLOW_ID);
  });

  it('Ajustar valor (principal) e Simular cascata (secundário) estão habilitados', async () => {
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    const adjust = await screen.findByRole('button', { name: 'Ajustar valor' });
    const current = box('Valor atual');
    expect(current).toContainElement(adjust);
    expect(adjust).toHaveClass('fc-button-primary');
    expect(adjust).not.toHaveAttribute('aria-disabled');
    const cascade = within(current).getByRole('button', { name: 'Simular cascata' });
    expect(cascade).toHaveClass('fc-button-secondary');
    expect(cascade).not.toHaveAttribute('aria-disabled');
  });

  it('com a trava presa: "● Aplicando" e Ajustar valor desabilitado com a execução que segura a trava', async () => {
    api.respond(BUDGET, json(budget({ lock: { execution_id: '3f2a1c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22', acquired_at: '2026-11-27T15:00:03Z' } })));
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    await screen.findByRole('button', { name: 'Ajustar valor' });
    const current = box('Valor atual');
    const status = within(current).getByText('Aplicando').closest('.fc-status')!;
    expect(status).toHaveClass('fc-status-amber', 'fc-status-pulsing');
    expect(within(current).getByRole('button', { name: 'Ajustar valor' })).toHaveAccessibleDescription(
      'A execução 3f2a1c está aplicando este estado.',
    );
  });

  it('quando a trava sai, o valor e o extrato são lidos de novo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.respond(LOCKED, json(locked()), json(locked({ lock: null, current: { value: '585.60', version: 48, updated_at: '2026-11-28T09:05:00Z' } })));
    api.respond(`GET /v1/states/${LOCKED_ID}/statement`, page([]), page([statementLine(48, { state_id: LOCKED_ID })]));
    renderScreen(<StateDetail stateId={LOCKED_ID} />);

    expect(await screen.findByText('Aplicando')).toBeInTheDocument();
    expect(await screen.findByText('Nenhuma linha no extrato')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await screen.findByText('585,60')).toBeInTheDocument();
    await waitFor(() => expect(statementRows()).toHaveLength(1));
    expect(screen.queryByText('Aplicando')).not.toBeInTheDocument();
  });

  it('ainda sem valor: "Ainda sem valor" e Ajustar valor desabilitado com o motivo, e o valor inicial fixo', async () => {
    renderScreen(<StateDetail stateId={LOCKED_ID} />);

    await screen.findByRole('button', { name: 'Ajustar valor' });
    const current = box('Valor atual');
    expect(within(current).getByText('Ainda sem valor')).toBeInTheDocument();
    expect(within(box('Valor inicial')).getByText('Valor fixo: 2.500,00')).toBeInTheDocument();
    // The lock wins: the execution is applying the state right now.
    expect(within(current).getByRole('button', { name: 'Ajustar valor' })).toHaveAccessibleDescription(
      'A execução 6a7b8c está aplicando este estado.',
    );
  });

  it('sem valor e sem trava, o motivo diz que o valor nasce na primeira execução', async () => {
    api.respond(BUDGET, json(budget({ current: null })));
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    const current = await waitFor(() => box('Valor atual'));
    expect(await within(current).findByRole('button', { name: 'Ajustar valor' })).toHaveAccessibleDescription(
      'O estado ainda não tem valor: ele nasce na primeira execução.',
    );
  });

  it('sem acesso ao catálogo, o valor inicial do dataset fica sem os nomes, e o catálogo não é lido', async () => {
    prepare(OPERATOR_PERMISSIONS);
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    expect(await screen.findByText('De um dataset do catálogo')).toBeInTheDocument();
    expect(api.callsTo(DATASETS)).toHaveLength(0);
    expect(api.callsTo(VARIABLES)).toHaveLength(0);
  });

  it('uma variável que saiu do catálogo também deixa o valor inicial sem os nomes', async () => {
    api.respond(VARIABLES, json({ items: [] }));
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    expect(await screen.findByText('De um dataset do catálogo')).toBeInTheDocument();
  });

  it('o Auditor vê o estado e o extrato, sem Ajustar valor nem Simular cascata', async () => {
    prepare(AUDITOR_PERMISSIONS);
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    await waitFor(() => expect(statementRows()).toHaveLength(49));
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular cascata' })).not.toBeInTheDocument();
  });

  it('com só simulations.run, Simular cascata aparece e Ajustar valor não', async () => {
    prepare(['states.view', 'simulations.run']);
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    expect(await screen.findByRole('button', { name: 'Simular cascata' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
  });

  it('carregando, e o estado que não existe mais, sem "Tentar de novo"', async () => {
    api.respond(BUDGET, problem(404, 'not_found'));
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    expect(screen.getByRole('status')).toHaveTextContent('Carregando o estado');
    expect(await screen.findByText('Não foi possível abrir o estado')).toBeInTheDocument();
    expect(screen.getByText('O estado não existe mais neste tenant. Volte para a lista de estados.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('erro de rede ao abrir, com "Tentar de novo"', async () => {
    api.respond(BUDGET, problem(500, 'unexpected_response'), json(budget()));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' })).toBeInTheDocument();
  });
});

describe('tela do teto por cliente (por chave)', () => {
  it('mostra as 8 chaves, o cliente 2 com 30,74, e o valor inicial fixo de 200,00', async () => {
    renderScreen(<StateDetail stateId={CAP_ID} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' })).toBeInTheDocument();
    expect(screen.getByText(/^Por chave: cliente_id · Decimal, 2 casas · usado por/)).toBeInTheDocument();
    expect(within(box('Valor atual')).getByText('8 chaves')).toBeInTheDocument();
    expect(within(box('Valor inicial')).getByText('Valor fixo: 200,00')).toBeInTheDocument();

    await waitFor(() => expect(valueRows()).toHaveLength(8));
    expect(within(valuesTable()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Chave',
      'Valor',
      'Versão',
      'Atualizado',
      'Ações',
    ]);
    const client2 = within(valueRows()[1]!).getAllByRole('cell').map((cell) => cell.textContent);
    expect(client2.slice(0, 3)).toEqual(['2', '30,74', '7']);
    expect(within(valueRows()[7]!).getAllByRole('cell')[1]).toHaveTextContent('124,65');
  });

  it('Ajustar valor fica em cada linha (não na caixa), habilitado', async () => {
    renderScreen(<StateDetail stateId={CAP_ID} />);

    await waitFor(() => expect(valueRows()).toHaveLength(8));
    expect(within(box('Valor atual')).queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    expect(within(box('Valor atual')).getByRole('button', { name: 'Simular cascata' })).toBeInTheDocument();
    const row2 = screen.getByRole('button', { name: 'Ajustar valor da chave 2' });
    expect(row2).not.toHaveAttribute('aria-disabled');
  });

  it('sem states.adjust, as linhas não têm Ajustar valor', async () => {
    prepare(AUDITOR_PERMISSIONS);
    renderScreen(<StateDetail stateId={CAP_ID} />);

    await waitFor(() => expect(valueRows()).toHaveLength(8));
    expect(screen.queryByRole('button', { name: /Ajustar valor/ })).not.toBeInTheDocument();
    expect(within(valuesTable()).getAllByRole('columnheader')).toHaveLength(4);
  });

  it('Filtrar por chave pede à API as chaves que começam com o texto', async () => {
    api.respond(`GET /v1/states/${CAP_ID}/values`, (request) =>
      new URL(request.url).searchParams.get('search') === '2' ? page([CAP_VALUES[1]!]) : page(CAP_VALUES),
    );
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    await waitFor(() => expect(valueRows()).toHaveLength(8));
    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por chave' }), '2{Enter}');
    await waitFor(() => expect(valueRows()).toHaveLength(1));
    expect(within(valueRows()[0]!).getAllByRole('cell')[1]).toHaveTextContent('30,74');

    api.respond(`GET /v1/states/${CAP_ID}/values`, (request) =>
      new URL(request.url).searchParams.has('search') ? page([]) : page(CAP_VALUES),
    );
    await user.clear(screen.getByRole('searchbox', { name: 'Filtrar por chave' }));
    await user.type(screen.getByRole('searchbox', { name: 'Filtrar por chave' }), '99{Enter}');
    expect(await screen.findByText('Nenhuma chave começa com “99”')).toBeInTheDocument();
    expect(statusTexts()).toContain('Nenhuma chave');
    await user.click(screen.getByRole('button', { name: 'Limpar filtro' }));
    // The button goes away with the filter: the focus goes to the filter field.
    expect(screen.getByRole('searchbox', { name: 'Filtrar por chave' })).toHaveFocus();
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Filtrar por chave' })).toHaveValue(''));
    await waitFor(() => expect(statusTexts()).toContain('8 chaves'));
  });

  it('"Carregar mais" das chaves pede a página seguinte pelo cursor', async () => {
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES.slice(0, 4), 'eyJrIjoiNCJ9'), page(CAP_VALUES.slice(4)));
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    await waitFor(() => expect(valueRows()).toHaveLength(4));
    const section = screen.getByRole('heading', { name: 'Valores por chave' }).closest('section')!;
    await user.click(within(section).getByRole('button', { name: 'Carregar mais' }));
    await waitFor(() => expect(valueRows()).toHaveLength(8));
    const searches = api.callsTo(`GET /v1/states/${CAP_ID}/values`).map((request) => new URL(request.url).searchParams);
    expect(searches[1]!.get('cursor')).toBe('eyJrIjoiNCJ9');
  });

  it('sem chave nenhuma ainda: o vazio da tabela diz quando elas ganham valor', async () => {
    api.respond(CAP, json(cap({ keys_count: 0 })));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page([]));
    renderScreen(<StateDetail stateId={CAP_ID} />);

    expect(await screen.findByText('Nenhuma chave com valor ainda')).toBeInTheDocument();
    expect(within(box('Valor atual')).getByText('Ainda sem valor')).toBeInTheDocument();
  });

  it('pelo teclado: do filtro, o Tab passa pelo Ajustar valor de cada linha, na ordem das chaves', async () => {
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    await waitFor(() => expect(valueRows()).toHaveLength(8));
    screen.getByRole('searchbox', { name: 'Filtrar por chave' }).focus();
    for (const key of ['1', '2', '3']) {
      await user.tab();
      expect(screen.getByRole('button', { name: `Ajustar valor da chave ${key}` })).toHaveFocus();
    }
  });
});
