// **Reprocessar** in the panel (E11-18): the button of a finished execution and its dialog (the body `{}`), the choice of
// records and **Reprocessar selecionados** (the body `{result_keys}`; the limit of 10.000 is tested in records/), the origin
// and the reprocessings of an execution, **Reprocessar** again after a `409 reprocessing_outdated` (D63, D64), the
// permission and the keyboard.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  OPERATOR_PERMISSIONS,
  WORKFLOW_ID,
  completed,
  execution,
  json,
  problem,
  publishedWorkflow,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { shortDateTime } from '../list/format';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c11';
const ORIGIN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c10';
const NEW_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c12';
const GET = `GET /v1/executions/${ID}`;
const GET_ORIGIN = `GET /v1/executions/${ORIGIN_ID}`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const REPROCESS = `POST /v1/executions/${ID}/reprocessings`;
const REPROCESS_ORIGIN = `POST /v1/executions/${ORIGIN_ID}/reprocessings`;
const CONFIRM = `POST /v1/executions/${ID}/confirmation`;
const CANCEL = `POST /v1/executions/${ID}/cancel`;
const DIFF = `GET /v1/executions/${ID}/diff`;
const DIFF_RECORDS = `GET /v1/executions/${ID}/diff/records`;
const WORKFLOW = `GET /v1/workflows/${WORKFLOW_ID}`;

const REPROCESSOR_PERMISSIONS = [...OPERATOR_PERMISSIONS, 'executions.reprocess', 'traces.view'];
const OUTDATED_TEXT = 'Outra entrega mudou este período depois do reprocessamento. Cancele e reprocesse de novo.';
const RESTART_TEXT = 'O reprocessamento começa com todos os registros do período. Para reprocessar só alguns, selecione-os de novo.';

type Execution = Schemas['Execution'];
type RecordSummary = Schemas['ExecutionRecordSummary'];

let api: SimulatedApi;

function start(permissions: readonly string[] = REPROCESSOR_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
  api.respond(WORKFLOW, json(publishedWorkflow()));
}

beforeEach(() => start());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A batch finished with errors on the version 1 (the published one). */
function finishedBatch(partial: Partial<Execution> = {}): Execution {
  return completed({ id: ID, status: 'completed_with_errors', workflow_version: 1, ...partial });
}

function record(index: number, partial: Partial<RecordSummary> = {}): RecordSummary {
  return {
    blocked_by: null,
    result_key: `rk_${index}`,
    record_key: { nf_id: String(index), item_seq: '1' },
    status: 'ok',
    error_node_id: null,
    error_code: null,
    error_path: null,
    ...partial,
  };
}

function renderPanel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  const onOpenExecution = props.onOpenExecution ?? vi.fn();
  return { ...renderScreen(<ExecutionPanel executionId={ID} onOpenExecution={onOpenExecution} {...props} />), onOpenExecution };
}

async function bodyOf(request: Request): Promise<unknown> {
  return JSON.parse(await request.clone().text());
}

