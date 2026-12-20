// The confirmation of a reprocessing (E11-19): the band with the deadline, **Confirmar entrega** with the dialog and the
// counts, the panel going to delivering, the `409 reprocessing_outdated` with its two actions, the other errors, the
// expired reprocessing and the keyboard.
import type { Mutation, QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { Button } from '../../design-system';
import { clearSessionData } from '../../session';
import { executionKey, useExecution } from '../api';
import { execution, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel } from '../detail';
import { shortDateTime } from '../list/format';
import { AwaitingConfirmation, type AwaitingConfirmationProps } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c42';
const GET = `GET /v1/executions/${ID}`;
const CONFIRM = `POST /v1/executions/${ID}/confirmation`;
const CANCEL = `POST /v1/executions/${ID}/cancel`;
const DIFF = `GET /v1/executions/${ID}/diff`;
const DIFF_RECORDS = `GET /v1/executions/${ID}/diff/records`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const EXPIRES_AT = '2026-12-17T17:00:00Z';

const REPROCESSOR_PERMISSIONS = ['workflows.view', 'executions.view', 'executions.reprocess', 'traces.view'];
const VIEWER_PERMISSIONS = ['workflows.view', 'executions.view'];

type Execution = Schemas['Execution'];
type DiffCounts = Schemas['DiffCounts'];

const COUNTS: DiffCounts = { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 };
const OUTDATED_TEXT = 'Outra entrega mudou este período depois do reprocessamento. Cancele e reprocesse de novo.';

let api: SimulatedApi;

function start(permissions: readonly string[] = REPROCESSOR_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
  api.respond(DIFF, json(diffSummary()));
  api.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
}

beforeEach(() => start());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function reprocessing(partial: Partial<Execution> = {}): Execution {
  return execution({
    id: ID,
    mode: 'reprocessing',
    status: 'awaiting_confirmation',
    workflow_version: 2,
    total_records: 10000,
    progress: { chunks_done: 4, records_done: 10000 },
    totals: { read: 10000, ok: 10000, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    started_at: '2026-12-11T09:00:02Z',
    data_read_at: '2026-12-11T09:00:03Z',
    origin_execution: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
    confirmation: { expires_at: EXPIRES_AT, confirmed_by: null, confirmed_at: null },
    diff_summary: COUNTS,
    ...partial,
  });
}

function diffSummary(): Schemas['ExecutionDiff'] {
  return {
    execution_id: ID,
    mode: 'reprocessing',
    status: 'awaiting_confirmation',
    against: { scope_hash: '9f2c', delivered_keys: 10000 },
    counts: COUNTS,
    old_values: 'available',
    state_notice: null,
  };
}

/** The reprocessing the confirmation returns: delivering. */
function delivering(): Execution {
  return reprocessing({
    status: 'delivering',
    confirmation: {
      expires_at: EXPIRES_AT,
      confirmed_by: { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' },
      confirmed_at: '2026-12-11T10:00:00Z',
    },
  });
}

function renderPanel() {
  return renderScreen(<ExecutionPanel executionId={ID} />);
}

/** A response held until the test releases it. */
function held() {
  let release: (response: Response) => void = () => undefined;
  const route = () =>
    new Promise<Response>((resolve) => {
      release = resolve;
    });
  return { route, release: (response: Response) => release(response) };
}

/** The mutations in flight now: they go on after `clearSessionData` removes them from the cache. */
function pendingMutations(queryClient: QueryClient): Mutation[] {
  return queryClient.getMutationCache().getAll().filter((mutation) => mutation.state.status === 'pending');
}

/**
 * Waits for the answers already released to be taken in, without guessing a time: the mutations given (taken before the
 * cache is cleared) leave `pending`, no query is fetching, and the callbacks of the mutations, which TanStack Query
 * notifies on the next turn of the event loop, run.
 */
async function settle(queryClient: QueryClient, mutations: readonly Mutation[] = pendingMutations(queryClient)) {
  await waitFor(() => {
    expect(mutations.filter((mutation) => mutation.state.status === 'pending')).toHaveLength(0);
    expect(queryClient.isFetching()).toBe(0);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The band fed by the execution in the cache, as the panel mounts it: a change of status reaches it. */
function LiveBand(props: Omit<AwaitingConfirmationProps, 'execution'>) {
  const query = useExecution(ID);
  if (!query.data) return null;
  // Each commit records whether the note "Não foi possível cancelar" is in the document when the commit lands.
  return (
    <Profiler id="band" onRender={() => noteInCommits.push(document.querySelector('[role="group"][aria-label="Não foi possível cancelar"]') !== null)}>
      <AwaitingConfirmation execution={query.data} {...props} />
    </Profiler>
  );
}

/** Whether the note of the failed cancel was in the document, in each commit of the band. */
const noteInCommits: boolean[] = [];

const BAND_TITLE = () => `Aguardando confirmação · confirme até ${shortDateTime(EXPIRES_AT)}`;

describe('Aguardando confirmação', () => {
  it('mostra a faixa com o prazo, Confirmar entrega e Cancelar, sem o Cancelar execução do topo', async () => {
    api.respond(GET, json(reprocessing()));
    renderPanel();

    expect(await screen.findByText(BAND_TITLE())).toBeInTheDocument();
    expect(shortDateTime(EXPIRES_AT)).toMatch(/^17\/12 às \d{2}:\d{2}$/);
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar execução' })).not.toBeInTheDocument();
    // The status of the execution is the wait, amber and without pulse.
    expect(screen.getByText('Aguardando confirmação')).toBeInTheDocument();
  });

  it('Confirmar entrega abre o modal com as contagens, envia o POST e o painel vai para entregando', async () => {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, json(delivering()));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog', { name: 'Entregar 312 registros com a revisão nova?' });
    expect(dialog).toHaveAccessibleDescription('Os 9.688 iguais não mudam.');
    expect(api.callsTo(CONFIRM)).toHaveLength(0);

    // After the confirmation the panel asks the API as a batch: the delivering one stays.
    api.respond(GET, json(delivering()));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(CONFIRM)).toHaveLength(1);
    expect(screen.queryByText(BAND_TITLE())).not.toBeInTheDocument();
    expect(screen.getByText('Calculando')).toBeInTheDocument();
    // Delivering is the phase of a running batch: "Cancelar execução" is back in the header.
    expect(screen.getByRole('button', { name: 'Cancelar execução' })).toBeInTheDocument();
    // The focus goes to the title of the panel, since the button that opened the dialog is gone.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveFocus());
  });

  it('Voltar fecha o modal sem enviar nada', async () => {
    api.respond(GET, json(reprocessing()));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(CONFIRM)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toHaveFocus();
  });

  it('o reprocessing_outdated fecha o modal e mostra a mensagem da API com Cancelar', async () => {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, problem(409, 'reprocessing_outdated', { detail: OUTDATED_TEXT }));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível confirmar a entrega');
    expect(alert).toHaveTextContent(OUTDATED_TEXT);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Confirming again would fail the same way: the button goes; "Cancelar" stays, once.
    expect(screen.queryByRole('button', { name: 'Confirmar entrega' })).not.toBeInTheDocument();
    const cancel = screen.getByRole('button', { name: 'Cancelar' });
    // The focus goes to the note, a group named after the error.
    await waitFor(() => expect(screen.getByRole('group', { name: 'Não foi possível confirmar a entrega' })).toHaveFocus());

    api.respond(CANCEL, json(reprocessing({ status: 'cancelled' })));
    await user.click(cancel);
    const dialog = await screen.findByRole('dialog', { name: 'Cancelar execução' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar execução' }));
    await waitFor(() => expect(api.callsTo(CANCEL)).toHaveLength(1));
  });

  /** The band alone, as the panel mounts it once the reprocessing dialog (F191) fills the slot; up to the outdated note. */
  async function outdatedBand() {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, problem(409, 'reprocessing_outdated', { detail: OUTDATED_TEXT }));
    const reprocessAgain = vi.fn();
    const cancel = vi.fn();
    const { user, queryClient } = renderScreen(
      <LiveBand
        canConfirm
        cancelAction={(beforeRequest) => (
          <Button
            onClick={() => {
              beforeRequest();
              cancel();
            }}
          >
            Cancelar
          </Button>
        )}
        onReprocessAgain={reprocessAgain}
      />,
    );
    // Before the error, the band has no Reprocessar: only Confirmar entrega and Cancelar.
    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(OUTDATED_TEXT);
    const note = screen.getByRole('group', { name: 'Não foi possível confirmar a entrega' });
    expect(note).toContainElement(alert);
    return { user, queryClient, note, reprocessAgain, cancel };
  }

  it('no reprocessing_outdated, Cancelar abre o cancelamento de hoje, sem reprocessar', async () => {
    const { user, note, reprocessAgain, cancel } = await outdatedBand();

    await user.click(within(note).getByRole('button', { name: 'Cancelar' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(api.callsTo(CANCEL)).toHaveLength(0);
    expect(reprocessAgain).not.toHaveBeenCalled();
  });

  it('no reprocessing_outdated, Reprocessar cancela o pendente e entrega a origem e a versão para o diálogo', async () => {
    const { user, note, reprocessAgain, cancel } = await outdatedBand();
    api.respond(CANCEL, json(reprocessing({ status: 'cancelled', finished_at: '2026-12-11T10:00:00Z' })));

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    await waitFor(() => expect(reprocessAgain).toHaveBeenCalledTimes(1));
    expect(api.callsTo(CANCEL)).toHaveLength(1);
    expect(reprocessAgain).toHaveBeenCalledWith({
      origin: { id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c41', mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
      version: 2,
    });
    // The cancel of the note is the panel's dialog, which is not opened: Reprocessar cancels by itself.
    expect(cancel).not.toHaveBeenCalled();
  });

  it('se o cancelamento do Reprocessar falha, o diálogo não abre e o erro aparece', async () => {
    const { user, note, reprocessAgain } = await outdatedBand();
    api.respond(CANCEL, problem(403, 'no_permission'));

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    expect(await within(note).findByText('Não foi possível cancelar')).toBeInTheDocument();
    expect(within(note).getByText(/não tem permissão para cancelar execuções/)).toBeInTheDocument();
    expect(api.callsTo(CANCEL)).toHaveLength(1);
    expect(reprocessAgain).not.toHaveBeenCalled();
    // The note stays, with both actions, to try again.
    expect(within(note).getByRole('button', { name: 'Reprocessar' })).toBeEnabled();
    expect(within(note).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
  });

  it('se o cancelamento do Reprocessar falha com execution_finished e a execução saiu da espera, o erro continua na tela', async () => {
    const { user, note, reprocessAgain } = await outdatedBand();
    api.respond(CANCEL, problem(409, 'execution_finished'));
    // Someone confirmed meanwhile: the execution, fetched again after the 409, is delivering.
    api.respond(GET, json(delivering()));
    const before = api.callsTo(GET).length;

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    await waitFor(() => expect(screen.queryByText(BAND_TITLE())).not.toBeInTheDocument());
    expect(api.callsTo(GET).length).toBeGreaterThan(before);
    const failed = screen.getByRole('group', { name: 'Não foi possível cancelar' });
    expect(within(failed).getByRole('alert')).toHaveTextContent(
      'O reprocessamento não está mais aguardando confirmação: alguém já confirmou ou o prazo acabou. O painel mostra como ele ficou.',
    );
    expect(reprocessAgain).not.toHaveBeenCalled();
    // Reprocessar went away with the band, with the focus on it: the focus goes to the error, not to the body.
    await waitFor(() => expect(failed).toHaveFocus());
  });

  it('a nota "Não foi possível cancelar" fora da espera sai quando o status muda de novo', async () => {
    const { user, queryClient, note } = await outdatedBand();
    api.respond(CANCEL, problem(409, 'execution_finished'));
    api.respond(GET, json(delivering()));

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    const failed = await screen.findByRole('group', { name: 'Não foi possível cancelar' });
    // The same status again (a refresh) keeps the note: it is still the answer to what the person did.
    act(() => queryClient.setQueryData(executionKey(ID), delivering()));
    expect(failed).toBeInTheDocument();

    // The delivery went on and ended: the note no longer says anything about the execution.
    act(() => queryClient.setQueryData(executionKey(ID), reprocessing({ status: 'completed', finished_at: '2026-12-11T10:05:00Z' })));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Não foi possível cancelar' })).not.toBeInTheDocument());
  });

  it('a nota sai no mesmo commit em que o status muda: nunca fica um commit com a nota velha na tela', async () => {
    noteInCommits.length = 0;
    const { user, queryClient, note } = await outdatedBand();
    api.respond(CANCEL, problem(409, 'execution_finished'));
    api.respond(GET, json(delivering()));
    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    await screen.findByRole('group', { name: 'Não foi possível cancelar' });
    // The fetch that the 409 started has landed: nothing else changes the execution but the line below.
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    const before = noteInCommits.length;

    act(() => queryClient.setQueryData(executionKey(ID), reprocessing({ status: 'completed', finished_at: '2026-12-11T10:05:00Z' })));

    await waitFor(() => expect(noteInCommits.length).toBeGreaterThan(before));
    expect(screen.queryByRole('group', { name: 'Não foi possível cancelar' })).not.toBeInTheDocument();
    // The first commit with the new status is already without the note, not a second one after an effect.
    expect(noteInCommits[before]).toBe(false);
  });

  it('o Cancelar do painel tira o erro do Reprocessar que falhou', async () => {
    const { user, note, cancel } = await outdatedBand();
    api.respond(CANCEL, problem(403, 'no_permission'));

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    expect(await within(note).findByText('Não foi possível cancelar')).toBeInTheDocument();
    await user.click(within(note).getByRole('button', { name: 'Cancelar' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(within(note).queryByText('Não foi possível cancelar')).not.toBeInTheDocument();
  });

  it('o cancelamento do Reprocessar que responde depois da limpeza da sessão não abre o diálogo', async () => {
    const { user, queryClient, note, reprocessAgain } = await outdatedBand();
    const answer = held();
    api.respond(CANCEL, answer.route);

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    await waitFor(() => expect(api.callsTo(CANCEL)).toHaveLength(1));
    const inFlight = pendingMutations(queryClient);
    expect(inFlight).toHaveLength(1);
    act(() => clearSessionData(queryClient));
    answer.release(json(reprocessing({ status: 'cancelled', finished_at: '2026-12-11T10:00:00Z' })));
    await settle(queryClient, inFlight);
    expect(reprocessAgain).not.toHaveBeenCalled();
  });

  it('enquanto o Reprocessar cancela, o Cancelar espera com o motivo', async () => {
    const { user, note, reprocessAgain } = await outdatedBand();
    let release: () => void = () => undefined;
    api.respond(
      CANCEL,
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(json(reprocessing({ status: 'cancelled' })));
        }),
    );

    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));
    await waitFor(() => expect(within(note).getByRole('button', { name: 'Cancelar' })).toHaveAttribute('aria-disabled', 'true'));
    expect(within(note).getByText('Aguarde o cancelamento do reprocessamento')).toBeInTheDocument();
    release();
    await waitFor(() => expect(reprocessAgain).toHaveBeenCalledTimes(1));
  });

  it('Reprocessar pelo teclado: Tab chega a ele na nota e Enter cancela e reprocessa', async () => {
    const { user, note, reprocessAgain } = await outdatedBand();
    api.respond(CANCEL, json(reprocessing({ status: 'cancelled' })));

    await waitFor(() => expect(note).toHaveFocus());
    await user.tab();
    expect(within(note).getByRole('button', { name: 'Reprocessar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(reprocessAgain).toHaveBeenCalledTimes(1));
  });

  it('a confirmação que responde depois da limpeza da sessão não grava o entregando no cache', async () => {
    const answer = held();
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, answer.route);
    const { user, queryClient } = renderScreen(<LiveBand canConfirm />);

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    await waitFor(() => expect(api.callsTo(CONFIRM)).toHaveLength(1));
    const inFlight = pendingMutations(queryClient);
    expect(inFlight).toHaveLength(1);
    act(() => clearSessionData(queryClient));
    answer.release(json(delivering()));
    await settle(queryClient, inFlight);
    // The cache was cleared: the answer that came late is in neither the cache nor the panel.
    expect(queryClient.getQueryData<Execution>(executionKey(ID))?.status).not.toBe('delivering');
    expect(screen.queryByText('Calculando')).not.toBeInTheDocument();
  });

  it('um GET de atualização em voo durante a confirmação não sobrescreve o entregando', async () => {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, json(delivering()));
    const { user, queryClient } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    // A refresh of the panel leaves before the POST and answers after it, with the execution still waiting.
    const late = held();
    api.respond(GET, late.route, json(delivering()));
    const before = api.callsTo(GET).length;
    void queryClient.refetchQueries({ queryKey: executionKey(ID), exact: true });
    await waitFor(() => expect(api.callsTo(GET)).toHaveLength(before + 1));

    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Calculando')).toBeInTheDocument();
    late.release(json(reprocessing()));
    await settle(queryClient);
    expect(queryClient.getQueryData<Execution>(executionKey(ID))?.status).toBe('delivering');
    expect(screen.getByText('Calculando')).toBeInTheDocument();
    expect(screen.queryByText(BAND_TITLE())).not.toBeInTheDocument();
  });

  it('o not_awaiting_confirmation fica no modal e o painel busca a execução de novo', async () => {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, problem(409, 'not_awaiting_confirmation'));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    const before = api.callsTo(GET).length;
    api.respond(GET, json(reprocessing({ status: 'cancelled', cancellation_reason: 'confirmation_expired' })));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));
    expect(await within(dialog).findByText(/não está mais aguardando confirmação/)).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(GET).length).toBeGreaterThan(before));
  });

  it('sem executions.reprocess mostra a faixa sem as ações e diz quem confirma', async () => {
    start(VIEWER_PERMISSIONS);
    api.respond(GET, json(reprocessing()));
    renderPanel();

    expect(await screen.findByText(BAND_TITLE())).toBeInTheDocument();
    expect(screen.getByText('Nada foi entregue ainda. Só quem reprocessa execuções pode confirmar a entrega.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar entrega' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  it('o reprocessamento expirado diz que nada foi entregue', async () => {
    api.respond(
      GET,
      json(reprocessing({ status: 'cancelled', finished_at: '2026-12-18T17:00:00Z', cancellation_reason: 'confirmation_expired' })),
    );
    renderPanel();

    expect(await screen.findByText('Expirou sem confirmação. Nada foi entregue.')).toBeInTheDocument();
    expect(screen.queryByText(BAND_TITLE())).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar entrega' })).not.toBeInTheDocument();
    // The diff stays: it was kept with the cancel.
    expect(await screen.findByLabelText('Resumo das diferenças')).toHaveTextContent('312 mudam');
  });

  it('uma execução cancelada por alguém não mostra a nota do prazo', async () => {
    api.respond(GET, json(reprocessing({ status: 'cancelled', finished_at: '2026-12-12T17:00:00Z' })));
    renderPanel();

    await screen.findByLabelText('Resumo das diferenças');
    expect(screen.queryByText('Expirou sem confirmação. Nada foi entregue.')).not.toBeInTheDocument();
  });
});

describe('Confirmar entrega pelo teclado', () => {
  it('Tab chega a Confirmar entrega, Enter abre o modal, Esc fecha e o foco volta', async () => {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, json(delivering()));
    const { user } = renderPanel();

    const confirm = await screen.findByRole('button', { name: 'Confirmar entrega' });
    confirm.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Entregar 312 registros com a revisão nova?' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(confirm).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.keyboard('{Enter}');
    const again = await screen.findByRole('dialog');
    api.respond(GET, json(delivering()));
    within(again).getByRole('button', { name: 'Confirmar entrega' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.callsTo(CONFIRM)).toHaveLength(1));
  });
});

describe('Confirmar entrega: os 409 que deixam a execução aguardando', () => {
  const OWN_DATA_TEXT = 'Os dados deste reprocessamento não estão mais disponíveis. Cancele e reprocesse de novo.';
  const PREVIOUS_TEXT = 'Os valores anteriores dos outros registros deste período não estão mais disponíveis. Reprocesse o período inteiro.';
  const PENDING_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c47';
  const PENDING_TEXT = 'As falhas deste período já estão sendo reprocessadas. Espere terminar.';

  /** The band as the panel mounts it, up to the note of the refusal. */
  async function refusedBand(confirmAnswer: Response, props: Partial<AwaitingConfirmationProps> = {}) {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, confirmAnswer);
    const cancel = vi.fn();
    const rendered = renderScreen(
      <LiveBand
        canConfirm
        cancelAction={(beforeRequest) => (
          <Button
            onClick={() => {
              beforeRequest();
              cancel();
            }}
          >
            Cancelar
          </Button>
        )}
        {...props}
      />,
    );
    await rendered.user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    await rendered.user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    const note = await screen.findByRole('group', { name: 'Não foi possível confirmar a entrega' });
    return { ...rendered, note, cancel };
  }

  it.each([
    ['dos outros registros (Reprocessar)', PREVIOUS_TEXT],
    ['do próprio reprocessamento (B316)', OWN_DATA_TEXT],
  ])('o previous_values_unavailable %s mostra o texto da API, sem Confirmar entrega e com Cancelar', async (_which, detail) => {
    const { user, note, cancel } = await refusedBand(problem(409, 'previous_values_unavailable', { detail }));

    expect(within(note).getByRole('alert')).toHaveTextContent(detail);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The execution keeps waiting: the band is still there, and confirming again would fail the same way.
    expect(screen.getByText(BAND_TITLE())).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar entrega' })).not.toBeInTheDocument();
    expect(within(note).queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
    await user.click(within(note).getByRole('button', { name: 'Cancelar' }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('o reprocessing_pending mostra o texto da API, continua aguardando e Abrir execução abre a pendente', async () => {
    const onOpenExecution = vi.fn();
    const { user, note } = await refusedBand(
      problem(409, 'reprocessing_pending', { detail: PENDING_TEXT, pending_execution: { id: PENDING_ID, created_at: '2026-12-10T11:00:00Z' } }),
      { onOpenExecution },
    );

    expect(within(note).getByRole('alert')).toHaveTextContent(PENDING_TEXT);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(BAND_TITLE())).toBeInTheDocument();
    // The other reprocessing may end: confirming stays possible, and the cancel is the one of the band.
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeInTheDocument();
    await user.click(within(note).getByRole('button', { name: 'Abrir execução' }));
    expect(onOpenExecution).toHaveBeenCalledWith(PENDING_ID);
  });

  it('o reprocessing_pending sem onOpenExecution mostra só o texto', async () => {
    const { note } = await refusedBand(
      problem(409, 'reprocessing_pending', { detail: PENDING_TEXT, pending_execution: { id: PENDING_ID, created_at: '2026-12-10T11:00:00Z' } }),
    );

    expect(within(note).getByRole('alert')).toHaveTextContent(PENDING_TEXT);
    expect(within(note).queryByRole('button', { name: 'Abrir execução' })).not.toBeInTheDocument();
  });

  it('confirmar de novo depois do reprocessing_pending tira a nota', async () => {
    const { user, note } = await refusedBand(
      problem(409, 'reprocessing_pending', { detail: PENDING_TEXT, pending_execution: { id: PENDING_ID, created_at: '2026-12-10T11:00:00Z' } }),
    );
    api.respond(CONFIRM, json(delivering()));
    api.respond(GET, json(delivering()));

    await user.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));

    await waitFor(() => expect(note).not.toBeInTheDocument());
  });
});

describe('Confirmar entrega: a resposta que não chega (D192)', () => {
  const noAnswer = () => {
    throw new TypeError('Failed to fetch');
  };
  const gateway = (status: number) => () => new Response('<html>Gateway Time-out</html>', { status, headers: { 'Content-Type': 'text/html' } });

  async function confirmWith(answer: () => Response, reread: Execution) {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, answer);
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    // What the panel finds when it asks again.
    api.respond(GET, json(reread));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));
    return { user, dialog };
  }

  it.each([
    ['a conexão cortada', noAnswer],
    ['o 502 sem código', gateway(502)],
    ['o 503 sem código', gateway(503)],
    ['o 504 sem código', gateway(504)],
  ])('com %s e a execução já confirmada, segue como confirmada, sem erro', async (_which, answer) => {
    await confirmWith(answer, delivering());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await screen.findByText('Calculando')).toBeInTheDocument();
    expect(screen.queryByText(BAND_TITLE())).not.toBeInTheDocument();
    expect(api.callsTo(CONFIRM)).toHaveLength(1);
  });

  it('com a resposta perdida e a execução ainda esperando, mostra o erro e deixa tentar de novo', async () => {
    const { user, dialog } = await confirmWith(noAnswer, reprocessing());

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível confirmar a entrega');
    expect(alert).toHaveTextContent('Não foi possível falar com o servidor');
    expect(screen.getByText(BAND_TITLE())).toBeInTheDocument();

    api.respond(CONFIRM, json(delivering()));
    api.respond(GET, json(delivering()));
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(CONFIRM)).toHaveLength(2);
  });

  it('com a resposta perdida e a execução cancelada, mostra o erro: ninguém confirmou', async () => {
    const { dialog } = await confirmWith(noAnswer, reprocessing({ status: 'cancelled', cancellation_reason: 'confirmation_expired' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não foi possível falar com o servidor');
  });

  it('um erro com código do contrato não busca a execução de novo para decidir', async () => {
    api.respond(GET, json(reprocessing()));
    api.respond(CONFIRM, problem(500, 'internal_error', { detail: 'Erro interno.' }));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    const before = api.callsTo(GET).length;

    await user.click(within(dialog).getByRole('button', { name: 'Confirmar entrega' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Erro interno.');
    expect(api.callsTo(GET)).toHaveLength(before);
  });

  it('durante o envio o botão fica ocupado e um segundo clique não manda outro pedido', async () => {
    api.respond(GET, json(reprocessing()));
    const answer = held();
    api.respond(CONFIRM, answer.route);
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    const dialog = await screen.findByRole('dialog');
    const button = within(dialog).getByRole('button', { name: 'Confirmar entrega' });

    await user.click(button);
    await user.click(button);
    await user.dblClick(button);

    await waitFor(() => expect(api.callsTo(CONFIRM)).toHaveLength(1));
    expect(button).toHaveAttribute('aria-busy', 'true');
    api.respond(GET, json(delivering()));
    answer.release(json(delivering()));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(CONFIRM)).toHaveLength(1);
  });
});
