import { describe, expect, it } from 'vitest';
import type { WorkflowParameter } from '../../../formula';
import { compatibleReferences, linksByName, targetOf, typeFits, type TargetParameter, type ValueShape } from './compatibility';

const shape = (type: ValueShape['type'], scale: number | null = null, list = false): ValueShape => ({ type, scale, list });

const parameter = (name: string, value: ValueShape): WorkflowParameter =>
  ({ name, ...value, required: true, default: null, allowed_values: null }) as unknown as WorkflowParameter;

const OWN = [
  parameter('periodo', shape('period')),
  parameter('quantidade', shape('integer')),
  parameter('taxa', shape('decimal', 3)),
  parameter('meta', shape('decimal', 2)),
  parameter('dia', shape('date')),
  parameter('lojas', shape('text', null, true)),
  parameter('nome', shape('text')),
];

const texts = (target: ValueShape, required = false) =>
  compatibleReferences(OWN, { name: 'alvo', required, ...target }).map((reference) => reference.text);

describe('Parâmetros da origem: tipos compatíveis', () => {
  it('inteiro em decimal aparece; decimal de 3 casas em decimal de 2 não aparece', () => {
    expect(texts(shape('decimal', 2))).toEqual(['@quantidade', '@meta']);
  });

  it('decimal serve a decimal com casas iguais ou maiores', () => {
    expect(texts(shape('decimal', 3))).toEqual(['@quantidade', '@taxa', '@meta']);
  });

  it('decimal não serve a inteiro', () => {
    expect(texts(shape('integer'))).toEqual(['@quantidade']);
  });

  it('data aceita as datas e as partes do período', () => {
    expect(texts(shape('date'))).toEqual(['@periodo.inicio', '@periodo.fim', '@dia']);
  });

  it('período só serve a período, inteiro', () => {
    expect(texts(shape('period'))).toEqual(['@periodo']);
    expect(typeFits(shape('date'), shape('period'))).toBe(false);
  });

  it('data e hora não aceita data nem parte de período', () => {
    expect(texts(shape('datetime'))).toEqual([]);
  });

  it('lista só serve a lista do mesmo tipo de item', () => {
    expect(texts(shape('text', null, true))).toEqual(['@lojas']);
    expect(texts(shape('text'))).toEqual(['@nome']);
    expect(typeFits(shape('integer', null, true), shape('decimal', 2, true))).toBe(false);
  });

  it('targetOf leva as casas e a lista do contrato', () => {
    const target = targetOf({ name: 'taxas', type: 'decimal', required: true, has_default: false, scale: 2, list: true });
    expect(target).toEqual({ name: 'taxas', type: 'decimal', required: true, scale: 2, list: true });
  });
});

describe('Parâmetros da origem: opcional sem padrão', () => {
  const optional = { ...parameter('nome', shape('text')), required: false };
  const withDefault = { ...optional, name: 'outro', default: { kind: 'fixed', value: '"A"' } } as WorkflowParameter;
  const target: TargetParameter = { name: 'nome', type: 'text', required: true, scale: null, list: false };

  it('fica fora da lista e da ligação automática de um parâmetro obrigatório', () => {
    expect(compatibleReferences([optional, withDefault], target).map((reference) => reference.text)).toEqual(['@outro']);
    expect(linksByName([optional], [target], [])).toEqual([]);
  });

  it('entra num parâmetro opcional da origem', () => {
    expect(linksByName([optional], [{ ...target, required: false }], [])).toEqual([{ name: 'nome', value: '@nome' }]);
  });
});

describe('Parâmetros da origem: ligação pelo mesmo nome', () => {
  const period = targetOf({ name: 'periodo', type: 'period', required: true, has_default: true, scale: null, list: false });

  it('liga periodo ao @periodo; com um @periodo de texto, não liga', () => {
    expect(linksByName(OWN, [period], [])).toEqual([{ name: 'periodo', value: '@periodo' }]);
    expect(linksByName([parameter('periodo', shape('text'))], [period], [])).toEqual([]);
  });

  it('não troca o que já tem valor', () => {
    expect(linksByName(OWN, [period], [{ name: 'periodo', value: '@outro' }])).toEqual([]);
  });
});
