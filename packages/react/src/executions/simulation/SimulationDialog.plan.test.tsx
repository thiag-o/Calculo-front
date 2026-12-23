// **Simular** with the plan of the origins (E13-46) and the parameters it starts with (`initialParameters`, E13-47).
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WORKFLOW_ID,
  execution,
  json,
  parameter,
  problem,
  renderScreen,
  savedDraft,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { BLOCKED, BLOCKED_MESSAGE, REUSE, RUN_ONLY, planOf } from '../plan/plan.test-support';
import { SimulationDialog, type SimulationDialogProps } from '.';

const DRAFT = `GET /v1/workflows/${WORKFLOW_ID}/draft`;
const VERSION_DEFINITION = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;
const SIMULATE = `POST /v1/workflows/${WORKFLOW_ID}/simulations`;
const PLAN = `POST /v1/workflows/${WORKFLOW_ID}/execution-plan`;

const PERIOD = parameter('periodo', 'period', { required: true });
const GOAL = parameter('meta_minima', 'decimal', { scale: 2 });
const WAIT = { timeout: 3000 };

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(['workflows.view', 'executions.view', 'simulations.run']);
  api.respond(PLAN, json(planOf()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function versionDefinition(parameters: Parameters<typeof savedDraft>[1] = []) {
  return json({ draft_revision: 5, definition: savedDraft(5, parameters).definition });
}

async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  return JSON.parse(await request.clone().text());
}

async function openDialog(target: SimulationDialogProps['target'], extra: Partial<SimulationDialogProps> = {}) {
  const view = renderScreen(<SimulationDialog workflowId={WORKFLOW_ID} target={target} onClose={vi.fn()} onSimulated={vi.fn()} {...extra} />);
  const dialog = await screen.findByRole('dialog', { name: 'Simular' });
  return { ...view, dialog };
}

const simulate = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Simular' });

describe('Simular: as origens', () => {
  it('no rascunho, pede o plano da simulação sem version e mostra uma linha por origem', async () => {
    api.respond(DRAFT, json(savedDraft(31, [GOAL])));
    api.respond(PLAN, json(planOf(RUN_ONLY, REUSE)));
    const { dialog } = await openDialog({ kind: 'draft' });

    const rows = await waitFor(() => within(dialog).getAllByRole('listitem'), WAIT);

    expect(rows).toHaveLength(2);
    expect(within(dialog).getByRole('heading', { name: 'Origens' })).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Vai rodar sem entregar.')).toBeInTheDocument();
    expect(await bodyOf(api.callsTo(PLAN)[0]!)).toEqual({ mode: 'simulation', parameters: {} });
  });

  it('numa versão, o plano leva o número dela', async () => {
    api.respond(VERSION_DEFINITION, versionDefinition([GOAL]));
    api.respond(PLAN, json(planOf(RUN_ONLY)));
    const { dialog } = await openDialog({ kind: 'version', number: 2 });

    await within(dialog).findByText('Vai rodar sem entregar.', {}, WAIT);

    expect(await bodyOf(api.callsTo(PLAN)[0]!)).toEqual({ mode: 'simulation', parameters: {}, version: 2 });
  });

  it('um workflow sem dependência não mostra a seção', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    const { dialog } = await openDialog({ kind: 'draft' });

    await waitFor(() => expect(api.callsTo(PLAN)).toHaveLength(1), WAIT);
    expect(within(dialog).queryByText('Origens')).not.toBeInTheDocument();
  });

  it('com uma origem bloqueada, o Simular fica desabilitado com a mensagem da API e nada é enviado', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    api.respond(PLAN, json(planOf(BLOCKED)));
    const { user, dialog } = await openDialog({ kind: 'draft' });

    const list = await waitFor(() => within(dialog).getByRole('list'), WAIT);
    expect(within(list).getByText(BLOCKED_MESSAGE)).toHaveClass('fc-plan-blocked');
    expect(simulate(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(simulate(dialog)).toHaveAccessibleDescription(BLOCKED_MESSAGE);
    await user.click(simulate(dialog));
    expect(api.callsTo(SIMULATE)).toHaveLength(0);
  });

  it('com o plano em falha, avisa e o Simular continua ativo', async () => {
    api.respond(DRAFT, json(savedDraft(31)));
    api.respond(PLAN, problem(500, 'internal_error'));
    api.respond(SIMULATE, json(execution({ mode: 'simulation' }), 202));
    const { user, dialog } = await openDialog({ kind: 'draft' });

    expect(await within(dialog).findByText('Não foi possível ver as origens. O disparo continua possível.', {}, WAIT)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expect(simulate(dialog)).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(simulate(dialog));

    await waitFor(() => expect(api.callsTo(SIMULATE)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(SIMULATE)[0]!)).toEqual({ revision: 31, parameters: {} });
  });
});

describe('Simular: os erros novos das origens, no texto da API', () => {
  it.each([
    ['dependency_needs_execution', 'Campanha de referência — origem usa Estado e não tem resultado válido para estes parâmetros.'],
    ['dependency_parameter_not_allowed', 'O valor de periodo não está entre os valores permitidos de Campanha de referência — origem.'],
  ])('o 409 %s mostra o texto da API', async (code, detail) => {
    api.respond(DRAFT, json(savedDraft(31)));
    api.respond(
      SIMULATE,
      problem(409, code, { detail, dependency: { alias: 'campanha', workflow_id: BLOCKED.workflow.id, workflow_name: BLOCKED.workflow.name, version: 1, parameters: {} } }),
    );
    const { user, dialog } = await openDialog({ kind: 'draft' });
    await within(dialog).findByText('Rascunho · revisão 31');

    await user.click(simulate(dialog));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível simular');
    expect(alert).toHaveTextContent(detail);
  });
});

describe('Simular: initialParameters', () => {
  const INITIAL = { periodo: { start: '2026-02-01', end: '2026-02-28' }, meta_minima: '1500.50', outro: 'ignorado' };

  it('preenche o formulário ao abrir, no rascunho, e o plano e o envio usam esses valores', async () => {
    api.respond(DRAFT, json(savedDraft(31, [PERIOD, GOAL])));
    api.respond(SIMULATE, json(execution({ mode: 'simulation' }), 202));
    const { user, dialog } = await openDialog({ kind: 'draft' }, { initialParameters: INITIAL });

    await within(dialog).findByText('Rascunho · revisão 31');
    expect(within(dialog).getByRole('textbox', { name: /meta_minima/ })).toHaveValue('1.500,50');
    await user.click(simulate(dialog));

    await waitFor(() => expect(api.callsTo(SIMULATE)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(SIMULATE)[0]!)).toEqual({
      revision: 31,
      parameters: { periodo: INITIAL.periodo, meta_minima: '1500.50' },
    });
    await waitFor(() => expect(api.callsTo(PLAN).length).toBeGreaterThan(0), WAIT);
    expect((await bodyOf(api.callsTo(PLAN)[0]!)).parameters).toEqual({ periodo: INITIAL.periodo, meta_minima: '1500.50' });
  });

  it('numa versão, também preenche, e a pessoa pode mudar o que veio', async () => {
    api.respond(VERSION_DEFINITION, versionDefinition([PERIOD, GOAL]));
    api.respond(SIMULATE, json(execution({ mode: 'simulation' }), 202));
    const { user, dialog } = await openDialog({ kind: 'version', number: 2 }, { initialParameters: INITIAL });

    const goal = await within(dialog).findByRole('textbox', { name: /meta_minima/ });
    expect(goal).toHaveValue('1.500,50');
    await user.clear(goal);
    await user.type(goal, '200,00');
    await user.click(simulate(dialog));

    await waitFor(() => expect(api.callsTo(SIMULATE)).toHaveLength(1));
    expect(await bodyOf(api.callsTo(SIMULATE)[0]!)).toEqual({ version: 2, parameters: { periodo: INITIAL.periodo, meta_minima: '200.00' } });
  });

  it('sem initialParameters, o formulário começa como a declaração manda', async () => {
    api.respond(DRAFT, json(savedDraft(31, [GOAL])));
    const { dialog } = await openDialog({ kind: 'draft' });

    expect(await within(dialog).findByRole('textbox', { name: /meta_minima/ })).toHaveValue('');
  });
});
