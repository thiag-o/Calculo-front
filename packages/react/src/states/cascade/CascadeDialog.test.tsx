import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  BUDGET_ID,
  CAP_ID,
  CAP_VALUES,
  OPERATOR_PERMISSIONS,
  budget,
  cap,
  firstExecutionStatement,
  json,
  page,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/states.test-support';
import { StateDetail } from '../detail';
import { CascadeDialog } from './CascadeDialog';
import { NEEDS_TRACE, SECOND_EXECUTION_ID, budgetApplications, pendingSimulation } from './cascade.test-support';

const BUDGET = `GET /v1/states/${BUDGET_ID}`;
const APPLICATIONS = `GET /v1/states/${BUDGET_ID}/applications`;
const POST_BUDGET = `POST /v1/states/${BUDGET_ID}/cascade-simulations`;
const POST_CAP = `POST /v1/states/${CAP_ID}/cascade-simulations`;

let api: SimulatedApi;

function prepare(permissions: readonly string[] = OPERATOR_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(BUDGET, json(budget()));
  api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
  api.respond(APPLICATIONS, page(budgetApplications()));
  api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
  api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
  api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
  api.respond(`GET /v1/states/${CAP_ID}/applications`, page(budgetApplications().map((item) => ({ ...item, before: null, after: null, keys_touched: 8 }))));
}

beforeEach(() => prepare());

afterEach(() => {
  vi.unstubAllGlobals();
});

type User = ReturnType<typeof renderScreen>['user'];

async function openDialog(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Simular cascata' }));
  return screen.findByRole('dialog', { name: 'Simular cascata' });
}

async function chooseExecution(user: User, dialog: HTMLElement, label: RegExp) {
  await user.click(await within(dialog).findByRole('combobox', { name: 'Execução de partida' }));
  // The newest one first, when more than one matches.
  await user.click((await screen.findAllByRole('option', { name: label }))[0]!);
}

const submitButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Simular cascata' });

