import { describe, expect, it } from 'vitest';
import { simulateErrorMessage } from './messages';

describe('simulateErrorMessage', () => {
  it('um erro que não é da API (como o "Failed to fetch" do navegador) vira o aviso em português', () => {
    const message = simulateErrorMessage(new TypeError('Failed to fetch'));

    expect(message).toBe('Não foi possível simular agora. Tente de novo em instantes.');
    expect(message).not.toContain('Failed to fetch');
  });
});
