import { describe, expect, it } from 'vitest';
import { LANGUAGE, PARAMETERS, WHERE_SYMBOLS } from './formula.test-support';
import { highlightSegments } from './highlight';
import { languageKeywords, whereCompletions, whereSlotAt } from './where';

const slot = (before: string) => whereSlotAt(before, LANGUAGE, WHERE_SYMBOLS);
const labels = (before: string) => {
  const at = slot(before);
  return at ? whereCompletions(at, WHERE_SYMBOLS, PARAMETERS, LANGUAGE).map((item) => item.label) : null;
};

describe('onde: o ponto da condição em que o cursor está', () => {
  it('lê a lista agregada pelo campo usado antes do onde, ou pela própria lista', () => {
    expect(slot('SOMA(valor_compra[] * taxa[] onde ')).toEqual({ kind: 'field', list: 'compras', from: 34 });
    expect(slot('MÉDIA(compras[] onde ')).toMatchObject({ kind: 'field', list: 'compras' });
    // Aggregation names and aliases without case, and parentheses inside the item expression.
    expect(slot('min((valor_compra[] + 1) onde ')).toMatchObject({ kind: 'field', list: 'compras' });
    expect(slot('SOMA(1 onde ')).toMatchObject({ kind: 'field', list: null });
  });

  it('segue campo, operador, valor e conector, com o entre e a lista do em', () => {
    expect(slot('SOMA(taxa[] onde campanha_id ')?.kind).toBe('operator');
    expect(slot('SOMA(taxa[] onde campanha_id >')).toMatchObject({ kind: 'operator', from: 29 });
    expect(slot('SOMA(taxa[] onde campanha_id en')?.kind).toBe('operator');
    expect(slot('SOMA(taxa[] onde campanha_id = ')?.kind).toBe('value');
    expect(slot('SOMA(taxa[] onde campanha_id = @meta_minima ')?.kind).toBe('connector');
    expect(slot('SOMA(taxa[] onde campanha_id = 1 e ')?.kind).toBe('field');
    expect(slot('SOMA(taxa[] onde campanha_id em (')?.kind).toBe('value');
    expect(slot('SOMA(taxa[] onde campanha_id em (1, ')?.kind).toBe('value');
    expect(slot('SOMA(taxa[] onde campanha_id em (1, 2) ')?.kind).toBe('connector');
    // The second bound of `entre a e b` is a value, not a field.
    expect(slot('SOMA(taxa[] onde taxa entre 1 e 2 ')?.kind).toBe('connector');
  });

  it('fora de uma agregação, antes do onde, dentro de um texto ou colado a um número, não há condição', () => {
    expect(slot('valor_item onde ')).toBeNull();
    expect(slot('SOMA(taxa[]) onde ')).toBeNull();
    expect(slot('SOMA(taxa[] ')).toBeNull();
    expect(slot('SOMA(taxa[] ond')).toBeNull();
    expect(slot('ARRED(SOMA(taxa[]) onde ')).toBeNull();
    expect(slot('SOMA(taxa[] onde nome = "a ')).toBeNull();
    expect(slot('SOMA(taxa[] onde campanha_id = 1')).toBeNull();
    expect(slot('SOMA(taxa[] onde campanha_id campanha_id ')).toBeNull();
  });
});

describe('onde: o que o autocomplete oferece', () => {
  it('no campo, os campos da lista sem [], depois os lineares e os parâmetros', () => {
    expect(labels('SOMA(valor_compra[] * taxa[] onde ')).toEqual([
      'campanha_id',
      'valor_compra',
      'taxa',
      'valor_item',
      'pontos_historico',
      '@periodo',
      '@meta_minima',
      '@categorias',
      '@lojas',
    ]);
    const field = whereCompletions(slot('SOMA(taxa[] onde ')!, WHERE_SYMBOLS, [], LANGUAGE)[0];
    expect(field).toEqual({
      type: 'symbol',
      label: 'campanha_id',
      insertText: 'campanha_id',
      typeLabel: 'inteiro',
      originLabel: 'Campo de compras',
      category: 'multi',
    });
  });

  it('sem lista conhecida, só os lineares e os parâmetros', () => {
    expect(labels('SOMA(1 onde ')).toEqual(['valor_item', 'pontos_historico', '@periodo', '@meta_minima', '@categorias', '@lojas']);
  });

  it('no operador, os do bloco where; no conector, o conector', () => {
    expect(labels('SOMA(taxa[] onde taxa ')).toEqual(LANGUAGE.where.operators);
    expect(labels('SOMA(taxa[] onde taxa > 0 ')).toEqual(['e']);
    const other = { ...LANGUAGE, where: { keyword: 'where', connector: 'and', operators: ['=='] } };
    const at = whereSlotAt('SUM(taxa[] where taxa ', { ...other, functions: [{ ...LANGUAGE.functions[3]!, name: 'SUM' }] }, WHERE_SYMBOLS);
    expect(at && whereCompletions(at, WHERE_SYMBOLS, [], other).map((item) => item.label)).toEqual(['==']);
  });

  it('as palavras reservadas incluem o onde e o conector do bloco where', () => {
    expect(languageKeywords(LANGUAGE)).toEqual(LANGUAGE.keywords);
    expect(languageKeywords({ ...LANGUAGE, keywords: ['nulo'] })).toEqual(['nulo', 'onde', 'e']);
  });
});

describe('realce do campo simples', () => {
  it('marca parâmetros, palavras reservadas e o trecho do problema, fora dos textos', () => {
    const text = 'SOMA(x[] onde a = @lojas e b = "onde")';
    const problem = { code: 'syntax_error', message: '', path: null, node_id: null, start: 9, end: 13, suggestion: null } as const;
    expect(highlightSegments(text, languageKeywords(LANGUAGE), [problem])).toEqual([
      { text: 'SOMA(x[] ', kind: null, problem: false },
      { text: 'onde', kind: 'keyword', problem: true },
      { text: ' a = ', kind: null, problem: false },
      { text: '@lojas', kind: 'parameter', problem: false },
      { text: ' ', kind: null, problem: false },
      { text: 'e', kind: 'keyword', problem: false },
      { text: ' b = "onde")', kind: null, problem: false },
    ]);
  });

  it('converte a posição do problema de pontos de código para o texto da tela', () => {
    const text = '"🙂" onde';
    const problem = { code: 'where_outside_aggregation', message: '', path: null, node_id: null, start: 4, end: 8, suggestion: null } as const;
    const marked = highlightSegments(text, ['onde'], [problem]).filter((segment) => segment.problem);
    expect(marked.map((segment) => segment.text)).toEqual(['onde']);
  });
});
