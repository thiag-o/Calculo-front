import { describe, expect, it } from 'vitest';
import { CHOOSE_LINK_MESSAGE, CHOOSE_ORDER_MESSAGE, EMPTY_CHOICES, NO_PAIR_MESSAGE, linkPairs, newSourceSetup, withNewSourceSetup } from './newSource';
import { CAMPANHA, PRODUTOS, VARIABLES, produto, sourceDraft, variableId } from './source-block.test-support';

const { symbols, definition } = sourceDraft([]);

describe('a Fonte nova no modo escolhido', () => {
  it('liga só variáveis lidas, lineares e visíveis na raiz a variáveis do dataset do mesmo tipo', () => {
    const pairs = linkPairs(symbols, VARIABLES[PRODUTOS]!);
    expect(pairs.map((pair) => [pair.symbol.name, pair.columns.map((column) => column.name)])).toEqual([
      ['nf_id', ['codigo', 'categoria']],
      ['cod_prod', ['codigo', 'categoria']],
      ['loja_id', ['estoque']],
      ['valor_item', ['preco']],
      ['categoria', ['codigo', 'categoria']],
    ]);
    // `pontos` is calculated and `meta` is inside a group: neither is offered; Produtos da campanha has no number.
    expect(linkPairs(symbols, VARIABLES[CAMPANHA]!).map((pair) => pair.symbol.name)).toEqual(['nf_id', 'cod_prod', 'categoria']);
  });

  it('diz o que falta: o par, a ligação e a ordenação do Múltiplo', () => {
    const pairs = linkPairs(symbols, VARIABLES[PRODUTOS]!);
    const variables = VARIABLES[PRODUTOS]!;
    expect(newSourceSetup({ mode: 'linear', ...EMPTY_CHOICES }, [], variables)).toEqual({ mode: 'linear' });
    expect(newSourceSetup({ mode: 'multiple', ...EMPTY_CHOICES }, [], variables)).toBe(NO_PAIR_MESSAGE);
    expect(newSourceSetup({ mode: 'filter', ...EMPTY_CHOICES }, pairs, variables)).toBe(CHOOSE_LINK_MESSAGE);
    // A dataset variable of another type is not a link.
    expect(newSourceSetup({ mode: 'filter', ...EMPTY_CHOICES, variable: 'loja_id', column: variableId(PRODUTOS, 'codigo') }, pairs, variables)).toBe(
      CHOOSE_LINK_MESSAGE,
    );
    const linked = { ...EMPTY_CHOICES, variable: 'cod_prod', column: variableId(PRODUTOS, 'codigo') };
    expect(newSourceSetup({ mode: 'filter', ...linked }, pairs, variables)).toEqual({
      mode: 'filter',
      link: { variable: 'cod_prod', column_variable_id: variableId(PRODUTOS, 'codigo') },
    });
    expect(newSourceSetup({ mode: 'multiple', ...linked }, pairs, variables)).toBe(CHOOSE_ORDER_MESSAGE);
    expect(newSourceSetup({ mode: 'multiple', ...linked, orderBy: variableId(PRODUTOS, 'preco'), direction: 'desc' }, pairs, variables)).toEqual({
      mode: 'multiple',
      link: { variable: 'cod_prod', column_variable_id: variableId(PRODUTOS, 'codigo') },
      order: { variable_id: variableId(PRODUTOS, 'preco'), direction: 'desc' },
    });
  });

  it('o nome da lista é o id do bloco, livre entre os nomes do workflow e os campos do próprio bloco', () => {
    const block = produto({ id: 'categoria', links: [] });
    const link = { variable: 'cod_prod', column_variable_id: variableId(PRODUTOS, 'codigo') };
    const order = { variable_id: variableId(PRODUTOS, 'preco'), direction: 'asc' as const };
    const multiple = withNewSourceSetup(block, { mode: 'multiple', link, order }, VARIABLES[PRODUTOS]!, definition);
    expect(multiple).toMatchObject({ mode: 'multiple', list_name: 'categoria_2', links: [link], order_by: [order], no_items: 'empty_list', row_limit: 10_000, current_record: 'exclude' });
    expect(withNewSourceSetup(block, { mode: 'linear' }, VARIABLES[PRODUTOS]!, definition)).toBe(block);
  });
});
