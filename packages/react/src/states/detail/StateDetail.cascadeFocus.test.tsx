import { screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUDGET_ID, budget, firstExecutionStatement, json, page, renderScreen, simulateApi } from '../api/states.test-support';
import { SECOND_SIMULATION_ID, secondSimulation } from '../cascade/cascade.test-support';
import { StateDetail } from '.';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The host keeps the simulation in its route: a button of its own (not of the screen) takes it out. */
function Host() {
  const [cascadeId, setCascadeId] = useState<string | undefined>(SECOND_SIMULATION_ID);
  return (
    <>
      <button type="button" onClick={() => setCascadeId(undefined)}>
        Sair pela rota
      </button>
      <StateDetail stateId={BUDGET_ID} cascadeId={cascadeId} onOpenCascade={setCascadeId} onCloseCascade={() => setCascadeId(undefined)} />
    </>
  );
}

describe('foco ao sair da simulação de cascata', () => {
  it('quando a rota sai da simulação (e não o botão da tela), o foco vai para o título do estado', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/states/${BUDGET_ID}`, json(budget()));
    api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
    api.respond(`GET /v1/cascade-simulations/${SECOND_SIMULATION_ID}`, json(secondSimulation()));
    const { user } = renderScreen(<Host />);

    await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 });
    await user.click(screen.getByRole('button', { name: 'Sair pela rota' }));

    const title = await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, { timeout: 4000 });
    expect(title).toHaveFocus();
  });
});
