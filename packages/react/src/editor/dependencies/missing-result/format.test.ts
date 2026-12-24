import { describe, expect, it } from 'vitest';
import { parameterText } from './format';

describe('parâmetros da origem sem resultado', () => {
  it('mostra o texto só com dígitos como veio', () => {
    expect(parameterText('2026')).toBe('2026');
  });

  it('mostra o número como veio', () => {
    expect(parameterText('100.00')).toBe('100.00');
  });

  it('formata a data e o período', () => {
    expect(parameterText('2026-02-01')).toBe('01/02/2026');
    expect(parameterText({ start: '2026-02-01', end: '2026-02-28' })).toBe('01/02/2026 a 28/02/2026');
  });

  it('junta os itens da lista', () => {
    expect(parameterText(['2026', '2026-02-01'])).toBe('2026, 01/02/2026');
  });

  it('diz o booleano por extenso', () => {
    expect(parameterText(true)).toBe('verdadeiro');
    expect(parameterText(false)).toBe('falso');
  });

  it('diz que a lista vazia não tem valor', () => {
    expect(parameterText([])).toBe('Nenhum valor');
  });
});
