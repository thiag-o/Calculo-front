import { describe, expect, it } from 'vitest';
import type { WorkflowDefinition } from '../draft';
import { addBlock, freePosition, moveBlocks, newBlock, newSourceBlock, placeBlock, removeBlock } from './blocks';
import { exampleDefinition } from './canvas.test-support';

const DATASET = { dataset_id: 'dataset-1', dependency: null } as const;

describe('newSourceBlock sobre um resultado', () => {
  it('grava o apelido, sem dataset', () => {
    const block = newSourceBlock(exampleDefinition(), { dataset_id: null, dependency: 'campanha' }, [{ id: 'a', name: 'chave' }], { x: 0, y: 0 });

    expect(block).toMatchObject({ dataset_id: null, dependency: 'campanha', order_by: [{ variable_id: 'a', direction: 'asc' }] });
  });

  it('sobre um dataset, não preenche o dependency', () => {
    const block = newSourceBlock(exampleDefinition(), DATASET, [{ id: 'a', name: 'chave' }], { x: 0, y: 0 });

    expect(block).not.toHaveProperty('dependency');
  });
});

describe('newBlock', () => {
  it('o Cálculo nasce com id e nome de saída livres, fórmula vazia e as casas do workflow', () => {
    const block = newBlock(exampleDefinition(), 'calculation', { x: 32, y: 48 });
    expect(block).toEqual({
      id: 'calc_1',
      type: 'calculation',
      name: 'Cálculo 1',
      description: null,
      position: { x: 32, y: 48 },
      expression: '',
      output: { name: 'resultado_1', type: 'decimal', scale: 2 },
      rounding_mode: null,
      error_policy: null,
      default_value: null,
    });
  });

  it('a Tabela de Decisão nasce com uma coluna de resultado livre, sem condições nem regras', () => {
    const block = newBlock(exampleDefinition(), 'decision_table', { x: 0, y: 0 });
    expect(block).toMatchObject({
      id: 'td_1',
      type: 'decision_table',
      name: 'Tabela de Decisão 1',
      hit_policy: 'first',
      conditions: [],
      results: [{ name: 'resultado_1', type: 'decimal', scale: 2, default_value: null }],
      rules: [],
    });
  });

  it('pula os ids e os nomes já usados (entradas, campos, saídas e resultados)', () => {
    let definition = exampleDefinition();
    definition = addBlock(definition, newBlock(definition, 'calculation', { x: 0, y: 0 }));
    definition = {
      ...definition,
      root: {
        ...definition.root,
        inputs: [...definition.root.inputs, { name: 'resultado_2', cardinality: 'linear', type: 'integer' }],
      },
    };
    const next = newBlock(definition, 'calculation', { x: 0, y: 0 });
    expect(next.id).toBe('calc_2');
    expect(next.type === 'calculation' && next.output.name).toBe('resultado_3');
    const table = newBlock(addBlock(definition, next), 'decision_table', { x: 0, y: 0 });
    expect(table.type === 'decision_table' && table.results[0]!.name).toBe('resultado_4');
  });
});

describe('freePosition', () => {
  it('centra o bloco no ponto, na grade de 16px', () => {
    const empty: WorkflowDefinition = { ...exampleDefinition(), root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } } };
    expect(freePosition(empty, { x: 503, y: 301 })).toEqual({ x: 400, y: 256 });
  });

  it('desce e vai para a direita enquanto cobriria outro bloco', () => {
    // "Elegibilidade" is at (0, 0), "Pontos" at (240, 0) and "Total" at (240, 160), 200×80 each: it goes down until it clears all.
    expect(freePosition(exampleDefinition(), { x: 100, y: 40 })).toEqual({ x: 240, y: 240 });
  });

  it('não cobre a Fonte com origem, 18px mais alta que os outros blocos', () => {
    const origin = newSourceBlock(exampleDefinition(), { dataset_id: null, dependency: 'campanha' }, [{ id: 'a', name: 'chave' }], { x: 0, y: 0 })!;
    const alone: WorkflowDefinition = { ...exampleDefinition(), root: { batch_source: null, inputs: [], nodes: [origin], output: { fields: [] } } };

    // 80px under it is free for a common block, not for one with the origin line (98px).
    expect(freePosition(alone, { x: 100, y: 136 })).toEqual({ x: 24, y: 120 });
  });

  it('a Fonte com origem nova não cobre o bloco de baixo', () => {
    const origin = newSourceBlock(exampleDefinition(), { dataset_id: null, dependency: 'campanha' }, [{ id: 'a', name: 'chave' }], { x: 0, y: 0 })!;
    const under = { ...newBlock(exampleDefinition(), 'calculation', { x: 0, y: 96 }) };
    const alone: WorkflowDefinition = { ...exampleDefinition(), root: { batch_source: null, inputs: [], nodes: [under], output: { fields: [] } } };

    expect(placeBlock(alone, origin, { x: 100, y: 40 }).position).not.toEqual({ x: 0, y: 0 });
    expect(freePosition(alone, { x: 100, y: 40 })).toEqual({ x: 0, y: 0 });
  });

  it('usa o tamanho medido pelo canvas', () => {
    const measured = () => ({ width: 200, height: 200 });

    expect(freePosition(exampleDefinition(), { x: 100, y: 40 }, undefined, measured).y).toBeGreaterThanOrEqual(200);
  });
});

