import { describe, expect, it } from 'vitest';
import type { DraftSymbol, WorkflowDefinition } from '../../draft';
import { nodeSize } from '../../placement';
import { exampleDraft } from '../../canvas/canvas.test-support';
import { FUNCTION_ID, componentDraft, instance, pontuacaoInterface, plainDraft } from '../properties/instance.test-support';
import { allOutputs, appendNode, autoLink, defaultCenter, newComponentNode, typeFits } from './autoLink';

const symbol = (
  name: string,
  type: DraftSymbol['type'],
  scale: number | null,
  changes: Partial<DraftSymbol> = {},
): DraftSymbol => ({ name, type, scale, cardinality: 'linear', list: null, origin: 'input', node_id: null, group_id: null, scope: null, ...changes });

const SYMBOLS = [
  symbol('categoria', 'text', null),
  symbol('valor_item', 'decimal', 2),
  symbol('quantidade', 'integer', null),
  symbol('uf', 'text', null),
  symbol('teto_pontos_item', 'decimal', 2),
];

describe('typeFits', () => {
  it('aceita o mesmo tipo, o inteiro numa entrada decimal e o decimal com as mesmas casas ou menos', () => {
    expect(typeFits('text', null, 'text', null)).toBe(true);
    expect(typeFits('integer', null, 'decimal', 2)).toBe(true);
    expect(typeFits('decimal', 2, 'decimal', 2)).toBe(true);
    expect(typeFits('decimal', 1, 'decimal', 2)).toBe(true);
  });

  it('recusa o decimal com mais casas (nunca arredonda), o decimal num inteiro e tipos diferentes', () => {
    expect(typeFits('decimal', 4, 'decimal', 2)).toBe(false);
    expect(typeFits('decimal', 2, 'integer', null)).toBe(false);
    expect(typeFits('text', null, 'integer', null)).toBe(false);
    expect(typeFits('date', null, 'datetime', null)).toBe(false);
  });
});

describe('autoLink', () => {
  const { inputs } = pontuacaoInterface();

  it('liga cada entrada à variável de mesmo nome quando o tipo serve, na ordem da interface', () => {
    expect(autoLink(inputs, SYMBOLS)).toEqual([
      { name: 'categoria', variable: 'categoria' },
      { name: 'valor_item', variable: 'valor_item' },
      { name: 'quantidade', variable: 'quantidade' },
      { name: 'uf', variable: 'uf' },
      { name: 'teto_pontos_item', variable: 'teto_pontos_item' },
    ]);
  });

  it('não liga a entrada cujo tipo não bate nem a que não tem variável com o nome', () => {
    const symbols = [
      symbol('categoria', 'text', null),
      // text where the input is an integer; four places where the input has two; no variable called `uf`.
      symbol('quantidade', 'text', null),
      symbol('valor_item', 'decimal', 4),
      symbol('teto_pontos_item', 'decimal', 2),
    ];
    expect(autoLink(inputs, symbols)).toEqual([
      { name: 'categoria', variable: 'categoria' },
      { name: 'teto_pontos_item', variable: 'teto_pontos_item' },
    ]);
  });

  it('só liga variáveis do grupo raiz, onde a instância nasce, e nunca o valor de um estado', () => {
    const symbols = [
      symbol('categoria', 'text', null, { group_id: 'grp_1', origin: 'calculation', node_id: 'calc' }),
      symbol('uf', 'text', null, { origin: 'state_value', scope: 'update' }),
      symbol('quantidade', 'integer', null, { origin: 'calculation', node_id: 'calc' }),
    ];
    expect(autoLink(inputs, symbols)).toEqual([{ name: 'quantidade', variable: 'quantidade' }]);
  });

  it('liga uma entrada lista a uma lista com os campos pelo nome e de tipo que serve, e ignora os campos a mais', () => {
    const list = [{ ...pontuacaoInterface().inputs[0]!, name: 'compras', type: null, scale: null, cardinality: 'multiple' as const, fields: [{ name: 'valor_compra', type: 'decimal' as const, scale: 2 }] }];
    const ok = [
      symbol('compras', null, null, { cardinality: 'multiple' }),
      symbol('valor_compra', 'decimal', 2, { cardinality: 'multiple', list: 'compras' }),
      symbol('taxa', 'decimal', 4, { cardinality: 'multiple', list: 'compras' }),
    ];
    expect(autoLink(list, ok)).toEqual([{ name: 'compras', variable: 'compras' }]);
    // The field is missing, or of a type that does not fit: no link.
    expect(autoLink(list, [ok[0]!, ok[2]!])).toEqual([]);
    expect(autoLink(list, [ok[0]!, symbol('valor_compra', 'text', null, { cardinality: 'multiple', list: 'compras' })])).toEqual([]);
    // A linear variable never goes to a list input.
    expect(autoLink(list, [symbol('compras', 'decimal', 2)])).toEqual([]);
  });
});

