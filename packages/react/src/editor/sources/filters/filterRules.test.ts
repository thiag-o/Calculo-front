import { describe, expect, it } from 'vitest';
import {
  fromLiteral,
  isRecordVariable,
  operatorsFor,
  readLastDays,
  relativeWindowText,
  toLiteral,
  valueKindOf,
  valuesFor,
  withSourceVariableType,
  withValueKind,
  withVariableType,
} from './filterRules';

describe('regras do filtro', () => {
  it('oferece a um texto só =, <>, em e os de nulo; a um booleano só =, <> e os de nulo; aos demais, todos', () => {
    expect(operatorsFor('text')).toEqual(['=', '<>', 'in', 'is_null', 'is_not_null']);
    expect(operatorsFor('boolean')).toEqual(['=', '<>', 'is_null', 'is_not_null']);
    for (const type of ['integer', 'decimal', 'date', 'datetime'] as const) {
      expect(operatorsFor(type)).toEqual(['=', '<>', '>', '>=', '<', '<=', 'between', 'in', 'is_null', 'is_not_null']);
    }
  });

  it('dá a cada operador o número de valores do contrato, mantendo os que cabem', () => {
    expect(valuesFor('is_null', ['1'])).toEqual([]);
    expect(valuesFor('between', ['1'])).toEqual(['1', '']);
    expect(valuesFor('in', [])).toEqual(['']);
    expect(valuesFor('in', ['1', '2'])).toEqual(['1', '2']);
    expect(valuesFor('=', ['1', '2'])).toEqual(['1']);
    expect(valuesFor('>', [])).toEqual(['']);
  });

  it('ao trocar a variável, volta para = o operador que o tipo novo não aceita e esvazia os valores de outro tipo', () => {
    expect(withVariableType({ operator: 'between', values: ['1', '2'] }, 'decimal', 'text')).toEqual({ operator: '=', values: [''] });
    expect(withVariableType({ operator: 'in', values: ['1', '2'] }, 'integer', 'decimal')).toEqual({ operator: 'in', values: ['1', '2'] });
    expect(withVariableType({ operator: '<>', values: ['"A"'] }, 'text', 'date')).toEqual({ operator: '<>', values: [''] });
  });

  it('escreve o literal da linguagem a partir do que foi digitado', () => {
    expect(toLiteral('text', null, 'A')).toEqual({ ok: true, value: '"A"' });
    expect(toLiteral('text', null, 'diz "oi"')).toEqual({ ok: true, value: '"diz ""oi"""' });
    expect(toLiteral('decimal', 2, '1.500,50')).toEqual({ ok: true, value: '1500.50' });
    expect(toLiteral('integer', null, '1.500')).toEqual({ ok: true, value: '1500' });
    expect(toLiteral('date', null, '2026-10-01')).toEqual({ ok: true, value: 'DATA(2026, 10, 1)' });
    expect(toLiteral('datetime', null, '2026-10-01T08:00:00-03:00')).toEqual({ ok: true, value: '2026-10-01T08:00:00-03:00' });
    expect(toLiteral('datetime', null, '2026-10-01T11:00Z')).toEqual({ ok: true, value: '2026-10-01T11:00Z' });
    expect(toLiteral('decimal', 2, '')).toEqual({ ok: true, value: '' });
    expect(toLiteral('decimal', 2, ' @periodo ')).toEqual({ ok: true, value: '@periodo' });
  });

  it('recusa o número fora do padrão brasileiro ou com casas a mais, sem arredondar', () => {
    expect(toLiteral('decimal', 2, '1500.50')).toEqual({ ok: false, message: 'Use vírgula para separar os decimais, como 1.500,50.' });
    expect(toLiteral('decimal', 2, '1,505')).toEqual({ ok: false, message: 'Use no máximo 2 casas decimais.' });
    expect(toLiteral('integer', null, '1,5')).toEqual({ ok: false, message: 'Use um número inteiro, sem casas decimais.' });
  });

  it('só aceita data e hora em ISO 8601 com fuso', () => {
    const refused = { ok: false, message: 'Use data e hora em ISO 8601 com fuso, como 2026-10-01T08:00:00-03:00.' };
    expect(toLiteral('datetime', null, '2026-10-01T08:00:00')).toEqual(refused);
    expect(toLiteral('datetime', null, '01/10/2026 08:00')).toEqual(refused);
    expect(toLiteral('datetime', null, '2026-13-01T08:00:00Z')).toEqual(refused);
    expect(toLiteral('datetime', null, 'DATA(2026, 1, 1)')).toEqual(refused);
  });

  it('recusa data e hora de um dia que não existe e aceita o 29 de fevereiro de ano bissexto', () => {
    const refused = { ok: false, message: 'Use data e hora em ISO 8601 com fuso, como 2026-10-01T08:00:00-03:00.' };
    expect(toLiteral('datetime', null, '2026-02-30T08:00-03:00')).toEqual(refused);
    expect(toLiteral('datetime', null, '2026-13-01T00:00Z')).toEqual(refused);
    expect(toLiteral('datetime', null, '2026-04-31T10:00+00:00')).toEqual(refused);
    expect(toLiteral('datetime', null, '2026-02-29T08:00-03:00')).toEqual(refused);
    expect(toLiteral('datetime', null, '2028-02-29T08:00-03:00')).toEqual({ ok: true, value: '2028-02-29T08:00-03:00' });
  });

  it('mostra o literal como a pessoa digita', () => {
    expect(fromLiteral('text', '"A"')).toBe('A');
    expect(fromLiteral('text', '"diz ""oi"""')).toBe('diz "oi"');
    expect(fromLiteral('decimal', '1500.50')).toBe('1.500,50');
    expect(fromLiteral('date', 'DATA(2026, 10, 1)')).toBe('2026-10-01');
    expect(fromLiteral('decimal', '@periodo')).toBe('@periodo');
    expect(fromLiteral('text', 'sem_aspas')).toBe('sem_aspas');
  });
});

