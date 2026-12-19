// D288: with the storage (S3) down, the routes that read the traces answer `503 storage_unavailable` (D202). **Ignorar com
// justificativa** keeps the dialog open with the justification typed, shows the text of the API and **Tentar de novo** sends the
// same request; the list **Ignorados** shows the text and asks for the same page again.
import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, problem, renderScreen, simulateApi } from '../api/executions.test-support';
import { DismissDialog } from './DismissDialog';
import { DismissedSection } from './DismissedSection';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const DISMISS = `POST /v1/executions/${ID}/dismissals`;
const DISMISSALS = `GET /v1/executions/${ID}/dismissals`;
const TOTALS = { read: 10, ok: 8, ok_with_warnings: 0, error: 1, ignored: 0, filtered: 0, dismissed: 1 };
const JUSTIFICATION = 'Item de teste, sem pontuação nesta campanha.';
const DOWN = 'O armazenamento está fora do ar. Tente de novo em instantes.';

const down = () => problem(503, 'storage_unavailable', { detail: DOWN });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The dialog with the button that opened it: the focus goes back there when it closes. */
function Host({ onDismissed }: { onDismissed: () => void }) {
  const [open, setOpen] = useState(true);
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button type="button" ref={setOpener}>
        Abrir ignorar
      </button>
      {open ? (
        <DismissDialog
          executionId={ID}
          target={{ kind: 'keys', resultKeys: ['rk_1'] }}
          focusOnClose={() => opener}
          onClose={() => setOpen(false)}
          onDismissed={() => {
            setOpen(false);
            onDismissed();
          }}
        />
      ) : null}
    </>
  );
}

describe('Ignorados com o armazenamento fora do ar (503 storage_unavailable)', () => {
  it('no reenvio, Tentar de novo continua na tela, ocupado e com o foco; se der certo, o foco volta a quem abriu o diálogo', async () => {
    const api = simulateApi(['errors.ignore']);
    let answer: (response: Response) => void = () => undefined;
    const slow = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    api.respond(DISMISS, down(), slow);
    const onDismissed = vi.fn();
    const { user } = renderScreen(<Host onDismissed={onDismissed} />);
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));
    await within(dialog).findByRole('alert');

    const retry = within(dialog).getByRole('button', { name: 'Tentar de novo' });
    await user.click(retry);

    await waitFor(() => expect(api.callsTo(DISMISS)).toHaveLength(2));
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveAttribute('aria-busy', 'true');
    expect(retry).toHaveFocus();

    answer(json({ dismissed: 1, totals: TOTALS }));

    await waitFor(() => expect(onDismissed).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abrir ignorar' })).toHaveFocus());
  });

  it('Tentar de novo só aparece no 503 storage_unavailable: noutro erro da API, não', async () => {
    const api = simulateApi(['errors.ignore']);
    api.respond(DISMISS, problem(500, 'internal_error', { detail: 'Falha no servidor.' }));
    const { user } = renderScreen(<Host onDismissed={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);
    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não foi possível ignorar os registros');
    expect(within(dialog).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('Ignorar com justificativa mostra o texto da API, mantém a justificativa e Tentar de novo envia o mesmo pedido de novo', async () => {
    const api = simulateApi(['errors.ignore']);
    api.respond(DISMISS, down(), json({ dismissed: 1, totals: TOTALS }));
    const onDismissed = vi.fn();
    const { user } = renderScreen(
      <DismissDialog executionId={ID} target={{ kind: 'keys', resultKeys: ['rk_1'] }} onClose={vi.fn()} onDismissed={onDismissed} />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Ignorar 1 registro com erro?' });
    await user.click(within(dialog).getByRole('textbox', { name: 'Justificativa' }));
    await user.paste(JUSTIFICATION);

    await user.click(within(dialog).getByRole('button', { name: 'Ignorar com justificativa' }));

    const note = await within(dialog).findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível ignorar os registros');
    expect(note).toHaveTextContent(DOWN);
    expect(within(dialog).getByRole('textbox', { name: 'Justificativa' })).toHaveValue(JUSTIFICATION);
    expect(onDismissed).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(onDismissed).toHaveBeenCalledWith({ dismissed: 1, totals: TOTALS }));
    const calls = api.callsTo(DISMISS);
    expect(calls).toHaveLength(2);
    const [first, second] = await Promise.all(calls.map((call) => call.text()));
    expect(JSON.parse(second!)).toEqual({ result_keys: ['rk_1'], justification: JUSTIFICATION });
    expect(first).toBe(second);
  });

  it('a lista mostra o texto da API e Tentar de novo lê a mesma lista de novo', async () => {
    const api = simulateApi();
    api.respond(DISMISSALS, down(), json({ items: [], next_cursor: null }));
    const { user } = renderScreen(<DismissedSection executionId={ID} total={1} />);

    const note = await screen.findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível carregar os registros ignorados');
    expect(note).toHaveTextContent(DOWN);
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Nenhum registro ignorado ainda')).toBeInTheDocument();
    const calls = api.callsTo(DISMISSALS);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url).toBe(calls[0]!.url);
  });
});
