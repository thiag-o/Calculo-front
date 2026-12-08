import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { DRAFT, PREVIEW, PREVIEW_ROUTE, json, problem, renderTab, simulateApi, type SimulatedApi } from './preview.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type StateBlock = Schemas['PreviewStateBlock'];

/** The Estado block of the contract example `PreviewBudgetCampaign`: a global state that started from its initial value. */
const BUDGET: StateBlock = {
  node_id: 'orcamento',
  state_id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01',
  state_name: 'Orçamento da campanha',
  keyed: false,
  start: '1000.00',
  end: '0.00',
  initial_used: true,
  keys: null,
  records_applied: 48,
};

/** A state by key: only the number of keys, no start or end. */
const CEILING: StateBlock = {
  node_id: 'teto',
  state_id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a02',
  state_name: 'Teto por cliente',
  keyed: true,
  start: null,
  end: null,
  initial_used: false,
  keys: 8,
  records_applied: 48,
};

function stateSymbol(nodeId: string, type: Schemas['DataType'], scale: number | null): Schemas['Symbol'] {
  return { name: 'estado', type, scale, cardinality: 'linear', list: null, origin: 'state_value', node_id: nodeId, group_id: null, scope: 'update' };
}

const DRAFT_WITH_STATES: Schemas['Draft'] = { ...DRAFT, symbols: [...DRAFT.symbols, stateSymbol('orcamento', 'decimal', 2), stateSymbol('teto', 'decimal', 2)] };

async function runWith(blocks: StateBlock[]) {
  api.respond(PREVIEW_ROUTE, json({ ...PREVIEW, state_blocks: blocks }));
  const { user } = renderTab({ draft: DRAFT_WITH_STATES });
  await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
  return screen.findByRole('region', { name: 'Estados' });
}

const lines = (section: HTMLElement) => within(section).getAllByRole('listitem').map((item) => item.textContent);

describe('aba Prévia: bloco de Estado', () => {
  it('mostra a linha do estado global do exemplo do contrato, com o badge "valor inicial"', async () => {
    const section = await runWith([BUDGET]);
    expect(lines(section)).toEqual(['Orçamento da campanha:começa em 1.000,00 · termina em 0,00 · 48 registros aplicadosvalor inicial']);
    expect(within(section).getByText('valor inicial')).toBeInTheDocument();
    expect(within(section).getByText('A prévia não altera o estado.')).toBeInTheDocument();
  });

  it('mostra o estado por chave com a contagem de chaves, sem começo nem fim', async () => {
    const section = await runWith([CEILING]);
    expect(lines(section)).toEqual(['Teto por cliente:8 chaves · 48 registros aplicados']);
    expect(within(section).queryByText('valor inicial')).not.toBeInTheDocument();
    expect(within(section).queryByText(/começa em/)).not.toBeInTheDocument();
  });

  it('põe uma linha por bloco, na ordem da API, e usa o singular', async () => {
    const section = await runWith([BUDGET, { ...CEILING, keys: 1, records_applied: 1 }]);
    expect(lines(section)).toEqual([
      'Orçamento da campanha:começa em 1.000,00 · termina em 0,00 · 48 registros aplicadosvalor inicial',
      'Teto por cliente:1 chave · 1 registro aplicado',
    ]);
  });

  it('um estado de tipo texto mostra o valor como veio', async () => {
    api.respond(PREVIEW_ROUTE, json({ ...PREVIEW, state_blocks: [{ ...BUDGET, start: 'aberta', end: 'fechada', initial_used: false }] }));
    const { user } = renderTab({ draft: { ...DRAFT, symbols: [...DRAFT.symbols, stateSymbol('orcamento', 'text', null)] } });
    await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
    const section = await screen.findByRole('region', { name: 'Estados' });
    expect(lines(section)).toEqual(['Orçamento da campanha:começa em aberta · termina em fechada · 48 registros aplicados']);
  });

  it('sem bloco de Estado, a seção não aparece', async () => {
    api.respond(PREVIEW_ROUTE, json(PREVIEW));
    const { user } = renderTab();
    await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
    await screen.findByRole('region', { name: 'Blocos Fonte' });
    expect(screen.queryByRole('region', { name: 'Estados' })).not.toBeInTheDocument();
    expect(screen.queryByText('A prévia não altera o estado.')).not.toBeInTheDocument();
  });

  it('o 409 state_initial_value aparece como erro da aba, com a mensagem da API', async () => {
    api.respond(PREVIEW_ROUTE, problem(409, 'state_initial_value'));
    const { user } = renderTab();
    await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('O valor inicial do estado não está disponível');
    expect(alert).toHaveTextContent('Texto do servidor para state_initial_value.');
  });

  it('o 422 function_unavailable (o banco do cliente sem a função da leitura por registro) mostra a mensagem do detail', async () => {
    api.respond(PREVIEW_ROUTE, problem(422, 'function_unavailable'));
    const { user } = renderTab();
    await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível rodar a prévia');
    expect(alert).toHaveTextContent('Texto do servidor para function_unavailable.');
  });
});
