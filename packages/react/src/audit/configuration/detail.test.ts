import { describe, expect, it } from 'vitest';
import { detailPairs, isKnownKey, keyLabel, scalarText } from './detail';
import type { ConfigurationEvent } from './queries';

function event(before: Record<string, unknown> | null, after: Record<string, unknown> | null): ConfigurationEvent {
  return { detail: { before, after } } as unknown as ConfigurationEvent;
}

describe('detalhe de um evento de configuração', () => {
  it('uma chave herdada do protótipo não vira rótulo: "constructor" aparece como veio', () => {
    expect(keyLabel('constructor')).toBe('constructor');
    expect(keyLabel('toString')).toBe('toString');
    expect(isKnownKey('constructor')).toBe(false);
    expect(keyLabel('name')).toBe('Nome');
    expect(isKnownKey('name')).toBe(true);
  });

  it('uma situação herdada do protótipo não vira rótulo', () => {
    expect(scalarText('status', 'constructor')).toBe('constructor');
    expect(scalarText('status', 'in_review')).toBe('Em revisão');
    expect(scalarText('name', 'draft')).toBe('draft');
  });

  it('uma chave "constructor" nos dados é um campo como outro qualquer', () => {
    const [pair] = detailPairs(event({}, { constructor: 'x' }));
    expect(pair).toMatchObject({ key: 'constructor', before: undefined, after: 'x', change: 'added' });
    const [same] = detailPairs(event({}, {}));
    expect(same).toBeUndefined();
  });

  it('o "O que mudou" não depende da ordem das chaves de um objeto', () => {
    const reordered = detailPairs(event({ changes: { a: 1, b: [{ x: 1, y: 2 }] } }, { changes: { b: [{ y: 2, x: 1 }], a: 1 } }));
    expect(reordered[0]?.change).toBeNull();
    const changed = detailPairs(event({ changes: { a: 1, b: 2 } }, { changes: { b: 3, a: 1 } }));
    expect(changed[0]?.change).toBe('changed');
    const sizes = detailPairs(event({ changes: { a: 1 } }, { changes: { a: 1, b: undefined } }));
    expect(sizes[0]?.change).toBe('changed');
  });

  it('uma lista em outra ordem é uma mudança', () => {
    const [pair] = detailPairs(event({ tests: [1, 2] }, { tests: [2, 1] }));
    expect(pair?.change).toBe('changed');
  });
});
