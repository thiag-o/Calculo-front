import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../../api';
import { analysisResponse } from '../../draft/analysis.test-support';
import {
  ITENS,
  PRODUTOS,
  choose,
  currentDefinition,
  currentSource,
  problem,
  produto,
  renderSource,
  scoped,
  simulateApi,
  sourceDraft,
  variableId,
} from './source-block.test-support';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SLOW = { timeout: 4000 };
const WORKFLOW_A = '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const NOTA = '10000000-0000-5000-8000-000000000001';
const ITEM_SEQ = '10000000-0000-5000-8000-000000000002';
const PONTOS = '10000000-0000-5000-8000-000000000003';
const ELEGIVEL = '10000000-0000-5000-8000-000000000004';

/** The interface of the v1 of the workflow of origin (C2), with a key and an output of the same name. */
const INTERFACE: Schemas['ResultInterface'] = {
  workflow_id: WORKFLOW_A,
  workflow_name: 'Campanha de referência',
  version: 1,
  parameters: [],
  columns: [
    { variable_id: PONTOS, name: 'pontos', origin: 'output', type: 'decimal', scale: 2 },
    { variable_id: NOTA, name: 'nota_id', origin: 'key', type: 'integer', scale: null },
    { variable_id: ITEM_SEQ, name: 'item_seq', origin: 'key', type: 'integer', scale: null },
    { variable_id: ELEGIVEL, name: 'nota_id', origin: 'output', type: 'boolean', scale: null },
  ],
};

const ANA = { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' };
const ORIGIN: Schemas['WorkflowSummary'] = {
  id: WORKFLOW_A,
  name: 'Campanha de referência',
  objective: null,
  kind: 'batch',
  updated_at: '2026-12-01T12:00:00Z',
  updated_by: ANA,
  draft: { revision: 1, updated_at: '2026-12-01T12:00:00Z', updated_by: ANA, node_count: 1, problem_count: 0 },
  published_version: { number: 1, message: 'Primeira versão', published_at: '2026-12-09T12:00:00Z', published_by: ANA },
  open_version: null,
};

const declared = (alias: string): Schemas['WorkflowDependency'] => ({ alias, workflow_id: WORKFLOW_A, version: 1, parameters: [] });

function draft(node: Schemas['LinearSourceNode'], aliases: string[] = ['campanha'], changes: Partial<Schemas['Draft']> = {}) {
  const symbols = sourceDraft().symbols.concat({
    name: 'nota_id', type: 'integer', scale: null, cardinality: 'linear', list: null, origin: 'batch_source', node_id: null, group_id: null, scope: null,
  });
  const result = sourceDraft([node], {
    symbols,
    workflow_dependencies: aliases.map((alias) => ({
      alias, workflow_id: WORKFLOW_A, workflow_name: 'Campanha de referência', version: 1, latest_version: 1, newer_available: false,
    })),
    ...changes,
  });
  result.definition = { ...result.definition, schema_version: 8, dependencies: aliases.map(declared) };
  return result;
}

/** A Linear over the result of `campanha`, with its defaults. */
function onResult(changes: Partial<Schemas['LinearSourceNode']> = {}): Schemas['LinearSourceNode'] {
  return produto({
    dataset_id: null,
    dependency: 'campanha',
    links: [{ variable: 'nota_id', column_variable_id: NOTA }],
    order_by: [{ variable_id: NOTA, direction: 'asc' }],
    outputs: [{ variable_id: PONTOS, name: 'pontos_item' }],
    ...changes,
  });
}

/** The catalog, plus the result of a version; `failures` times it answers 500 first. The analysis keeps the draft's symbols. */
function api(source: Schemas['Draft'], failures = 0) {
  const simulated = simulateApi();
  let left = failures;
  const saved: Schemas['WorkflowDefinition'][] = [];
  const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  vi.stubGlobal('fetch', async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/result-interface')) {
      if (left > 0) {
        left -= 1;
        return response({ type: 'about:blank', title: 'Erro', status: 500, code: 'internal_error', detail: 'Erro.' }, 500);
      }
      return response(INTERFACE);
    }
    if (url.pathname === '/v1/workflows') {
      return response({ items: [ORIGIN], next_cursor: null });
    }
    if (url.pathname.endsWith('/draft/analysis')) {
      return response(analysisResponse({ symbols: source.symbols, workflow_dependencies: source.workflow_dependencies, problems: source.problems }));
    }
    if (request.method === 'PUT') saved.push(JSON.parse(await request.clone().text()).definition);
    return simulated(request);
  });
  return saved;
}

