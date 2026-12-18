import { describe, expect, it } from 'vitest';
import { groupPreview, inputText, qualifiedExample } from './interface';
import { GROUP_ID, pontuacaoDraft } from './componentize.test-support';
import { allNodes } from '../../definition';

function pontuacao() {
  const draft = pontuacaoDraft();
  const node = allNodes(draft.definition).find((candidate) => candidate.id === GROUP_ID);
  if (node?.type !== 'group') throw new Error('o exemplo precisa do grupo');
  return { draft, node };
}

describe('groupPreview', () => {
  it('tira as entradas do Input derivado, com o tipo de cada variável, e as saídas do Output do grupo', () => {
    const { draft, node } = pontuacao();
    const preview = groupPreview(node, draft.groups, draft.symbols);
    expect(preview.inputs.map(inputText)).toEqual([
      'categoria (texto)',
      'quantidade (inteiro)',
      'teto_pontos_item (decimal(2))',
      'uf (texto)',
      'valor_item (decimal(2))',
    ]);
    expect(preview.outputs).toEqual(['elegivel', 'pontos']);
  });

  it('uma entrada que é lista aparece como lista, e uma que a análise não conhece, só com o nome', () => {
    const { draft, node } = pontuacao();
    const symbols = draft.symbols.map((symbol) => (symbol.name === 'uf' ? { ...symbol, cardinality: 'multiple' as const, type: null } : symbol));
    const preview = groupPreview(node, [{ ...draft.groups[0]!, inputs: ['uf', 'desconhecida'] }], symbols);
    expect(preview.inputs.map(inputText)).toEqual(['uf (lista)', 'desconhecida']);
  });

  it('sem entrada na análise do grupo, não há entradas e as saídas vêm do próprio grupo', () => {
    const { node } = pontuacao();
    expect(groupPreview(node, [], [])).toEqual({ inputs: [], outputs: ['elegivel', 'pontos'] });
  });
});

describe('qualifiedExample', () => {
  it('é o id do grupo e a primeira entrada, ou nada sem entradas', () => {
    const { draft, node } = pontuacao();
    expect(qualifiedExample(node, groupPreview(node, draft.groups, draft.symbols))).toBe('grp_pontuacao.categoria');
    expect(qualifiedExample(node, { inputs: [], outputs: [] })).toBeNull();
  });
});