describe('Reprocessar no painel', () => {
  it('abre o diálogo com a versão publicada, todos os registros e os parâmetros da origem; envia {} e abre o painel novo', async () => {
    api.respond(GET, json(finishedBatch()));
    const created = execution({ id: NEW_ID, mode: 'reprocessing', origin_execution: { id: ID, mode: 'batch', created_at: '2026-11-21T15:00:00Z' } });
    api.respond(REPROCESS, json(created, 202));
    const { user, onOpenExecution } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Reprocessar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(dialog).toHaveAccessibleDescription('O Fluxo simula primeiro. Nada é entregue sem a sua confirmação.');
    expect(await within(dialog).findByText('Versão 1 (publicada)')).toBeInTheDocument();
    expect(within(dialog).getByText('Todos os registros do período')).toBeInTheDocument();
    // The origin ran the same version: no note.
    expect(within(dialog).queryByText(/A execução de origem usou/)).not.toBeInTheDocument();
    // The resolved parameters of the origin, only for reading.
    const parameters = within(dialog).getByRole('region', { name: 'Parâmetros da origem' });
    expect(parameters).toHaveTextContent('periodo');
    expect(parameters).toHaveTextContent('01/10/2026 a 31/10/2026');
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(NEW_ID));
    expect(await bodyOf(api.callsTo(REPROCESS)[0]!)).toEqual({});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com a origem em outra versão, mostra "A execução de origem usou a v1."', async () => {
    api.respond(GET, json(finishedBatch()));
    api.respond(WORKFLOW, json({ ...publishedWorkflow(), published_version: { ...publishedWorkflow().published_version!, number: 2 } }));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Reprocessar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });

    expect(await within(dialog).findByText('Versão 2 (publicada)')).toBeInTheDocument();
    expect(within(dialog).getByText('A execução de origem usou a v1.')).toBeInTheDocument();
  });

  it('o 409 reprocessing_pending mostra a mensagem da API e Abrir reprocessamento pendente abre o painel dele', async () => {
    const pendingId = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c77';
    api.respond(GET, json(finishedBatch()));
    api.respond(
      REPROCESS,
      problem(409, 'reprocessing_pending', {
        detail: 'Já existe um reprocessamento deste período esperando confirmação.',
        pending_execution: { id: pendingId, created_at: '2026-12-10T14:00:00Z' },
      }),
    );
    const { user, onOpenExecution } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Reprocessar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Já existe um reprocessamento pendente');
    expect(alert).toHaveTextContent('Já existe um reprocessamento deste período esperando confirmação.');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir reprocessamento pendente' }));
    expect(onOpenExecution).toHaveBeenCalledWith(pendingId);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o 409 version_not_published mostra a mensagem da API e lê o workflow de novo', async () => {
    api.respond(GET, json(finishedBatch()));
    api.respond(REPROCESS, problem(409, 'version_not_published', { detail: 'A versão 1 não é mais a publicada. Confira e reprocesse de novo.', published_version: 2 }));
    const { user, onOpenExecution } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Reprocessar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');
    const reads = api.callsTo(WORKFLOW).length;

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A versão 1 não é mais a publicada. Confira e reprocesse de novo.');
    await waitFor(() => expect(api.callsTo(WORKFLOW).length).toBeGreaterThan(reads));
    expect(onOpenExecution).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole('button', { name: 'Abrir reprocessamento pendente' })).not.toBeInTheDocument();
  });

  it('sem executions.reprocess, o botão Reprocessar e a seleção de registros não aparecem', async () => {
    start([...OPERATOR_PERMISSIONS, 'traces.view']);
    api.respond(GET, json(finishedBatch()));
    api.respond(RECORDS, json({ items: [record(1)], next_cursor: null }));
    renderPanel();

    await screen.findByRole('heading', { level: 1 });
    await screen.findByRole('button', { name: /Abrir o trace de/ });
    expect(screen.queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Selecionar registros' })).not.toBeInTheDocument();
  });

  it('não aparece numa execução em andamento ou numa simulação', async () => {
    api.respond(GET, json(execution({ id: ID, status: 'calculating' })));
    const first = renderPanel();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
    first.queryClient.clear();

    for (const partial of [{ mode: 'simulation' as const }]) {
      start();
      api.respond(GET, json(finishedBatch(partial)));
      const { queryClient } = renderPanel();
      await screen.findAllByRole('heading', { level: 1 });
      // The execution is read before the absence is checked: its status is on screen.
      await screen.findAllByText('Com erros');
      expect(screen.queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
      queryClient.clear();
    }
  });

  it('aparece numa execução cancelada, como numa abortada (D180), e o diálogo parte dela', async () => {
    api.respond(GET, json(finishedBatch({ status: 'cancelled', finished_at: '2026-12-11T10:00:00Z' })));
    const { user } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Reprocessar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(await within(dialog).findByText('Versão 1 (publicada)')).toBeInTheDocument();
  });

  it('pelo teclado: Enter abre o diálogo, Esc fecha sem enviar e o foco volta ao Reprocessar', async () => {
    api.respond(GET, json(finishedBatch()));
    const { user } = renderPanel();
    const button = await screen.findByRole('button', { name: 'Reprocessar' });
    button.focus();

    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Reprocessar' })).toHaveFocus();
    expect(api.callsTo(REPROCESS)).toHaveLength(0);
  });
});

