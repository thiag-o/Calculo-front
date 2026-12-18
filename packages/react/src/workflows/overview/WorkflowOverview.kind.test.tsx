import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowOverview } from '.';
import { SCORING, json, problem, renderScreen, simulateApi, type SimulatedApi } from './overview.test-support';

let api: SimulatedApi;

const FUNCTION_WORKFLOW = { ...SCORING, kind: 'function' as const, name: 'Pontuação por item', objective: null };
const DETAIL = `GET /v1/workflows/${SCORING.id}`;
const SCHEDULES = 'GET /v1/schedules';
/** An Operator who can see and trigger executions: with a batch, they would see "Executar lote" and the next run. */
const OPERATOR = ['workflows.view', 'workflows.edit', 'executions.view', 'executions.trigger'];

beforeEach(() => {
  api = simulateApi(OPERATOR);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderOverview() {
  const handlers = { onOpenEditor: vi.fn(), onBack: vi.fn(), onDeleted: vi.fn(), onOpenExecution: vi.fn(), onOpenExecutions: vi.fn() };
  return { ...renderScreen(<WorkflowOverview workflowId={SCORING.id} {...handlers} />), ...handlers };
}

describe('Visão geral do workflow: tipo', () => {
  it('mostra o tipo como texto, sem ação: Lote num workflow de lote', async () => {
    api.respond(DETAIL, json(SCORING));
    api.respond(SCHEDULES, json({ items: [], next_cursor: null }));
    renderOverview();

    expect(await screen.findByText('Tipo: Lote')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tipo/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Executar lote' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Execuções' })).toBeInTheDocument();
  });

  it('numa função, mostra "Tipo: Função" e esconde Executar lote, Agendamentos e a seção de Execuções', async () => {
    api.respond(DETAIL, json(FUNCTION_WORKFLOW));
    const { onOpenEditor, user } = renderOverview();
    expect(await screen.findByRole('heading', { level: 1, name: 'Pontuação por item' })).toBeInTheDocument();

    // The permissions come with the session: once the menu of an editor shows, "Executar lote" would have shown too.
    expect(await screen.findByRole('button', { name: 'Mais ações para Pontuação por item' })).toBeInTheDocument();
    expect(screen.getByText('Tipo: Função')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver execuções' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Execuções' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Próxima execução|Nenhuma execução agendada/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Agendamentos/)).not.toBeInTheDocument();
    expect(api.callsTo(SCHEDULES)).toHaveLength(0);

    // What a function still has: the editor and the draft.
    await user.click(screen.getByRole('button', { name: 'Abrir editor' }));
    expect(onOpenEditor).toHaveBeenCalledWith(SCORING.id);
    expect(within(screen.getByRole('region', { name: 'Rascunho' })).getByText(/revisão 3/)).toBeInTheDocument();
  });

  it('um 409 function_not_runnable ao executar o lote mostra o texto da API, sem fechar o diálogo', async () => {
    // The screen still thought the workflow was a batch (another person created it as a function): the API says no.
    api.respond(DETAIL, json(SCORING));
    api.respond(SCHEDULES, json({ items: [], next_cursor: null }));
    api.respond(
      `GET /v1/workflows/${SCORING.id}/versions/1/definition`,
      json({
        draft_revision: 3,
        definition: {
          schema_version: 7,
          kind: 'batch',
          settings: {
            error_policy: 'error',
            rounding: { scale: 2, mode: 'half_up' },
            error_limit_percent: '5',
            trace_level: 'standard',
            pre_validation_alert_percent: '1',
          },
          parameters: [],
          root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
        },
      }),
    );
    api.respond(`POST /v1/workflows/${SCORING.id}/executions`, problem(409, 'function_not_runnable'));
    const { user } = renderOverview();

    await user.click(await screen.findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await within(dialog).findByText('Versão 1');
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    expect(await within(dialog).findByText('Texto do servidor para function_not_runnable.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Executar lote' })).toBeInTheDocument();
  });
});
