import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ITENS,
  PRODUTOS,
  PRODUTOS_2024,
  choose,
  currentSource,
  historico,
  precos,
  problem,
  produto,
  renderSource,
  scoped,
  simulateApi,
  sourceDraft,
  variableId,
} from './source-block.test-support';
import type { Schemas } from '../../../api';
import { analysisResponse } from '../../draft/analysis.test-support';
import type { MultipleSourceNode } from './sourceNode';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Waits for the catalog: the dataset select and the variables' sections. */
async function loaded() {
  await screen.findByRole('combobox', { name: scoped('Dataset') });
  await screen.findByRole('group', { name: 'Filtros' });
}

function currentMultiple(id = 'precos'): MultipleSourceNode {
  const node = currentSource(id);
  if (node.mode !== 'multiple') throw new Error(`o bloco Fonte ${id} não é Múltiplo`);
  return node;
}

/** The calculation `calc_pontos` reads `categoria`, the output of the Linear "Produto". */
const READS_CATEGORIA: Partial<Schemas['Analysis']> = { dependencies: [{ node_id: 'calc_pontos', reads: ['categoria', 'valor_item'] }] };

describe('bloco Fonte no modo Múltiplo', () => {
  it('oferece Linear | Múltiplo | Filtro, nesta ordem', async () => {
    simulateApi();
    renderSource();
    await loaded();
    expect(within(screen.getByRole('radiogroup', { name: /^Modo/ })).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['Linear', 'Múltiplo', 'Filtro']);
  });

  it('mostra os campos do Múltiplo na ordem da E8-18, com as ajudas e as saídas como campos da lista', async () => {
    simulateApi();
    renderSource({ id: 'precos', draft: sourceDraft([precos()]) });
    await loaded();

    expect(screen.getByRole('radio', { name: 'Múltiplo' })).toHaveAttribute('aria-checked', 'true');
    const listName = screen.getByRole('textbox', { name: scoped('Nome da lista') });
    expect(listName).toHaveValue('precos');
    expect(listName).toHaveAccessibleDescription('Na fórmula: precos[]');
    expect(screen.getByRole('group', { name: 'Ordenação' })).toHaveAccessibleDescription('Define a ordem dos itens da lista.');
    expect(screen.getByRole('combobox', { name: scoped('Sem itens') })).toHaveTextContent('Lista vazia');
    const limit = screen.getByRole('textbox', { name: scoped('Limite de itens por registro') });
    expect(limit).toHaveValue('10000');
    expect(limit).toHaveAccessibleDescription('Acima disso, o registro dá erro.');
    expect(screen.getByRole('checkbox', { name: /^preco\[\]/ })).toBeChecked();
    expect(screen.getByRole('list', { name: 'Campos da lista' })).toBeInTheDocument();
    // Only the Linear has these; "Registro atual" only over the batch source's dataset.
    expect(screen.queryByRole('combobox', { name: scoped('Sem correspondência') })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: scoped('Mais de uma linha') })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: scoped('Registro atual') })).not.toBeInTheDocument();

    // The order: Dataset; Nome da lista; Ligações; Filtros; Ordenação; Sem itens; Limite; Saída.
    const order = [
      screen.getByRole('combobox', { name: scoped('Dataset') }),
      listName,
      screen.getByRole('group', { name: 'Ligações' }),
      screen.getByRole('group', { name: 'Filtros' }),
      screen.getByRole('group', { name: 'Ordenação' }),
      screen.getByRole('combobox', { name: scoped('Sem itens') }),
      limit,
      screen.getByRole('group', { name: 'Saída' }),
    ];
    for (const [index, element] of order.slice(1).entries()) {
      expect(order[index]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('grava cada campo no rascunho no formato do contrato', async () => {
    simulateApi();
    const { user } = renderSource({ id: 'historico', draft: sourceDraft([historico()]) });
    await loaded();

    const listName = screen.getByRole('textbox', { name: scoped('Nome da lista') });
    await user.clear(listName);
    await user.type(listName, 'compras');
    expect(currentMultiple('historico').list_name).toBe('compras');

    await choose(user, scoped('Sem itens'), 'Gerar erro');
    expect(currentMultiple('historico').no_items).toBe('error');
    await choose(user, scoped('Sem itens'), 'Descartar o registro');
    expect(currentMultiple('historico').no_items).toBe('discard');

    const limit = screen.getByRole('textbox', { name: scoped('Limite de itens por registro') });
    await user.clear(limit);
    await user.type(limit, '250');
    expect(currentMultiple('historico').row_limit).toBe(250);

    await choose(user, scoped('Registro atual'), 'Incluir');
    expect(currentMultiple('historico').current_record).toBe('include');

    await user.click(screen.getByRole('checkbox', { name: /^cod_prod\[\]/ }));
    expect(currentMultiple('historico')).toEqual({
      ...historico(),
      list_name: 'compras',
      no_items: 'discard',
      row_limit: 250,
      current_record: 'include',
      outputs: [
        { variable_id: variableId(ITENS, 'valor_item'), name: 'valor_historico' },
        // The batch already has a `cod_prod`: the column checked by hand does not repeat the name (D380).
        { variable_id: variableId(ITENS, 'cod_prod'), name: 'cod_prod_2' },
      ],
    });
  });

  it('recusa no campo o limite fora de 1 a 10.000 e o nome da lista fora da regra, sem mudar o rascunho', async () => {
    simulateApi();
    const { user } = renderSource({ id: 'precos', draft: sourceDraft([precos()]) });
    await loaded();

    const limit = screen.getByRole('textbox', { name: scoped('Limite de itens por registro') });
    // Pasted whole: typed, each valid prefix ("1", "10"…) would go to the draft on the way.
    for (const text of ['0', '10001', '12,5', 'mil', '-5', '']) {
      await user.clear(limit);
      if (text !== '') await user.paste(text);
      expect(limit).toHaveAccessibleDescription(/Use um número inteiro de 1 a 10\.000\./);
      expect(currentMultiple().row_limit).toBe(10_000);
    }
    await user.clear(limit);
    await user.type(limit, '1');
    expect(currentMultiple().row_limit).toBe(1);
    await user.clear(limit);
    await user.type(limit, '10.000');
    expect(currentMultiple().row_limit).toBe(10_000);

    const listName = screen.getByRole('textbox', { name: scoped('Nome da lista') });
    await user.clear(listName);
    await user.type(listName, 'Preços');
    expect(screen.getByText(/Use de 1 a 63 caracteres/)).toBeInTheDocument();
    expect(currentMultiple().list_name).toBe('precos');
    await user.clear(listName);
    await user.type(listName, 'cod_prod');
    expect(screen.getByText('Já existe uma variável com este nome. Escolha outro.')).toBeInTheDocument();
  });

  it('esconde o Registro atual em outro dataset e o mostra no dataset da fonte do lote, com a ajuda', async () => {
    simulateApi();
    const { user } = renderSource({ id: 'precos', draft: sourceDraft([precos()]) });
    await loaded();
    expect(screen.queryByRole('combobox', { name: scoped('Registro atual') })).not.toBeInTheDocument();

    await choose(user, scoped('Dataset'), 'Itens NF · Tabela');
    const dialog = await screen.findByRole('dialog', { name: 'Trocar dataset' });
    await within(dialog).findByText(/O bloco passa a usar as variáveis/);
    await user.click(within(dialog).getByRole('button', { name: 'Trocar dataset' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    expect(currentMultiple()).toMatchObject({ mode: 'multiple', dataset_id: ITENS, list_name: 'precos', current_record: 'exclude' });
    const current = await screen.findByRole('combobox', { name: scoped('Registro atual') });
    expect(current).toHaveTextContent('Excluir');
    expect(current).toHaveAccessibleDescription('Excluir evita contar o registro corrente duas vezes.');
  });

  it('troca de dataset num Múltiplo mantendo os campos do Múltiplo', async () => {
    simulateApi();
    const { user } = renderSource({ id: 'precos', draft: sourceDraft([precos({ row_limit: 50, no_items: 'error' })]) });
    await loaded();

    await choose(user, scoped('Dataset'), 'Produtos 2024 · Excel');
    const dialog = await screen.findByRole('dialog', { name: 'Trocar dataset' });
    await within(dialog).findByText(/O bloco passa a usar as variáveis/);
    await user.click(within(dialog).getByRole('button', { name: 'Trocar dataset' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(currentMultiple()).toMatchObject({
      mode: 'multiple',
      dataset_id: PRODUTOS_2024,
      list_name: 'precos',
      row_limit: 50,
      no_items: 'error',
      links: [{ variable: 'cod_prod', column_variable_id: variableId(PRODUTOS_2024, 'codigo') }],
      order_by: [{ variable_id: variableId(PRODUTOS_2024, 'codigo'), direction: 'asc' }],
    });
  });

  it('logo depois de uma edição, a troca de modo espera a análise para saber quem lê as saídas', async () => {
    const simulated = simulateApi();
    let answer: (response: Response) => void = () => {};
    let analyses = 0;
    // The analysis of the edit answers only when the test says so, and then somebody reads `categoria`.
    vi.stubGlobal('fetch', async (request: Request) => {
      if (!new URL(request.url).pathname.endsWith('/draft/analysis')) return simulated(request);
      analyses++;
      return new Promise<Response>((resolve) => (answer = resolve));
    });
    const { user } = renderSource();
    await loaded();

    await user.type(screen.getByRole('textbox', { name: scoped('Nome do bloco') }), ' 2{Enter}');
    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    await waitFor(() => expect(analyses).toBe(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentSource().mode).toBe('linear');

    answer(
      new Response(JSON.stringify(analysisResponse(READS_CATEGORIA)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Trocar o modo' });
    expect(currentSource().mode).toBe('linear');
    await user.click(within(dialog).getByRole('button', { name: 'Trocar para Múltiplo' }));
    await waitFor(() => expect(currentSource().mode).toBe('multiple'));
  });

  it('logo depois de uma edição, sem ninguém lendo as saídas, a troca de modo acontece quando a análise responde', async () => {
    simulateApi();
    const { user } = renderSource();
    await loaded();

    await user.type(screen.getByRole('textbox', { name: scoped('Nome do bloco') }), ' 2{Enter}');
    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    await waitFor(() => expect(currentSource().mode).toBe('multiple'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('pede a confirmação para trocar Linear → Múltiplo quando as saídas são usadas, e não muda nada ao cancelar', async () => {
    simulateApi();
    const { user } = renderSource({ draft: sourceDraft([produto()], READS_CATEGORIA) });
    await loaded();

    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    let dialog = await screen.findByRole('dialog', { name: 'Trocar o modo' });
    expect(dialog).toHaveAccessibleDescription('As fórmulas que usam as saídas deste bloco vão mostrar problemas até você ajustá-las.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(currentSource().mode).toBe('linear');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Linear' })).toHaveFocus());

    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    dialog = await screen.findByRole('dialog', { name: 'Trocar o modo' });
    await user.click(within(dialog).getByRole('button', { name: 'Trocar para Múltiplo' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const node = currentSource();
    // The Linear's ordering and outputs stay (the outputs become the fields of the list); the defaults of the contract.
    expect(node).toEqual({
      id: 'produto',
      type: 'source',
      name: 'Produto',
      description: null,
      position: { x: 0, y: 0 },
      mode: 'multiple',
      dataset_id: PRODUTOS,
      list_name: 'produto',
      links: produto().links,
      filters: [],
      order_by: produto().order_by,
      no_items: 'empty_list',
      row_limit: 10_000,
      current_record: 'exclude',
      outputs: produto().outputs,
    });
    expect(screen.getByRole('textbox', { name: scoped('Nome da lista') })).toHaveValue('produto');
  });

  it('troca Linear → Múltiplo sem confirmação quando ninguém usa as saídas', async () => {
    simulateApi();
    const { user } = renderSource();
    await loaded();

    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentSource().mode).toBe('multiple');
  });

  it('sugere o nome da lista pelo id do bloco, sem repetir um nome do workflow', async () => {
    simulateApi();
    const { user } = renderSource({ draft: sourceDraft([produto({ outputs: [{ variable_id: variableId(PRODUTOS, 'categoria'), name: 'produto' }] })]) });
    await loaded();

    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    expect(currentMultiple('produto').list_name).toBe('produto_2');
  });

  it('não passa para o Múltiplo sem ligação', async () => {
    simulateApi();
    const { user } = renderSource({ draft: sourceDraft([produto({ links: [] })]) });
    await loaded();

    await user.click(screen.getByRole('radio', { name: 'Múltiplo' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Inclua uma ligação antes de usar o modo Múltiplo');
    expect(currentSource().mode).toBe('linear');
  });

  it('volta do Múltiplo para o Linear com a confirmação, mantendo a ordenação e a saída', async () => {
    simulateApi();
    const { user } = renderSource({
      id: 'precos',
      draft: sourceDraft([precos()], { dependencies: [{ node_id: 'calc_pontos', reads: ['precos', 'preco'] }] }),
    });
    await loaded();

    await user.click(screen.getByRole('radio', { name: 'Linear' }));
    const dialog = await screen.findByRole('dialog', { name: 'Trocar o modo' });
    await user.click(within(dialog).getByRole('button', { name: 'Trocar para Linear' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const node = currentSource('precos');
    expect(node).toMatchObject({ mode: 'linear', exists: null, no_match: 'error', multiple_rows: 'error', order_by: precos().order_by, outputs: precos().outputs });
    for (const field of ['list_name', 'no_items', 'row_limit', 'current_record']) expect(node).not.toHaveProperty(field);
  });

  it('no Múltiplo, a última ligação não sai', async () => {
    simulateApi();
    renderSource({ id: 'precos', draft: sourceDraft([precos()]) });
    await loaded();
    const remove = screen.getByRole('button', { name: 'Remover ligação (ligação 1)' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveAccessibleDescription(/O modo Múltiplo precisa de pelo menos uma ligação/);
  });

  it('mostra cada problema no campo certo, pelo path', async () => {
    simulateApi();
    renderSource({
      id: 'precos',
      draft: sourceDraft(
        [
          precos({
            links: [
              { variable: 'valor_compra', column_variable_id: variableId(PRODUTOS, 'preco') },
              { variable: 'meta', column_variable_id: variableId(PRODUTOS, 'preco') },
              { variable: 'pontos', column_variable_id: variableId(PRODUTOS, 'preco') },
            ],
            filters: [{ variable_id: variableId(PRODUTOS, 'categoria'), operator: '=', values: ['loja_id'], anchor: null }],
          }),
        ],
        {
          problems: [
            problem('multiple_in_link', 'valor_compra é um campo de lista: a ligação usa só variáveis lineares.', 'root.nodes[0].links[0].variable', 'precos'),
            problem('not_visible', 'meta existe, mas não é visível aqui.', 'root.nodes[0].links[1].variable', 'precos'),
            problem('link_to_calculated', 'pontos é calculada: a ligação usa só variáveis lidas.', 'root.nodes[0].links[2].variable', 'precos'),
            problem('filter_type_mismatch', 'categoria é texto e loja_id é inteiro.', 'root.nodes[0].filters[0].values[0]', 'precos'),
            problem('duplicate_name', 'precos já é uma variável do workflow.', 'root.nodes[0].list_name', 'precos'),
          ],
        },
      ),
    });
    await loaded();

    expect(screen.getByRole('combobox', { name: 'Variável do workflow (ligação 1)' })).toHaveAccessibleDescription(/valor_compra é um campo de lista/);
    expect(screen.getByRole('combobox', { name: 'Variável do workflow (ligação 2)' })).toHaveAccessibleDescription(/meta existe, mas não é visível aqui/);
    expect(screen.getByRole('combobox', { name: 'Variável do workflow (ligação 3)' })).toHaveAccessibleDescription(/pontos é calculada/);
    expect(screen.getByRole('combobox', { name: 'Valor (filtro 1)' })).toHaveAccessibleDescription(/categoria é texto e loja_id é inteiro\./);
    const listName = screen.getByRole('textbox', { name: scoped('Nome da lista') });
    expect(listName).toHaveAccessibleDescription(/precos já é uma variável do workflow\./);
    expect(listName).toHaveAttribute('aria-invalid', 'true');
    // None goes to the top of the panel.
    expect(screen.queryByRole('list', { name: 'Problemas' })).not.toBeInTheDocument();
  });

  it('mostra os problemas do Sem itens, do limite e do Registro atual nos campos', async () => {
    simulateApi();
    renderSource({
      id: 'historico',
      draft: sourceDraft([historico()], {
        problems: [
          problem('definition_invalid', 'Sem itens inválido.', 'root.nodes[0].no_items', 'historico'),
          problem('definition_invalid', 'Limite inválido.', 'root.nodes[0].row_limit', 'historico'),
          problem('definition_invalid', 'Registro atual inválido.', 'root.nodes[0].current_record', 'historico'),
        ],
      }),
    });
    await loaded();
    expect(screen.getByRole('combobox', { name: scoped('Sem itens') })).toHaveAccessibleDescription(/Sem itens inválido\./);
    expect(screen.getByRole('textbox', { name: scoped('Limite de itens por registro') })).toHaveAccessibleDescription(/Limite inválido\./);
    expect(screen.getByRole('combobox', { name: scoped('Registro atual') })).toHaveAccessibleDescription(/Registro atual inválido\./);
    expect(screen.queryByRole('list', { name: 'Problemas' })).not.toBeInTheDocument();
  });

  it('em só leitura, desabilita todos os campos do Múltiplo com o motivo', async () => {
    simulateApi();
    renderSource({ id: 'historico', draft: sourceDraft([historico()]), readOnly: true });
    await loaded();

    const reason = 'Você não tem permissão para editar este workflow';
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0);
    for (const name of [scoped('Nome da lista'), scoped('Limite de itens por registro')]) {
      const field = screen.getByRole('textbox', { name });
      expect(field).toBeDisabled();
      expect(field).toHaveAccessibleDescription(new RegExp(reason));
    }
    for (const name of [scoped('Sem itens'), scoped('Registro atual')]) {
      const field = screen.getByRole('combobox', { name });
      expect(field).toBeDisabled();
      expect(field).toHaveAccessibleDescription(new RegExp(reason));
    }
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled();
    for (const name of ['Incluir ligação', 'Incluir filtro', 'Incluir critério', 'Remover ligação (ligação 1)']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
    }
  });
});