describe('Reprocessar selecionados', () => {
  it('Selecionar registros liga as caixas; os escolhidos vão como {result_keys} com o escopo "Só os 2 selecionados"', async () => {
    api.respond(GET, json(finishedBatch()));
    api.respond(RECORDS, json({ items: [record(1), record(2), record(3), record(4, { result_key: null, status: 'error', error_code: 'duplicate_record_key' })], next_cursor: null }));
    api.respond(REPROCESS, json(execution({ id: NEW_ID, mode: 'reprocessing' }), 202));
    const { user, onOpenExecution } = renderPanel();
    await screen.findAllByRole('button', { name: /Abrir o trace de/ });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    // The focus goes to the first control of the choice; a record without a result key has no box.
    expect(screen.getByRole('checkbox', { name: 'Todos os carregados' })).toHaveFocus();
    const boxes = screen.getAllByRole('checkbox', { name: /^Selecionar / });
    expect(boxes).toHaveLength(3);
    const bar = screen.getByRole('group', { name: 'Seleção de registros' });
    expect(within(bar).getByText('Nenhum selecionado')).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Reprocessar selecionados' })).toHaveAccessibleDescription(
      'Selecione ao menos um registro para reprocessar.',
    );

    await user.click(boxes[0]!);
    await user.click(boxes[2]!);
    expect(within(bar).getByText('2 selecionados')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Todos os carregados' })).toHaveAttribute('aria-checked', 'mixed');
    await user.click(within(bar).getByRole('button', { name: 'Reprocessar selecionados' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(await within(dialog).findByText('Só os 2 selecionados')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(NEW_ID));
    expect(await bodyOf(api.callsTo(REPROCESS)[0]!)).toEqual({ result_keys: ['rk_1', 'rk_3'] });
  });

  it('Cancelar seleção desliga as caixas, limpa a escolha e devolve o foco ao Selecionar registros', async () => {
    api.respond(GET, json(finishedBatch()));
    api.respond(RECORDS, json({ items: [record(1), record(2)], next_cursor: null }));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));
    await user.click(screen.getByRole('checkbox', { name: 'Todos os carregados' }));
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar seleção' }));

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Selecionar registros' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Selecionar registros' }));
    expect(screen.getByText('Nenhum selecionado')).toBeInTheDocument();
  });

  it('a escolha segue nas páginas carregadas depois e pelo teclado (Espaço marca)', async () => {
    api.respond(GET, json(finishedBatch()));
    api.respond(RECORDS, json({ items: [record(1)], next_cursor: 'c2' }), json({ items: [record(2)], next_cursor: null }));
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Selecionar registros' }));
    await user.keyboard(' ');
    expect(screen.getByText('1 selecionado')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Carregar mais registros' }));
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: /^Selecionar / })).toHaveLength(2));

    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Todos os carregados' })).toHaveAttribute('aria-checked', 'mixed');
    screen.getAllByRole('checkbox', { name: /^Selecionar / })[1]!.focus();
    await user.keyboard(' ');
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
  });
});

