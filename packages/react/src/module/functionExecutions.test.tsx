import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// D233: a workflow função opened by the address of the executions of a workflow (`/workflows/:id/executions`) does not show
// the Execuções and Agendamentos tabs: it says it does not run alone and links to the Visão geral.

const SLOW = { timeout: 4000 };
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };
const WORKFLOW_ID = '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f';

function workflow(kind: Schemas['WorkflowKind']): Schemas['Workflow'] {
  return {
    id: WORKFLOW_ID,
    name: kind === 'function' ? 'Pontuação da campanha' : 'Pontuação de exemplo',
    objective: null,
    kind,
    updated_at: '2026-11-18T14:05:00Z',
    updated_by: BRUNO,
    draft: { revision: 3, updated_at: '2026-11-18T14:05:00Z', updated_by: BRUNO, node_count: 3, problem_count: 0 },
    created_at: '2026-11-18T13:40:00Z',
    created_by: BRUNO,
    published_version: { number: 1, message: 'Primeira versão', published_at: '2026-11-18T15:00:00Z', published_by: BRUNO },
    open_version: null,
    test_case_count: 0,
  };
}

beforeEach(() => {
  simulateWidth(1440);
  window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/executions`);
});

afterEach(() => {
  cleanup();
});

function open(kind: Schemas['WorkflowKind']) {
  simulateApi({
    'GET /v1/session': json(sessionWith(['workflows.view', 'executions.view', 'executions.trigger', 'executions.schedule'])),
    [`GET /v1/workflows/${WORKFLOW_ID}`]: json(workflow(kind)),
    'GET /v1/workflows': json({ items: [workflow(kind)], next_cursor: null }),
    'GET /v1/executions': json({ items: [], next_cursor: null }),
    [`GET /v1/workflows/${WORKFLOW_ID}/schedules`]: json({ items: [], next_cursor: null }),
  });
  const user = userEvent.setup({ delay: null });
  render(<FluxoCalculo apiUrl={API} navigation="url" />);
  return { user };
}

describe('A rota de execuções de um workflow função', () => {
  it('pela URL direta não mostra as abas Execuções e Agendamentos: diz que roda como componente e leva à Visão geral', async () => {
    const { user } = open('function');

    expect(await screen.findByText('Um workflow função não roda sozinho; ele roda como componente.', {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Abas de Execuções do workflow' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Agendamentos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();

    const page = screen.getByText('Um workflow função não roda sozinho; ele roda como componente.').closest<HTMLElement>('.fc-module-page')!;
    await user.click(within(page).getByRole('link', { name: 'Visão geral' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Pontuação da campanha' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}`);
  });

  it('num workflow de lote a rota continua com as abas Execuções e Agendamentos', async () => {
    open('batch');

    const tabs = await screen.findByRole('tablist', { name: 'Abas de Execuções do workflow' }, SLOW);
    expect(within(tabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Execuções', 'Agendamentos']);
    expect(screen.queryByText('Um workflow função não roda sozinho; ele roda como componente.')).not.toBeInTheDocument();
  });
});
