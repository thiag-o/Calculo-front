// The modal **Ignorar com justificativa** alone (E11-21): trancado while the request is sent, and the answer that closes it.
import { act, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, problem, renderScreen, simulateApi } from '../api/executions.test-support';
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

  it('o limite de 10 a 500 conta pontos de código, como a API, sobre o texto sem as pontas em branco que o contador mostra', async () => {
    simulateApi(['errors.ignore']);
    const { user } = renderScreen(
      <DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: ['rk_1'] }} onClose={vi.fn()} onDismissed={vi.fn()} />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    const field = within(dialog).getByRole('textbox', { name: 'Justificativa' });
    const send = () => within(dialog).getByRole('button', { name: 'Ignorar com justificativa' });
    // The field has no `maxlength` of its own: it counts UTF-16 units, the API counts code points.
    expect(field).not.toHaveAttribute('maxlength');

    // 500 emojis are 1.000 UTF-16 units and 500 code points: the limit.
    await user.click(field);
    await user.paste(`  ${'😀'.repeat(500)}  `);
    expect(within(dialog).getByText('500/500 caracteres')).toBeInTheDocument();
    expect(send()).not.toHaveAttribute('aria-disabled');

    await user.clear(field);
    await user.paste('😀'.repeat(501));
    expect(within(dialog).getByText('501/500 caracteres')).toBeInTheDocument();
    expect(send()).toHaveAttribute('aria-disabled', 'true');
    expect(send()).toHaveAccessibleDescription('A justificativa passa de 500 caracteres. Encurte o texto.');
  });

  it('com todas as chaves recusadas, o modal diz que não há o que ignorar, em vez de "Ignorar 0 registros"', async () => {
    simulateApi(['errors.ignore']);
    renderScreen(<DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: [] }} onClose={vi.fn()} onDismissed={vi.fn()} />);

    const dialog = await screen.findByRole('dialog', { name: 'Não há registros com erro para ignorar' });
    expect(within(dialog).getByText('Os registros escolhidos foram recusados ou já não estão com erro. Escolha outros registros.')).toBeInTheDocument();
    expect(screen.queryByText(/Ignorar 0 registros/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('um grupo que ficou sem registros com erro também diz que não há o que ignorar', async () => {
    simulateApi(['errors.ignore']);
    renderScreen(
      <DismissDialog
        executionId={ID}
        target={{ kind: 'group', nodeId: 'fator', code: 'multiple_rows', label: 'Fator da categoria', count: 0 }}
        onClose={vi.fn()}
        onDismissed={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Não há registros com erro para ignorar' });
    expect(within(dialog).getByText('O grupo Fator da categoria · multiple_rows não tem mais registros com erro.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' })).toHaveAccessibleDescription(
      'Não há registros com erro neste grupo para ignorar.',
    );
  });

  it('com 100 chaves recusadas (o máximo que a API lista), o aviso diz "pelo menos 100"', async () => {
    const api = simulateApi(['errors.ignore']);
    const refused = Array.from({ length: 100 }, (_, index) => `rk_${index}`);
    api.respond(DISMISS, problem(409, 'record_not_failed', { detail: 'Só registros com erro podem ser ignorados. Nada foi gravado.', result_keys: refused }));
    const { user } = renderScreen(
      <DismissDialog
        executionId={ID}
        target={{ kind: 'keys', resultKeys: [...refused, 'rk_other'] }}
        onClose={vi.fn()}
        onDismissed={vi.fn()}
        onRefused={vi.fn()}
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 101 registros com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Pelo menos 100 registros foram recusados e saíram da seleção.');
  });

  it('com allowed falso (a permissão mudou), o modal fecha pelo onClose, menos enquanto envia', async () => {
    const api = simulateApi(['errors.ignore']);
    let answer: (response: Response) => void = () => {};
    api.respond(DISMISS, () => new Promise<Response>((resolve) => (answer = resolve)));
    let setAllowed: (value: boolean) => void = () => {};
    const onClose = vi.fn();
    const onDismissed = vi.fn();
    function Harness() {
      const [allowed, set] = useState(true);
      setAllowed = set;
      return <DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: ['rk_1'] }} allowed={allowed} onClose={onClose} onDismissed={onDismissed} />;
    }
    const { user } = renderScreen(<Harness />);
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));
    await waitFor(() => expect(api.callsTo(DISMISS)).toHaveLength(1));

    // Sending: the answer still has where to land.
    act(() => setAllowed(false));
    expect(onClose).not.toHaveBeenCalled();

    answer(json({ dismissed: 1, totals: TOTALS }));
    await waitFor(() => expect(onDismissed).toHaveBeenCalledTimes(1));
  });

  it('com allowed falso e sem envio, chama o onClose', async () => {
    simulateApi(['errors.ignore']);
    let setAllowed: (value: boolean) => void = () => {};
    const onClose = vi.fn();
    function Harness() {
      const [allowed, set] = useState(true);
      setAllowed = set;
      return <DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: ['rk_1'] }} allowed={allowed} onClose={onClose} onDismissed={vi.fn()} />;
    }
    renderScreen(<Harness />);
    await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });

    act(() => setAllowed(false));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
