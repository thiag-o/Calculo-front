// The modal **Ignorar com justificativa** alone (E11-21): trancado while the request is sent, and the answer that closes it.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderScreen, simulateApi } from '../api/executions.test-support';
import { DismissDialog } from './DismissDialog';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const DISMISS = `POST /v1/executions/${ID}/dismissals`;
const TOTALS = { read: 10, ok: 8, ok_with_warnings: 0, error: 1, ignored: 0, filtered: 0, dismissed: 1 };
const JUSTIFICATION = 'Item de teste, sem pontuação nesta campanha.';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DismissDialog', () => {
  it('enquanto envia, Cancelar fica desabilitado com o motivo e o Esc não fecha; ao responder, chama onDismissed', async () => {
    const api = simulateApi(['errors.ignore']);
    let answer: (response: Response) => void = () => {};
    api.respond(DISMISS, () => new Promise<Response>((resolve) => (answer = resolve)));
    const onClose = vi.fn();
    const onDismissed = vi.fn();
    const { user } = renderScreen(
      <DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: ['rk_1'] }} onClose={onClose} onDismissed={onDismissed} />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    const cancel = await within(dialog).findByRole('button', { name: 'Cancelar' });
    expect(cancel).toHaveAttribute('aria-disabled', 'true');
    expect(cancel).toHaveAccessibleDescription('Aguarde o envio da justificativa');
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    answer(json({ dismissed: 1, totals: TOTALS }));
    await waitFor(() => expect(onDismissed).toHaveBeenCalledWith({ dismissed: 1, totals: TOTALS }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('o envio por chaves leva só result_keys e a justificativa sem as pontas em branco', async () => {
    const api = simulateApi(['errors.ignore']);
    api.respond(DISMISS, json({ dismissed: 2, totals: TOTALS }));
    const { user } = renderScreen(
      <DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: ['rk_1', 'rk_2'] }} onClose={vi.fn()} onDismissed={vi.fn()} />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 2 registros com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(`  ${JUSTIFICATION}  `);

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    await waitFor(() => expect(api.callsTo(DISMISS)).toHaveLength(1));
    expect(JSON.parse(await api.callsTo(DISMISS)[0]!.text())).toEqual({ result_keys: ['rk_1', 'rk_2'], justification: JUSTIFICATION });
  });
});
