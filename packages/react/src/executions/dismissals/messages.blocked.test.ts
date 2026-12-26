// The texts of the dismissal when every chosen record is blocked (E13-48).
import { describe, expect, it } from 'vitest';
import { dismissTitle, scopeText, selectionDismissReason, type DismissTarget } from './messages';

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

describe('Ignorar: os motivos com bloqueados (D384)', () => {
  it('só com erro, só bloqueados e os dois: o motivo do limite', () => {
    expect(selectionDismissReason(1001)).toBe('Selecione no máximo 1.000 registros com erro para ignorar.');
    expect(selectionDismissReason(1001, 1001)).toBe('Selecione no máximo 1.000 registros bloqueados para ignorar.');
    expect(selectionDismissReason(1001, 101)).toBe(
      'Selecione no máximo 1.000 registros para ignorar (1.001 registros: 900 com erro e 101 bloqueados).',
    );
  });

  it('dentro do limite, sem motivo; sem nenhum, diz o tipo do que se escolhe', () => {
    expect(selectionDismissReason(2, 1)).toBeUndefined();
    expect(selectionDismissReason(0)).toBe('Selecione ao menos um registro com erro para ignorar.');
    expect(selectionDismissReason(0, 1)).toBe('Selecione ao menos um registro bloqueado para ignorar.');
  });

  it('com todos recusados, o título e o escopo falam do que foi escolhido', () => {
    const none = keys();
    expect(dismissTitle(0, 1)).toBe('Não há registros bloqueados para ignorar');
    expect(scopeText(none, true)).toBe('Os registros escolhidos foram recusados ou já não estão bloqueados. Escolha outros registros.');
    expect(scopeText(none)).toBe('Os registros escolhidos foram recusados ou já não estão com erro. Escolha outros registros.');
  });

  it('o grupo dos bloqueados que ficou vazio fala em bloqueados', () => {
    expect(scopeText({ kind: 'group', nodeId: 'n', code: 'dependency_blocked', label: 'Fator', count: 0 })).toBe(
      'O grupo Fator · dependency_blocked não tem mais registros bloqueados.',
    );
  });
});