describe('edições da definição', () => {
  it('incluir acrescenta no fim e mantém os mesmos objetos dos outros blocos', () => {
    const definition = exampleDefinition();
    const block = newBlock(definition, 'calculation', { x: 0, y: 320 });
    const next = addBlock(definition, block);
    expect(next.root.nodes.map((node) => node.id)).toEqual(['td_elegibilidade', 'calc_pontos', 'calc_total', 'calc_1']);
    definition.root.nodes.forEach((node, index) => expect(next.root.nodes[index]).toBe(node));
    expect(next.root.inputs).toBe(definition.root.inputs);
    expect(next.root.output).toBe(definition.root.output);
  });

  it('mover troca só a posição do bloco movido', () => {
    const definition = exampleDefinition();
    const next = moveBlocks(definition, new Map([['calc_pontos', { x: 300, y: 16 }]]));
    expect(next.root.nodes[1]!.position).toEqual({ x: 300, y: 16 });
    expect(next.root.nodes[0]).toBe(definition.root.nodes[0]);
    expect(next.root.nodes[2]).toBe(definition.root.nodes[2]);
    expect(moveBlocks(definition, new Map([['calc_pontos', { x: 240, y: 0 }]]))).toBe(definition);
  });

  it('remover tira só o bloco e mantém os outros objetos', () => {
    const definition = exampleDefinition();
    const next = removeBlock(definition, 'calc_pontos');
    expect(next.root.nodes.map((node) => node.id)).toEqual(['td_elegibilidade', 'calc_total']);
    expect(next.root.nodes[0]).toBe(definition.root.nodes[0]);
    expect(next.root.nodes[1]).toBe(definition.root.nodes[2]);
    expect(removeBlock(definition, 'nao_existe')).toBe(definition);
  });
});

describe('newSourceBlock', () => {
  const variables = [
    { id: '00000000-0000-4000-8000-000000000101', name: 'loja' },
    { id: '00000000-0000-4000-8000-000000000102', name: 'meta' },
  ];

  it('a Fonte nasce Linear sobre o dataset, com as variáveis dele, ordenada pela primeira e sem ligação', () => {
    const block = newSourceBlock(exampleDefinition(), DATASET, variables, { x: 16, y: 32 });
    expect(block).toEqual({
      id: 'src_1',
      type: 'source',
      name: 'Fonte 1',
      description: null,
      position: { x: 16, y: 32 },
      mode: 'linear',
      dataset_id: 'dataset-1',
      links: [],
      filters: [],
      order_by: [{ variable_id: variables[0]!.id, direction: 'asc' }],
      no_match: 'error',
      multiple_rows: 'error',
      exists: null,
      outputs: [
        { variable_id: variables[0]!.id, name: 'loja' },
        { variable_id: variables[1]!.id, name: 'meta' },
      ],
    });
  });

  it('um nome de variável que o workflow já usa ganha um sufixo livre, em vez de repetir', () => {
    const block = newSourceBlock(exampleDefinition(), DATASET, [{ id: 'a', name: 'pontos' }, { id: 'b', name: 'pontos' }], { x: 0, y: 0 });
    expect(block?.type === 'source' && block.mode === 'linear' ? block.outputs.map((output) => output.name) : []).toEqual(['pontos_2', 'pontos_3']);
  });

  it('o id e o nome do bloco saem livres entre todos os nós, e um dataset sem variáveis não gera bloco', () => {
    const first = newSourceBlock(exampleDefinition(), DATASET, variables, { x: 0, y: 0 })!;
    const second = newSourceBlock(addBlock(exampleDefinition(), first), DATASET, variables, { x: 0, y: 0 })!;
    expect([second.id, second.name]).toEqual(['src_2', 'Fonte 2']);
    expect(newSourceBlock(exampleDefinition(), DATASET, [], { x: 0, y: 0 })).toBeNull();
  });

  it('traz no máximo 100 variáveis, o limite do contrato', () => {
    const many = Array.from({ length: 120 }, (_, index) => ({ id: `v${index}`, name: `col_${index}` }));
    const block = newSourceBlock(exampleDefinition(), DATASET, many, { x: 0, y: 0 });
    expect(block?.type === 'source' && block.mode === 'linear' ? block.outputs : []).toHaveLength(100);
  });
});
