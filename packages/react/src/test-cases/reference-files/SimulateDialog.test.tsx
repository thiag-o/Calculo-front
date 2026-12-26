import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient } from '../../api';
import { FluxoRoot } from '../../design-system';
import { SimulateDialog } from './SimulateDialog';
import {
  API,
  WORKFLOW_ID,
  COMPARED_FILE,
  DRAFT_ROUTE,
  LIST_ROUTE,
  MISMATCH_DETAIL,
  draftProblem,
  fileList,
  json,
  parameter,
  pendingResponse,
  problem,
  problemBody,
  renderTestCases,
  savedDraft,
  simulateApi,
  simulation,
  simulationRoute,
} from './reference-files.test-support';

const SIMULATION_ROUTE = simulationRoute(COMPARED_FILE.id);
const GOAL = parameter('meta_minima', 'decimal', { required: true, scale: 2, description: 'A meta mínima de pontos' });

async function openSimulate(user: ReturnType<typeof renderTestCases>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Simular com esperado-outubro.csv' }));
  return screen.findByRole('dialog', { name: 'Simular' });
}

describe('Testes › Arquivo de referência: Simular', () => {
  it('com sucesso: envia a revisão salva e os parâmetros, fecha e abre o painel da simulação', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5, [GOAL])));
    const created = simulation();
    api.respond(SIMULATION_ROUTE, json(created, 202));
    const { user, onOpenExecution, queryClient } = renderTestCases();

    const dialog = await openSimulate(user);
    expect(
      await within(dialog).findByText('Simula o rascunho salvo (revisão 5) e compara com o arquivo. Nada é entregue.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('esperado-outubro.csv')).toBeInTheDocument();

    await user.type(within(dialog).getByRole('textbox', { name: /meta_minima/ }), '100,00');
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(created.id));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [request] = api.callsTo(SIMULATION_ROUTE);
    expect(await request!.json()).toEqual({ revision: 5, parameters: { meta_minima: '100.00' } });
    // The panel opens with the new simulation already in the cache of executions.
    expect(queryClient.getQueryData(['executions', created.id])).toEqual(created);
  });

  it('enquanto envia, o diálogo fica travado e o Simular não sai duas vezes', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5)));
    const answer = pendingResponse(() => json(simulation(), 202));
    api.respond(SIMULATION_ROUTE, answer.promise);
    const { user, onOpenExecution } = renderTestCases();

    const dialog = await openSimulate(user);
    const send = await within(dialog).findByRole('button', { name: 'Simular' });
    await user.click(send);
    await waitFor(() => expect(send).toHaveAttribute('aria-busy', 'true'));
    await user.click(send);
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Simular' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveAttribute('aria-disabled', 'true');

    answer.release();
    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledTimes(1));
    expect(api.callsTo(SIMULATION_ROUTE)).toHaveLength(1);
  });

  it('409 reference_file_mismatch: a mensagem da API no diálogo, que continua aberto', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5)));
    api.respond(SIMULATION_ROUTE, new Response(JSON.stringify({ ...problemBody(409, 'reference_file_mismatch'), detail: MISMATCH_DETAIL }), {
      status: 409,
      headers: { 'Content-Type': 'application/problem+json' },
    }));
    const { user, onOpenExecution } = renderTestCases();

    const dialog = await openSimulate(user);
    await user.click(await within(dialog).findByRole('button', { name: 'Simular' }));

    expect(await within(dialog).findByText('O arquivo não bate mais com o workflow')).toBeInTheDocument();
    expect(within(dialog).getByText(MISMATCH_DETAIL)).toBeInTheDocument();
    expect(onOpenExecution).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Simular' })).toBeInTheDocument();
  });

  it('422 de parâmetro: o erro vai para o campo, sem nota', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5, [GOAL])));
    api.respond(
      SIMULATION_ROUTE,
      problem(422, 'invalid_parameter', { fields: { meta_minima: 'Use no máximo 2 casas decimais.' } }),
    );
    const { user, onOpenExecution } = renderTestCases();

    const dialog = await openSimulate(user);
    const field = await within(dialog).findByRole('textbox', { name: /meta_minima/ });
    await user.type(field, '100');
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(field).toHaveAccessibleDescription(expect.stringContaining('Use no máximo 2 casas decimais.')));
    expect(within(dialog).queryByText('Não foi possível simular')).not.toBeInTheDocument();
    expect(onOpenExecution).not.toHaveBeenCalled();
  });

  it('409 draft_conflict: explica, lê o rascunho de novo e o próximo envio usa a revisão atual', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5)), json(savedDraft(6)));
    const created = simulation();
    api.respond(SIMULATION_ROUTE, problem(409, 'draft_conflict', { current_revision: 6 }), json(created, 202));
    const { user, onOpenExecution } = renderTestCases();

    const dialog = await openSimulate(user);
    await user.click(await within(dialog).findByRole('button', { name: 'Simular' }));

    expect(await within(dialog).findByText('O rascunho foi salvo de novo')).toBeInTheDocument();
    expect(
      await within(dialog).findByText('Simula o rascunho salvo (revisão 6) e compara com o arquivo. Nada é entregue.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));
    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(created.id));
    const [, second] = api.callsTo(SIMULATION_ROUTE);
    expect(await second!.json()).toEqual({ revision: 6, parameters: {} });
  });

  it('rascunho salvo com problemas: o Simular fica desabilitado com o motivo', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5, [], [draftProblem(), draftProblem('Outro problema.')])));
    const { user } = renderTestCases();

    const dialog = await openSimulate(user);

    expect(await within(dialog).findByText('O rascunho salvo tem 2 problemas')).toBeInTheDocument();
    const send = within(dialog).getByRole('button', { name: 'Simular' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Resolva 2 problemas do rascunho para simular')).toBeInTheDocument();
    await user.click(send);
    expect(api.callsTo(SIMULATION_ROUTE)).toHaveLength(0);
  });

  it('sem ler o rascunho salvo: explica e Tentar de novo lê de novo', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    // The first read is the one of the screen itself (the notice of a component without a version, D324).
    api.respond(DRAFT_ROUTE, json(savedDraft(5)), problem(500, 'internal_error'), json(savedDraft(5)));
    const { user } = renderTestCases();

    const dialog = await openSimulate(user);

    expect(await within(dialog).findByText('Não foi possível ler o rascunho salvo', { selector: '*:not(span)' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));
    expect(
      await within(dialog).findByText('Simula o rascunho salvo (revisão 5) e compara com o arquivo. Nada é entregue.'),
    ).toBeInTheDocument();
  });

  it('Cancelar fecha sem simular e devolve o foco ao Simular da linha', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5)));
    const { user } = renderTestCases();

    const dialog = await openSimulate(user);
    await within(dialog).findByText('Simula o rascunho salvo (revisão 5) e compara com o arquivo. Nada é entregue.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(SIMULATION_ROUTE)).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Simular com esperado-outubro.csv' })).toHaveFocus();
  });
});

