import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VersionScreen } from './VersionScreen';
import {
  APPROVER,
  NOW,
  V2_IN_REVIEW,
  WORKFLOW_ID,
  WORKFLOW_V2_OPEN,
  json,
  renderScreen,
  respondVersion,
  simulateApi,
} from './versions.test-support';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The screen of v2 with `simulations.run` (the Approver), the way to the executions and **Calcular**. */
function setup(kind: 'batch' | 'function') {
  const api = simulateApi(APPROVER);
  respondVersion(api, V2_IN_REVIEW, { ...WORKFLOW_V2_OPEN, kind });
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/reference-files`, json({ items: [] }));
  renderScreen(
    <VersionScreen
      workflowId={WORKFLOW_ID}
      number={2}
      onBack={vi.fn()}
      onOpenExecution={vi.fn()}
      renderUnitRun={() => <p>Painel do Calcular</p>}
    />,
  );
}

describe('Versão: tipo do workflow', () => {
  it('numa função, não mostra Simular, mas mantém a decisão da versão e o Calcular', async () => {
    setup('function');
    await screen.findByText('Enviada por');

    // The permissions arrive with the session: once the decision shows, Simular would have shown too.
    expect(await screen.findByRole('button', { name: 'Aprovar' })).toBeInTheDocument();
    expect(await screen.findByText('Painel do Calcular')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeInTheDocument();
    expect(screen.queryByText(/Agendamentos/)).not.toBeInTheDocument();
  });

  it('num workflow de lote, mostra Simular', async () => {
    setup('batch');
    await screen.findByText('Enviada por');

    expect(await screen.findByRole('button', { name: 'Simular' })).toBeInTheDocument();
  });
});
