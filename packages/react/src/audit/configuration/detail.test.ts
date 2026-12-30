import { describe, expect, it } from 'vitest';
import { countsText, detailPairs, errorGroupOf, isKnownKey, keyLabel, scalarText } from './detail';
import type { ConfigurationEvent } from './queries';

function event(before: Record<string, unknown> | null, after: Record<string, unknown> | null): ConfigurationEvent {
  return { detail: { before, after } } as unknown as ConfigurationEvent;
}

describe('detalhe de um evento de configuração', () => {
  it('uma chave herdada do protótipo não vira rótulo: "constructor" aparece como veio', () => {
    expect(keyLabel('constructor')).toBe('constructor');
    expect(keyLabel('toString')).toBe('toString');
    expect(isKnownKey('constructor')).toBe(false);
    expect(keyLabel('name')).toBe('Nome');
    expect(isKnownKey('name')).toBe(true);
  });

  it('os campos do reprocessamento propagado têm nome em português', () => {
    const fields = ['origin_execution_id', 'origin_workflow_id', 'origin_workflow_name', 'origin_version', 'base_execution_id', 'workflow_name', 'version'];
    expect(fields.map(keyLabel)).toEqual([
      'Execução de origem',
      'Id do workflow de origem',
      'Workflow de origem',
      'Versão da origem',
      'Execução refeita',
      'Workflow',
      'Versão',
    ]);
  });

  it('uma situação herdada do protótipo não vira rótulo', () => {
    expect(scalarText('status', 'constructor')).toBe('constructor');
    expect(scalarText('status', 'in_review')).toBe('Em revisão');
    expect(scalarText('name', 'draft')).toBe('draft');
  });

  it('uma chave "constructor" nos dados é um campo como outro qualquer', () => {
    const [pair] = detailPairs(event({}, { constructor: 'x' }));
    expect(pair).toMatchObject({ key: 'constructor', before: undefined, after: 'x', change: 'added' });
    const [same] = detailPairs(event({}, {}));
    expect(same).toBeUndefined();
  });

  it('o "O que mudou" não depende da ordem das chaves de um objeto', () => {
    const reordered = detailPairs(event({ changes: { a: 1, b: [{ x: 1, y: 2 }] } }, { changes: { b: [{ y: 2, x: 1 }], a: 1 } }));
    expect(reordered[0]?.change).toBeNull();
    const changed = detailPairs(event({ changes: { a: 1, b: 2 } }, { changes: { b: 3, a: 1 } }));
    expect(changed[0]?.change).toBe('changed');
    const sizes = detailPairs(event({ changes: { a: 1 } }, { changes: { a: 1, b: undefined } }));
    expect(sizes[0]?.change).toBe('changed');
  });

  it('uma lista em outra ordem é uma mudança', () => {
    const [pair] = detailPairs(event({ tests: [1, 2] }, { tests: [2, 1] }));
    expect(pair?.change).toBe('changed');
  });

  it('aceitar a primeira linha sobre um resultado mostra "Dependência" e nenhuma linha do dataset ausente (D340)', () => {
    const pairs = detailPairs(event(null, { node_id: 'fonte', dataset_id: null, dependency: 'campanha' }));
    expect(pairs.map((pair) => pair.label)).toEqual(['Id do bloco', 'Dependência']);
    // With a dataset, the field stays.
    expect(detailPairs(event(null, { dataset_id: 'd1' })).map((pair) => pair.key)).toEqual(['dataset_id']);
  });

  it('os campos dos eventos da Execução têm rótulo', () => {
    expect(['count', 'error_group', 'origin_execution_id', 'workflow_version', 'counts'].map(keyLabel)).toEqual([
      'Registros',
      'Grupo de erro',
      'Execução de origem',
      'Versão do workflow',
      'Diferenças',
    ]);
  });

  it('os campos da componentização têm rótulo e o tipo do workflow sai em palavra', () => {
    expect(['kind', 'componentized_from', 'group_id', 'node_id', 'function_workflow_id', 'function_name', 'test_cases_renamed'].map(keyLabel)).toEqual([
      'Tipo',
      'Componentizado de',
      'Id do grupo',
      'Id do bloco',
      'Id da função',
      'Função',
      'Testes atualizados',
    ]);
    expect(scalarText('kind', 'batch')).toBe('Lote');
    expect(scalarText('kind', 'function')).toBe('Função');
    expect(scalarText('kind', 'constructor')).toBe('constructor');
    expect(scalarText('name', 'function')).toBe('function');
  });

  it('as diferenças vêm nas palavras do resumo, sem as classes zeradas', () => {
    expect(countsText({ changed: 6, new: 0, equal: 42, not_in_result: 0, failed: 2 })).toBe('6 mudam · 42 iguais · 2 falharam');
    expect(countsText({ changed: 1, new: 0, equal: 0, not_in_result: 0, failed: 0 })).toBe('1 muda');
    expect(countsText({ changed: 0, new: 0, equal: 0, not_in_result: 0, failed: 0 })).toBe('Nenhuma diferença');
    expect(countsText({ changed: 'x' })).toBeUndefined();
    expect(countsText([1])).toBeUndefined();
    expect(countsText(null)).toBeUndefined();
  });

  it('o grupo de erro aceita só { node_id, code }', () => {
    expect(errorGroupOf({ node_id: 'produto', code: 'no_match' })).toEqual({ nodeId: 'produto', code: 'no_match' });
    expect(errorGroupOf({ node_id: null, code: 'no_match' })).toEqual({ nodeId: null, code: 'no_match' });
    expect(errorGroupOf({ node_id: 3, code: 'x' })).toBeUndefined();
    expect(errorGroupOf('x')).toBeUndefined();
    expect(errorGroupOf(null)).toBeUndefined();
  });
});
