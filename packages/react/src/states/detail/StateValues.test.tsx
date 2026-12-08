import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUDGET_ID, CAP_ID, OPERATOR_PERMISSIONS, budget, cap, json, page, renderScreen, simulateApi } from '../api/states.test-support';
import { NO_KEY_REASON, StateValues } from './StateValues';

const SLOW = { timeout: 4000 };
const UPDATED = '2026-11-27T14:20:12Z';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Valores por chave: linha sem chave', () => {
  it('num estado global, a linha é o valor global: o botão fica habilitado e o ajuste vai sem chave', async () => {
    const api = simulateApi(OPERATOR_PERMISSIONS);
    api.respond(`GET /v1/states/${BUDGET_ID}/values`, page([{ key: null, value: '0.00', version: 49, updated_at: UPDATED }]));
    api.respond(`POST /v1/states/${BUDGET_ID}/adjustments`, json({}, 500));
    const { user } = renderScreen(<StateValues state={budget()} now={new Date(UPDATED)} />);

    const button = await screen.findByRole('button', { name: 'Ajustar valor da linha sem chave' }, SLOW);
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(button);

    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' }, SLOW);
    await user.clear(within(dialog).getByLabelText('Novo valor'));
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte extra');
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));
    const [post] = await vi.waitFor(() => {
      const calls = api.callsTo(`POST /v1/states/${BUDGET_ID}/adjustments`);
      expect(calls).toHaveLength(1);
      return calls;
    }, SLOW);
    expect(await post!.json()).toMatchObject({ key: null, expected_version: 49, value: '500.00' });
  });

  it('num estado por chave, a linha sem chave fica desabilitada com o motivo e não abre o ajuste', async () => {
    const api = simulateApi(OPERATOR_PERMISSIONS);
    api.respond(`GET /v1/states/${CAP_ID}/values`, page([{ key: null, value: '0.00', version: 3, updated_at: UPDATED }]));
    const { user } = renderScreen(<StateValues state={cap({ current: { value: '0.00', version: 3, updated_at: UPDATED } })} now={new Date(UPDATED)} />);

    const button = await screen.findByRole('button', { name: 'Ajustar valor da linha sem chave' }, SLOW);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(NO_KEY_REASON);
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
