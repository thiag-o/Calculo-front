// "Executar lote" with the plan of the origins (E13-46): the section **Origens**, a `blocked` origin, the plan that fails or
// is late, the body of the trigger and the new `409` of the dependencies, in the text of the API.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WORKFLOW_ID,
  execution,
  json,
  parameter,
  problem,
  publishedWorkflow,
  renderScreen,
  savedDraft,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { BLOCKED, BLOCKED_MESSAGE, REUSE, RUN_ONLY, planOf } from '../plan/plan.test-support';
import { TriggerExecution } from '.';

const WORKFLOW = `GET /v1/workflows/${WORKFLOW_ID}`;
const DEFINITION = `GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`;
const TRIGGER = `POST /v1/workflows/${WORKFLOW_ID}/executions`;
const PLAN = `POST /v1/workflows/${WORKFLOW_ID}/execution-plan`;

const GOAL = parameter('meta_minima', 'decimal', { scale: 2 });
const WAIT = { timeout: 3000 };

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
  api.respond(WORKFLOW, json(publishedWorkflow()));
  api.respond(DEFINITION, json({ draft_revision: 5, definition: savedDraft(5, [GOAL]).definition }));
  api.respond(PLAN, json(planOf()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  return JSON.parse(await request.clone().text());
}

async function openDialog() {
  const view = renderScreen(<TriggerExecution workflowId={WORKFLOW_ID} onTriggered={vi.fn()} />);
  await view.user.click(await screen.findByRole('button', { name: 'Executar lote' }));
  const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
  await within(dialog).findByText('Versão 1');
  return { ...view, dialog };
}

const confirm = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Executar lote' });

describe('Executar lote: as origens', () => {
  it('mostra uma linha por origem, na ordem do plano, depois de 400 ms', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY, REUSE)));
    const { dialog } = await openDialog();

    expect(within(dialog).queryByText('Origens')).not.toBeInTheDocument();
    const rows = await waitFor(() => within(dialog).getAllByRole('listitem'), WAIT);

    expect(within(dialog).getByRole('heading', { name: 'Origens' })).toBeInTheDocument();
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Vai rodar sem entregar.')).toBeInTheDocument();
    expect(within(rows[1]!).getByText(/Reaproveita o resultado de .*2 registros com erro na origem\./)).toBeInTheDocument();
    expect(await bodyOf(api.callsTo(PLAN)[0]!)).toEqual({ mode: 'batch', parameters: {}, version: 1 });
  });

  it('um workflow sem dependência não mostra a seção', async () => {
    const { dialog } = await openDialog();

    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(1), WAIT);
    expect(within(dialog).queryByText('Origens')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
  });

  it('a troca de um parâmetro pede o plano de novo, com o valor novo', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    const { user, dialog } = await openDialog();
    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(1), WAIT);

    await user.click(within(dialog).getByLabelText('meta_minima'));
    await user.paste('1.500,5');

    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(2), WAIT);
    expect((await bodyOf(api.callsTo(PLAN)[1]!)).parameters).toEqual({ meta_minima: '1500.5' });
  });

  it('com uma origem bloqueada, o botão fica desabilitado com a mensagem da API e nada é enviado', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY, BLOCKED)));
    const { user, dialog } = await openDialog();

    const list = await waitFor(() => within(dialog).getByRole('list'), WAIT);
    const message = within(list).getByText(BLOCKED_MESSAGE);
    expect(message).toHaveClass('fc-plan-blocked');
    expect(confirm(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(confirm(dialog)).toHaveAccessibleDescription(BLOCKED_MESSAGE);
    await user.click(confirm(dialog));
    await user.click(within(dialog).getByLabelText('meta_minima'));
    await user.keyboard('{Enter}');
    expect(api.callsTo(TRIGGER)).toHaveLength(0);
  });

  it('se o plano muda e a origem deixa de estar bloqueada, o botão volta', async () => {
    api.respond(PLAN, json(planOf(BLOCKED)), json(planOf(RUN_ONLY)));
    const { user, dialog } = await openDialog();
    await waitFor(() => expect(within(dialog).getByRole('list')).toHaveTextContent(BLOCKED_MESSAGE), WAIT);

    await user.click(within(dialog).getByLabelText('meta_minima'));
    await user.paste('10');

    // The old plan goes away with the change; the new one comes after the pause.
    expect(await within(dialog).findByText('Vai rodar sem entregar.', {}, WAIT)).toBeInTheDocument();
    expect(within(dialog).queryByText(BLOCKED_MESSAGE)).not.toBeInTheDocument();
    expect(confirm(dialog)).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Executar lote: o plano nunca impede o disparo', () => {
  it('com o plano ainda carregando, o botão está ativo e dispara', async () => {
    api.respond(PLAN, () => new Promise<Response>(() => undefined));
    api.respond(TRIGGER, json(execution(), 202));
    const { user, dialog } = await openDialog();

    expect(confirm(dialog)).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(confirm(dialog));

    await waitFor(() => expect(api.callsTo(TRIGGER)).toHaveLength(1));
  });

  it('com o plano em falha, avisa, o botão está ativo e Tentar de novo lê as origens', async () => {
    api.respond(PLAN, problem(500, 'internal_error'), json(planOf(RUN_ONLY)));
    api.respond(TRIGGER, json(execution(), 202));
    const { user, dialog } = await openDialog();

    expect(await within(dialog).findByText('Não foi possível ver as origens. O disparo continua possível.', {}, WAIT)).toBeInTheDocument();
    expect(confirm(dialog)).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(dialog).findByText('Vai rodar sem entregar.')).toBeInTheDocument();

    await user.click(confirm(dialog));
    await waitFor(() => expect(api.callsTo(TRIGGER)).toHaveLength(1));
  });

  it('o corpo do disparo não muda com o plano na tela', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    api.respond(TRIGGER, json(execution(), 202));
    const { user, dialog } = await openDialog();
    await within(dialog).findByText('Vai rodar sem entregar.', {}, WAIT);

    await user.click(confirm(dialog));

    await waitFor(() => expect(api.callsTo(TRIGGER)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(TRIGGER)[0]!)).toEqual({ version: 1, parameters: {}, confirm_overlap: false });
  });
});

