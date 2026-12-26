// **Reprocessar falhas** and the files read in the panel (E11-20): the button (only with `executions.reprocess` and records
// with error, in a finished execution that is not a simulation), the dialog with the files read, the send that opens the new
// panel, the "Arquivos lidos" section (the SHA-256 cut with the whole one in the `title`, and "corrigido"), the focus back
// and the keyboard.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  OPERATOR_PERMISSIONS,
  completed,
  execution,
  json,
  renderScreen,
  session,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c51';
const NEW_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c52';
const GET = `GET /v1/executions/${ID}`;
const RETRY = `POST /v1/executions/${ID}/failure-retries`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const HASH = '3f2a1c9d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0f9e8d7';

type Execution = Schemas['Execution'];

const FILE_READ = {
  dataset_id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01',
  dataset_name: 'Vendas',
  excel_file_id: 'f1',
  file_name: 'vendas-out.xlsx',
  sha256: HASH,
  corrected: false,
  initial_value_only: false,
};

let api: SimulatedApi;

function start(permissions: readonly string[] = [...OPERATOR_PERMISSIONS, 'executions.reprocess']) {
  api = simulateApi(permissions);
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
}

beforeEach(() => start());

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A batch finished with 12 records with error that read one Excel file. */
function withErrors(partial: Partial<Execution> = {}): Execution {
  return completed({
    id: ID,
    status: 'completed_with_errors',
    workflow_version: 1,
    totals: { read: 100, ok: 88, ok_with_warnings: 0, error: 12, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    files_read: [FILE_READ],
    ...partial,
  });
}

function renderPanel() {
  const onOpenExecution = vi.fn();
  return { ...renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={onOpenExecution} />), onOpenExecution };
}

describe('Reprocessar falhas no painel', () => {
  it('abre o diálogo com os arquivos lidos, envia {} e abre o painel da execução nova', async () => {
    api.respond(GET, json(withErrors()));
    const created = execution({ id: NEW_ID, mode: 'failure_retry' });
    api.respond(RETRY, json(created, 202));
    const { user, onOpenExecution } = renderPanel();

    const open = await screen.findByRole('button', { name: 'Reprocessar falhas' });
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    expect(dialog).toHaveAccessibleDescription('Relê só os 12 registros com erro, na mesma versão e no mesmo período.');
    expect(within(dialog).getByText('vendas-out.xlsx')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(NEW_ID));
    expect(JSON.parse(await api.callsTo(RETRY)[0]!.text())).toEqual({});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uma mudança de permissão durante o envio não desmonta o diálogo nem perde a abertura da execução nova', async () => {
    api.respond(GET, json(withErrors()));
    let release: (response: Response) => void = () => undefined;
    api.respond(RETRY, () => new Promise<Response>((resolve) => (release = resolve)));
    const { user, queryClient, onOpenExecution } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Reprocessar falhas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await waitFor(() => expect(api.callsTo(RETRY)).toHaveLength(1));

    // The session is read again while the retry is on its way, and the person no longer reprocesses.
    act(() => queryClient.setQueryData(['session'], session(OPERATOR_PERMISSIONS)));
    // Only the button of the dialog is left: the one of the header is gone (it is hidden from the tree while the dialog is open).
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Reprocessar falhas', hidden: true })).toHaveLength(1));
    expect(screen.getByRole('dialog', { name: 'Reprocessar falhas' })).toBeInTheDocument();

    release(json(execution({ id: NEW_ID, mode: 'failure_retry' }), 202));
    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(NEW_ID));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com a permissão perdida e o diálogo aberto, o envio fica desabilitado com o motivo e nada é enviado', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(RETRY, json(execution({ id: NEW_ID, mode: 'failure_retry' }), 202));
    const { user, queryClient } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Reprocessar falhas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    expect(within(dialog).getByRole('button', { name: 'Reprocessar falhas' })).toBeEnabled();

    act(() => queryClient.setQueryData(['session'], session(OPERATOR_PERMISSIONS)));

    const send = () => within(dialog).getByRole('button', { name: 'Reprocessar falhas' });
    await waitFor(() => expect(send()).toHaveAttribute('aria-disabled', 'true'));
    const reason = 'Você não tem permissão para reprocessar execuções neste tenant. Peça acesso a um Admin.';
    expect(within(dialog).getByText(reason)).toBeInTheDocument();
    expect(send()).toHaveAccessibleDescription(reason);
    await user.click(send());
    expect(api.callsTo(RETRY)).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Reprocessar falhas' })).toBeInTheDocument();
  });

  it('com a permissão perdida, o envio do formulário (o Enter) também não manda nada', async () => {
    api.respond(GET, json(withErrors()));
    api.respond(RETRY, json(execution({ id: NEW_ID, mode: 'failure_retry' }), 202));
    const { user, queryClient } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Reprocessar falhas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    act(() => queryClient.setQueryData(['session'], session(OPERATOR_PERMISSIONS)));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Reprocessar falhas' })).toHaveAttribute('aria-disabled', 'true'));

    // The form is sent without the button (the Enter of a field, or a script): the guard of the send is what holds it.
    fireEvent.submit(dialog.querySelector('form')!);

    // A send that started would be a mutation at this very moment (the request itself leaves a tick later).
    expect(queryClient.isMutating()).toBe(0);
    await act(async () => {});
    expect(api.callsTo(RETRY)).toHaveLength(0);
    expect(screen.getByRole('dialog', { name: 'Reprocessar falhas' })).toBeInTheDocument();
  });

  it('Cancelar devolve o foco ao botão que abriu o diálogo', async () => {
    api.respond(GET, json(withErrors()));
    const { user } = renderPanel();

    const open = await screen.findByRole('button', { name: 'Reprocessar falhas' });
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Reprocessar falhas' })).toHaveFocus();
  });

  it('o botão abre pelo teclado (Enter)', async () => {
    api.respond(GET, json(withErrors()));
    const { user } = renderPanel();

    const open = await screen.findByRole('button', { name: 'Reprocessar falhas' });
    open.focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('dialog', { name: 'Reprocessar falhas' })).toBeInTheDocument();
  });

  it.each([
    ['sem registros com erro', completed({ id: ID, workflow_version: 1 }), [...OPERATOR_PERMISSIONS, 'executions.reprocess']],
    ['sem executions.reprocess', withErrors(), OPERATOR_PERMISSIONS],
    ['numa simulação', withErrors({ mode: 'simulation' }), [...OPERATOR_PERMISSIONS, 'executions.reprocess', 'simulations.run']],
    ['numa execução em andamento', withErrors({ status: 'calculating', finished_at: null }), [...OPERATOR_PERMISSIONS, 'executions.reprocess']],
  ])('%s, o botão não aparece', async (_case, shown, permissions) => {
    start(permissions);
    api.respond(GET, json(shown));
    renderPanel();

    await screen.findByRole('heading', { name: shown.workflow_name });
    expect(screen.queryByRole('button', { name: 'Reprocessar falhas' })).not.toBeInTheDocument();
  });
});

