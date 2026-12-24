// The texts of the dismissal when every chosen record is blocked (E13-48).
import { describe, expect, it } from 'vitest';
import { dismissTitle, scopeText, type DismissTarget } from './messages';

const keys = (...resultKeys: string[]): DismissTarget => ({ kind: 'keys', resultKeys, blockedKeys: new Set(resultKeys) });

describe('Ignorar só bloqueados escolhidos por chave', () => {
  it('no plural, o título e o escopo falam em bloqueados', () => {
    expect(dismissTitle(2, 2)).toBe('Ignorar 2 registros bloqueados?');
    expect(scopeText(keys('a', 'b'))).toBe('Os 2 registros bloqueados selecionados.');
  });

  it('no singular', () => {
    expect(dismissTitle(1, 1)).toBe('Ignorar 1 registro bloqueado?');
    expect(scopeText(keys('a'))).toBe('O registro bloqueado selecionado.');
  });
});