describe('Simular cascata: o diálogo', () => {
  it('oferece as execuções que aplicaram o estado e diz por que está desabilitado até tudo estar preenchido', async () => {
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);
    const dialog = await openDialog(user);

    expect(submitButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton(dialog)).toHaveAccessibleDescription('Escolha a execução de partida.');

    await user.click(await within(dialog).findByRole('combobox', { name: 'Execução de partida' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringMatching(/^27\/11 \d{2}:\d{2} · fev\/2026 · 500,00 → 0,00$/),
      expect.stringMatching(/^27\/11 \d{2}:\d{2} · fev\/2026 · 1\.000,00 → 0,00$/),
    ]);
    await user.click(options[0]!);

    expect(submitButton(dialog)).toHaveAccessibleDescription('Informe o valor antes desta execução.');
    const before = within(dialog).getByLabelText('Valor antes desta execução');
    await user.click(before);
    await user.paste('2.500,001');
    expect(submitButton(dialog)).toHaveAccessibleDescription('Use no máximo 2 casas.');
    await user.clear(before);
    await user.paste('2.500,00');
    expect(submitButton(dialog)).not.toHaveAttribute('aria-disabled');
  });

  it('envia a execução, a chave nula e o valor com ponto, e abre a simulação aceita', async () => {
    api.respond(POST_BUDGET, json(pendingSimulation(), 202));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} onOpenCascade={onOpenCascade} />);
    const dialog = await openDialog(user);

    await chooseExecution(user, dialog, /500,00 → 0,00$/);
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('2500');
    await user.click(submitButton(dialog));

    await waitFor(() => expect(onOpenCascade).toHaveBeenCalledWith(pendingSimulation().id));
    expect(await api.callsTo(POST_BUDGET)[0]!.json()).toEqual({
      from_execution_id: SECOND_EXECUTION_ID,
      key: null,
      before_value: '2500.00',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('409 cascade_needs_trace: o texto da API e a lista das execuções sem trace; o diálogo fica aberto', async () => {
    api.respond(POST_BUDGET, problem(409, 'cascade_needs_trace', NEEDS_TRACE));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} onOpenCascade={onOpenCascade} />);
    const dialog = await openDialog(user);

    await chooseExecution(user, dialog, /1\.000,00 → 0,00$/);
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('2.000,00');
    await user.click(submitButton(dialog));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(NEEDS_TRACE.detail);
    const list = within(alert).getByRole('list', { name: 'Execuções sem os valores do trace' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Execução 6a7b8c · trace Mínimo']);
    expect(onOpenCascade).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Simular cascata' })).toBeInTheDocument();
  });

  it('com initialKey, a Chave já vem preenchida e nada é enviado sozinho', async () => {
    const posted = vi.fn();
    api.respond(POST_CAP, () => {
      posted();
      return json({ ...pendingSimulation(), state_id: CAP_ID }, 202);
    });
    renderScreen(<CascadeDialog state={cap()} open initialKey={{ cliente_id: '11' }} onClose={() => undefined} onSimulated={() => undefined} />);
    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' });

    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');
    expect(posted).not.toHaveBeenCalled();
  });

  it('no estado por chave, pede a Chave e a envia com o nome da parte', async () => {
    api.respond(POST_CAP, json({ ...pendingSimulation(), state_id: CAP_ID, key: { cliente_id: '2' } }, 202));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} onOpenCascade={onOpenCascade} />);
    const dialog = await openDialog(user);

    await chooseExecution(user, dialog, /fev\/2026 · 8 chaves$/);
    expect(submitButton(dialog)).toHaveAccessibleDescription('Informe a chave.');
    const key = within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id');
    await user.click(key);
    await user.paste('2');
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('200,00');
    await user.click(submitButton(dialog));

    await waitFor(() => expect(onOpenCascade).toHaveBeenCalled());
    expect(await api.callsTo(POST_CAP)[0]!.json()).toEqual({
      from_execution_id: SECOND_EXECUTION_ID,
      key: { cliente_id: '2' },
      before_value: '200.00',
    });
  });

  it('sem execuções que aplicaram o estado, diz o que falta', async () => {
    api.respond(APPLICATIONS, page([]));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Nenhuma execução aplicou este estado')).toBeInTheDocument();
    expect(submitButton(dialog)).toHaveAccessibleDescription('Escolha a execução de partida.');
  });

  it('Esc fecha o diálogo e devolve o foco a Simular cascata', async () => {
    prepare(ADMIN_PERMISSIONS);
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);
    await openDialog(user);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Simular cascata' })).toHaveFocus();
  });

  it('fechar durante o envio não deixa reenviar: Esc espera a resposta e só uma simulação é criada', async () => {
    let answer: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    api.respond(POST_BUDGET, pending);
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} onOpenCascade={onOpenCascade} />);
    const dialog = await openDialog(user);

    await chooseExecution(user, dialog, /500,00 → 0,00$/);
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('2500');
    await user.click(submitButton(dialog));
    await waitFor(() => expect(api.callsTo(POST_BUDGET)).toHaveLength(1));

    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Simular cascata' })).toBeInTheDocument();
    await user.click(submitButton(dialog));
    expect(api.callsTo(POST_BUDGET)).toHaveLength(1);

    answer(json(pendingSimulation(), 202));
    await waitFor(() => expect(onOpenCascade).toHaveBeenCalledWith(pendingSimulation().id));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(POST_BUDGET)).toHaveLength(1);
  });

  it('a Chave recusada (422) mostra a mensagem uma vez, não em cada parte', async () => {
    api.respond(POST_CAP, problem(422, 'invalid_data', { fields: { key: 'A chave não tem valor neste estado.' } }));
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);
    const dialog = await openDialog(user);

    await chooseExecution(user, dialog, /fev\/2026 · 8 chaves$/);
    const group = within(dialog).getByRole('group', { name: 'Chave' });
    for (const input of within(group).getAllByRole('textbox')) {
      await user.click(input);
      await user.paste('2');
    }
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('200,00');
    await user.click(submitButton(dialog));

    expect(await within(dialog).findAllByText('A chave não tem valor neste estado.')).toHaveLength(1);
  });

  it('uma execução que sumiu da lista recarregada deixa de estar escolhida e não é enviada', async () => {
    const { user, queryClient } = renderScreen(<StateDetail stateId={BUDGET_ID} />);
    const dialog = await openDialog(user);

    await chooseExecution(user, dialog, /500,00 → 0,00$/);
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('2500');
    expect(submitButton(dialog)).not.toHaveAttribute('aria-disabled');

    api.respond(APPLICATIONS, page(budgetApplications().filter((item) => item.execution_id !== SECOND_EXECUTION_ID)));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['states', BUDGET_ID, 'applications'] });
    });

    await waitFor(() => expect(submitButton(dialog)).toHaveAttribute('aria-disabled', 'true'));
    expect(submitButton(dialog)).toHaveAccessibleDescription('Escolha a execução de partida.');
  });
});