describe('Origem e reprocessamentos no painel', () => {
  it('um reprocessamento diz de onde veio, com o link para a origem', async () => {
    api.respond(
      GET,
      json(finishedBatch({ mode: 'reprocessing', origin_execution: { id: ORIGIN_ID, mode: 'batch', created_at: '2026-12-10T14:00:00Z' } })),
    );
    const { user, onOpenExecution } = renderPanel();
    const when = shortDateTime('2026-12-10T14:00:00Z');

    const line = await screen.findByText(/^Reprocessamento de/);
    expect(line).toHaveTextContent(`Reprocessamento de ${when}`);
    await user.click(within(line).getByRole('button', { name: `Abrir a execução de origem, de ${when}` }));
    expect(onOpenExecution).toHaveBeenCalledWith(ORIGIN_ID);
  });

  it('a execução lista os reprocessamentos que saíram dela, do mais novo, com o status e o link', async () => {
    const derived: Execution['derived_executions'] = [
      { id: NEW_ID, mode: 'reprocessing', status: 'awaiting_confirmation', created_at: '2026-12-11T09:00:00Z' },
      { id: ORIGIN_ID, mode: 'failure_retry', status: 'completed', created_at: '2026-12-10T09:00:00Z' },
    ];
    api.respond(GET, json(finishedBatch({ derived_executions: derived })));
    const { user, onOpenExecution } = renderPanel();

    const section = await screen.findByRole('region', { name: 'Reprocessamentos' });
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Aguardando confirmação');
    expect(items[0]).toHaveTextContent('Reprocessamento');
    expect(items[1]).toHaveTextContent('Entregue');
    expect(items[1]).toHaveTextContent('Reprocessamento das falhas');
    await user.click(within(items[0]!).getByRole('button', { name: `Abrir o reprocessamento de ${shortDateTime('2026-12-11T09:00:00Z')}` }));
    expect(onOpenExecution).toHaveBeenCalledWith(NEW_ID);
  });

  it('sem reprocessamentos, a seção não aparece', async () => {
    api.respond(GET, json(finishedBatch({ derived_executions: [] })));
    renderPanel();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', { name: 'Reprocessamentos' })).not.toBeInTheDocument();
  });
});

