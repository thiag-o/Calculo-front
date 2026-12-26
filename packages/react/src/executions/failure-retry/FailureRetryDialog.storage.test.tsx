// D288: with the storage (S3) down, **Reprocessar falhas** answers `503 storage_unavailable` (D202): nothing was created, the dialog
// stays open with the corrected file the person chose, shows the text of the API and **Tentar de novo** sends the same request.
import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OPERATOR_PERMISSIONS, completed, execution, json, problem, renderScreen, simulateApi } from '../api/executions.test-support';
import { FailureRetryDialog } from '.';

const ORIGIN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41';
const RETRY = `POST /v1/executions/${ORIGIN_ID}/failure-retries`;
const SALES_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01';
const DOWN = 'O armazenamento está fora do ar. Tente de novo em instantes.';
const HASH = '3f2a1c9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0f9e8d7';

const ORIGIN = completed({
  id: ORIGIN_ID,
  status: 'completed_with_errors',
  workflow_version: 1,
  totals: { read: 100, ok: 88, ok_with_warnings: 0, error: 12, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  files_read: [{ dataset_id: SALES_ID, dataset_name: 'Vendas', excel_file_id: 'f1', file_name: 'vendas-out.xlsx', sha256: HASH, corrected: false, initial_value_only: false }],
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const CORRECTED = () =>
  new File(['corrigido'], 'vendas-corrigido.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

/** The dialog with the button that opened it: the focus goes back there when it closes. */
function Host({ onRetried }: { onRetried: () => void }) {
  const [open, setOpen] = useState(true);
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <button type="button" ref={setOpener}>
        Abrir reprocessar
      </button>
      {open ? (
        <FailureRetryDialog
          execution={ORIGIN}
          focusOnClose={() => opener}
          onClose={() => setOpen(false)}
          onRetried={() => {
            setOpen(false);
            onRetried();
          }}
        />
      ) : null}
    </>
  );
}

describe('Reprocessar falhas com o armazenamento fora do ar (503 storage_unavailable)', () => {
  it('no reenvio, Tentar de novo continua na tela, ocupado e com o foco; se der certo, o foco volta a quem abriu o diálogo', async () => {
    const api = simulateApi([...OPERATOR_PERMISSIONS, 'executions.reprocess']);
    let answer: (response: Response) => void = () => undefined;
    const slow = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    api.respond(RETRY, problem(503, 'storage_unavailable', { detail: DOWN }), slow);
    const onRetried = vi.fn();
    const { user } = renderScreen(<Host onRetried={onRetried} />);
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.upload(within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'), CORRECTED());
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await within(dialog).findByRole('alert');

    const retry = within(dialog).getByRole('button', { name: 'Tentar de novo' });
    await user.click(retry);

    await waitFor(() => expect(api.callsTo(RETRY)).toHaveLength(2));
    expect(retry).toBeInTheDocument();
    expect(retry).toHaveAttribute('aria-busy', 'true');
    expect(retry).toHaveFocus();

    answer(json(execution({ mode: 'failure_retry' }), 202));

    await waitFor(() => expect(onRetried).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abrir reprocessar' })).toHaveFocus());
  });

  it('Tentar de novo só aparece no 503 storage_unavailable: noutro erro da API, não', async () => {
    const api = simulateApi([...OPERATOR_PERMISSIONS, 'executions.reprocess']);
    api.respond(RETRY, problem(500, 'internal_error', { detail: 'Falha no servidor.' }));
    const { user } = renderScreen(<Host onRetried={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não foi possível reprocessar as falhas');
    expect(within(dialog).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('mostra o texto da API, mantém o arquivo corrigido e Tentar de novo envia o mesmo pedido de novo', async () => {
    const api = simulateApi([...OPERATOR_PERMISSIONS, 'executions.reprocess']);
    const created = execution({ mode: 'failure_retry' });
    api.respond(RETRY, problem(503, 'storage_unavailable', { detail: DOWN }), json(created, 202));
    const onRetried = vi.fn();
    const { user } = renderScreen(<FailureRetryDialog execution={ORIGIN} onClose={vi.fn()} onRetried={onRetried} />);
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.upload(
      within(dialog).getByLabelText('Arquivo corrigido de Vendas (.xlsx)'),
      new File(['corrigido'], 'vendas-corrigido.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    );

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    const note = await within(dialog).findByRole('alert');
    expect(note).toHaveTextContent('Não foi possível reprocessar as falhas');
    expect(note).toHaveTextContent(DOWN);
    // What the person chose is still there.
    expect(within(dialog).getByText(/vendas-corrigido\.xlsx · /)).toBeInTheDocument();
    expect(onRetried).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(onRetried).toHaveBeenCalledWith(created));
    const calls = api.callsTo(RETRY);
    expect(calls).toHaveLength(2);
    const sent = await Promise.all(calls.map((call) => call.text()));
    expect(sent[1]!.match(/; name="[^"]*"/g)).toEqual([`; name="files[${SALES_ID}]"`]);
    expect(sent[0]!.match(/; name="[^"]*"/g)).toEqual(sent[1]!.match(/; name="[^"]*"/g));
  });
});
