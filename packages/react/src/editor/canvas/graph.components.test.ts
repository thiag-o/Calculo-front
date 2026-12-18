import { describe, expect, it } from 'vitest';
import { componentDraft, instance } from '../component-instance/node/node.test-support';
import { canvasGraph, readersOf } from './graph';

function graphOf(draft = componentDraft(), previous = null as ReturnType<typeof canvasGraph> | null) {
  return canvasGraph(draft.definition, draft.symbols, draft.dependencies, previous, draft.groups);
}

describe('canvasGraph: componente', () => {
  it('o componente é uma visão própria, no lugar dele na ordem da árvore, com as portas da interface e os tipos', () => {
    const graph = graphOf();
    expect(graph.order).toEqual(['grp_pontuacao', 'calc_bonus']);
    expect(graph.blocks.map((view) => view.block.id)).toEqual(['calc_bonus']);
    const [view] = graph.components;
    expect(view).toMatchObject({ parent: null, hidden: false });
    expect(view!.reads).toEqual([
      { handle: 'in:categoria', label: 'categoria', type: 'text' },
      { handle: 'in:valor_item', label: 'valor_item', type: 'decimal(2)' },
      { handle: 'in:quantidade', label: 'quantidade', type: 'integer' },
      { handle: 'in:uf', label: 'uf', type: 'text' },
      { handle: 'in:teto_pontos_item', label: 'teto_pontos_item', type: 'decimal(2)' },
    ]);
    expect(view!.outputs).toEqual([
      { handle: 'out:elegivel', label: 'elegivel', type: 'boolean' },
      { handle: 'out:pontos', label: 'pontos', type: 'decimal(2)' },
    ]);
  });

  it('as entradas ligam às variáveis e as saídas, a quem as usa', () => {
    const links = graphOf().links.map((link) => `${link.source}.${link.sourceHandle} -> ${link.target}.${link.targetHandle}`);
    expect(links).toEqual([
      '@inputs.var:categoria -> grp_pontuacao.in:categoria',
      '@inputs.var:valor_item -> grp_pontuacao.in:valor_item',
      '@inputs.var:quantidade -> grp_pontuacao.in:quantidade',
      '@inputs.var:uf -> grp_pontuacao.in:uf',
      '@inputs.var:teto_pontos_item -> grp_pontuacao.in:teto_pontos_item',
      'grp_pontuacao.out:pontos -> calc_bonus.in:pontos',
      'calc_bonus.out:bonus -> @output.field:0',
    ]);
  });

  it('um @parâmetro não é variável: a entrada ligada a ele tem porta, sem tipo e sem ligação', () => {
    const draft = componentDraft(instance({ inputs: [{ name: 'categoria', variable: '@periodo.inicio' }], outputs: [] }));
    const graph = graphOf(draft);
    expect(graph.components[0]!.reads).toEqual([{ handle: 'in:categoria', label: 'categoria', type: null }]);
    expect(graph.links.filter((link) => link.target === 'grp_pontuacao')).toEqual([]);
  });

  it('sem a análise ainda, as portas de saída ficam sem tipo e nenhuma ligação nasce', () => {
    const draft = componentDraft();
    const graph = canvasGraph(draft.definition, [], [], null, []);
    expect(graph.components[0]!.outputs.map((port) => port.type)).toEqual([null, null]);
    expect(graph.links).toEqual([]);
  });

  it('mantém o mesmo objeto para o que não mudou', () => {
    const first = graphOf();
    const again = graphOf(componentDraft(), first);
    // A new draft with equal content: the node is a new object, so only the view of the instance is built again.
    expect(again.components[0]!.reads).toBe(first.components[0]!.reads);
    expect(again.components[0]!.outputs).toBe(first.components[0]!.outputs);
    // The same definition and analysis: everything is the previous one.
    const draft = componentDraft();
    const one = graphOf(draft);
    const two = graphOf(draft, one);
    expect(two.components).toBe(one.components);
    expect(two.links).toBe(one.links);
  });

  it('o componente dentro de um grupo recolhido não é desenhado; o grupo o conta como bloco', () => {
    const draft = componentDraft();
    const [node, bonus] = draft.definition.root.nodes;
    const group = { id: 'grp_externo', type: 'group' as const, name: 'Externo', description: null, position: { x: 0, y: 0 }, collapsed: true, nodes: [node!], outputs: ['pontos'] };
    const grouped = { ...draft.definition, root: { ...draft.definition.root, nodes: [group, bonus!] } };
    const graph = canvasGraph(grouped, draft.symbols, draft.dependencies, null, [
      { node_id: 'grp_externo', inputs: ['categoria'], outputs: ['pontos'], order: ['grp_pontuacao'] },
    ]);
    expect(graph.components[0]).toMatchObject({ parent: 'grp_externo', hidden: true });
    expect(graph.groups[0]!.blockCount).toBe(1);
  });

  it('quantos blocos leem o que o componente produz, para o Delete', () => {
    const draft = componentDraft();
    expect(readersOf('grp_pontuacao', draft.definition, draft.symbols, draft.dependencies)).toBe(1);
  });
});