describe('Reprocessar de novo depois do reprocessing_outdated (D63, D64)', () => {
  function outdatedReprocessing(partial: Partial<Execution> = {}): Execution {
    return execution({
      id: ID,
      mode: 'reprocessing',
      status: 'awaiting_confirmation',
      workflow_version: 2,
      origin_execution: { id: ORIGIN_ID, mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
      confirmation: { expires_at: '2026-12-17T17:00:00Z', confirmed_by: null, confirmed_at: null },
      diff_summary: { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 },
      ...partial,
    });
  }

  it('cancela o pendente e abre o diálogo da origem com a mesma versão, o escopo inteiro e a nota; envia {version}', async () => {
    api.respond(GET, json(outdatedReprocessing()));
    api.respond(GET_ORIGIN, json(completed({ id: ORIGIN_ID, status: 'completed_with_errors', workflow_version: 1 })));
    api.respond(DIFF, json({ execution_id: ID, mode: 'reprocessing', status: 'awaiting_confirmation', against: { scope_hash: '9f2c', delivered_keys: 10000 }, counts: { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 }, old_values: 'available', state_notice: null }));
    api.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
    api.respond(CONFIRM, problem(409, 'reprocessing_outdated', { detail: OUTDATED_TEXT }));
    api.respond(CANCEL, json(outdatedReprocessing({ status: 'cancelled', finished_at: '2026-12-11T10:00:00Z' })));
    api.respond(WORKFLOW, json({ ...publishedWorkflow(), published_version: { ...publishedWorkflow().published_version!, number: 2 } }));
    api.respond(REPROCESS_ORIGIN, json(execution({ id: NEW_ID, mode: 'reprocessing' }), 202));
    const { user, onOpenExecution } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    const note = await screen.findByRole('group', { name: 'Não foi possível confirmar a entrega' });
    await user.click(within(note).getByRole('button', { name: 'Reprocessar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(api.callsTo(CANCEL)).toHaveLength(1);
    expect(await within(dialog).findByText('Versão 2 (publicada)')).toBeInTheDocument();
    expect(within(dialog).getByText('A execução de origem usou a v1.')).toBeInTheDocument();
    expect(within(dialog).getByText('Todos os registros do período')).toBeInTheDocument();
    expect(within(dialog).getByText(RESTART_TEXT)).toBeInTheDocument();
    expect(within(dialog).getByText(`Execução de ${shortDateTime('2026-11-21T15:00:00Z')}`)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(NEW_ID));
    expect(await bodyOf(api.callsTo(REPROCESS_ORIGIN)[0]!)).toEqual({ version: 2 });
    expect(api.callsTo(REPROCESS)).toHaveLength(0);
  });
});

describe('Reprocessamento parado no painel (D73, D191)', () => {
  const PENDING_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c47';
  const alerted = {
    status: 'alerted',
    records: 9,
    empty_rows: 0,
    null_key_records: 0,
    duplicate_keys: { count: 0, examples: [] },
    empty_values: [{ variable: 'quantidade', empty: 2, percent: '22.22', alert: true }],
    alert_percent: '1',
    decision: null,
    decision_expires_at: '2026-12-20T12:00:00Z',
  } satisfies Schemas['PreValidation'];

  function waiting(partial: Partial<Execution> = {}): Execution {
    return execution({
      id: ID,
      mode: 'reprocessing',
      status: 'awaiting_confirmation',
      workflow_version: 2,
      origin_execution: { id: ORIGIN_ID, mode: 'batch', created_at: '2026-12-09T10:00:00Z' },
      confirmation: { expires_at: '2026-12-17T17:00:00Z', confirmed_by: null, confirmed_at: null },
      diff_summary: { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 },
      ...partial,
    });
  }

  it('o 409 reprocessing_pending da confirmação mostra Abrir execução no painel e abre a pendente', async () => {
    api.respond(GET, json(waiting()));
    api.respond(DIFF, json({ execution_id: ID, mode: 'reprocessing', status: 'awaiting_confirmation', against: { scope_hash: '9f2c', delivered_keys: 10000 }, counts: { changed: 312, equal: 9688, new: 0, not_in_result: 0, failed: 0 }, old_values: 'available', state_notice: null }));
    api.respond(DIFF_RECORDS, json({ items: [], next_cursor: null }));
    api.respond(
      CONFIRM,
      problem(409, 'reprocessing_pending', { detail: 'As falhas deste período já estão sendo reprocessadas. Espere terminar.', pending_execution: { id: PENDING_ID, created_at: '2026-12-10T11:00:00Z' } }),
    );
    const { user, onOpenExecution } = renderPanel();

    await user.click(await screen.findByRole('button', { name: 'Confirmar entrega' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmar entrega' }));
    const note = await screen.findByRole('group', { name: 'Não foi possível confirmar a entrega' });
    await user.click(within(note).getByRole('button', { name: 'Abrir execução' }));

    expect(onOpenExecution).toHaveBeenCalledWith(PENDING_ID);
  });

  const stopped = (mode: 'reprocessing' | 'failure_retry') =>
    execution({ id: ID, mode, status: 'awaiting_decision', total_records: 9, pre_validation: alerted });

  it.each(['reprocessing', 'failure_retry'] as const)('num %s parado, com executions.reprocess aparece Prosseguir', async (mode) => {
    api.respond(GET, json(stopped(mode)));
    renderPanel();

    expect(await screen.findByRole('button', { name: 'Prosseguir' })).toBeInTheDocument();
  });

  it.each(['reprocessing', 'failure_retry'] as const)('num %s parado, sem executions.reprocess não aparece Prosseguir (D191)', async (mode) => {
    // Triggering a batch and reading the traces is not enough to decide on a reprocessing.
    start([...OPERATOR_PERMISSIONS, 'traces.view']);
    api.respond(GET, json(stopped(mode)));
    renderPanel();

    await screen.findByRole('heading', { level: 1 });
    await screen.findByText('Aguardando decisão');
    expect(screen.queryByRole('button', { name: 'Prosseguir' })).not.toBeInTheDocument();
  });
});