describe('Executar lote: os erros novos das origens, no texto da API', () => {
  it.each([
    ['dependency_needs_execution', 'Campanha de referência — origem usa Estado e não tem resultado válido para estes parâmetros.'],
    ['dependency_parameter_not_allowed', 'O valor de periodo não está entre os valores permitidos de Campanha de referência — origem.'],
  ])('o 409 %s mostra o texto da API', async (code, detail) => {
    api.respond(TRIGGER, problem(409, code, { detail, dependency: { alias: 'campanha', workflow_id: BLOCKED.workflow.id, workflow_name: BLOCKED.workflow.name, version: 1, parameters: {} } }));
    const { user, dialog } = await openDialog();

    await user.click(confirm(dialog));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível executar o lote');
    expect(alert).toHaveTextContent(detail);
  });
});

describe('Executar lote: a nota de período já entregue continua igual', () => {
  it('com o plano na tela, o 409 scope_already_delivered mostra a nota e Executar mesmo assim envia confirm_overlap', async () => {
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    const overlapping = {
      id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01',
      status: 'completed',
      created_at: '2026-11-01T05:00:00Z',
      finished_at: '2026-11-01T05:09:30Z',
      triggered_by: { id: 'b1b2c3d4-0000-4000-8000-000000000002', name: 'Maria Souza' },
      schedule: null,
    };
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [overlapping] }), json(execution(), 202));
    const { user, dialog } = await openDialog();
    await within(dialog).findByText('Vai rodar sem entregar.', {}, WAIT);

    await user.click(confirm(dialog));
    expect(await within(dialog).findByText('Este escopo já foi entregue')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Executar mesmo assim' }));

    await waitFor(() => expect(api.callsTo(TRIGGER)).toHaveLength(2));
    expect(await bodyOf(api.callsTo(TRIGGER)[1]!)).toEqual({ version: 1, parameters: {}, confirm_overlap: true });
  });
});

describe('Executar lote: período já entregue com uma origem bloqueada', () => {
  it('desabilita Executar mesmo assim com o motivo da origem e não envia', async () => {
    let answerPlan: (response: Response) => void = () => {};
    api.respond(
      PLAN,
      () =>
        new Promise<Response>((resolve) => {
          answerPlan = resolve;
        }),
    );
    api.respond(TRIGGER, problem(409, 'scope_already_delivered', { overlapping: [] }));
    const { user, dialog } = await openDialog();
    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(1), WAIT);
    await user.click(confirm(dialog));
    await within(dialog).findByRole('button', { name: 'Executar mesmo assim' });
    // The button is drawn again when it gets the reason: it is looked up again.
    const again = () => within(dialog).getByRole('button', { name: 'Executar mesmo assim' });

    answerPlan(json(planOf(BLOCKED)));

    await waitFor(() => expect(again()).toHaveAttribute('aria-disabled', 'true'));
    expect(again()).toHaveAccessibleDescription(BLOCKED_MESSAGE);
    await user.click(again());
    expect(api.callsTo(TRIGGER)).toHaveLength(1);
  });
});
