import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo, States } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// The epic 9 inside <FluxoCalculo> and on its own (F165): the item Estados in the sidebar and in the tabs, with `states.view`; the
// routes `/states` and `/states/:id`; the screen of a state for reading (the Auditor) and for adjusting (the Operador); the "Abrir
// estado" of the execution panel; and the standalone `<States>`. The screens themselves have their own tests in `states/`; the
// editor ones in `editor/states/`; the whole flow on the simulated API is `e2e/support/states-module.spec.ts`.

// The editor has its own tests; here it is only the screen of the `/workflows/:id/editor` route, which also receives the way to
// open the screen of a state ("Abrir estado" of the properties of an Estado block, only with `states.view`).
vi.mock('../editor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../editor')>()),
  Editor: ({ workflowId, onOpenState }: { workflowId: string; onOpenState?: (id: string) => void }) => (
    <section aria-label="Editor de teste">
      <p>Editando {workflowId}</p>
      {onOpenState ? (
        <button type="button" onClick={() => onOpenState('8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01')}>
          Abrir estado pelo editor
        </button>
      ) : null}
    </section>
  ),
}));

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const STATE_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01';
const WORKFLOW_ID = '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f81';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';
const CASCADE_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b01';

/** The simulation of the contract example `CascadeSimulationSecond`: completed, with a proposed adjustment (+585,60). */
const CASCADE: Schemas['CascadeSimulation'] = {
  id: CASCADE_ID,
  state_id: STATE_ID,
  state_name: 'Orçamento da campanha',
  key: null,
  from_execution: { id: EXECUTION_ID, created_at: '2026-11-27T15:00:00Z' },
  before_value: '2500.00',
  status: 'completed',
  progress: { steps_done: 1, steps_total: 1 },
  created_by: { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' },
  created_at: '2026-11-27T16:00:00Z',
  finished_at: '2026-11-27T16:00:09Z',
  base: { value: '0.00', version: 98 },
  steps: [
    {
      index: 1,
      kind: 'execution',
      execution: { id: EXECUTION_ID, workflow_name: 'Campanha de referência — orçamento', created_at: '2026-11-27T15:00:00Z', parameters: {} },
      adjustment: null,
      original: { before: '500.00', after: '0.00' },
      simulated: { before: '2500.00', after: '585.60' },
      records: { applied: 48, changed: 48, equal: 0, failed: 0 },
    },
  ],
  simulated_final: '585.60',
  proposed_adjustment: { value: '585.60', delta: '585.60' },
  stale: false,
  failure: null,
  origin: { kind: 'manual', execution_id: null },
};

const VIEWER = ['workflows.view', 'executions.view', 'states.view', 'traces.view'];
const OPERATOR = ['workflows.view', 'executions.view', 'states.view', 'states.adjust'];
const CONFIGURATOR = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view'];

const STATE: Schemas['State'] = {
  id: STATE_ID,
  name: 'Orçamento da campanha',
  description: 'Pontos que a campanha ainda pode conceder.',
  value_type: 'decimal',
  scale: 2,
  key: [],
  initial_value: { kind: 'fixed', value: '1000.00' },
  workflow: { id: WORKFLOW_ID, name: 'Campanha de referência — orçamento' },
  created_by: ANA,
  created_at: '2026-11-27T13:00:00Z',
  updated_at: '2026-11-27T13:00:00Z',
  current: { value: '0.00', version: 49, updated_at: '2026-11-27T14:05:12Z' },
  keys_count: null,
  lock: null,
};

const LINE: Schemas['StatementLine'] = {
  id: '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d27',
  state_id: STATE_ID,
  key: null,
  version: 27,
  origin: { kind: 'record', execution_id: EXECUTION_ID, result_key: 'a'.repeat(64), record_key: { nota_id: '10', item_seq: '2' }, cascade_simulation_id: null },
  before: '29.95',
  after: '0.00',
  at: '2026-11-27T14:05:12Z',
  by: ANA,
  reason: null,
};

const EXECUTION: Schemas['Execution'] = {
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
  id: EXECUTION_ID,
  workflow_id: WORKFLOW_ID,
  workflow_name: 'Campanha de referência — orçamento',
  draft_revision: 3,
  workflow_version: null,
  component_overrides: null,
  mode: 'batch',
  status: 'completed',
  abort_reason: null,
  cancel_requested_at: null,
  next_retry_at: null,
  parameters: {},
  now: '2026-11-27T14:05:00Z',
  trace_level: 'standard',
  error_limit_percent: '5',
  triggered_by: ANA,
  schedule: null,
  created_at: '2026-11-27T14:05:00Z',
  started_at: '2026-11-27T14:05:01Z',
  data_read_at: '2026-11-27T14:05:02Z',
  finished_at: '2026-11-27T14:05:12Z',
  total_records: 48,
  progress: { chunks_done: 1, records_done: 48 },
  totals: { read: 48, ok: 48, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [],
  output: { available: true, expires_at: '2026-12-04T14:05:12Z', rows: 48 },
  pre_validation: null,
  source_counts: [],
  overlap_of: null,
  reference_file: null,
  comparison: null,
  state_application: {
    applied: true,
    lock: { status: 'released', waiting_since: null, acquired_at: '2026-11-27T14:05:03Z', released_at: '2026-11-27T14:05:12Z', waiting_for: null },
    progress: { chunks_done: 1, records_done: 48 },
    states: [
      {
        state_id: STATE_ID,
        state_name: 'Orçamento da campanha',
        node_id: 'orcamento',
        keyed: false,
        before: '1000.00',
        after: '0.00',
        initial: true,
        version_before: null,
        version_after: 49,
        keys_touched: null,
        records_applied: 48,
      },
    ],
  },
  origin_execution: null,
  confirmation: null,
  diff_summary: null,
  files_read: [],
  cancellation_reason: null,
  state_reprocessing: null,
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The API with the given session and the state of the budget (the epic 9 answers a person with `states.view` reads). */
function simulateStates(permissions: string[]) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    'GET /v1/workflows': json({ items: [], next_cursor: null }),
    'GET /v1/executions': json({ items: [], next_cursor: null }),
    'GET /v1/schedules': json({ items: [], next_cursor: null }),
    'GET /v1/notifications': json({ items: [], next_cursor: null, unread_count: 0 }),
    'GET /v1/states': json({ items: [STATE], next_cursor: null } satisfies Schemas['StateList']),
    [`GET /v1/states/${STATE_ID}`]: json(STATE),
    [`GET /v1/states/${STATE_ID}/statement`]: json({ items: [LINE], next_cursor: null } satisfies Schemas['StatementLineList']),
    [`GET /v1/cascade-simulations/${CASCADE_ID}`]: json(CASCADE),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(EXECUTION),
    [`GET /v1/executions/${EXECUTION_ID}/records`]: json({ items: [], next_cursor: null }),
  });
}

