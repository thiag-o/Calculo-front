import { describe, expect, it } from 'vitest';
import { lineCompletions } from './completions';
import { lineSlotAt } from './slots';
import { NAMES } from './test-line.test-support';

describe('lineSlotAt: onde se escreve um nome na linha do teste', () => {
  it('no começo e depois de ";" das entradas, o nome de uma entrada', () => {
    expect(lineSlotAt('')).toEqual({ kind: 'input', from: 0 });
    expect(lineSlotAt('val')).toEqual({ kind: 'input', from: 0 });
    expect(lineSlotAt('valor_item = 300.00; qu')).toEqual({ kind: 'input', from: 21 });
  });

  it('depois de "=>", o nome de uma saída', () => {
    expect(lineSlotAt('valor_item = 300.00 => ')).toEqual({ kind: 'output', from: 23 });
    expect(lineSlotAt('valor_item = 300.00 => pontos = 16.50; ele')).toEqual({ kind: 'output', from: 39 });
  });

  it('depois de "@" nas entradas, só os parâmetros', () => {
    expect(lineSlotAt('valor_item = 1; @')).toEqual({ kind: 'parameter', from: 16 });
    expect(lineSlotAt('@per')).toEqual({ kind: 'parameter', from: 0 });
    expect(lineSlotAt('valor_item = 1 => @')).toBeNull();
  });

  it('dentro de um item da lista de um Múltiplo, os campos da lista', () => {
    expect(lineSlotAt('pontuacoes = [{')).toEqual({ kind: 'field', from: 15, list: 'pontuacoes' });
    expect(lineSlotAt('pontuacoes = [{valor_compra: 100.00; ta')).toEqual({ kind: 'field', from: 37, list: 'pontuacoes' });
    expect(lineSlotAt('pontuacoes = [{valor_compra: 1}, {')).toEqual({ kind: 'field', from: 34, list: 'pontuacoes' });
  });

  it('depois de fechar a lista, volta às entradas', () => {
    expect(lineSlotAt('pontuacoes = [{taxa: 0.1}]; ')).toEqual({ kind: 'input', from: 28 });
  });

  it('num valor, num texto, depois de um nome já escrito e no período, nada', () => {
    expect(lineSlotAt('valor_item = ')).toBeNull();
    expect(lineSlotAt('valor_item = 30')).toBeNull();
    expect(lineSlotAt('uf = "P')).toBeNull();
    expect(lineSlotAt('elegivel = verd')).toBeNull();
    expect(lineSlotAt('valor_item ')).toBeNull();
    expect(lineSlotAt('pontuacoes = [{valor_compra: ')).toBeNull();
    expect(lineSlotAt('@periodo = {inicio: DATA(2026, 2, 1); ')).toBeNull();
    expect(lineSlotAt('emissao = DATA(2026, ')).toBeNull();
  });

  it('um ";" dentro de um texto não começa outro nome', () => {
    expect(lineSlotAt('uf = "a;b')).toBeNull();
    expect(lineSlotAt('uf = "a;b"; ')).toEqual({ kind: 'input', from: 12 });
  });
});

describe('lineCompletions: os nomes vêm só da análise', () => {
  it('sem a análise, nada é oferecido', () => {
    expect(lineCompletions({ kind: 'input', from: 0 }, null)).toEqual([]);
  });

  it('as entradas com o tipo e a origem, os blocos de Estado pelo id e os parâmetros', () => {
    const items = lineCompletions({ kind: 'input', from: 0 }, NAMES);
    expect(items.map((item) => [item.label, item.typeLabel, item.originLabel, item.category])).toEqual([
      ['valor_item', 'decimal(2)', 'Entrada', 'source'],
      ['quantidade', 'inteiro', 'Entrada', 'source'],
      ['uf', 'texto', 'Entrada', 'source'],
      ['pontuacoes', 'lista', 'Entrada múltipla', 'multi'],
      ['orcamento', 'decimal(2)', 'Estado', 'state'],
      ['@periodo', 'período', 'Parâmetro', 'parameter'],
    ]);
  });

  it('as saídas, os campos de uma lista e um campo de lista desconhecida', () => {
    expect(lineCompletions({ kind: 'output', from: 0 }, NAMES).map((item) => [item.label, item.typeLabel, item.category])).toEqual([
      ['pontos', 'decimal(2)', 'output'],
      ['elegivel', 'booleano', 'output'],
    ]);
    expect(lineCompletions({ kind: 'field', from: 0, list: 'pontuacoes' }, NAMES).map((item) => [item.label, item.originLabel])).toEqual([
      ['valor_compra', 'Campo de pontuacoes'],
      ['taxa', 'Campo de pontuacoes'],
    ]);
    expect(lineCompletions({ kind: 'field', from: 0, list: 'valor_item' }, NAMES)).toEqual([]);
  });

  it('o nome de estado diferente do id aparece na origem', () => {
    const names = { ...NAMES, states: [{ node_id: 'saldo_bloco', name: 'saldo', type: 'integer' as const, scale: null }] };
    const state = lineCompletions({ kind: 'input', from: 0 }, names).find((item) => item.label === 'saldo_bloco');
    expect(state?.originLabel).toBe('Estado saldo');
  });
});
