// The **Reprocessar** dialog on its own (E11-18): the four states (loading, the read errors with "Tentar de novo", no
// published version, ready), the locked dialog while it sends, the fixed version of D64 and the other `409` with the text
// of the API.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { ReprocessDialog, type ReprocessDialogProps } from '.';

/** The `dependency` of a `DependencyProblem` (épico 13): the origin the `409` is about. */
const DEPENDENCY = {
  alias: 'campanha',
  workflow_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e31',
  workflow_name: 'Campanha de referência — origem',
  version: 1,
  parameters: { periodo: { start: '2026-02-01', end: '2026-02-28' } },
};

const ORIGIN_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const GET_ORIGIN = `GET /v1/executions/${ORIGIN_ID}`;
const REPROCESS = `POST /v1/executions/${ORIGIN_ID}/reprocessings`;
const WORKFLOW = `GET /v1/workflows/${WORKFLOW_ID}`;

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi([...OPERATOR_PERMISSIONS, 'executions.reprocess']);
  api.respond(GET_ORIGIN, json(completed({ id: ORIGIN_ID, workflow_version: 1, parameters: {} })));
  api.respond(WORKFLOW, json(publishedWorkflow()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderDialog(props: Partial<ReprocessDialogProps> = {}) {
  const onClose = vi.fn();
  const onReprocessed = vi.fn();
  const result = renderScreen(
    <ReprocessDialog workflowId={WORKFLOW_ID} originId={ORIGIN_ID} onClose={onClose} onReprocessed={onReprocessed} {...props} />,
  );
  return { ...result, onClose, onReprocessed };
}

async function bodyOf(request: Request): Promise<unknown> {
  return JSON.parse(await request.clone().text());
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

describe('Reprocessar: o diálogo', () => {
  it('enquanto lê a origem, mostra o carregando e Reprocessar fica desabilitado com o motivo', async () => {
    const origin = held();
    api.respond(GET_ORIGIN, origin.route);
    renderDialog();

    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(within(dialog).getByRole('button', { name: 'Reprocessar' })).toHaveAccessibleDescription('Aguarde a leitura da execução de origem');
    origin.release(json(completed({ id: ORIGIN_ID, workflow_version: 1, parameters: {} })));
    expect(await within(dialog).findByText('Versão 1 (publicada)')).toBeInTheDocument();
    expect(within(dialog).getByText('Sem parâmetros')).toBeInTheDocument();
  });

  it('a origem que não pôde ser lida mostra o erro e Tentar de novo lê de novo', async () => {
    api.respond(GET_ORIGIN, problem(404, 'not_found'), json(completed({ id: ORIGIN_ID, workflow_version: 1 })));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível ler a execução de origem');
    expect(alert).toHaveTextContent('Esta execução ou o workflow dela não existe mais.');
    expect(within(dialog).getByRole('button', { name: 'Reprocessar' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));

    expect(await within(dialog).findByText('Versão 1 (publicada)')).toBeInTheDocument();
  });

  it('sem versão publicada, avisa e Reprocessar fica desabilitado com "Publique uma versão para reprocessar."', async () => {
    api.respond(WORKFLOW, json({ ...publishedWorkflow(), published_version: null }));
    renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });

    expect(await within(dialog).findByText('Este workflow não tem versão publicada')).toBeInTheDocument();
    const button = within(dialog).getByRole('button', { name: 'Reprocessar' });
    expect(button).toHaveAccessibleDescription('Publique uma versão para reprocessar.');
  });

  it('com a versão fixa (D64), mostra essa versão e a nota do escopo inteiro e envia {version}', async () => {
    const created = execution({ mode: 'reprocessing' });
    api.respond(REPROCESS, json(created, 202));
    const { user, onReprocessed } = renderDialog({ version: 3, restarted: true });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });

    expect(await within(dialog).findByText('Versão 3 (publicada)')).toBeInTheDocument();
    expect(within(dialog).getByText('A execução de origem usou a v1.')).toBeInTheDocument();
    expect(
      within(dialog).getByText('O reprocessamento começa com todos os registros do período. Para reprocessar só alguns, selecione-os de novo.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    await waitFor(() => expect(onReprocessed).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(REPROCESS)[0]!)).toEqual({ version: 3 });
  });

  it('com a origem cancelada (D180), o diálogo abre pronto e envia {}', async () => {
    api.respond(GET_ORIGIN, json(completed({ id: ORIGIN_ID, status: 'cancelled', workflow_version: 1, parameters: {} })));
    const created = execution({ mode: 'reprocessing' });
    api.respond(REPROCESS, json(created, 202));
    const { user, onReprocessed } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });

    expect(await within(dialog).findByText('Versão 1 (publicada)')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));
    await waitFor(() => expect(onReprocessed).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(REPROCESS)[0]!)).toEqual({});
  });

  it('enquanto envia, Cancelar e Esc não fecham; a resposta chama onReprocessed', async () => {
    const answer = held();
    api.respond(REPROCESS, answer.route);
    const { user, onClose, onReprocessed } = renderDialog({ resultKeys: ['rk_1'] });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    expect(await within(dialog).findByText('Só o registro selecionado')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));
    await waitFor(() => expect(api.callsTo(REPROCESS)).toHaveLength(1));
    const cancel = within(dialog).getByRole('button', { name: 'Cancelar' });
    expect(cancel).toHaveAccessibleDescription('Aguarde o envio do reprocessamento');
    await user.click(cancel);
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    const created = execution({ mode: 'reprocessing' });
    answer.release(json(created, 202));
    await waitFor(() => expect(onReprocessed).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(REPROCESS)[0]!)).toEqual({ result_keys: ['rk_1'] });
  });

  it.each([
    ['execution_not_finished', 'A execução ainda não terminou.'],
    ['execution_not_reprocessable', 'Uma simulação não é reprocessada.'],
    ['workflow_busy', 'O workflow está ocupado. Tente de novo em instantes.'],
    ['dependency_needs_execution', 'Campanha de referência — origem usa Estado e não tem resultado válido para estes parâmetros.'],
    ['dependency_parameter_not_allowed', 'O valor de periodo não está entre os valores permitidos de Campanha de referência — origem.'],
  ])('o 409 %s mostra o texto da API', async (code, detail) => {
    api.respond(REPROCESS, problem(409, code, { detail, dependency: DEPENDENCY }));
    const { user, onReprocessed } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível reprocessar');
    expect(alert).toHaveTextContent(detail);
    expect(onReprocessed).not.toHaveBeenCalled();
  });

  it('o 422 unknown_records mostra o texto da API', async () => {
    api.respond(REPROCESS, problem(422, 'unknown_records', { detail: '2 registros não são desta execução.', result_keys: ['x', 'y'] }));
    const { user } = renderDialog({ resultKeys: ['x', 'y'] });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Só os 2 selecionados');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('2 registros não são desta execução.');
  });

  it('com registros escolhidos, o 409 previous_values_unavailable mostra o texto da API e oferece reprocessar todos os registros', async () => {
    const detail = 'Os valores anteriores dos outros registros deste período não estão mais disponíveis. Reprocesse o período inteiro.';
    const created = execution({ mode: 'reprocessing' });
    api.respond(REPROCESS, problem(409, 'previous_values_unavailable', { detail }), json(created, 202));
    const { user, onReprocessed } = renderDialog({ resultKeys: ['rk_1', 'rk_2'] });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Só os 2 selecionados');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(detail);
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar todos os registros' }));

    await waitFor(() => expect(onReprocessed).toHaveBeenCalledWith(created));
    expect(await bodyOf(api.callsTo(REPROCESS)[0]!)).toEqual({ result_keys: ['rk_1', 'rk_2'] });
    expect(await bodyOf(api.callsTo(REPROCESS)[1]!)).toEqual({});
  });

  it('com registros escolhidos, o 422 de result_keys (cálculo com Estado) mostra o texto do campo e oferece reprocessar todos', async () => {
    const created = execution({ mode: 'reprocessing' });
    api.respond(
      REPROCESS,
      problem(422, 'invalid_data', { detail: 'Alguns dados enviados estão inválidos.', fields: { result_keys: 'Este cálculo usa Estado. Reprocesse o período inteiro.' } }),
      json(created, 202),
    );
    const { user, onReprocessed } = renderDialog({ resultKeys: ['rk_1'], version: 3 });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Só o registro selecionado');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Este cálculo usa Estado. Reprocesse o período inteiro.');
    expect(alert).not.toHaveTextContent('Alguns dados enviados estão inválidos.');
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar todos os registros' }));

    await waitFor(() => expect(onReprocessed).toHaveBeenCalledWith(created));
    // The version of D64 stays; only the keys go.
    expect(await bodyOf(api.callsTo(REPROCESS)[1]!)).toEqual({ version: 3 });
  });

  it('sem registros escolhidos, o 409 previous_values_unavailable não oferece reprocessar todos', async () => {
    api.respond(REPROCESS, problem(409, 'previous_values_unavailable', { detail: 'Os valores anteriores não estão mais disponíveis.' }));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Os valores anteriores não estão mais disponíveis.');
    expect(within(dialog).queryByRole('button', { name: 'Reprocessar todos os registros' })).not.toBeInTheDocument();
  });

  it('com registros escolhidos, o título do 409 previous_values_unavailable fala de reprocessar só alguns registros', async () => {
    api.respond(REPROCESS, problem(409, 'previous_values_unavailable', { detail: 'Os valores anteriores não estão mais disponíveis.' }));
    const { user } = renderDialog({ resultKeys: ['rk_1'] });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Só o registro selecionado');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não dá para reprocessar só alguns registros');
  });

  it('sem registros escolhidos, o título do 409 previous_values_unavailable não fala de "só alguns registros"', async () => {
    api.respond(REPROCESS, problem(409, 'previous_values_unavailable', { detail: 'Os valores anteriores não estão mais disponíveis.' }));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível reprocessar');
    expect(alert).not.toHaveTextContent('só alguns registros');
  });

  it('depois de Reprocessar todos os registros, uma nova recusa não fala de "só alguns registros"', async () => {
    const detail = 'Os valores anteriores não estão mais disponíveis.';
    api.respond(REPROCESS, problem(409, 'previous_values_unavailable', { detail }), problem(409, 'previous_values_unavailable', { detail }));
    const { user } = renderDialog({ resultKeys: ['rk_1'] });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Só o registro selecionado');
    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));
    await within(dialog).findByRole('alert');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar todos os registros' }));

    await waitFor(() => expect(api.callsTo(REPROCESS)).toHaveLength(2));
    await waitFor(() => expect(within(dialog).getByRole('alert')).not.toHaveTextContent('só alguns registros'));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Não foi possível reprocessar');
  });

  it('com o armazenamento fora do ar (503 storage_unavailable), mostra o texto da API e o diálogo fica como estava; Tentar de novo manda o mesmo pedido', async () => {
    const down = 'O armazenamento está fora do ar. Tente de novo em instantes.';
    const created = execution({ mode: 'reprocessing' });
    api.respond(REPROCESS, problem(503, 'storage_unavailable', { detail: down }), json(created, 202));
    const { user, onClose, onReprocessed } = renderDialog({ resultKeys: ['rk_1', 'rk_2'], version: 3 });
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Só os 2 selecionados');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível reprocessar');
    expect(alert).toHaveTextContent(down);
    // Nothing moved: the dialog is open, the choice is the same and nothing says the period is the whole one.
    expect(onClose).not.toHaveBeenCalled();
    expect(onReprocessed).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Só os 2 selecionados')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Reprocessar todos os registros' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(onReprocessed).toHaveBeenCalledWith(created));
    const calls = api.callsTo(REPROCESS);
    expect(calls).toHaveLength(2);
    expect(await bodyOf(calls[1]!)).toEqual(await bodyOf(calls[0]!));
    expect(await bodyOf(calls[1]!)).toEqual({ version: 3, result_keys: ['rk_1', 'rk_2'] });
  });

  it('o reprocessing_pending sem onOpenExecution mostra só o texto, sem o link', async () => {
    api.respond(REPROCESS, problem(409, 'reprocessing_pending', { detail: 'Já existe um pendente.', pending_execution: { id: ORIGIN_ID, created_at: '2026-12-10T14:00:00Z' } }));
    const { user } = renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Reprocessar' });
    await within(dialog).findByText('Versão 1 (publicada)');

    await user.click(within(dialog).getByRole('button', { name: 'Reprocessar' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Já existe um pendente.');
    expect(within(dialog).queryByRole('button', { name: 'Abrir reprocessamento pendente' })).not.toBeInTheDocument();
  });
});