const mainNavigation = () => screen.getByRole('navigation', { name: 'Navegação principal' });
const tabs = () => screen.getByRole('tablist', { name: 'Telas do Fluxo de Cálculo' });
const names = (elements: HTMLElement[]) => elements.map((element) => element.textContent);
const initiallyOpen = () => screen.findByRole('heading', { level: 1, name: 'Início' });
const SLOW = { timeout: 4000 };

describe('o item Estados', () => {
  it('no casca, vem depois de Execuções com states.view; sem ela, some', async () => {
    simulateStates(OPERATOR);
    render(<FluxoCalculo apiUrl={API} navigation="memory" />);

    await initiallyOpen();
    expect(names(within(mainNavigation()).getAllByRole('link'))).toEqual(['Início', 'Workflows', 'Execuções', 'Estados', 'Revisões']);
  });

  it('sem states.view, o item não aparece, e a rota /states volta para a primeira tela', async () => {
    window.history.replaceState(null, '', '/states');
    const api = simulateStates(CONFIGURATOR);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await initiallyOpen();
    expect(within(mainNavigation()).queryByRole('link', { name: 'Estados' })).not.toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe('/home'));
    expect(api.calls()).not.toContain('GET /v1/states');
  });

  it('incorporado, é uma aba depois de Execuções, só com states.view', async () => {
    simulateStates(VIEWER);
    render(<FluxoCalculo apiUrl={API} token="token-do-hospedeiro" />);

    await initiallyOpen();
    expect(names(within(tabs()).getAllByRole('tab'))).toEqual(['Início', 'Workflows', 'Execuções', 'Estados', 'Revisões']);
  });

  it('screen="states" abre a lista dos estados', async () => {
    simulateStates(VIEWER);
    render(<FluxoCalculo apiUrl={API} token="token-do-hospedeiro" screen="states" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Estados' }, SLOW)).toBeInTheDocument();
    expect(await screen.findByText('Orçamento da campanha', undefined, SLOW)).toBeInTheDocument();
  });
});

describe('Estados no casca, por papel', () => {
  it('o Auditor abre o estado pela lista e vê o valor e o extrato, sem Ajustar valor nem Simular cascata', async () => {
    const api = simulateStates(VIEWER);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);
    await initiallyOpen();

    await user.click(within(mainNavigation()).getByRole('link', { name: 'Estados' }));
    await waitFor(() => expect(window.location.pathname).toBe('/states'));
    await user.click(await screen.findByText('Orçamento da campanha', undefined, SLOW));

    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe(`/states/${STATE_ID}`));
    const current = await screen.findByRole('region', { name: 'Valor atual' }, SLOW);
    expect(current).toHaveTextContent('0,00');
    expect(current).toHaveTextContent('versão 49');
    expect(await screen.findByRole('table', { name: 'Extrato' }, SLOW)).toHaveTextContent('29,95');
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular cascata' })).not.toBeInTheDocument();
    // D56: no button of the screen is left with the provisional reason.
    expect(screen.queryByText('Ainda não disponível.')).not.toBeInTheDocument();
    expect(api.calls().filter((call) => !call.startsWith('GET '))).toEqual([]);
  });

  it('o Operador vê Ajustar valor e Simular cascata, ligados, e abre o modal', async () => {
    window.history.replaceState(null, '', `/states/${STATE_ID}`);
    simulateStates(OPERATOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const current = await screen.findByRole('region', { name: 'Valor atual' }, SLOW);
    const adjust = within(current).getByRole('button', { name: 'Ajustar valor' });
    expect(adjust).toBeEnabled();
    expect(within(current).getByRole('button', { name: 'Simular cascata' })).toBeEnabled();
    expect(screen.queryByText('Ainda não disponível.')).not.toBeInTheDocument();

    await user.click(adjust);
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    expect(dialog).toHaveTextContent('Valor atual 0,00 · versão 49');
  });
});