describe('Simular numa versão (E10-30)', () => {
  const DEFINITION_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;

  function renderVersionDialog() {
    const user = userEvent.setup({ delay: null });
    const queryClient = createQueryClient();
    queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
    const onSimulated = vi.fn();
    const onClose = vi.fn();
    render(
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>
            <SimulateDialog workflowId={WORKFLOW_ID} file={COMPARED_FILE} version={2} onClose={onClose} onSimulated={onSimulated} />
          </QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>,
    );
    return { user, onSimulated, onClose };
  }

  it('lê os parâmetros da definição congelada, não o rascunho, e envia {version: 2} com os parâmetros', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, json({ draft_revision: 31, definition: savedDraft(31, [GOAL]).definition }));
    const created = simulation();
    api.respond(SIMULATION_ROUTE, json(created, 202));
    const { user, onSimulated } = renderVersionDialog();

    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    expect(dialog).toHaveAccessibleDescription('Simula a versão 2 e compara com o arquivo. Nada é entregue.');
    await user.click(await within(dialog).findByLabelText(/meta_minima/));
    await user.paste('150,00');
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(onSimulated).toHaveBeenCalledWith(created));
    const [call] = api.callsTo(SIMULATION_ROUTE);
    expect(await call!.json()).toEqual({ version: 2, parameters: { meta_minima: '150.00' } });
    expect(api.callsTo(DRAFT_ROUTE)).toHaveLength(0);
  });

  it('a versão que não existe diz isso, com "Tentar de novo"', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, problem(404, 'version_not_found'));
    renderVersionDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    expect(await within(dialog).findByText('Este workflow não tem essa versão. Volte para a lista de versões.')).toBeInTheDocument();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Não foi possível ler a versão');
    expect(within(dialog).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Simular' })).toHaveAccessibleDescription('Não foi possível ler a versão');
  });

  it('o 404 version_not_found da simulação vira a nota da versão', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, json({ draft_revision: 31, definition: savedDraft(31).definition }));
    api.respond(SIMULATION_ROUTE, problem(404, 'version_not_found'));
    const { user } = renderVersionDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Simular' })).not.toHaveAttribute('aria-disabled'));
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));
    expect(await within(dialog).findByText('Este workflow não tem essa versão. Volte para a lista de versões.')).toBeInTheDocument();
  });
});

