import { describe, expect, it } from 'vitest';
import {
  buildStateListQuery,
  buildStatementQuery,
  stateApplicationsKey,
  stateKey,
  stateListKey,
  stateValuesKey,
  statementKey,
} from './queries';
import { keyShapeText, recordKeyText, scalarText, stateKeyText, typeText } from './format';

describe('chaves de cache dos estados', () => {
  it('a lista fica em ["states", "list", filtro]; o estado em ["states", id], e os valores, o extrato e as aplicações sob ele', () => {
    expect(stateListKey()).toEqual(['states', 'list', {}]);
    expect(stateListKey({ workflowId: 'w1' })).toEqual(['states', 'list', { workflowId: 'w1' }]);
    expect(stateKey('s1')).toEqual(['states', 's1']);
    expect(stateValuesKey('s1', '2')).toEqual(['states', 's1', 'values', { search: '2' }]);
    expect(statementKey('s1', { origins: ['record', 'initial', 'record'] })).toEqual(['states', 's1', 'statement', { origins: ['initial', 'record'] }]);
    expect(statementKey('s1', { origins: [] })).toEqual(['states', 's1', 'statement', {}]);
    expect(stateApplicationsKey('s1')).toEqual(['states', 's1', 'applications']);
  });

  it('os parâmetros: as origens repetidas, a chave como JSON e o cursor', () => {
    expect(buildStateListQuery({ workflowId: 'w1' }, 'c1')).toEqual({ workflow_id: 'w1', cursor: 'c1' });
    expect(buildStatementQuery({ origins: ['adjustment'], key: { cliente_id: '1' } }, null)).toEqual({
      origin: ['adjustment'],
      key: '{"cliente_id":"1"}',
    });
  });
});

describe('o estado na tela', () => {
  it('o tipo, a forma, os valores e as chaves', () => {
    expect(typeText('decimal', 2)).toBe('Decimal, 2 casas');
    expect(typeText('decimal', 1)).toBe('Decimal, 1 casa');
    expect(typeText('boolean', null)).toBe('Verdadeiro ou falso');
    expect(keyShapeText([])).toBe('Global');
    expect(keyShapeText([{ name: 'nota_id', type: 'integer' }, { name: 'item_seq', type: 'integer' }])).toBe('Por chave: nota_id, item_seq');
    expect(scalarText('1000.00', 'decimal')).toBe('1.000,00');
    expect(scalarText('2026-02-01', 'date')).toBe('01/02/2026');
    expect(scalarText(true, 'boolean')).toBe('Verdadeiro');
    expect(scalarText('ouro', 'text')).toBe('ouro');
    expect(recordKeyText({ nota_id: '10', item_seq: '2' })).toBe('(10, 2)');
    expect(stateKeyText({ cliente_id: '2' }, [{ name: 'cliente_id', type: 'integer' }])).toBe('2');
    expect(stateKeyText({ dia: '2026-02-01', loja: 'A' }, [{ name: 'loja', type: 'text' }, { name: 'dia', type: 'date' }])).toBe('(A, 01/02/2026)');
  });
});
