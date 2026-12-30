// The cascade refused for a list read after the State (E14-31, D271): the dialog and the screen of the simulation.
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUDGET_ID,
  OPERATOR_PERMISSIONS,
  budget,
  firstExecutionStatement,
  json,
  page,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/states.test-support';
import { StateDetail } from '../detail';
import { SECOND_SIMULATION_ID, budgetApplications, secondSimulation } from './cascade.test-support';

const POST_BUDGET = `POST /v1/states/${BUDGET_ID}/cascade-simulations`;
const DETAIL = 'A cascata não pode ser simulada: Campanha de referência — orçamento lê, depois do Estado, a lista itens.';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(OPERATOR_PERMISSIONS);
  api.respond(`GET /v1/states/${BUDGET_ID}`, json(budget()));
  api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
  api.respond(`GET /v1/states/${BUDGET_ID}/applications`, page(budgetApplications()));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

type User = ReturnType<typeof renderScreen>['user'];

async function chooseExecution(user: User, dialog: HTMLElement, label: RegExp) {
  await user.click(await within(dialog).findByRole('combobox', { name: 'Execução de partida' }));
  await user.click((await screen.findAllByRole('option', { name: label }))[0]!);
}

async function submitFilled() {
  const rendered = renderScreen(<StateDetail stateId={BUDGET_ID} />);
  const { user } = rendered;
  await user.click(await screen.findByRole('button', { name: 'Simular cascata' }));
  const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' });
  await chooseExecution(user, dialog, /1\.000,00 → 0,00$/);
  await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
  await user.paste('2.000,00');
  await user.click(within(dialog).getByRole('button', { name: 'Simular cascata' }));
  return { ...rendered, dialog };
}

describe('Simular cascata: a lista lida depois do Estado', () => {
  it('409 cascade_list_unavailable: o texto da API, sem Simular, com o diálogo aberto e preenchido', async () => {
    api.respond(POST_BUDGET, problem(409, 'cascade_list_unavailable', { detail: DETAIL }));
    const { dialog } = await submitFilled();

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(DETAIL);
    expect(within(dialog).queryByRole('button', { name: /^Simular/ })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Valor antes desta execução')).toHaveValue('2.000,00');
    expect(within(dialog).getByRole('combobox', { name: 'Execução de partida' })).toHaveTextContent('1.000,00 → 0,00');
    // The button that had the focus is gone: the focus is on the refusal, not lost.
    expect(alert.parentElement).toHaveFocus();
  });

  it('ao mudar a execução de partida, a recusa some e Simular volta', async () => {
    api.respond(POST_BUDGET, problem(409, 'cascade_list_unavailable', { detail: DETAIL }));
    const { user, dialog } = await submitFilled();
    await within(dialog).findByRole('alert');

    await chooseExecution(user, dialog, /500,00 → 0,00$/);

    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Simular cascata' })).not.toHaveAttribute('aria-disabled');
  });

  it('outro erro segue com o botão', async () => {
    api.respond(POST_BUDGET, problem(409, 'cascade_too_long', { detail: 'A cadeia passa de 100 passos.' }));
    const { dialog } = await submitFilled();

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A cadeia passa de 100 passos.');
    expect(within(dialog).getByRole('button', { name: 'Simular cascata' })).toBeInTheDocument();
  });

  it('a cascata que nasce failed mostra a mensagem como veio', async () => {
    api.respond(
      `GET /v1/cascade-simulations/${SECOND_SIMULATION_ID}`,
      json(
        secondSimulation({
          status: 'failed',
          simulated_final: null,
          proposed_adjustment: null,
          failure: { code: 'cascade_list_unavailable', message: DETAIL },
        }),
      ),
    );
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    const result = await waitFor(() => screen.getByRole('region', { name: 'Resultado' }));
    expect(await within(result).findByRole('alert')).toHaveTextContent(DETAIL);
  });
});
