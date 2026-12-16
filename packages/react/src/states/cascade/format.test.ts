import { describe, expect, it } from 'vitest';
import type { CascadeRecord } from '../api';
import { changedFields, numberDifference, parametersText, periodText, progressText, signedNumberText } from './format';

describe('textos da simulação de cascata', () => {
  it('um período de um mês inteiro vira "fev/2026"; outro, as duas datas', () => {
    expect(periodText({ start: '2026-02-01', end: '2026-02-28' })).toBe('fev/2026');
    expect(periodText({ start: '2024-02-01', end: '2024-02-29' })).toBe('fev/2024');
    expect(periodText({ start: '2026-12-01', end: '2026-12-31' })).toBe('dez/2026');
    expect(periodText({ start: '2026-02-01', end: '2026-02-15' })).toBe('01/02/2026 a 15/02/2026');
    expect(periodText({ start: '2026-01-01', end: '2026-02-28' })).toBe('01/01/2026 a 28/02/2026');
  });

  it('os parâmetros mostram só os valores', () => {
    expect(parametersText({ periodo: { start: '2026-02-01', end: '2026-02-28' }, regiao: 'Sul' })).toBe('fev/2026 · Sul');
    expect(parametersText({})).toBe('');
  });

  it('a diferença é exata e leva o sinal', () => {
    expect(numberDifference('500.00', '0.00')).toBe('500.00');
    expect(numberDifference('0.00', '500.00')).toBe('-500.00');
    expect(numberDifference('0.1', '0.2')).toBe('-0.1');
    expect(numberDifference('1000', '999.99')).toBe('0.01');
    expect(signedNumberText('585.60')).toBe('+585,60');
    expect(signedNumberText('-1500.00')).toBe('-1.500,00');
    expect(signedNumberText('0.00')).toBe('0,00');
  });

  it('o andamento diz o passo que está sendo refeito', () => {
    expect(progressText({ steps_done: 1, steps_total: 3 })).toBe('Simulando o passo 2 de 3');
    expect(progressText({ steps_done: 3, steps_total: 3 })).toBe('Simulando o passo 3 de 3');
  });

  it('o registro sem original lista todas as saídas novas, com "—" no lado original', () => {
    const record = {
      original: null,
      simulated: { before: '0.00', after: '150.00', outputs: { pontos: '150.00', elegivel: true } },
    } satisfies Pick<CascadeRecord, 'original' | 'simulated'>;
    expect(changedFields(record)).toEqual([
      { name: 'pontos', original: '—', simulated: '150,00' },
      { name: 'elegivel', original: '—', simulated: 'Verdadeiro' },
    ]);
  });
});
