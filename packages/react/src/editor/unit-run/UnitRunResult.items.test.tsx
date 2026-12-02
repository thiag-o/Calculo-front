import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { DRAFT, RUN_OK } from './unit-run.test-support';
import { UnitRunResult } from './UnitRunResult';

afterEach(cleanup);

type Source = Extract<Schemas['UnitRunTrace']['nodes'][number], { type: 'source' }>;

const SYMBOLS: Schemas['Symbol'][] = [
  { name: 'pontuacoes', type: null, scale: null, cardinality: 'multiple', list: null, origin: 'input', node_id: 'pontuacoes', group_id: null, scope: null },
  { name: 'valor_compra', type: 'decimal', scale: 2, cardinality: 'multiple', list: 'pontuacoes', origin: 'input', node_id: 'pontuacoes', group_id: null, scope: null },
  { name: 'taxa', type: 'decimal', scale: 4, cardinality: 'multiple', list: 'pontuacoes', origin: 'input', node_id: 'pontuacoes', group_id: null, scope: null },
  { name: 'data_pontuacao', type: 'date', scale: null, cardinality: 'multiple', list: 'pontuacoes', origin: 'input', node_id: 'pontuacoes', group_id: null, scope: null },
];

function multiple(patch: Partial<Source>): Source {
  return {
    type: 'source',
    node_id: 'pontuacoes',
    status: 'ok',
    mode: 'multiple',
    values: {},
    rows_found: 0,
    items_count: 0,
    items_hash: 'sha256:dc59cd34ab4cbe494c82f383bae5cd596b11dd11f384ba7a7355582fc355172f',
    items_truncated: false,
    items: [],
    warnings: [],
    error: null,
    ...patch,
  };
}

function renderRun(node: Source) {
  const run: Schemas['UnitRunTrace'] = { ...RUN_OK, nodes: [node] };
  return render(
    <FluxoRoot>
      <UnitRunResult run={run} definition={DRAFT.definition} symbols={SYMBOLS} />
    </FluxoRoot>,
  );
}

const TWO_ITEMS = [
  { valor_compra: '200.00', taxa: '0.0500', data_pontuacao: '2026-01-10' },
  { valor_compra: '100.00', taxa: '0.1000', data_pontuacao: '2026-01-25' },
];

describe('Resultado do Calcular: itens do Múltiplo', () => {
  it('mostra a contagem e a tabela dos itens na ordem da API, com números e datas no padrão brasileiro', () => {
    renderRun(multiple({ rows_found: 2, items_count: 2, items: TWO_ITEMS }));

    const blocks = screen.getByRole('region', { name: 'Blocos' });
    expect(within(blocks).getByText('2 itens')).toBeInTheDocument();
    const table = within(blocks).getByRole('table', { name: 'Itens de pontuacoes' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['200,00', '0,0500', '10/01/2026']);
    expect(within(rows[2]!).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['100,00', '0,1000', '25/01/2026']);
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['valor_compra', 'taxa', 'data_pontuacao']);
    expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument();
  });

  it('mostra o valor nulo como "vazio"', () => {
    renderRun(multiple({ rows_found: 1, items_count: 1, items: [{ valor_compra: null, taxa: '0.0500', data_pontuacao: null }] }));
    expect(screen.getByText('1 item')).toBeInTheDocument();
    const cells = within(screen.getByRole('table', { name: 'Itens de pontuacoes' })).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual(['vazio', '0,0500', 'vazio']);
  });

  it('com 101 itens, mostra 100 e a nota do corte', () => {
    const items = Array.from({ length: 100 }, (_, index) => ({ valor_compra: `${index + 1}.00`, taxa: '0.0500', data_pontuacao: '2026-01-10' }));
    renderRun(multiple({ rows_found: 101, items_count: 101, items_truncated: true, items }));

    expect(screen.getByText('101 itens')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Itens de pontuacoes' })).getAllByRole('row')).toHaveLength(101);
    expect(screen.getByText('Mostrando 100 de 101 itens.')).toBeInTheDocument();
  });

  it('com item_limit_exceeded, mostra o erro no nó e nenhuma tabela', () => {
    const message = 'Pontuações trouxe mais de 10.000 itens para o registro.';
    renderRun(
      multiple({
        status: 'error',
        rows_found: 10001,
        items_count: 10001,
        items_hash: null,
        items_truncated: null,
        items: null,
        error: { code: 'item_limit_exceeded', message },
      }),
    );

    const node = screen.getByRole('region', { name: 'Blocos' });
    expect(within(node).getByText('item_limit_exceeded')).toBeInTheDocument();
    expect(within(node).getByText(message)).toBeInTheDocument();
    expect(within(node).getByText('erro')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/itens$/)).not.toBeInTheDocument();
  });

  it('com no_items, mostra "Nenhum item" e o erro no nó', () => {
    const message = 'Pontuações não trouxe nenhum item para o registro.';
    renderRun(multiple({ status: 'error', error: { code: 'no_items', message } }));

    const node = screen.getByRole('region', { name: 'Blocos' });
    expect(within(node).getByText('Nenhum item')).toBeInTheDocument();
    expect(within(node).getByText('no_items')).toBeInTheDocument();
    expect(within(node).getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('a lista vazia (empty_list) mostra "Nenhum item", sem erro', () => {
    renderRun(multiple({}));
    expect(screen.getByText('Nenhum item')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('o teclado chega à tabela: a área rolável recebe o foco, com nome', async () => {
    const user = userEvent.setup({ delay: null });
    renderRun(multiple({ rows_found: 2, items_count: 2, items: TWO_ITEMS }));

    await user.tab();
    // The first stop is the copy button of an input of the trace; walk on until the table box.
    const region = screen.getByRole('region', { name: 'Itens de pontuacoes' });
    for (let step = 0; step < 10 && document.activeElement !== region; step += 1) await user.tab();
    expect(region).toHaveFocus();
  });
});
