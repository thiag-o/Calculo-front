import { screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUDGET_ID, budget, cap, firstExecutionStatement, json, page, renderScreen, simulateApi, type SimulatedApi } from './api/states.test-support';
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

  it('a simulação de cascata abre, por ora, na tela do seu estado', async () => {
    renderScreen(<Routed initial={{ view: 'cascade', id: BUDGET_ID, cascadeId: '9f0a' }} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' })).toBeInTheDocument();
  });
});