describe('allOutputs', () => {
  const { outputs } = pontuacaoInterface();

  it('mantém o nome de cada saída', () => {
    expect(allOutputs(outputs, new Set())).toEqual([
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos' },
    ]);
  });

  it('dá o primeiro nome livre quando o workflow já tem a variável', () => {
    expect(allOutputs(outputs, new Set(['pontos', 'pontos_2']))).toEqual([
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos_3' },
    ]);
  });
});

describe('newComponentNode', () => {
  const component = { workflowId: FUNCTION_ID, name: 'pontuacao', version: 1, spec: pontuacaoInterface() };

  it('cria a instância recolhida na versão, com as 5 ligações e as 2 saídas, e a põe no fim do grupo raiz', () => {
    const draft = plainDraft();
    const node = newComponentNode(draft.definition, component, draft.symbols, { x: 480, y: 160 });
    expect(node).toMatchObject({
      id: 'comp_1',
      type: 'component',
      name: 'pontuacao',
      description: null,
      collapsed: true,
      ref: { workflow_id: FUNCTION_ID, version: 1 },
    });
    expect(node.inputs).toHaveLength(5);
    expect(node.outputs).toEqual([
      { field: 'elegivel', name: 'elegivel' },
      { field: 'pontos', name: 'pontos' },
    ]);
    expect(appendNode(draft.definition, node).root.nodes.at(-1)).toBe(node);
  });

  it('escolhe um id livre entre todos os nós e nomes de saída livres entre todas as variáveis', () => {
    // `componentDraft` already has the instance `grp_pontuacao` (outputs `elegivel` and `pontos`) and the Calculation `bonus`.
    const draft = componentDraft(instance({ id: 'comp_1' }));
    const node = newComponentNode(draft.definition, component, draft.symbols, { x: 0, y: 0 });
    expect(node.id).toBe('comp_2');
    expect(node.outputs.map((output) => output.name)).toEqual(['elegivel_2', 'pontos_2']);
  });
});

describe('onde a instância vai', () => {
  const component = { workflowId: FUNCTION_ID, name: 'pontuacao', version: 1, spec: pontuacaoInterface() };
  const spotAt = (definition: WorkflowDefinition, center: { x: number; y: number }) => newComponentNode(definition, component, [], center).position;
  it('fica no centro pedido, na grade de 16, e sai de cima de um bloco que já está lá', () => {
    const empty = plainDraft().definition;
    expect(spotAt(empty, { x: 480, y: 160 })).toEqual({ x: 384, y: 128 });
    const crowded = exampleDraft().definition;
    const first = crowded.root.nodes[0]!.position;
    const spot = spotAt(crowded, { x: first.x + 100, y: first.y + 40 });
    expect(spot).not.toEqual(first);
  });

  it('num canvas cheio, não cobre um vizinho, mesmo mais de 24px abaixo do topo dele', () => {
    let definition = plainDraft().definition;
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const node = newComponentNode(definition, component, [], { x: 100 + column * 220, y: 40 + row * 100 });
        definition = appendNode(definition, node);
      }
    }

    const added = newComponentNode(definition, component, plainDraft().symbols, { x: 320, y: 120 });

    const box = (node: WorkflowDefinition['root']['nodes'][number]) => ({ ...node.position, ...nodeSize(node) });
    const mine = box(added);
    for (const other of definition.root.nodes.map(box)) {
      const covered = mine.x < other.x + other.width && other.x < mine.x + mine.width && mine.y < other.y + other.height && other.y < mine.y + mine.height;
      expect(covered).toBe(false);
    }
  });

  it('sem centro, vai à direita do último nó do grupo raiz', () => {
    const definition = exampleDraft().definition;
    const last = definition.root.nodes.at(-1)!;
    expect(defaultCenter(definition).x).toBeGreaterThan(last.position.x);
    expect(defaultCenter(plainDraft().definition)).toEqual({ x: 240, y: 120 });
  });
});
