import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { DRAFT, PREVIEW, PREVIEW_ROUTE, json, renderTab, simulateApi, type SimulatedApi } from './preview.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Source = Schemas['PreviewSource'];

/** The "Múltiplo" source of the contract example: 29 records with items, 19 without, 47 items, at most 2. */
const MULTIPLE: Source = {
  node_id: 'pontuacoes',
  mode: 'multiple',
  found: 29,
  no_match: null,
  multiple_rows: null,
  max_rows: null,
  no_match_keys: [],
  multiple_rows_keys: [],
  kept: null,
  filtered: null,
  rows: [],
  no_items: 19,
  item_limit_exceeded: 0,
  items: 47,
  max_items: 2,
  max_items_keys: [
    { nota_id: '4', item_seq: '1' },
    { nota_id: '9', item_seq: '2' },
  ],
  avg_items: '0.98',
  item_rows: [
    { record_key: { nota_id: '4', item_seq: '1' }, values: { pontos_hist: '20.00', origem: 'A' } },
    { record_key: { nota_id: '4', item_seq: '1' }, values: { pontos_hist: '5.50', origem: 'B' } },
  ],
};

async function runWith(source: Source, draft?: Schemas['Draft']) {
  api.respond(PREVIEW_ROUTE, json({ ...PREVIEW, sources: [source] }));
  const { user } = renderTab({ draft });
  await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
  return screen.findByRole('list', { name: 'Contagens de pontuacoes' });
}

describe('aba Prévia: bloco Fonte no modo Múltiplo', () => {
  it('mostra as contagens do exemplo do contrato, com a média no padrão brasileiro e o máximo', async () => {
    const counts = await runWith(MULTIPLE);
    expect(within(counts).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '29 com itens',
      '19 sem itens',
      '0 acima do limite',
      'média de 0,98 item por registro',
      'máximo de 2',
    ]);
    expect(within(counts).getByText('0 acima do limite').closest('.fc-status')).toHaveClass('fc-status-gray');
  });

  it('lista as chaves de exemplo do máximo', async () => {
    await runWith(MULTIPLE);
    const keys = screen.getByRole('list', { name: 'Com o máximo de itens em pontuacoes: chaves de exemplo' });
    expect(within(keys).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['nota_id 4 · item_seq 1', 'nota_id 9 · item_seq 2']);
  });

  it('registros acima do limite aparecem em vermelho', async () => {
    const counts = await runWith({ ...MULTIPLE, item_limit_exceeded: 3 });
    expect(within(counts).getByText('3 acima do limite').closest('.fc-status')).toHaveClass('fc-status-red');
  });

  it('sem nenhum registro no bloco, a média e o máximo são um traço', async () => {
    const counts = await runWith({ ...MULTIPLE, found: 0, no_items: 0, items: 0, max_items: null, max_items_keys: [], avg_items: null, item_rows: [] });
    expect(within(counts).getByText('média de — item por registro')).toBeInTheDocument();
    expect(within(counts).getByText('máximo de —')).toBeInTheDocument();
    expect(screen.getByText('Nenhum item trazido.')).toBeInTheDocument();
  });

  function listSymbol(name: string, type: Schemas['DataType'], scale: number | null): Schemas['Symbol'] {
    return { name, type, scale, cardinality: 'multiple', list: 'pontuacoes', origin: 'source', node_id: 'pontuacoes', group_id: null, scope: null };
  }

  it('a amostra de itens traz a chave do registro na primeira coluna, com os valores pelo tipo do campo', async () => {
    await runWith({
      ...MULTIPLE,
      item_rows: [
        { record_key: { nota_id: '4', item_seq: '1' }, values: { pontos_hist: '200.00', data_hist: '2026-01-10', origem: 'A' } },
        { record_key: { nota_id: '4', item_seq: '1' }, values: { pontos_hist: null, data_hist: null, origem: 'B' } },
      ],
    }, { ...DRAFT, symbols: [...DRAFT.symbols, listSymbol('pontos_hist', 'decimal', 2), listSymbol('data_hist', 'date', null)] });
    const sample = screen.getByRole('table', { name: 'Amostra de itens de pontuacoes' });
    const headers = within(sample).getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Registro', 'pontos_hist', 'data_hist', 'origem']);
    const rows = within(sample).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      ['200,00', '10/01/2026', 'A'],
      ['vazio', 'vazio', 'B'],
    ]);
    expect(within(rows[0]!).getByRole('rowheader')).toHaveTextContent('nota_id 4 · item_seq 1');
  });
});
