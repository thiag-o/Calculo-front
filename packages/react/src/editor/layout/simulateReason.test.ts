import { describe, expect, it } from 'vitest';
import { simulateReason } from './simulateReason';

describe('Simular na barra: o motivo de estar desabilitado', () => {
  it('sem problema e salvo, nenhum motivo', () => {
    expect(simulateReason({ problems: 0, saveStatus: 'saved' })).toBeUndefined();
  });

  it.each([
    [1, 'Resolva 1 problema para simular.'],
    [3, 'Resolva 3 problemas para simular.'],
  ])('com %i problema(s): "%s"', (problems, reason) => {
    expect(simulateReason({ problems, saveStatus: 'saved' })).toBe(reason);
  });

  it.each(['pending', 'saving'] as const)('com o salvamento %s: "Salvando…"', (saveStatus) => {
    expect(simulateReason({ problems: 0, saveStatus })).toBe('Salvando…');
  });

  it.each(['error', 'conflict'] as const)('com o salvamento em %s: pede para salvar', (saveStatus) => {
    expect(simulateReason({ problems: 0, saveStatus })).toBe('Salve o rascunho para simular.');
  });

  it('os problemas vêm antes do salvamento', () => {
    expect(simulateReason({ problems: 1, saveStatus: 'saving' })).toBe('Resolva 1 problema para simular.');
  });
});