describe('o painel da execução e o estado', () => {
  it('Abrir estado leva à tela do estado, com states.view', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
    simulateStates(VIEWER);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const section = await screen.findByRole('region', { name: 'Estado' }, SLOW);
    expect(section).toHaveTextContent('Orçamento da campanha · 1.000,00 → 0,00 · 48 registros · versão 49');
    await user.click(within(section).getByRole('button', { name: 'Abrir estado' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(window.location.pathname).toBe(`/states/${STATE_ID}`));
    // Opened from the execution, the state screen goes back to it, not to the list of states.
    expect(screen.queryByRole('button', { name: 'Voltar para estados' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar para a execução' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}`));
    expect(await screen.findByRole('region', { name: 'Estado' }, SLOW)).toBeInTheDocument();
  });

  it('sem states.view, a seção Estado não tem Abrir estado', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
    simulateStates(CONFIGURATOR);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const section = await screen.findByRole('region', { name: 'Estado' }, SLOW);
    expect(within(section).queryByRole('button', { name: 'Abrir estado' })).not.toBeInTheDocument();
  });
});

describe('o editor e o estado', () => {
  const EDITOR = ['workflows.view', 'workflows.edit', 'states.view'];

  it('Abrir estado do editor leva a /states/:id, e o Voltar volta ao editor', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/editor`);
    simulateStates(EDITOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: 'Abrir estado pelo editor' }, SLOW));
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/states/${STATE_ID}`);
    expect(screen.queryByRole('button', { name: 'Voltar para estados' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Voltar para o editor' }));
    await waitFor(() => expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/editor`));
    expect(await screen.findByRole('region', { name: 'Editor de teste' }, SLOW)).toBeInTheDocument();
  });

  it('sem states.view, o editor não recebe o caminho do estado', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/editor`);
    simulateStates(CONFIGURATOR);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('region', { name: 'Editor de teste' }, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir estado pelo editor' })).not.toBeInTheDocument();
  });

  it('vinda da lista de estados (sem origem), o Voltar leva à lista', async () => {
    simulateStates(VIEWER);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);
    await initiallyOpen();

    await user.click(within(mainNavigation()).getByRole('link', { name: 'Estados' }));
    await user.click(await screen.findByText('Orçamento da campanha', undefined, SLOW));
    await user.click(await screen.findByRole('button', { name: 'Voltar para estados' }, SLOW));
    await waitFor(() => expect(window.location.pathname).toBe('/states'));
  });
});

describe('a simulação de cascata na rota, por papel', () => {
  it('o Auditor abre /states/:id/cascades/:cascadeId para ler, sem Ajustar valor nem Simular de novo', async () => {
    window.history.replaceState(null, '', `/states/${STATE_ID}/cascades/${CASCADE_ID}`);
    const api = simulateStates(VIEWER);
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, SLOW)).toBeInTheDocument();
    const result = await screen.findByRole('region', { name: 'Resultado' }, SLOW);
    expect(result).toHaveTextContent('Valor atual 0,00 · pela simulação 585,60 · diferença +585,60');
    expect(within(result).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular de novo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular cascata' })).not.toBeInTheDocument();
    expect(api.calls().filter((call) => !call.startsWith('GET '))).toEqual([]);
  });
});

describe('<States> avulso', () => {
  it('abre a lista dos estados, sem menu nem abas do módulo, e o estado pela lista', async () => {
    const api = simulateStates(OPERATOR);
    const user = userEvent.setup({ delay: null });
    const before = window.location.pathname;
    render(<States apiUrl={API} />);

    const title = await screen.findByRole('heading', { level: 1, name: 'Estados' }, SLOW);
    expect(title.closest('.fc-module-content')).toHaveAttribute('aria-label', 'Estados');
    expect(screen.queryByRole('navigation', { name: 'Navegação principal' })).not.toBeInTheDocument();

    await user.click(await screen.findByText('Orçamento da campanha', undefined, SLOW));
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, SLOW)).toBeInTheDocument();
    // The workflow of the state is plain text here: the standalone screen has no workflow route.
    expect(screen.queryByRole('button', { name: 'Campanha de referência — orçamento' })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe(before);
    expect(api.calls()).toContain(`GET /v1/states/${STATE_ID}`);
  });

  it('sem states.view, mostra o estado sem acesso e não busca os estados', async () => {
    const api = simulateStates(CONFIGURATOR);
    render(<States apiUrl={API} />);

    expect(await screen.findByText('Você não tem acesso aos Estados', undefined, SLOW)).toBeInTheDocument();
    expect(api.calls()).not.toContain('GET /v1/states');
  });
});
