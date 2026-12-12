// The overlap of "Executar lote" with **Reprocessar** and **Executar mesmo assim** (E11-18): the `409
// scope_already_delivered` offers the two actions; **Reprocessar** opens the reprocessing dialog from the newest execution of
// `overlapping` and the reprocessing goes to `onTriggered`; **Executar mesmo assim** sends `confirm_overlap`; without
// `executions.reprocess`, only **Executar mesmo assim**; and the keyboard.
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
  savedDraft,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { TriggerExecution } from '../trigger';

const DEFINITION = `GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`;
const WORKFLOW = `GET /v1/workflows/${WORKFLOW_ID}`;
const TRIGGER = `POST /v1/workflows/${WORKFLOW_ID}/executions`;
const NEWEST_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c02';
const OLDER_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01';
const REPROCESS_NEWEST = `POST /v1/executions/${NEWEST_ID}/reprocessings`;
const GET_NEWEST = `GET /v1/executions/${NEWEST_ID}`;

const REPROCESSOR_PERMISSIONS = [...OPERATOR_PERMISSIONS, 'executions.reprocess'];

type OverlappingExecution = Schemas['OverlappingExecution'];

let api: SimulatedApi;

function start(permissions: readonly string[] = REPROCESSOR_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(WORKFLOW, json(publishedWorkflow()));
  api.respond(DEFINITION, json({ draft_revision: 5, definition: savedDraft(5).definition }));
  api.respond(GET_NEWEST, json(completed({ id: NEWEST_ID, workflow_version: 1, created_at: '2026-11-02T05:00:00Z' })));
}

beforeEach(() => start());

afterEach(() => {
  vi.unstubAllGlobals();
});

function overlapping(id: string, day: number, status: OverlappingExecution['status'] = 'completed'): OverlappingExecution {
  return {
    id,
    status,
    created_at: `2026-11-0${day}T05:00:00Z`,
    finished_at: `2026-11-0${day}T05:09:30Z`,
    triggered_by: { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' },
    schedule: null,
  };
}

/** Newest first, as the API sends them. */
const SCOPE = [overlapping(NEWEST_ID, 2), overlapping(OLDER_ID, 1)];

async function bodyOf(request: Request): Promise<unknown> {
  return JSON.parse(await request.clone().text());
}

/** Opens "Executar lote" and sends it once: the scope was already delivered. Returns the dialog with the note. */
async function overlapDialog(onTriggered = vi.fn(), onOpenExecution?: (id: string) => void, scope: readonly OverlappingExecution[] = SCOPE) {
  api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: scope }), json(execution(), 202));
  const screenResult = renderScreen(<TriggerExecution workflowId={WORKFLOW_ID} onTriggered={onTriggered} onOpenExecution={onOpenExecution} />);
  const { user } = screenResult;
  await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
  const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
  await within(dialog).findByText('Versão 1');
  await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));
  await within(dialog).findByText('Este escopo já foi entregue');
  return { ...screenResult, dialog, onTriggered };
}

