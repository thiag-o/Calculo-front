import { describe, expect, it } from 'vitest';
import type { CompleteDefinition } from '../draft';
import { ALIAS_PATTERN, dependencyUsers, renameDependencyInSources, suggestAlias } from './dependencies';

const base = { description: null, position: { x: 0, y: 0 }, rounding_mode: null, error_policy: null };
const source = (id: string, name: string, dependency: string | null) =>
  ({
    ...base,
    id,
    type: 'source',
    name,
    mode: 'multiple',
    dataset_id: null,
    dependency,
    list_name: id,
    links: [],
    filters: [],
    order_by: [],
    no_items: 'empty_list',
    row_limit: 10000,
    current_record: 'exclude',
    outputs: [],
  }) as const;

function definition(): CompleteDefinition {
  const group = { ...base, id: 'grp', type: 'group', name: 'Grupo', nodes: [source('itens', 'Itens da campanha', 'campanha'), source('outra', 'Outra', 'frete')], outputs: [], collapsed: false };
  return {
    schema_version: 8,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { mode: 'half_up', scale: 2 } },
    parameters: [],
    dependencies: [
      { alias: 'campanha', workflow_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', version: 1, parameters: [] },
      { alias: 'frete', workflow_id: '1c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', version: 2, parameters: [] },
    ],
    root: {
      inputs: [],
      batch_source: { dataset_id: null, dependency: 'campanha', key: [], filters: [], order_by: [], outputs: [] },
      nodes: [group, source('lista', '', 'campanha')],
      output: { fields: [] },
    },
  } as unknown as CompleteDefinition;
}

describe('apelido sugerido', () => {
  it('é a primeira palavra do nome, sem acento e em minúsculas', () => {
    expect(suggestAlias('Campanha de referência', [])).toBe('campanha');
    expect(suggestAlias('  Pontuação mensal', [])).toBe('pontuacao');
    expect(suggestAlias('Ágio-Total', [])).toBe('agiototal');
  });

  it('acrescenta um número quando o apelido já está em uso', () => {
    expect(suggestAlias('Campanha de referência', ['campanha'])).toBe('campanha_2');
    expect(suggestAlias('Campanha de referência', ['campanha', 'campanha_2'])).toBe('campanha_3');
  });

  it('sem letra para começar, usa "origem"; e respeita os 59 caracteres', () => {
    expect(suggestAlias('2024 Campanha', [])).toBe('origem');
    expect(suggestAlias('???', [])).toBe('origem');
    const long = suggestAlias('a'.repeat(80), ['a'.repeat(59)]);
    expect(long).toHaveLength(59);
    expect(ALIAS_PATTERN.test(long)).toBe(true);
    expect(long.endsWith('_2')).toBe(true);
  });
});

describe('quem usa a dependência', () => {
  it('lista a fonte do lote e os blocos Fonte, dentro de grupos também, com o nome ou o id', () => {
    expect(dependencyUsers(definition(), 'campanha')).toEqual([
      { id: null, name: 'Fonte do lote' },
      { id: 'itens', name: 'Itens da campanha' },
      { id: 'lista', name: 'lista' },
    ]);
    expect(dependencyUsers(definition(), 'frete')).toEqual([{ id: 'outra', name: 'Outra' }]);
    expect(dependencyUsers(definition(), 'nenhuma')).toEqual([]);
  });
});

describe('trocar o apelido nas fontes', () => {
  it('troca o dependency da fonte do lote, do bloco solto e do bloco dentro de um grupo, só dos que usam', () => {
    const before = definition();
    const after = renameDependencyInSources(before, 'campanha', 'origem');

    expect(after.root.batch_source?.dependency).toBe('origem');
    const [group, loose] = after.root.nodes;
    expect(loose).toMatchObject({ id: 'lista', dependency: 'origem' });
    const inside = (group as { nodes: { id: string; dependency: string }[] }).nodes;
    expect(inside.map((node) => [node.id, node.dependency])).toEqual([
      ['itens', 'origem'],
      ['outra', 'frete'],
    ]);
    // The declaration is the caller's.
    expect(after.dependencies).toBe(before.dependencies);
  });

  it('o que não usa o apelido segue o mesmo objeto, e a definição também quando ninguém o usa', () => {
    const before = definition();
    const after = renameDependencyInSources(before, 'campanha', 'origem');

    const group = before.root.nodes[0] as { nodes: unknown[] };
    expect((after.root.nodes[0] as { nodes: unknown[] }).nodes[1]).toBe(group.nodes[1]);
    expect(renameDependencyInSources(before, 'nenhuma', 'outro')).toBe(before);
    expect(renameDependencyInSources(before, 'campanha', 'campanha')).toBe(before);
  });
});
