import { describe, expect, it } from 'vitest';
import type { WorkflowDefinition } from '../draft';
import { allNodes, declaredVariableNames, locateNode, nodeVariableNames, producedNames, variableNameCounts } from './nodes';

const base = { description: null, position: { x: 0, y: 0 }, rounding_mode: null, error_policy: null };
const calculation = (id: string, name: string) =>
  ({ ...base, id, type: 'calculation', name: id, expression: '1', output: { name, type: 'decimal', scale: 2 }, default_value: null }) as const;

function definition(): WorkflowDefinition {
  const inner = { ...base, id: 'grp_in', type: 'group', name: 'Interno', nodes: [calculation('calc_b', 'bonus')], outputs: ['bonus'], collapsed: false };
  const outer = { ...base, id: 'grp_out', type: 'group', name: 'Externo', nodes: [calculation('calc_a', 'pontos'), inner], outputs: ['pontos'], collapsed: false };
  return {
    settings: { rounding: { mode: 'half_up', scale: 2 }, error_policy: 'error' },
    root: {
      inputs: [{ name: 'valor', cardinality: 'linear', type: 'decimal', scale: 2 }],
      batch_source: null,
      nodes: [outer, calculation('calc_c', 'bonus')],
      output: { fields: [] },
    },
  } as unknown as WorkflowDefinition;
}

describe('leituras da definição', () => {
  it('lista os nós em profundidade, o grupo antes do que há dentro', () => {
    expect(allNodes(definition()).map((node) => node.id)).toEqual(['grp_out', 'calc_a', 'grp_in', 'calc_b', 'calc_c']);
  });

  it('diz os nomes que um nó produz, e o Output de um grupo', () => {
    const [outer, calc] = allNodes(definition());
    expect(producedNames(calc!)).toEqual(['pontos']);
    expect(producedNames(outer!)).toEqual(['pontos']);
  });

  it('conta cada variável uma vez por uso, sem contar o Output do grupo', () => {
    expect(declaredVariableNames(definition())).toEqual(['valor', 'pontos', 'bonus', 'bonus']);
    expect(variableNameCounts(definition()).get('bonus')).toBe(2);
    expect(variableNameCounts(definition()).get('pontos')).toBe(1);
  });

  it('conta a lista e os campos de uma Fonte Múltiplo, para o aviso de nome repetido', () => {
    const multiple = {
      ...base,
      id: 'pontuacoes',
      type: 'source',
      name: 'Pontuações anteriores',
      mode: 'multiple',
      dataset_id: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e08',
      list_name: 'pontuacoes',
      links: [{ variable: 'valor', column_variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c81' }],
      filters: [],
      order_by: [{ variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c82', direction: 'asc' }],
      no_items: 'empty_list',
      row_limit: 10000,
      current_record: 'exclude',
      outputs: [
        { variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c83', name: 'campanha_id' },
        { variable_id: '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c84', name: 'bonus' },
      ],
    } as const;
    const withMultiple = definition();
    withMultiple.root.nodes = [...withMultiple.root.nodes, multiple as unknown as (typeof withMultiple.root.nodes)[number]];
    const [node] = allNodes(withMultiple).filter((candidate) => candidate.id === 'pontuacoes');

    expect(nodeVariableNames(node!)).toEqual(['pontuacoes', 'campanha_id', 'bonus']);
    // A group's Output never gives out a list: producedNames leaves them out.
    expect(producedNames(node!)).toEqual([]);
    expect(declaredVariableNames(withMultiple)).toEqual(['valor', 'pontos', 'bonus', 'bonus', 'pontuacoes', 'campanha_id', 'bonus']);
    const counts = variableNameCounts(withMultiple);
    expect(counts.get('pontuacoes')).toBe(1);
    expect(counts.get('campanha_id')).toBe(1);
    // A field with the name of another variable is a repeated name.
    expect(counts.get('bonus')).toBe(3);
  });

  it('a instância de um componente produz as saídas que o workflow usa, com o nome que elas ganham, e elas entram na contagem de nomes', () => {
    const instance = {
      ...base,
      id: 'grp_pontuacao',
      type: 'component',
      name: 'Pontuação',
      collapsed: true,
      ref: { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21', version: 1 },
      inputs: [{ name: 'valor_item', variable: 'valor' }],
      outputs: [
        { field: 'elegivel', name: 'elegivel' },
        { field: 'pontos', name: 'pontos_item' },
      ],
    } as const;
    const withComponent = definition();
    withComponent.root.nodes = [...withComponent.root.nodes, instance as unknown as (typeof withComponent.root.nodes)[number]];
    const [node] = allNodes(withComponent).filter((candidate) => candidate.id === 'grp_pontuacao');

    expect(producedNames(node!)).toEqual(['elegivel', 'pontos_item']);
    expect(nodeVariableNames(node!)).toEqual(['elegivel', 'pontos_item']);
    expect(declaredVariableNames(withComponent)).toEqual(['valor', 'pontos', 'bonus', 'bonus', 'elegivel', 'pontos_item']);
    expect(locateNode(withComponent, 'grp_pontuacao')).toMatchObject({ path: 'root.nodes[2]', groups: [] });
    // An output with the name of another variable is a repeated name.
    withComponent.root.nodes = [...withComponent.root.nodes, { ...instance, id: 'grp_outro', outputs: [{ field: 'pontos', name: 'pontos' }] } as never];
    expect(variableNameCounts(withComponent).get('pontos')).toBe(2);
  });

  it('acha um nó e os grupos em volta dele, em qualquer profundidade', () => {
    expect(locateNode(definition(), 'calc_b')).toMatchObject({ path: 'root.nodes[0].nodes[1].nodes[0]', groups: ['grp_out', 'grp_in'] });
    expect(locateNode(definition(), 'calc_c')).toMatchObject({ path: 'root.nodes[1]', groups: [] });
    expect(locateNode(definition(), 'nao_existe')).toBeNull();
  });
});
