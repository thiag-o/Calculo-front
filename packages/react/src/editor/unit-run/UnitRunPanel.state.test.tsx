import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RUN_ROUTE, problem, renderTab, simulateApi, type SimulatedApi } from './unit-run.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('aba Calcular: valor inicial do estado', () => {
  it('o 409 state_initial_value aparece como erro da aba, com a mensagem da API', async () => {
    api.respond(RUN_ROUTE, problem(409, 'state_initial_value'));
    const { user } = renderTab();
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('O valor inicial do estado não está disponível');
    expect(alert).toHaveTextContent('Texto do servidor para state_initial_value.');
    expect(screen.queryByRole('heading', { name: 'Resultado' })).not.toBeInTheDocument();
  });

  it('o 422 function_unavailable mostra a mensagem do detail, como os outros erros da conexão', async () => {
    api.respond(RUN_ROUTE, problem(422, 'function_unavailable'));
    const { user } = renderTab();
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível calcular');
    expect(alert).toHaveTextContent('Texto do servidor para function_unavailable.');
  });
});
