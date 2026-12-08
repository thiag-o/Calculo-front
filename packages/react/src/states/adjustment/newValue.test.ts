import { describe, expect, it } from 'vitest';
import { initialValueText, isSameValue, readNewValue } from './newValue';

describe('valor novo de um ajuste', () => {
  it('lê o decimal no padrão brasileiro e manda com ponto e com as casas do estado', () => {
    expect(readNewValue('decimal', 2, '500,00')).toEqual({ ok: true, value: '500.00' });
    expect(readNewValue('decimal', 2, '1.500,5')).toEqual({ ok: true, value: '1500.50' });
    expect(readNewValue('decimal', 2, '500')).toEqual({ ok: true, value: '500.00' });
    expect(readNewValue('decimal', 2, '-3,25')).toEqual({ ok: true, value: '-3.25' });
  });

  it('recusa casas a mais, sem arredondar', () => {
    expect(readNewValue('decimal', 2, '500,001')).toEqual({ ok: false, message: 'Use no máximo 2 casas.' });
    expect(readNewValue('decimal', 1, '5,55')).toEqual({ ok: false, message: 'Use no máximo 1 casa.' });
  });

  it('o inteiro não tem casas', () => {
    expect(readNewValue('integer', null, '1.200')).toEqual({ ok: true, value: '1200' });
    expect(readNewValue('integer', null, '12,5')).toEqual({ ok: false, message: 'Use um número inteiro, sem casas.' });
  });

  it('recusa o que não é número e o campo vazio', () => {
    expect(readNewValue('decimal', 2, 'abc').ok).toBe(false);
    expect(readNewValue('decimal', 2, '   ').ok).toBe(false);
    expect(readNewValue('decimal', 2, '500.5')).toEqual({ ok: false, message: 'Use vírgula para separar os decimais, como 1.500,50.' });
  });

  it('texto, data, data e hora e verdadeiro ou falso', () => {
    expect(readNewValue('text', null, 'Ativo')).toEqual({ ok: true, value: 'Ativo' });
    expect(readNewValue('text', null, '  ')).toEqual({ ok: false, message: 'Digite o novo valor.' });
    expect(readNewValue('date', null, '2026-11-27')).toEqual({ ok: true, value: '2026-11-27' });
    expect(readNewValue('date', null, '')).toEqual({ ok: false, message: 'Escolha uma data.' });
    expect(readNewValue('datetime', null, '2026-11-27T14:05:00-03:00')).toEqual({ ok: true, value: '2026-11-27T17:05:00Z' });
    expect(readNewValue('datetime', null, '27/11/2026').ok).toBe(false);
    expect(readNewValue('boolean', null, 'true')).toEqual({ ok: true, value: true });
    expect(readNewValue('boolean', null, 'false')).toEqual({ ok: true, value: false });
    expect(readNewValue('boolean', null, '').ok).toBe(false);
  });

  it('data e data e hora são validadas no calendário: 2026-13-45, 2026-02-30 e 25:00 são recusadas', () => {
    expect(readNewValue('date', null, '2026-13-45')).toEqual({ ok: false, message: 'Escolha uma data.' });
    expect(readNewValue('date', null, '2026-02-30').ok).toBe(false);
    expect(readNewValue('date', null, '2028-02-29').ok).toBe(true);
    expect(readNewValue('datetime', null, '2026-13-45T10:00:00Z').ok).toBe(false);
    expect(readNewValue('datetime', null, '2026-02-30T10:00:00Z').ok).toBe(false);
    expect(readNewValue('datetime', null, '2026-11-27T25:00:00Z').ok).toBe(false);
    expect(readNewValue('datetime', null, '2026-11-27T10:61:00Z').ok).toBe(false);
    expect(readNewValue('datetime', null, '2026-11-27T10:00:00+25:00').ok).toBe(false);
  });

  it('a data dos anos 0 a 99 é conferida no ano dela, não em 1900 a 1999', () => {
    // Year 0 is leap (divisible by 400); 1900, where `Date.UTC` would take it, is not.
    expect(readNewValue('date', null, '0000-02-29')).toEqual({ ok: true, value: '0000-02-29' });
    expect(readNewValue('date', null, '0100-02-29').ok).toBe(false);
    expect(readNewValue('date', null, '0099-02-29').ok).toBe(false);
  });

  it('o valor de partida do campo é o atual, no padrão da tela', () => {
    expect(initialValueText('decimal', '1500.00')).toBe('1.500,00');
    expect(initialValueText('boolean', true)).toBe('true');
    expect(initialValueText('date', '2026-11-27')).toBe('2026-11-27');
  });

  it('reconhece o valor igual ao atual', () => {
    expect(isSameValue('decimal', '0.00', '0.00')).toBe(true);
    expect(isSameValue('decimal', '500.50', '500.5')).toBe(true);
    expect(isSameValue('decimal', '500.00', '0.00')).toBe(false);
    expect(isSameValue('boolean', true, true)).toBe(true);
    expect(isSameValue('datetime', '2026-11-27T17:05:00Z', '2026-11-27T17:05:00.000Z')).toBe(true);
    expect(isSameValue('text', 'a', 'b')).toBe(false);
  });
});