const section = (name: string) => screen.findByRole('group', { name }, SLOW);
const dialog = () => screen.getByRole('dialog', { name: 'Trocar origem' });
const radio = (name: string) => screen.getByRole('radio', { name });

async function toResult(user: ReturnType<typeof renderSource>['user'], alias = 'campanha') {
  await user.click(radio('Resultado de workflow'));
  await choose(user, scoped('Dependência'), new RegExp(`^${alias} ·`));
}

async function confirm(user: ReturnType<typeof renderSource>['user']) {
  // Read again on each try: the button is another element once it has no reason to be disabled.
  const button = () => within(dialog()).getByRole('button', { name: 'Trocar origem' });
  await waitFor(() => expect(button()).not.toHaveAttribute('aria-disabled', 'true'), SLOW);
  await user.click(button());
}

describe('bloco Fonte sobre o resultado de um workflow', () => {
  it('monta o bloco itens do roteiro: Múltiplo, nota_id → nota_id, ordem item_seq e saída pontos, sem dataset', async () => {
    const source = draft(produto({ id: 'itens', name: 'Itens', links: [], filters: [] }));
    const saved = api(source);
    const { user } = renderSource({ draft: source, id: 'itens' });
    await section('Saída');

    await toResult(user);
    expect(dialog()).toHaveTextContent('As ligações, os filtros, a ordem e as saídas desta fonte serão apagados.');
    await confirm(user);
    await section('Ligações');

    await user.click(await screen.findByRole('button', { name: 'Incluir ligação' }, SLOW));
    await choose(user, 'Variável do workflow (ligação 1)', 'nota_id · Inteiro');
    await choose(user, 'Variável do resultado (ligação 1)', 'nota_id · Inteiro');
    await user.click(radio('Múltiplo'));
    await choose(user, 'Variável (critério 1)', 'item_seq · Inteiro');
    for (const box of within(await screen.findByRole('list', { name: 'Campos da lista' }, SLOW)).getAllByRole('checkbox')) {
      const checked = box.getAttribute('aria-checked') === 'true';
      const wanted = box.closest('[role="group"][aria-label="Variável pontos"]') !== null;
      if (checked !== wanted) await user.click(box);
    }
    const name = screen.getByRole('textbox', { name: 'Nome no workflow (pontos)' });
    await user.clear(name);
    await user.type(name, 'pontos_item');

    const node = currentSource('itens');
    expect(node).toEqual({
      id: 'itens',
      type: 'source',
      name: 'Itens',
      description: null,
      position: { x: 0, y: 0 },
      mode: 'multiple',
      dataset_id: null,
      dependency: 'campanha',
      list_name: 'itens',
      links: [{ variable: 'nota_id', column_variable_id: NOTA }],
      filters: [],
      order_by: [{ variable_id: ITEM_SEQ, direction: 'asc' }],
      no_items: 'empty_list',
      row_limit: 10_000,
      current_record: 'exclude',
      outputs: [{ variable_id: PONTOS, name: 'pontos_item' }],
    });
    await waitFor(() => expect(saved.at(-1)?.root.nodes[0]).toEqual(node), { timeout: 8000 });
  }, 30_000);

  it('traz as colunas em dois grupos, a chave antes das saídas, com o nome repetido nos dois', async () => {
    const source = draft(onResult());
    api(source);
    const { user } = renderSource({ draft: source });
    const output = await section('Saída');

    const groups = within(output).getAllByRole('group').map((group) => group.getAttribute('aria-label'));
    expect(groups).toEqual(['Chave do registro', 'Variável nota_id', 'Variável item_seq', 'Saídas', 'Variável pontos', 'Variável nota_id']);

    await user.click(screen.getByRole('combobox', { name: 'Variável do resultado (ligação 1)' }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'nota_id · Inteiro',
      'item_seq · Inteiro',
      'pontos · Decimal',
      'nota_id · Booleano',
    ]);
    const list = screen.getByRole('listbox');
    expect(within(list).getAllByRole('group')).toHaveLength(2);
    expect(within(list).getByText('Chave do registro')).toBeInTheDocument();
    expect(within(list).getByText('Saídas')).toBeInTheDocument();
  });

  it('os textos de ajuda falam do resultado, e a Linear sem ligação não é tabela de parâmetros', async () => {
    const source = draft(onResult({ links: [] }));
    api(source);
    renderSource({ draft: source });
    await section('Ligações');

    expect(await screen.findByText('Nenhum filtro: todas as linhas do resultado entram.', {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('note', { name: 'Tabela de parâmetros' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Incluir ligação' })).toBeInTheDocument();
  });

  it('o clique no problema dependency_links_missing leva às ligações', async () => {
    const message = 'O bloco Produto usa o resultado de Campanha de referência sem nenhuma ligação. Ligue ao menos uma coluna.';
    const source = draft(onResult({ links: [] }), ['campanha'], {
      problems: [problem('dependency_links_missing', message, 'root.nodes[0].links', 'produto')],
    });
    api(source);
    const { user } = renderSource({ draft: source });
    const links = await section('Ligações');
    expect(within(links).getByText(message)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ir ao problema' }));

    await waitFor(() => expect(within(links).getByRole('button', { name: 'Incluir ligação' })).toHaveFocus(), SLOW);
  });

  it('a coluna que sumiu mostra o nome gravado ou "coluna removida", com o problema', async () => {
    const gone = '10000000-0000-5000-8000-0000000000ff';
    const message = 'A coluna usada em Produto não existe no resultado de Campanha de referência v1.';
    const source = draft(
      onResult({ order_by: [{ variable_id: gone, direction: 'asc' }], outputs: [{ variable_id: gone, name: 'antiga' }] }),
      ['campanha'],
      { problems: [problem('unknown_result_column', message, 'root.nodes[0].order_by[0].variable_id', 'produto')] },
    );
    api(source);
    renderSource({ draft: source });

    const output = await section('Saída');
    const old = within(output).getByRole('group', { name: 'Variável antiga' });
    expect(old).toHaveTextContent('antiga');
    expect(old).toHaveTextContent('coluna removida');
    expect(screen.getByRole('combobox', { name: 'Variável (critério 1)' })).toHaveTextContent('coluna removida');
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('dois apelidos para a mesma origem aparecem com nome e versão, e trocar entre eles não apaga nada', async () => {
    const before = onResult({ filters: [{ variable_id: NOTA, operator: '=', values: ['1'], anchor: null }] });
    const source = draft(before, ['campanha', 'anterior']);
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await user.click(screen.getByRole('combobox', { name: scoped('Dependência') }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'campanha · Campanha de referência · v1',
      'anterior · Campanha de referência · v1',
    ]);
    await user.click(screen.getByRole('option', { name: /^anterior/ }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentSource()).toEqual({ ...before, dependency: 'anterior' });
  });

  it('trocar para o apelido de outro workflow apaga', async () => {
    const source = draft(onResult(), ['campanha', 'outra']);
    source.definition.dependencies![1] = { ...declared('outra'), workflow_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e50' };
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await choose(user, scoped('Dependência'), /^outra ·/);
    expect(dialog()).toHaveTextContent('serão apagados');
    await confirm(user);

    expect(currentSource()).toMatchObject({ dependency: 'outra', links: [], filters: [] });
  });

  it('trocar de Dataset para Resultado: cancelar não muda nada; confirmar apaga e um desfazer volta tudo', async () => {
    const before = produto({ filters: [{ variable_id: variableId(PRODUTOS, 'categoria'), operator: '=', values: ['"A"'], anchor: null }] });
    const source = draft(before);
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Filtros');

    await toResult(user);
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    expect(currentSource()).toEqual(before);

    // Still on "Resultado de workflow": the dependency can be chosen again.
    await choose(user, scoped('Dependência'), /^campanha ·/);
    await confirm(user);
    expect(currentSource()).toMatchObject({
      dataset_id: null,
      dependency: 'campanha',
      links: [],
      filters: [],
      order_by: [{ variable_id: NOTA, direction: 'asc' }],
    });
    // Every column of the result comes out, each with a name nothing else in the workflow has.
    expect((currentSource() as Schemas['LinearSourceNode']).outputs.map((output) => output.name)).toEqual([
      'nota_id',
      'item_seq',
      'pontos_2',
      'nota_id_2',
    ]);

    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(currentSource()).toEqual(before);
    expect(radio('Dataset')).toHaveAttribute('aria-checked', 'true');
  });

  it('sem nada preenchido, troca sem perguntar', async () => {
    const source = draft(produto({ links: [], filters: [], order_by: [], outputs: [] }));
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Ligações');

    await toResult(user);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentSource()).toMatchObject({ dataset_id: null, dependency: 'campanha' });
  });

  it('do resultado de volta ao dataset também apaga, com o mesmo texto', async () => {
    const source = draft(onResult());
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await user.click(radio('Dataset'));
    await choose(user, scoped('Dataset'), 'Itens NF · Tabela');
    expect(dialog()).toHaveTextContent('serão apagados');
    await confirm(user);

    expect(currentSource()).toMatchObject({ dataset_id: ITENS, dependency: null, links: [] });
  });

  it('a interface que falha mostra o erro, sem perder o gravado, e Tentar de novo carrega', async () => {
    const node = onResult();
    const source = draft(node);
    api(source, 1);
    const { user } = renderSource({ draft: source });

    expect(await screen.findByText(/Não foi possível carregar as colunas do resultado\./, {}, SLOW)).toBeInTheDocument();
    expect(currentSource()).toEqual(node);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await section('Saída')).toBeInTheDocument();
    expect(currentSource()).toEqual(node);
  });

  it('o "Registro atual" não aparece quando a fonte do lote e o bloco leem origens diferentes, ambas sem dataset', async () => {
    const node: Schemas['MultipleSourceNode'] = {
      id: 'produto', type: 'source', name: 'Produto', description: null, position: { x: 0, y: 0 }, mode: 'multiple',
      dataset_id: null, dependency: 'campanha', list_name: 'itens', links: [{ variable: 'nota_id', column_variable_id: NOTA }], filters: [],
      order_by: [{ variable_id: NOTA, direction: 'asc' }], no_items: 'empty_list', row_limit: 10_000, current_record: 'exclude',
      outputs: [{ variable_id: PONTOS, name: 'pontos_item' }],
    };
    const source = draft(onResult(), ['campanha', 'anterior']);
    source.definition.root.nodes[0] = node;
    source.definition.root.batch_source = { ...source.definition.root.batch_source!, dataset_id: null, dependency: 'anterior' };
    api(source);
    renderSource({ draft: source });
    await section('Saída');

    expect(screen.queryByRole('combobox', { name: scoped('Registro atual') })).not.toBeInTheDocument();
  });

  it('sem nenhuma dependência, diz isso e oferece Adicionar dependência', async () => {
    const source = draft(produto(), []);
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await user.click(radio('Resultado de workflow'));
    expect(screen.getByText('Nenhuma dependência declarada.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Adicionar dependência' }));

    const adding = screen.getByRole('dialog', { name: 'Adicionar dependência' });
    await user.click(await within(adding).findByRole('button', { name: /Campanha de referência/ }, SLOW));

    // The new one comes chosen: the block is filled, so it asks first.
    expect(await screen.findByRole('dialog', { name: 'Trocar origem' }, SLOW)).toBeInTheDocument();
    await confirm(user);
    expect(currentSource()).toMatchObject({ dataset_id: null, dependency: 'campanha' });
    expect(currentDefinition().dependencies).toEqual([declared('campanha')]);
  });

  it('cancelar o Adicionar dependência não muda nada', async () => {
    const source = draft(produto(), []);
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await user.click(radio('Resultado de workflow'));
    await user.click(screen.getByRole('button', { name: 'Adicionar dependência' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentSource()).toEqual(produto());
  });

  it('trocar o modo mantém a dependência', async () => {
    const source = draft(onResult());
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await user.click(radio('Filtro'));

    await waitFor(() => expect(currentSource().mode).toBe('filter'), SLOW);
    expect(currentSource()).toMatchObject({ dataset_id: null, dependency: 'campanha' });
  });

  const multipleOnDataset: Schemas['MultipleSourceNode'] = {
    id: 'produto', type: 'source', name: 'Produto', description: null, position: { x: 0, y: 0 }, mode: 'multiple',
    dataset_id: PRODUTOS, list_name: 'precos', links: [{ variable: 'cod_prod', column_variable_id: variableId(PRODUTOS, 'codigo') }],
    filters: [], order_by: [{ variable_id: variableId(PRODUTOS, 'vigencia_inicio'), direction: 'desc' }], no_items: 'error',
    row_limit: 50, current_record: 'include', outputs: [{ variable_id: variableId(PRODUTOS, 'preco'), name: 'preco' }],
  };

  function withNode(node: Schemas['SourceNode']) {
    const source = draft(onResult());
    source.definition.root.nodes[0] = node;
    return source;
  }

  const confirmButton = () => within(dialog()).getByRole('button', { name: 'Trocar origem' });

  it('no Múltiplo, a troca pede a primeira ligação e a ordenação, e a saída recomeça', async () => {
    const source = withNode(multipleOnDataset);
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await toResult(user);
    await within(dialog()).findByRole('combobox', { name: 'Variável do workflow' }, SLOW);
    expect(dialog()).toHaveTextContent('serão apagados');
    expect(confirmButton()).toHaveAccessibleDescription(/Escolha a ligação/);
    await choose(user, 'Variável do workflow', 'nota_id · Inteiro');
    expect(confirmButton()).toHaveAccessibleDescription(/Escolha a ordenação/);
    await choose(user, 'Variável', 'item_seq · Inteiro');
    await confirm(user);

    expect(currentSource()).toEqual({
      ...multipleOnDataset,
      dataset_id: null,
      dependency: 'campanha',
      links: [{ variable: 'nota_id', column_variable_id: NOTA }],
      order_by: [{ variable_id: ITEM_SEQ, direction: 'asc' }],
      outputs: [
        { variable_id: NOTA, name: 'nota_id' },
        { variable_id: ITEM_SEQ, name: 'item_seq' },
        { variable_id: PONTOS, name: 'pontos_2' },
        { variable_id: ELEGIVEL, name: 'nota_id_2' },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(currentSource()).toEqual(multipleOnDataset);
  });

  it('no Filtro, a troca do resultado para o dataset pede só a ligação', async () => {
    const node: Schemas['FilterSourceNode'] = {
      id: 'produto', type: 'source', name: 'Produto', description: null, position: { x: 0, y: 0 }, mode: 'filter',
      dataset_id: null, dependency: 'campanha', links: [{ variable: 'nota_id', column_variable_id: NOTA }], filters: [], exists: false,
    };
    const source = withNode(node);
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Ligações');

    await user.click(radio('Dataset'));
    await choose(user, scoped('Dataset'), 'Itens NF · Tabela');
    await within(dialog()).findByRole('combobox', { name: 'Variável do workflow' }, SLOW);
    expect(within(dialog()).queryByRole('group', { name: 'Ordenação' })).not.toBeInTheDocument();
    await choose(user, 'Variável do workflow', 'cod_prod · Texto');
    await choose(user, 'Variável do dataset', 'cod_prod · Texto');
    await confirm(user);

    expect(currentSource()).toEqual({
      ...node,
      dataset_id: ITENS,
      dependency: null,
      links: [{ variable: 'cod_prod', column_variable_id: variableId(ITENS, 'cod_prod') }],
    });
  });

  it('sem par do mesmo tipo, a troca não acontece e o diálogo diz por quê', async () => {
    const source = withNode(multipleOnDataset);
    source.symbols = source.symbols.filter((symbol) => symbol.type === 'text');
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await toResult(user);
    const message = 'Nenhuma variável do registro combina com as colunas deste resultado.';
    await waitFor(() => expect(confirmButton()).toHaveAccessibleDescription(message), SLOW);
    expect(confirmButton()).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog()).getAllByText(message).length).toBeGreaterThan(0);
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    expect(currentSource()).toEqual(multipleOnDataset);
  });

  it.each(['Linear', 'Múltiplo'])(
    'de Filtro para %s, a chave e a saída de mesmo nome no resultado não repetem o nome na saída do bloco',
    async (mode) => {
      const source = withNode({
        id: 'produto', type: 'source', name: 'Produto', description: null, position: { x: 0, y: 0 }, mode: 'filter',
        dataset_id: null, dependency: 'campanha', links: [{ variable: 'nota_id', column_variable_id: NOTA }], filters: [], exists: true,
      });
      api(source);
      const { user } = renderSource({ draft: source });
      await section('Ligações');

      // The radio waits, with the reason, for the columns of the result.
      await waitFor(() => expect(radio(mode)).not.toBeDisabled(), SLOW);
      await user.click(radio(mode));
      await waitFor(() => expect(currentSource().mode).not.toBe('filter'), SLOW);

      expect(currentSource()).toMatchObject({
        outputs: [
          { variable_id: NOTA, name: 'nota_id' },
          { variable_id: ITEM_SEQ, name: 'item_seq' },
          { variable_id: PONTOS, name: 'pontos_2' },
          { variable_id: ELEGIVEL, name: 'nota_id_2' },
        ],
      });
    },
  );

  it('marcar à mão a segunda coluna de mesmo nome não repete o nome na saída: ganha o sufixo (D380)', async () => {
    const source = draft({ ...onResult(), outputs: [{ variable_id: NOTA, name: 'nota_id' }] });
    api(source);
    const { user } = renderSource({ draft: source });
    const output = await section('Saída');

    // The columns of the result arrive after the section: the key `nota_id` and the output of the same name.
    const groups = () => within(output).queryAllByRole('group', { name: 'Variável nota_id' });
    await waitFor(() => expect(groups()).toHaveLength(2), SLOW);
    const [, second] = groups();
    await user.click(within(second!).getByRole('checkbox'));

    expect(currentSource()).toMatchObject({
      outputs: [
        { variable_id: NOTA, name: 'nota_id' },
        { variable_id: ELEGIVEL, name: 'nota_id_2' },
      ],
    });
  });

  it('com o apelido sem versão, o diálogo de troca diz o que fazer, sem Tentar de novo, e não confirma', async () => {
    const before = produto();
    const source = draft(before);
    source.definition.dependencies![0] = { ...declared('campanha'), version: null };
    api(source);
    const { user } = renderSource({ draft: source });
    await section('Saída');

    await toResult(user);

    const message = 'A dependência campanha está sem versão. Escolha a versão no painel Dependências ou troque a origem.';
    expect(within(dialog()).getAllByText(message).length).toBeGreaterThan(0);
    expect(within(dialog()).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    const button = within(dialog()).getByRole('button', { name: 'Trocar origem' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(message);
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    expect(currentSource()).toEqual(before);
  });
});