describe('regras do filtro do bloco Fonte (épico 8)', () => {
  it('lê um nome solto como variável do registro, e não os literais', () => {
    for (const name of ['emissao', 'cliente_id', 'v2']) expect(isRecordVariable(name)).toBe(true);
    for (const literal of ['"A"', '1500.00', 'DATA(2026, 1, 1)', 'verdadeiro', 'falso', '@periodo.inicio', 'Emissao', '', '2026-10-01T08:00:00Z']) {
      expect(isRecordVariable(literal)).toBe(false);
    }
  });

  it('diz o que é o valor: data relativa, variável ou valor fixo', () => {
    expect(valueKindOf({ operator: 'last_days', values: ['30'], anchor: 'now' })).toBe('relative');
    expect(valueKindOf({ operator: '>=', values: ['emissao'], anchor: null })).toBe('variable');
    expect(valueKindOf({ operator: 'between', values: ['DATA(2026, 1, 1)', 'emissao'], anchor: null })).toBe('variable');
    expect(valueKindOf({ operator: '=', values: [''], anchor: null })).toBe('value');
    expect(valueKindOf({ operator: '=', values: [''], anchor: null }, 'variable')).toBe('variable');
    // EM and the null ones never take a variable of the record.
    expect(valueKindOf({ operator: 'in', values: ['emissao'], anchor: null }, 'variable')).toBe('value');
  });

  it('troca o tipo do valor no formato do contrato', () => {
    const fixed = { operator: '<' as const, values: ['5'], anchor: null };
    expect(withValueKind(fixed, 'relative')).toEqual({ operator: 'last_days', values: ['30'], anchor: 'now' });
    expect(withValueKind(fixed, 'variable')).toEqual({ operator: '<', values: [''], anchor: null });
    expect(withValueKind({ operator: 'in', values: ['1', '2'], anchor: null }, 'variable')).toEqual({ operator: '=', values: [''], anchor: null });
    expect(withValueKind({ operator: 'last_days', values: ['30'], anchor: 'now' }, 'value')).toEqual({ operator: '=', values: [''], anchor: null });
  });

  it('mantém a data relativa em outra data e a tira nos outros tipos', () => {
    const relative = { operator: 'last_days' as const, values: ['30'], anchor: '@periodo.inicio' };
    expect(withSourceVariableType(relative, 'date', 'datetime')).toEqual(relative);
    expect(withSourceVariableType(relative, 'date', 'integer')).toEqual({ operator: '=', values: [''], anchor: null });
    expect(withSourceVariableType({ operator: '>', values: ['loja_id'], anchor: null }, 'integer', 'decimal')).toEqual({ operator: '>', values: ['loja_id'], anchor: null });
  });

  it('aceita de 1 a 3.650 dias, inteiros, e explica a janela', () => {
    expect(readLastDays('1')).toEqual({ ok: true, value: '1' });
    expect(readLastDays('3.650')).toEqual({ ok: true, value: '3650' });
    expect(readLastDays('')).toEqual({ ok: true, value: '' });
    for (const typed of ['0', '3651', '1,5', '-1', 'abc']) expect(readLastDays(typed).ok).toBe(false);
    expect(relativeWindowText('30')).toBe('Da data − 30 dias até a véspera.');
    expect(relativeWindowText('1')).toBe('Da data − 1 dia até a véspera.');
    expect(relativeWindowText('')).toBeNull();
  });
});
