import { describe, expect, it } from 'vitest';
import { stateScalarText, stateScalarType } from './state';

describe('Valores do estado numa execução', () => {
  it('o tipo vem da forma do valor', () => {
    expect(stateScalarType('1000.00')).toBe('decimal');
    expect(stateScalarType('27')).toBe('integer');
    expect(stateScalarType('2026-02-01')).toBe('date');
    expect(stateScalarType('2026-02-01T14:05:00Z')).toBe('datetime');
    expect(stateScalarType(true)).toBe('boolean');
    expect(stateScalarType('007')).toBe('text');
    expect(stateScalarType('Ativo')).toBe('text');
  });

  it('sai no padrão brasileiro, com todas as casas que a API mandou', () => {
    expect(stateScalarText('1000.00')).toBe('1.000,00');
    expect(stateScalarText('0.00')).toBe('0,00');
    expect(stateScalarText('-29.95')).toBe('-29,95');
    expect(stateScalarText('2026-02-01')).toBe('01/02/2026');
    expect(stateScalarText(true)).toBe('Verdadeiro');
    expect(stateScalarText(false)).toBe('Falso');
    expect(stateScalarText('007')).toBe('007');
  });
});

describe('Valores do estado com o tipo conhecido', () => {
  it('o tipo declarado vale mais que a forma: um texto "1.5" fica como veio', () => {
    expect(stateScalarText('1.5', 'text')).toBe('1.5');
    expect(stateScalarText('1.5', 'decimal')).toBe('1,5');
  });
});