describe('Sobreposição: Reprocessar e Executar mesmo assim', () => {
  it('a nota oferece Reprocessar (principal) e Executar mesmo assim (secundário)', async () => {
    const { dialog } = await overlapDialog();

    const reprocess = within(dialog).getByRole('button', { name: 'Reprocessar' });
    const anyway = within(dialog).getByRole('button', { name: 'Executar mesmo assim' });
    expect(reprocess).toHaveClass('fc-button-primary');
    expect(anyway).toHaveClass('fc-button-secondary');
    // One main action in the dialog: "Executar lote" steps back while the note offers Reprocessar.
    expect(within(dialog).getByRole('button', { name: 'Executar lote' })).toHaveClass('fc-button-secondary');
    expect(within(dialog).getByText(/simula primeiro e entrega só o que mudou/)).toBeInTheDocument();
  });

  it('com a execução mais recente ainda rodando, Reprocessar não é oferecido e Executar lote volta a ser a ação principal', async () => {
    // The newest execution of the scope has not finished: the API would answer `409 execution_not_finished`.
    const { dialog } = await overlapDialog(vi.fn(), undefined, [overlapping(NEWEST_ID, 2, 'calculating'), overlapping(OLDER_ID, 1)]);

    expect(within(dialog).queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/simula primeiro e entrega só o que mudou/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Executar mesmo assim' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Executar lote' })).toHaveClass('fc-button-primary');
  });

  it('com a execução mais recente cancelada, Reprocessar continua oferecido (D180)', async () => {
    const { dialog } = await overlapDialog(vi.fn(), undefined, [overlapping(NEWEST_ID, 2, 'cancelled'), overlapping(OLDER_ID, 1)]);

    expect(within(dialog).getByRole('button', { name: 'Reprocessar' })).toBeInTheDocument();
  });

  it('Reprocessar abre o diálogo a partir da execução mais recente do escopo e o reprocessamento vai para onTriggered', async () => {
    const created = execution({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c09', mode: 'reprocessing' });
    api.respond(REPROCESS_NEWEST, json(created, 202));
    const { user, dialog, onTriggered } = await overlapDialog();

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));
    const reprocessDialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(await within(reprocessDialog).findByText('Versão 1 (publicada)')).toBeInTheDocument();
    expect(within(reprocessDialog).getByText('Todos os registros do período')).toBeInTheDocument();
    await user.click(within(reprocessDialog).getByRole('button', { name: 'Reprocessar' }));

    await waitFor(() => expect(onTriggered).toHaveBeenCalledWith(created));
    expect(api.callsTo(REPROCESS_NEWEST)).toHaveLength(1);
    expect(await bodyOf(api.callsTo(REPROCESS_NEWEST)[0]!)).toEqual({});
    // Only the first "Executar lote" went: no batch with confirm_overlap.
    expect(api.callsTo(TRIGGER)).toHaveLength(1);
  });

  it('Esc fecha só o diálogo de reprocessar e o foco volta ao Reprocessar da nota', async () => {
    const { user, dialog } = await overlapDialog();
    const reprocess = within(dialog).getByRole('button', { name: 'Reprocessar' });
    reprocess.focus();

    await user.keyboard('{Enter}');
    const reprocessDialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(reprocessDialog).findByText('Versão 1 (publicada)');
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Reprocessar' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Executar lote' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog', { name: 'Executar lote' })).getByRole('button', { name: 'Reprocessar' })).toHaveFocus();
  });

  it('Executar mesmo assim envia confirm_overlap: true e abre o painel da execução nova', async () => {
    const created = execution({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c08' });
    const { user, dialog, onTriggered } = await overlapDialog();
    api.respond(TRIGGER, json(created, 202));

    await user.click(within(dialog).getByRole('button', { name: 'Executar mesmo assim' }));

    await waitFor(() => expect(onTriggered).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(TRIGGER)[1]!)).toEqual({ version: 1, parameters: {}, confirm_overlap: true });
    expect(api.callsTo(REPROCESS_NEWEST)).toHaveLength(0);
  });

  it('sem executions.reprocess, a nota só oferece Executar mesmo assim', async () => {
    start(OPERATOR_PERMISSIONS);
    const { dialog } = await overlapDialog();

    expect(within(dialog).queryByRole('button', { name: 'Reprocessar' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Executar mesmo assim' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Executar lote' })).toHaveClass('fc-button-primary');
    expect(within(dialog).queryByText(/simula primeiro/)).not.toBeInTheDocument();
  });

  it('o reprocessing_pending no diálogo aberto pela sobreposição leva ao reprocessamento pendente', async () => {
    const pendingId = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c55';
    api.respond(
      REPROCESS_NEWEST,
      problem(409, 'reprocessing_pending', { detail: 'Já existe um reprocessamento deste período.', pending_execution: { id: pendingId, created_at: '2026-12-10T14:00:00Z' } }),
    );
    const onOpenExecution = vi.fn();
    const { user, dialog, onTriggered } = await overlapDialog(vi.fn(), onOpenExecution);
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));
    const reprocessDialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(reprocessDialog).findByText('Versão 1 (publicada)');

    await user.click(within(reprocessDialog).getByRole('button', { name: 'Reprocessar' }));
    await user.click(await within(reprocessDialog).findByRole('button', { name: 'Abrir reprocessamento pendente' }));

    expect(onOpenExecution).toHaveBeenCalledWith(pendingId);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onTriggered).not.toHaveBeenCalled();
  });
});
