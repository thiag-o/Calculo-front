import { cleanup, screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { PRODUTOS, choose, currentSource, problem, produto, renderSource, simulateApi, sourceDraft, variableId } from '../source-block/source-block.test-support';
import type { SourceNode } from '../source-block/sourceNode';

// The value of a Source block filter (E8-20): "Valor | Variável | Data relativa", the variables of the record of the type,
// "Nos últimos N dias antes de …" with "Hoje" or a date parameter, what goes to the draft and the problems on the field.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// The first sight of the field waits for the catalog (two requests) and renders the whole filter list: with the machine busy (the
// whole suite, the e2e) the 1 s default of `findBy*` ran out (F169, F174, F175, F178, F180). No global change (D12).
const SLOW = { timeout: 4000 };

type SourceFilter = SourceNode['filters'][number];

function symbol(name: string, type: Schemas['DataType'] | null, origin: Schemas['SymbolOrigin'], nodeId: string | null = null, groupId: string | null = null): Schemas['Symbol'] {
  return {
    name,
    type,
    scale: type === 'decimal' ? 2 : null,
    cardinality: type === null ? 'multiple' : 'linear',
    list: null,
    origin,
    node_id: nodeId,
    group_id: groupId,
    scope: null,
  };
}

/** What the analysis says can be read where "Produto" is, and what cannot (calculated, its own, inside a group, a list). */
const SYMBOLS: Schemas['Symbol'][] = [
  symbol('nf_id', 'text', 'batch_source'),
  symbol('cod_prod', 'text', 'batch_source'),
  symbol('loja_id', 'integer', 'batch_source'),
  symbol('valor_item', 'decimal', 'batch_source'),
  symbol('emissao', 'date', 'batch_source'),
  symbol('data_corte', 'date', 'input'),
  symbol('categoria', 'text', 'source', 'produto'),
  symbol('pontos', 'decimal', 'calculation', 'calc_pontos'),
  symbol('meta', 'decimal', 'source', 'fonte_meta', 'grp_metas'),
  symbol('pontuacoes', null, 'source', 'pontuacoes'),
];

function parameter(name: string, type: Schemas['ParameterType'], changes: Partial<Schemas['WorkflowParameter']> = {}): Schemas['WorkflowParameter'] {
  return { name, type, required: false, list: false, scale: null, default: null, allowed_values: null, description: null, ...changes };
}

const PARAMETERS = [
  parameter('periodo', 'period', { required: true }),
  parameter('data_base', 'date'),
  parameter('datas', 'date', { list: true }),
  parameter('meta_minima', 'decimal', { scale: 2 }),
];

const filter = (name: string, operator: SourceFilter['operator'], values: string[], anchor: string | null = null): SourceFilter => ({
  variable_id: variableId(PRODUTOS, name),
  operator,
  values,
  anchor,
});

/** The Source block "Produto" with these filters, over the symbols and parameters above. */
function withFilters(filters: SourceFilter[], problems: Schemas['WorkflowProblem'][] = []): Schemas['Draft'] {
  const draft = sourceDraft([produto({ filters })], { problems, symbols: SYMBOLS });
  return { ...draft, definition: { ...draft.definition, parameters: PARAMETERS } };
}

const filters = () => currentSource().filters;
const kind = (number = 1) => screen.getByRole('radiogroup', { name: `Comparar com (filtro ${number})` });
const listed = () => screen.getAllByRole('option').map((option) => option.querySelector('.fc-suggestions-label')?.textContent);

async function chooseKind(user: UserEvent, label: string, number = 1) {
  await user.click(within(kind(number)).getByRole('radio', { name: label }));
}

describe('filtro do bloco Fonte com variável do registro', () => {
  it('Variável busca só as variáveis lidas e visíveis do tipo, inteiro e decimal juntos, e guarda o nome', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('preco', '>', ['10'])]) });
    expect(await screen.findByRole('textbox', { name: 'Valor (filtro 1)' }, SLOW)).toHaveValue('10');
    expect(within(kind()).getByRole('radio', { name: 'Valor' })).toHaveAttribute('aria-checked', 'true');

    await chooseKind(user, 'Variável');
    // The fixed value goes; the name is picked.
    expect(filters()).toEqual([filter('preco', '>', [''])]);
    const field = screen.getByRole('combobox', { name: 'Valor (filtro 1)' });
    expect(within(kind()).getByRole('radio', { name: 'Variável' })).toHaveAttribute('aria-checked', 'true');

    await user.click(field);
    // A decimal: the integer and the decimal read before the block; not the texts, the calculated one, the block's own
    // output, the one inside a group nor the list.
    expect(screen.getByRole('listbox', { name: 'Variáveis (Valor, filtro 1)' })).toBeInTheDocument();
    expect(listed()).toEqual(['loja_id', 'valor_item']);
    expect(screen.getByRole('option', { name: /^loja_id/ })).toHaveTextContent('Inteiro');

    await user.type(field, 'val');
    expect(listed()).toEqual(['valor_item']);
    await user.keyboard('{Enter}');
    expect(filters()).toEqual([filter('preco', '>', ['valor_item'])]);
    expect(field).toHaveValue('valor_item');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('numa data, só as datas; num inteiro, também os decimais; e diz quando nenhuma serve', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('vigencia_inicio', '>=', ['emissao']), filter('estoque', '=', ['loja_id']), filter('ativo', '=', [''])]) });
    // A name in the values is a variable of the record: the row opens on "Variável".
    const date = await screen.findByRole('combobox', { name: 'Valor (filtro 1)' }, SLOW);
    expect(date).toHaveValue('emissao');
    expect(within(kind(1)).getByRole('radio', { name: 'Variável' })).toHaveAttribute('aria-checked', 'true');

    await user.clear(date);
    expect(listed()).toEqual(['emissao', 'data_corte']);
    await user.click(screen.getByRole('option', { name: /^data_corte/ }));
    expect(filters()[0]?.values).toEqual(['data_corte']);

    await user.clear(screen.getByRole('combobox', { name: 'Valor (filtro 2)' }));
    expect(listed()).toEqual(['loja_id', 'valor_item']);
    await user.keyboard('{Escape}');

    await chooseKind(user, 'Variável', 3);
    expect(screen.getByRole('combobox', { name: 'Valor (filtro 3)' })).toHaveAccessibleDescription('Nenhuma variável lida e visível aqui é do tipo Booleano.');
  });

  it('no ENTRE, De e Até são variáveis; EM e os de nulo voltam ao valor fixo', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('estoque', 'between', ['', ''])]) });
    await screen.findByRole('textbox', { name: 'De (filtro 1)' }, SLOW);
    await chooseKind(user, 'Variável');

    await user.type(screen.getByRole('combobox', { name: 'De (filtro 1)' }), 'loja_id');
    await user.type(screen.getByRole('combobox', { name: 'Até (filtro 1)' }), 'valor_item');
    expect(filters()).toEqual([filter('estoque', 'between', ['loja_id', 'valor_item'])]);

    // A variable of the record does not go in EM: the value starts over, fixed.
    await choose(user, 'Operador (filtro 1)', 'EM (lista)');
    expect(filters()).toEqual([filter('estoque', 'in', [''])]);
    expect(within(kind()).getByRole('radio', { name: 'Valor' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('textbox', { name: 'Valor 1 (filtro 1)' })).toBeInTheDocument();
  });

  it('o que não é nome fica só no campo, com o motivo', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('preco', '=', ['valor_item'])]) });
    const field = await screen.findByRole('combobox', { name: 'Valor (filtro 1)' }, SLOW);
    await user.clear(field);
    await user.type(field, 'Valor Item');
    expect(field).toHaveAccessibleDescription(/Use o nome de uma variável, como cliente_id\. Enquanto o campo tiver erro, a mudança não é salva\./);
    expect(filters()[0]?.values).toEqual(['']);
  });

  it('mostra no campo cada problema da variável do registro', async () => {
    const cases: [Schemas['ProblemCode'], string, string][] = [
      ['link_to_calculated', 'pontos', 'pontos é calculada: um filtro só usa variáveis lidas.'],
      ['not_visible', 'meta', 'meta existe, mas não é visível aqui. Ela está dentro do grupo Metas.'],
      ['unknown_variable', 'valor_itme', 'valor_itme não existe. Você quis dizer valor_item?'],
      ['filter_type_mismatch', 'cod_prod', 'cod_prod é Texto, e a variável do filtro é Decimal.'],
      ['multiple_in_link', 'pontuacoes', 'pontuacoes é uma lista: o filtro usa uma variável linear.'],
    ];
    for (const [code, name, message] of cases) {
      simulateApi();
      renderSource({ draft: withFilters([filter('preco', '=', [name])], [problem(code, message, 'root.nodes[0].filters[0].values[0]', 'produto')]) });
      const field = await screen.findByRole('combobox', { name: 'Valor (filtro 1)' }, SLOW);
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(field).toHaveAccessibleDescription(message);
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

describe('filtro do bloco Fonte com data relativa', () => {
  it('Data relativa grava "Nos últimos 30 dias antes de Hoje" e explica a janela', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('vigencia_inicio', '>=', ['DATA(2026, 1, 1)'])]) });
    await screen.findByLabelText('Valor (filtro 1)', undefined, SLOW);

    await chooseKind(user, 'Data relativa');
    expect(filters()).toEqual([filter('vigencia_inicio', 'last_days', ['30'], 'now')]);
    // The sentence takes the place of the operator.
    expect(screen.queryByRole('combobox', { name: 'Operador (filtro 1)' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nos últimos (filtro 1)' })).toHaveValue('30');
    expect(screen.getByRole('combobox', { name: 'Dias antes de (filtro 1)' })).toHaveTextContent('Hoje');
    expect(screen.getByText('Da data − 30 dias até a véspera.')).toBeInTheDocument();

    const days = screen.getByRole('textbox', { name: 'Nos últimos (filtro 1)' });
    await user.clear(days);
    await user.type(days, '1');
    expect(filters()[0]?.values).toEqual(['1']);
    expect(screen.getByText('Da data − 1 dia até a véspera.')).toBeInTheDocument();

    // Back to a fixed value: the operator returns to "=", without the anchor.
    await chooseKind(user, 'Valor');
    expect(filters()).toEqual([filter('vigencia_inicio', '=', [''])]);
    expect(screen.getByRole('combobox', { name: 'Operador (filtro 1)' })).toBeInTheDocument();
  });

  it('com @periodo.inicio, envia {"operator": "last_days", "values": ["30"], "anchor": "@periodo.inicio"}', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('vigencia_inicio', '>=', [''])]) });
    await screen.findByLabelText('Valor (filtro 1)', undefined, SLOW);
    await chooseKind(user, 'Data relativa');

    await user.click(screen.getByRole('combobox', { name: 'Dias antes de (filtro 1)' }));
    // "Hoje" and the parameters that are one date: a period by its parts, a date; not a list of dates nor a number.
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual(['Hoje', '@periodo.inicio', '@periodo.fim', '@data_base']);
    await user.click(screen.getByRole('option', { name: '@periodo.inicio' }));

    const sent = filters()[0];
    expect(sent).toEqual({ variable_id: variableId(PRODUTOS, 'vigencia_inicio'), operator: 'last_days', values: ['30'], anchor: '@periodo.inicio' });
    expect(JSON.stringify({ operator: sent?.operator, values: sent?.values, anchor: sent?.anchor })).toBe(
      '{"operator":"last_days","values":["30"],"anchor":"@periodo.inicio"}',
    );
    expect(screen.getByText('Da data − 30 dias até a véspera.')).toBeInTheDocument();
  });

  it('recusa N fora de 1 a 3.650 no campo, sem gravar', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('vigencia_inicio', 'last_days', ['30'], 'now')]) });
    const days = await screen.findByRole('textbox', { name: 'Nos últimos (filtro 1)' }, SLOW);
    const refusal = /Use um número inteiro de dias de 1 a 3\.650\. Enquanto o campo tiver erro, a mudança não é salva\./;

    for (const typed of ['0', '3651', '3.651', '1,5', '-2', 'trinta']) {
      await user.clear(days);
      await user.type(days, typed);
      expect(days).toHaveAccessibleDescription(refusal);
      expect(days).toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByText(/até a véspera/)).not.toBeInTheDocument();
    }
    // Clearing went to the draft (the analysis says it is missing); none of the refused ones did.
    expect(filters()[0]?.values).toEqual(['']);

    await user.clear(days);
    await user.type(days, '3.650');
    expect(days).not.toHaveAttribute('aria-invalid');
    expect(filters()[0]?.values).toEqual(['3650']);
    expect(screen.getByText('Da data − 3.650 dias até a véspera.')).toBeInTheDocument();
  });

  it('só oferece a data relativa em colunas de data e de data e hora', async () => {
    simulateApi();
    const { user } = renderSource({ draft: withFilters([filter('preco', '=', ['']), filter('atualizado_em', 'last_days', ['7'], 'now')]) });
    await screen.findByRole('textbox', { name: 'Valor (filtro 1)' }, SLOW);
    expect(within(kind(1)).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Valor', 'Variável']);
    expect(within(kind(2)).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Valor', 'Variável', 'Data relativa']);
    expect(within(kind(2)).getByRole('radio', { name: 'Data relativa' })).toHaveAttribute('aria-checked', 'true');

    // Another date keeps the relative date; a text does not take it: back to "=", with no anchor.
    await choose(user, 'Variável (filtro 2)', 'vigencia_inicio · Data');
    expect(filters()[1]).toEqual(filter('vigencia_inicio', 'last_days', ['7'], 'now'));
    await choose(user, 'Variável (filtro 2)', 'categoria · Texto');
    expect(filters()[1]).toEqual(filter('categoria', '=', ['']));
    expect(within(kind(2)).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Valor', 'Variável']);
  });

  it('um filtro de data relativa sem anchor (a API deixa a chave de fora) é o mesmo que nulo: sem opção vazia na lista', async () => {
    simulateApi();
    const { variable_id, operator, values } = filter('vigencia_inicio', 'last_days', ['30']);
    const { user } = renderSource({ draft: withFilters([{ variable_id, operator, values }]) });
    const anchor = await screen.findByRole('combobox', { name: 'Dias antes de (filtro 1)' }, SLOW);
    expect(anchor).toHaveTextContent('Escolha a data');

    await user.click(anchor);
    const options = screen.getAllByRole('option').map((option) => option.textContent?.trim());
    expect(options).toContain('Hoje');
    expect(options.every((text) => text !== undefined && text !== '' && text !== 'undefined')).toBe(true);
    expect(options).toHaveLength(new Set(options).size);
  });

  it('mostra no campo os problemas dos dias, da âncora e do operador', async () => {
    simulateApi();
    renderSource({
      draft: withFilters(
        [
          filter('vigencia_inicio', 'last_days', ['30'], '@meta_minima'),
          filter('vigencia_inicio', 'last_days', ['30'], '@periodo'),
          filter('vigencia_inicio', 'last_days', ['30'], '@perido.inicio'),
          filter('categoria', 'last_days', ['30'], 'now'),
        ],
        [
          problem('parameter_type_mismatch', '@meta_minima é Decimal: a âncora é uma data.', 'root.nodes[0].filters[0].anchor', 'produto'),
          problem('period_without_part', '@periodo é um período: use @periodo.inicio ou @periodo.fim.', 'root.nodes[0].filters[1].anchor', 'produto'),
          problem('unknown_parameter', '@perido não existe entre os parâmetros. Você quis dizer @periodo?', 'root.nodes[0].filters[2].anchor', 'produto'),
          problem('filter_type_mismatch', 'A data relativa só vale em datas.', 'root.nodes[0].filters[3].operator', 'produto'),
        ],
      ),
    });
    const anchor = (number: number) => screen.getByRole('combobox', { name: `Dias antes de (filtro ${number})` });
    expect(await screen.findByRole('combobox', { name: 'Dias antes de (filtro 1)' }, SLOW)).toHaveAccessibleDescription('@meta_minima é Decimal: a âncora é uma data.');
    // An anchor the list does not offer stays on screen, with its problem.
    expect(anchor(1)).toHaveTextContent('@meta_minima');
    expect(anchor(2)).toHaveAccessibleDescription('@periodo é um período: use @periodo.inicio ou @periodo.fim.');
    expect(anchor(3)).toHaveAccessibleDescription('@perido não existe entre os parâmetros. Você quis dizer @periodo?');
    expect(kind(4)).toHaveAccessibleDescription('A data relativa só vale em datas.');
  });

  it('em só leitura, o seletor e os campos ficam desabilitados', async () => {
    simulateApi();
    renderSource({ readOnly: true, draft: withFilters([filter('vigencia_inicio', 'last_days', ['30'], 'now'), filter('preco', '=', ['valor_item'])]) });
    expect(await screen.findByRole('textbox', { name: 'Nos últimos (filtro 1)' }, SLOW)).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Dias antes de (filtro 1)' })).toBeDisabled();
    for (const radio of within(kind(1)).getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Valor (filtro 2)' })).toBeDisabled();
  });
});
