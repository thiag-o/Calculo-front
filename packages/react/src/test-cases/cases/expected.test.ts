import { describe, expect, it } from 'vitest';
import { expectedOutputChanged, expectedPairs } from './expected';

const T1 = 'valor_item = 300.00; quantidade = 2; uf = "PE" => pontos = 18.75; elegivel = verdadeiro';

describe('saída esperada de uma linha', () => {
  it('são os pares depois do =>, sem os espaços de fora dos textos', () => {
    expect(expectedPairs(T1)).toEqual(['elegivel=verdadeiro', 'pontos=18.75']);
  });

  it('mudar só as entradas não muda a saída esperada', () => {
    expect(expectedOutputChanged(T1, T1.replace('quantidade = 2', 'quantidade = 3'))).toBe(false);
  });

  it('a ordem e os espaços dos pares não contam', () => {
    expect(expectedOutputChanged(T1, `${T1.split('=>')[0]}=>elegivel=verdadeiro ;  pontos = 18.75`)).toBe(false);
  });

  it('outro valor, um par a mais ou a menos muda a saída esperada', () => {
    expect(expectedOutputChanged(T1, T1.replace('18.75', '16.50'))).toBe(true);
    expect(expectedOutputChanged(T1, T1.replace('; elegivel = verdadeiro', ''))).toBe(true);
    expect(expectedOutputChanged(T1, `${T1}; bonus = 1`)).toBe(true);
  });

  it('o ; e o => dentro de um texto, de uma lista ou de um registro não separam pares', () => {
    const line = 'nome = "a => b" => motivo = "x; y"; itens = [{valor: 1; taxa: 0.1}]; periodo = {inicio: DATA(2026, 2, 1); fim: DATA(2026, 2, 28)}';
    expect(expectedPairs(line)).toEqual([
      'itens=[{valor:1;taxa:0.1}]',
      'motivo="x; y"',
      'periodo={inicio:DATA(2026,2,1);fim:DATA(2026,2,28)}',
    ]);
    expect(expectedOutputChanged(line, line.replace('"x; y"', '"x;y"'))).toBe(true);
  });

  it('sem => não há saída esperada', () => {
    expect(expectedPairs('valor_item = 1')).toEqual([]);
    expect(expectedOutputChanged('valor_item = 1', T1)).toBe(true);
  });
});
