import { describe, expect, it } from 'vitest';
import type { Schemas } from '../../../api';
import {
  findSourceNode,
  linkCandidates,
  locateNode,
  parseRowLimit,
  readersOfSource,
  sourceNameCounts,
  suggestListName,
  toFilterMode,
  toLinearMode,
  toMultipleMode,
  updateSourceNode,
  variableNameCounts,
  withDataset,
} from './sourceNode';
import { PRODUTOS, PRODUTOS_2024, SEM_VARIAVEIS, VARIABLES, campanha, precos, produto, sourceDraft, variableId } from './source-block.test-support';

function withGroup(): Schemas['WorkflowDefinition'] {
  const definition = sourceDraft([campanha()]).definition;
  definition.root.nodes.push({
    id: 'grp_pontuacao',
    type: 'group',
    name: 'Pontuação',
    description: null,
    position: { x: 0, y: 0 },
    collapsed: false,
    nodes: [produto()],
    outputs: ['categoria'],
  });
  return definition;
}

describe('o bloco Fonte na definição', () => {
  it('acha o bloco e o caminho dele também dentro de um grupo', () => {
    const definition = withGroup();
    expect(locateNode(definition, 'produto')).toMatchObject({ path: 'root.nodes[2].nodes[0]', groups: ['grp_pontuacao'] });
    expect(locateNode(definition, 'campanha')).toMatchObject({ path: 'root.nodes[0]', groups: [] });
    expect(findSourceNode(definition, 'produto')?.name).toBe('Produto');
    expect(findSourceNode(definition, 'calc_pontos')).toBeNull();
  });

  it('muda o bloco dentro do grupo e mantém o resto como estava', () => {
    const definition = withGroup();
    const next = updateSourceNode(definition, 'produto', (node) => ({ ...node, name: 'Produto atual' }));
    expect(findSourceNode(next, 'produto')?.name).toBe('Produto atual');
    expect(next.root.nodes[0]).toBe(definition.root.nodes[0]);
    expect(updateSourceNode(definition, 'nada', (node) => node)).toBe(definition);
  });

  it('no Filtro, tira a ordenação, a saída e as políticas, e confere EXISTE', () => {
    const node = toFilterMode(produto());
    expect(node.mode).toBe('filter');
    expect(node.exists).toBe(true);
    for (const field of ['order_by', 'outputs', 'no_match', 'multiple_rows']) expect(node).not.toHaveProperty(field);
    expect(node.links).toEqual(produto().links);
  });

  it('no Linear, ganha a primeira variável como ordenação, todas como saída e "Gerar erro" nas políticas', () => {
    const node = toLinearMode(campanha(), VARIABLES[PRODUTOS]!);
    expect(node).toMatchObject({
      mode: 'linear',
      exists: null,
      no_match: 'error',
      multiple_rows: 'error',
      order_by: [{ variable_id: variableId(PRODUTOS, 'codigo'), direction: 'asc' }],
    });
    expect(node?.outputs.map((output) => output.name)).toEqual(['codigo', 'vigencia_inicio', 'categoria', 'preco', 'ativo', 'estoque', 'atualizado_em']);
    expect(toLinearMode(campanha(), [])).toBeNull();
  });

  it('ao trocar o dataset, usa as variáveis de mesmo nome e diz o que sai', () => {
    const node = produto({
      filters: [
        { variable_id: variableId(PRODUTOS, 'categoria'), operator: '=', values: ['"A"'], anchor: null },
        { variable_id: variableId(PRODUTOS, 'preco'), operator: '>', values: ['10'], anchor: null },
      ],
    });
    const change = withDataset(node, PRODUTOS_2024, VARIABLES[PRODUTOS]!, VARIABLES[PRODUTOS_2024]!);
    expect(change.node).toMatchObject({
      dataset_id: PRODUTOS_2024,
      links: [{ variable: 'cod_prod', column_variable_id: variableId(PRODUTOS_2024, 'codigo') }],
      filters: [{ variable_id: variableId(PRODUTOS_2024, 'categoria'), operator: '=', values: ['"A"'], anchor: null }],
      // `vigencia_inicio` is not there: the ordering gets the default.
      order_by: [{ variable_id: variableId(PRODUTOS_2024, 'codigo'), direction: 'asc' }],
      outputs: [{ variable_id: variableId(PRODUTOS_2024, 'categoria'), name: 'categoria' }],
    });
    expect(change.dropped).toEqual({ filters: 1, order: 1, outputs: 0 });
    expect(change.unlinked).toBe(0);
    expect(withDataset(node, SEM_VARIAVEIS, VARIABLES[PRODUTOS]!, []).node).toBeNull();
  });

  it('ao trocar o dataset, a variável de mesmo nome mas de outro tipo ou outras casas sai do bloco', () => {
    const node = produto({
      filters: [{ variable_id: variableId(PRODUTOS, 'estoque'), operator: '>', values: ['0'], anchor: null }],
      outputs: [
        { variable_id: variableId(PRODUTOS, 'categoria'), name: 'categoria' },
        { variable_id: variableId(PRODUTOS, 'preco'), name: 'preco' },
      ],
    });
    const change = withDataset(node, PRODUTOS_2024, VARIABLES[PRODUTOS]!, VARIABLES[PRODUTOS_2024]!);
    // `estoque` is text and `preco` has 4 places in Produtos 2024.
    expect(change.node?.filters).toEqual([]);
    expect((change.node?.mode === 'linear' ? change.node.outputs : undefined)).toEqual([{ variable_id: variableId(PRODUTOS_2024, 'categoria'), name: 'categoria' }]);
    expect(change.dropped).toEqual({ filters: 1, order: 1, outputs: 1 });
  });

  it('num Filtro, a ligação sem variável de mesmo nome fica e é contada', () => {
    const change = withDataset(campanha(), PRODUTOS, VARIABLES[PRODUTOS]!, VARIABLES[PRODUTOS]!);
    expect(change.unlinked).toBe(1);
    expect(change.node?.links).toEqual(campanha().links);
  });

  it('oferece à ligação só as variáveis lidas, lineares e visíveis, nunca as do próprio bloco', () => {
    const { symbols } = sourceDraft();
    expect(linkCandidates(symbols, 'campanha', []).map((symbol) => symbol.name)).toEqual(['nf_id', 'cod_prod', 'loja_id', 'valor_item', 'categoria']);
    expect(linkCandidates(symbols, 'produto', []).map((symbol) => symbol.name)).not.toContain('categoria');
    expect(linkCandidates(symbols, 'produto', ['grp_metas']).map((symbol) => symbol.name)).toContain('meta');
  });

  it('conta os nomes de variável do workflow, com a fonte do lote e as saídas das fontes', () => {
    const counts = variableNameCounts(withGroup());
    expect(counts.get('cod_prod')).toBe(1);
    expect(counts.get('categoria')).toBe(1);
    expect(counts.get('pontos')).toBe(1);
  });

  it('no Múltiplo, mantém a ordenação e a saída do Linear e ganha os padrões do contrato', () => {
    const node = toMultipleMode(produto(), VARIABLES[PRODUTOS]!, 'produto');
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
  });

  it('do Filtro para o Múltiplo, ganha a ordenação e a saída padrão; sem ligação ou sem variáveis, não vira Múltiplo', () => {
    const node = toMultipleMode(campanha(), VARIABLES[PRODUTOS]!, 'campanha');
    expect(node).toMatchObject({ mode: 'multiple', list_name: 'campanha', order_by: [{ variable_id: variableId(PRODUTOS, 'codigo'), direction: 'asc' }] });
    expect(node).not.toHaveProperty('exists');
    expect(toMultipleMode(produto({ links: [] }), VARIABLES[PRODUTOS]!, 'produto')).toBeNull();
    expect(toMultipleMode(produto(), [], 'produto')).toBeNull();
  });

  it('do Múltiplo para o Linear e o Filtro, tira os campos do Múltiplo', () => {
    const linear = toLinearMode(precos(), VARIABLES[PRODUTOS]!);
    expect(linear).toMatchObject({ mode: 'linear', order_by: precos().order_by, outputs: precos().outputs });
    const filter = toFilterMode(precos());
    for (const field of ['list_name', 'no_items', 'row_limit', 'current_record']) {
      expect(linear).not.toHaveProperty(field);
      expect(filter).not.toHaveProperty(field);
    }
  });

  it('conta a lista e os campos do Múltiplo entre os nomes, e sugere um nome de lista livre', () => {
    const definition = sourceDraft([produto(), precos()]).definition;
    const counts = sourceNameCounts(definition);
    expect(counts.get('precos')).toBe(1);
    expect(counts.get('preco')).toBe(1);
    expect(suggestListName(definition, 'produto')).toBe('produto');
    expect(suggestListName(definition, 'precos')).toBe('precos_2');
  });

  it('conta quem lê as saídas do bloco pelas dependências da análise', () => {
    const dependencies = [
      { node_id: 'calc_pontos', reads: ['preco'] },
      { node_id: 'td_faixa', reads: ['precos', 'valor_item'] },
      { node_id: 'calc_outro', reads: ['valor_item'] },
    ];
    expect(readersOfSource(precos(), [], dependencies)).toBe(2);
    expect(readersOfSource(campanha(), [], dependencies)).toBe(0);
  });

  it('lê o limite de itens por registro só de 1 a 10.000', () => {
    expect(parseRowLimit('1')).toBe(1);
    expect(parseRowLimit('250')).toBe(250);
    expect(parseRowLimit('10000')).toBe(10_000);
    expect(parseRowLimit('10.000')).toBe(10_000);
    for (const text of ['0', '10001', '10.001', '', '12,5', '1.5', '-1', 'mil', '1e3']) expect(parseRowLimit(text)).toBeNull();
  });
});
