import { describe, expect, it } from 'vitest';
import type { Schemas } from '../../../api';
import { groupPreview, inputText, qualifiedExample } from './interface';
import { GROUP_ID, pontuacaoDraft } from './componentize.test-support';
import { allNodes } from '../../definition';

/** A symbol of a calculation, made in the group `groupId` (`null`: outside any group). */
function symbol(name: string, groupId: string | null): Schemas['Symbol'] {
  return { name, type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_pontos', group_id: groupId, scope: null };
}

function pontuacao() {
  const base = pontuacaoDraft();
  // The example gives out `elegivel` and `pontos`; the analysis has a symbol made inside the group for each.
  const draft = { ...base, symbols: [...base.symbols.filter((candidate) => candidate.name !== 'elegivel'), symbol('elegivel', GROUP_ID)] };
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
    const symbols = draft.symbols.map((candidate) => (candidate.name === 'uf' ? { ...candidate, cardinality: 'multiple' as const, type: null } : candidate));
    const preview = groupPreview(node, [{ ...draft.groups[0]!, inputs: ['uf', 'desconhecida'] }], symbols);
    expect(preview.inputs.map(inputText)).toEqual(['uf (lista)', 'desconhecida']);
  });

  it('sem entrada na análise do grupo, não há entradas; as saídas são as que um bloco do grupo produz', () => {
    const { draft, node } = pontuacao();
    expect(groupPreview(node, [], draft.symbols)).toEqual({ inputs: [], outputs: ['elegivel', 'pontos'] });
  });

  it('uma saída que repassa uma variável de fora fica de fora, como na API (D291)', () => {
    const { draft, node } = pontuacao();
    const passing = { ...node, outputs: ['pontos', 'categoria', 'elegivel'] };
    expect(groupPreview(passing, draft.groups, draft.symbols).outputs).toEqual(['pontos', 'elegivel']);
  });

  it('uma saída repetida entra uma vez, na ordem da primeira', () => {
    const { draft, node } = pontuacao();
    const repeated = { ...node, outputs: ['pontos', 'elegivel', 'pontos', 'elegivel'] };
    expect(groupPreview(repeated, draft.groups, draft.symbols).outputs).toEqual(['pontos', 'elegivel']);
  });

  it('uma saída feita num grupo de dentro conta como própria; uma feita num grupo irmão, não', () => {
    const { draft, node } = pontuacao();
    const inner: Schemas['WorkflowDefinition']['root']['nodes'][number] = {
      id: 'grp_interno',
      type: 'group',
      name: 'Interno',
      description: null,
      position: { x: 0, y: 0 },
      collapsed: false,
      nodes: [],
      outputs: [],
    };
    const nested = { ...node, nodes: [...node.nodes, inner], outputs: ['elegivel', 'pontos', 'interna', 'irma'] };
    const symbols = [...draft.symbols, symbol('interna', 'grp_interno'), symbol('irma', 'grp_irmao')];
    expect(groupPreview(nested, draft.groups, symbols).outputs).toEqual(['elegivel', 'pontos', 'interna']);
  });

  it('sem nenhuma saída própria, a lista de saídas é vazia', () => {
    const { draft, node } = pontuacao();
    expect(groupPreview({ ...node, outputs: ['categoria'] }, draft.groups, draft.symbols).outputs).toEqual([]);
  });
});

describe('qualifiedExample', () => {
  it('é o id do grupo e a primeira entrada, ou nada sem entradas', () => {
    const { draft, node } = pontuacao();
    expect(qualifiedExample(node, groupPreview(node, draft.groups, draft.symbols))).toBe('grp_pontuacao.categoria');
    expect(qualifiedExample(node, { inputs: [], outputs: [] })).toBeNull();
  });
});
