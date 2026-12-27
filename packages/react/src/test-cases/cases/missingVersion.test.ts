import { describe, expect, it } from 'vitest';
import type { Schemas } from '../../api';
import { comesFromMissingVersion, missingVersionOf } from './missingVersion';

/** A function without a version that gives `pontos`, a rule that reads it and another that does not. */
function draft(): Schemas['Draft'] {
  const calculation = (id: string, name: string) => ({ id, type: 'calculation', output: { name, type: 'decimal', scale: 2 } });
  return {
    definition: {
      root: {
        nodes: [
          {
            id: 'grp_outer',
            type: 'group',
            nodes: [{ id: 'cmp_pontos', type: 'component', name: 'Pontos', outputs: [{ field: 'total', name: 'pontos' }] }],
          },
          calculation('calc_bonus', 'bonus'),
          calculation('calc_final', 'final'),
          calculation('calc_taxa', 'taxa'),
        ],
        output: {
          fields: [
            { name: 'pontos', variable: 'pontos' },
            { name: 'bonus_saida', variable: 'bonus' },
            { name: 'final', variable: 'final' },
            { name: 'taxa', variable: 'taxa' },
          ],
        },
      },
    },
    problems: [{ code: 'component_without_version', node_id: 'cmp_pontos' }],
    components: [{ node_id: 'cmp_pontos', workflow_id: 'f', workflow_name: 'Pontos' }],
    symbols: [
      { name: 'bonus', node_id: 'calc_bonus' },
      { name: 'final', node_id: 'calc_final' },
      { name: 'taxa', node_id: 'calc_taxa' },
    ],
    // `final` comes before what it reads: the order of the list does not matter.
    dependencies: [
      { node_id: 'calc_final', reads: ['bonus'] },
      { node_id: 'calc_bonus', reads: ['pontos'] },
      { node_id: 'calc_taxa', reads: ['valor_item'] },
    ],
  } as unknown as Schemas['Draft'];
}

const unknownOutput = (name: string): Schemas['TestLineProblem'] => ({
  code: 'test_unknown_output',
  message: `${name} não é uma saída.`,
  start: 0,
  end: name.length,
  suggestion: null,
});

describe('o que a falta de versão explica', () => {
  it('só as saídas que dependem do componente sem versão, direta ou indiretamente', () => {
    const missing = missingVersionOf(draft())!;

    expect([...missing.outputNames].sort()).toEqual(['bonus_saida', 'final', 'pontos']);
  });

  it('não esconde o test_unknown_output de uma saída que não depende dele', () => {
    const missing = missingVersionOf(draft())!;

    expect(comesFromMissingVersion(missing, unknownOutput('pontos'), 'pontos')).toBe(true);
    expect(comesFromMissingVersion(missing, unknownOutput('taxa'), 'taxa')).toBe(false);
  });
});