describe('Arquivos lidos no painel', () => {
  it('mostra o dataset, o arquivo e o SHA-256 cortado, com o inteiro no title', async () => {
    api.respond(GET, json(withErrors()));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Arquivos lidos' });
    expect(within(section).getByText('Vendas')).toBeInTheDocument();
    expect(within(section).getByText('vendas-out.xlsx')).toBeInTheDocument();
    expect(within(section).getByTitle(HASH)).toHaveTextContent('3f2a1c9d8e7b…');
    expect(within(section).queryByText('corrigido')).not.toBeInTheDocument();
  });

  it('marca "corrigido" no arquivo que a execução recebeu corrigido', async () => {
    api.respond(GET, json(withErrors({ mode: 'failure_retry', files_read: [{ ...FILE_READ, corrected: true }] })));
    renderPanel();

    const section = await screen.findByRole('region', { name: 'Arquivos lidos' });
    expect(within(section).getByText('corrigido')).toBeInTheDocument();
  });

  it('sem arquivos lidos, a seção não aparece', async () => {
    api.respond(GET, json(withErrors({ files_read: [] })));
    renderPanel();

    await screen.findByRole('heading', { name: 'Pontuação de exemplo' });
    expect(screen.queryByRole('region', { name: 'Arquivos lidos' })).not.toBeInTheDocument();
  });
});

describe('Reprocessar falhas: o 409 reprocessing_pending no painel (D73)', () => {
  it('mostra Abrir execução e abre a execução pendente', async () => {
    const pendingId = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c47';
    api.respond(GET, json(withErrors()));
    api.respond(
      RETRY,
      new Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Conflito',
          status: 409,
          detail: 'As falhas deste período já estão sendo reprocessadas. Espere terminar.',
          code: 'reprocessing_pending',
          pending_execution: { id: pendingId, created_at: '2026-12-10T11:00:00Z' },
        }),
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    );
    const { user, onOpenExecution } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Reprocessar falhas' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar falhas' });
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar falhas' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Abrir execução' }));

    expect(onOpenExecution).toHaveBeenCalledWith(pendingId);
  });
});