// The plan of the origins (E13-46, D351): the same as in the "Simular" without a file.
describe('Simular com arquivo: as origens', () => {
  const PLAN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/execution-plan`;
  const DEFINITION_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;
  const WAIT = { timeout: 3000 };
  const ORIGIN = { id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31', name: 'Campanha de referência — origem' };
  const ITEM = { workflow: ORIGIN, version: 1, execution_id: null, finished_at: null, records_failed: null, code: null, message: null, parameters: {} };
  const BLOCKED_MESSAGE = 'Campanha de referência — origem usa Estado e não tem resultado válido para estes parâmetros.';
  const BLOCKED = { ...ITEM, action: 'blocked', code: 'dependency_needs_execution', message: BLOCKED_MESSAGE };

  async function openVersion(api: ReturnType<typeof simulateApi>) {
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DEFINITION_ROUTE, json({ draft_revision: 31, definition: savedDraft(31).definition }));
    const user = userEvent.setup({ delay: null });
    const queryClient = createQueryClient();
    queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
    render(
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>
            <SimulateDialog workflowId={WORKFLOW_ID} file={COMPARED_FILE} version={2} onClose={vi.fn()} onSimulated={vi.fn()} />
          </QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    return { user, dialog };
  }

  const simulate = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Simular' });

  it('no rascunho, pede o plano da simulação sem version e mostra a seção', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5)));
    api.respond(PLAN_ROUTE, json({ items: [{ ...ITEM, action: 'run_only' }] }));
    const { user } = renderTestCases();

    const dialog = await openSimulate(user);

    expect(await within(dialog).findByText('Vai rodar sem entregar.', {}, WAIT)).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: 'Origens' })).toBeInTheDocument();
    expect(await api.callsTo(PLAN_ROUTE)[0]!.json()).toEqual({ mode: 'simulation', parameters: {} });
  });

  it('numa versão, o plano leva o número dela', async () => {
    const api = simulateApi();
    api.respond(PLAN_ROUTE, json({ items: [{ ...ITEM, action: 'run_and_deliver' }] }));
    const { dialog } = await openVersion(api);

    expect(await within(dialog).findByText('Vai rodar e entregar o CSV dela.', {}, WAIT)).toBeInTheDocument();
    expect(await api.callsTo(PLAN_ROUTE)[0]!.json()).toEqual({ mode: 'simulation', parameters: {}, version: 2 });
  });

  it('um workflow sem dependência não mostra a seção', async () => {
    const api = simulateApi();
    api.respond(PLAN_ROUTE, json({ items: [] }));
    const { dialog } = await openVersion(api);

    await waitFor(() => expect(api.callsTo(PLAN_ROUTE)).toHaveLength(1), WAIT);
    expect(within(dialog).queryByText('Origens')).not.toBeInTheDocument();
  });

  it('com uma origem bloqueada, o Simular fica desabilitado com a mensagem da API e nada é enviado', async () => {
    const api = simulateApi();
    api.respond(PLAN_ROUTE, json({ items: [BLOCKED] }));
    const { user, dialog } = await openVersion(api);

    const list = await waitFor(() => within(dialog).getByRole('list'), WAIT);
    expect(within(list).getByText(BLOCKED_MESSAGE)).toBeInTheDocument();
    expect(simulate(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(simulate(dialog)).toHaveAccessibleDescription(BLOCKED_MESSAGE);
    await user.click(simulate(dialog));
    expect(api.callsTo(SIMULATION_ROUTE)).toHaveLength(0);
  });

  it('com o plano em falha, avisa e a simulação continua possível', async () => {
    const api = simulateApi();
    api.respond(PLAN_ROUTE, problem(500, 'internal_error'));
    api.respond(SIMULATION_ROUTE, json(simulation(), 202));
    const { user, dialog } = await openVersion(api);

    expect(await within(dialog).findByText('Não foi possível ver as origens. O disparo continua possível.', {}, WAIT)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    await user.click(simulate(dialog));

    await waitFor(() => expect(api.callsTo(SIMULATION_ROUTE)).toHaveLength(1));
    expect(await api.callsTo(SIMULATION_ROUTE)[0]!.json()).toEqual({ version: 2, parameters: {} });
  });

  it.each([
    ['dependency_needs_execution', BLOCKED_MESSAGE],
    ['dependency_parameter_not_allowed', 'O valor de periodo não está entre os valores permitidos de Campanha de referência — origem.'],
  ])('o 409 %s mostra o texto da API', async (code, detail) => {
    const api = simulateApi();
    api.respond(PLAN_ROUTE, json({ items: [] }));
    api.respond(
      SIMULATION_ROUTE,
      new Response(JSON.stringify({ ...problemBody(409, code), detail, dependency: { alias: 'campanha', workflow_id: ORIGIN.id, workflow_name: ORIGIN.name, version: 1, parameters: {} } }), {
        status: 409,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    );
    const { user, dialog } = await openVersion(api);
    await waitFor(() => expect(simulate(dialog)).not.toHaveAttribute('aria-disabled'));

    await user.click(simulate(dialog));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível simular');
    expect(alert).toHaveTextContent(detail);
  });
});
