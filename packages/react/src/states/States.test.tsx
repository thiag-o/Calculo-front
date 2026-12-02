import { screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUDGET_ID, budget, cap, firstExecutionStatement, json, page, renderScreen, simulateApi, type SimulatedApi } from './api/states.test-support';
import { SECOND_SIMULATION_ID, budgetApplications, pendingSimulation, secondSimulation } from './cascade/cascade.test-support';
import { States, statesLocation, statesPath, type StatesLocation } from '.';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
  api.respond('GET /v1/states', page([budget(), cap()]));
  api.respond(`GET /v1/states/${BUDGET_ID}`, json(budget()));
  api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function Routed({ initial }: { initial: StatesLocation }) {
  const [location, setLocation] = useState(initial);
  return <States location={location} onLocationChange={setLocation} />;
}

describe('rotas de Estados', () => {
  it('lê e escreve /states, /states/:id e /states/:id/cascades/:cascadeId', () => {
    expect(statesLocation('/states')).toEqual({ view: 'list' });
    expect(statesLocation(`/states/${BUDGET_ID}`)).toEqual({ view: 'detail', id: BUDGET_ID });
    expect(statesLocation(`/states/${BUDGET_ID}/cascades/9f0a`)).toEqual({ view: 'cascade', id: BUDGET_ID, cascadeId: '9f0a' });
    expect(statesLocation('/states/%zz')).toEqual({ view: 'detail', id: '%zz' });

    expect(statesPath({ view: 'list' })).toBe('/states');
    expect(statesPath({ view: 'detail', id: 'a b' })).toBe('/states/a%20b');
    expect(statesPath({ view: 'cascade', id: BUDGET_ID, cascadeId: '9f0a' })).toBe(`/states/${BUDGET_ID}/cascades/9f0a`);
  });
});

describe('<States>', () => {
  it('a lista abre o estado, e "Voltar para estados" volta para a lista', async () => {
    const { user } = renderScreen(<Routed initial={{ view: 'list' }} />);

    await user.click(await screen.findByRole('button', { name: 'Orçamento da campanha' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar para estados' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Estados' })).toBeInTheDocument();
  });

  it('a simulação de cascata abre na sua rota, e "Voltar para o estado" volta para a tela do estado', async () => {
    api.respond(`GET /v1/cascade-simulations/${SECOND_SIMULATION_ID}`, json(secondSimulation()));
    const { user } = renderScreen(<Routed initial={{ view: 'cascade', id: BUDGET_ID, cascadeId: SECOND_SIMULATION_ID }} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Voltar para estados' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar para o estado' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' })).toBeInTheDocument();
  });

  it('Simular cascata dispara a simulação e abre a rota dela', async () => {
    api.respond(`GET /v1/states/${BUDGET_ID}/applications`, page(budgetApplications()));
    api.respond(`POST /v1/states/${BUDGET_ID}/cascade-simulations`, json(pendingSimulation(), 202));
    api.respond(`GET /v1/cascade-simulations/${SECOND_SIMULATION_ID}`, json(pendingSimulation()));
    const { user } = renderScreen(<Routed initial={{ view: 'detail', id: BUDGET_ID }} />);

    await user.click(await screen.findByRole('button', { name: 'Simular cascata' }));
    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' });
    await user.click(await within(dialog).findByRole('combobox', { name: 'Execução de partida' }));
    await user.click((await screen.findAllByRole('option'))[0]!);
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('2.500,00');
    await user.click(within(dialog).getByRole('button', { name: 'Simular cascata' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' })).toBeInTheDocument();
    expect(await screen.findByText('Na fila')).toBeInTheDocument();
  });
});
