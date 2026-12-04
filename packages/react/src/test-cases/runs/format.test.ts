import { describe, expect, it } from 'vitest';
import { formatValue, ranAgo, summaryText, summaryTone } from './format';

const NOW = new Date(2026, 11, 10, 14, 1, 0);

describe('Testes › quando rodaram', () => {
  it('diz "há instantes", "há 1 min", "há 2 h", "ontem 03:00" e a data', () => {
    expect(ranAgo(new Date(2026, 11, 10, 14, 0, 30).toISOString(), NOW)).toBe('há instantes');
    expect(ranAgo(new Date(2026, 11, 10, 14, 0, 0).toISOString(), NOW)).toBe('há 1 min');
    expect(ranAgo(new Date(2026, 11, 10, 12, 0, 0).toISOString(), NOW)).toBe('há 2 h');
    expect(ranAgo(new Date(2026, 11, 9, 3, 0, 0).toISOString(), NOW)).toBe('ontem 03:00');
    expect(ranAgo(new Date(2026, 9, 2, 3, 0, 0).toISOString(), NOW)).toBe('em 02/10');
    expect(ranAgo(new Date(2025, 9, 2, 3, 0, 0).toISOString(), NOW)).toBe('em 02/10/2025');
  });

  it('um relógio um pouco adiantado também é "há instantes"', () => {
    expect(ranAgo(new Date(2026, 11, 10, 14, 2, 0).toISOString(), NOW)).toBe('há instantes');
  });
});

describe('Testes › resumo da rodada', () => {
  const ranAt = new Date(2026, 11, 10, 14, 0, 0).toISOString();

  it('"4 passando · 1 falhando · rodados há 1 min", sem as contagens zeradas', () => {
    expect(summaryText({ total: 5, passed: 4, failed: 1, invalid: 0 }, ranAt, NOW)).toBe('4 passando · 1 falhando · rodados há 1 min');
    expect(summaryText({ total: 5, passed: 5, failed: 0, invalid: 0 }, ranAt, NOW)).toBe('5 passando · rodados há 1 min');
    expect(summaryText({ total: 5, passed: 2, failed: 1, invalid: 2 }, ranAt, NOW)).toBe('2 passando · 1 falhando · 2 inválidos · rodados há 1 min');
  });

  it('sem testes', () => {
    expect(summaryText({ total: 0, passed: 0, failed: 0, invalid: 0 }, ranAt, NOW)).toBe('Nenhum teste rodou · rodou há 1 min');
  });

  it('o ponto é verde só quando tudo passou', () => {
    expect(summaryTone({ total: 5, passed: 5, failed: 0, invalid: 0 })).toBe('green');
    expect(summaryTone({ total: 5, passed: 4, failed: 1, invalid: 0 })).toBe('red');
    expect(summaryTone({ total: 5, passed: 4, failed: 0, invalid: 1 })).toBe('red');
    expect(summaryTone({ total: 0, passed: 0, failed: 0, invalid: 0 })).toBe('gray');
  });
});

describe('Testes › valores da grade', () => {
  it('número no padrão brasileiro, com todas as casas', () => {
    expect(formatValue('16.50')).toBe('16,50');
    expect(formatValue('1500.00')).toBe('1.500,00');
    expect(formatValue('-3')).toBe('-3');
    expect(formatValue('0.1000')).toBe('0,1000');
  });

  it('nulo, verdadeiro e falso', () => {
    expect(formatValue(null)).toBe('nulo');
    expect(formatValue(true)).toBe('verdadeiro');
    expect(formatValue(false)).toBe('falso');
  });

  it('data e data e hora', () => {
    expect(formatValue('2026-02-28')).toBe('28/02/2026');
    expect(formatValue('2026-02-28T10:30:00-03:00')).toMatch(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}:\d{2}$/);
  });

  it('texto como veio', () => {
    expect(formatValue('PE')).toBe('PE');
    expect(formatValue('')).toBe('');
  });

  it('a lista de um Múltiplo, item a item', () => {
    expect(formatValue([{ valor_compra: '100.00', taxa: '0.1000' }, { valor_compra: '2500.50', taxa: null }])).toBe(
      '[{valor_compra: 100,00; taxa: 0,1000}, {valor_compra: 2.500,50; taxa: nulo}]',
    );
    expect(formatValue([])).toBe('[]');
  });
});
