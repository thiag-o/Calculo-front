import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api';
import { isFinalSimulateError, simulateErrorMessage } from './messages';

describe('simulateErrorMessage', () => {
  it('um erro que não é da API (como o "Failed to fetch" do navegador) vira o aviso em português', () => {
    const message = simulateErrorMessage(new TypeError('Failed to fetch'));

    expect(message).toBe('Não foi possível simular agora. Tente de novo em instantes.');
    expect(message).not.toContain('Failed to fetch');
  });
});

describe('isFinalSimulateError', () => {
  const refusal = (code: string) => new ApiError({ status: 409, code, message: 'Recusado.' });

  it.each(['execution_not_applied', 'cascade_needs_trace', 'cascade_list_unavailable'])('%s não muda tentando de novo', (code) => {
    expect(isFinalSimulateError(refusal(code))).toBe(true);
  });

  it('outra recusa, ou um erro que não é da API, pode ser tentada de novo', () => {
    expect(isFinalSimulateError(refusal('cascade_too_long'))).toBe(false);
    expect(isFinalSimulateError(new TypeError('Failed to fetch'))).toBe(false);
  });
});
