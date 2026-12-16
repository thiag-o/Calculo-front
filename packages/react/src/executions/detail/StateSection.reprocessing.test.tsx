// The "Estado" section of a confirmed reprocessing (E11-24): the proposal of the global state with **Ver proposta**, the
// cascade running and the failed one, and the changed keys of the per-key state with **Simular cascata** on each.
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../api/executions.test-support';
import { ExecutionPanel } from '.';
import { CASCADE_REFRESH_MS } from './StateSection';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const STATE_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a04';
const CEILING_ID = '9f0a1b2c-3d4e-4f5a-8b6c-7d8e9f0a1b05';
const CASCADE_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b77';
const GET = `GET /v1/executions/${ID}`;
const CASCADE = `GET /v1/cascade-simulations/${CASCADE_ID}`;

type Execution = Schemas['Execution'];
type CascadeSimulation = Schemas['CascadeSimulation'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi([...OPERATOR_PERMISSIONS, 'states.view']);
  api.respond(`GET /v1/states/${STATE_ID}`, json({ id: STATE_ID, name: 'Orçamento da campanha', value_type: 'decimal', scale: 2, key: [] }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderPanel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  return renderScreen(<ExecutionPanel executionId={ID} {...props} />);
}

function reprocessed(states: NonNullable<Execution['state_reprocessing']>['states']): Execution {
  return completed({ id: ID, mode: 'reprocessing', state_application: null, state_reprocessing: { states, kept_records: { failed: 0, not_in_result: 0 } } });
}

function global(partial: Partial<NonNullable<Execution['state_reprocessing']>['states'][number]> = {}) {
  return {
    state_id: STATE_ID,
    state_name: 'Orçamento da campanha',
    keyed: false,
    cascade_simulation_id: CASCADE_ID,
    keys_changed: null,
    keys_changed_count: 0,
    ...partial,
  };
}

function cascade(partial: Partial<CascadeSimulation> = {}): CascadeSimulation {
  return {
    id: CASCADE_ID,
    state_id: STATE_ID,
    state_name: 'Orçamento da campanha',
    key: null,
    from_execution: { id: ID, created_at: '2026-12-11T09:00:00Z' },
    before_value: '500.00',
    status: 'completed',
    progress: { steps_done: 1, steps_total: 1 },
    created_by: { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' },
    created_at: '2026-12-11T10:00:00Z',
    finished_at: '2026-12-11T10:00:09Z',
    base: { value: '0.00', version: 98 },
    steps: [],
    simulated_final: '412.30',
    proposed_adjustment: { value: '412.30', delta: '412.30' },
    stale: false,
    failure: null,
    origin: { kind: 'reprocessing', execution_id: ID },
    ...partial,
  } as CascadeSimulation;
}

describe('Seção Estado depois de um reprocessamento confirmado', () => {
  it('estado global: mostra a proposta de ajuste e Ver proposta abre a tela do estado com o id da cascata', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(cascade()));
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByText('Proposta de ajuste: 412,30 (a cascata a partir deste reprocessamento)')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Ver proposta de Orçamento da campanha' }));
    expect(onOpenState).toHaveBeenCalledWith(STATE_ID, { cascadeId: CASCADE_ID });
  });

  it('sem states.view a proposta aparece, mas sem o botão Ver proposta', async () => {
    api = simulateApi(OPERATOR_PERMISSIONS);
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(cascade()));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByText(/Proposta de ajuste: 412,30/)).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: /Ver proposta/ })).not.toBeInTheDocument();
  });

  it('enquanto a cascata roda mostra "Simulando a cascata…" e, ao terminar, a proposta', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(cascade({ status: 'running', proposed_adjustment: null, simulated_final: null, finished_at: null })));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByRole('status')).toHaveTextContent('Simulando a cascata…');
    expect(within(section).queryByText(/Proposta de ajuste/)).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: /Ver proposta/ })).not.toBeInTheDocument();
  });

  it('cascata failed: mostra a mensagem dela, sem proposta', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(
      CASCADE,
      json(cascade({ status: 'failed', proposed_adjustment: null, simulated_final: null, failure: { code: 'trace_unavailable', message: 'Um arquivo do trace saiu da retenção.' } })),
    );
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByText('Um arquivo do trace saiu da retenção.')).toBeInTheDocument();
    expect(within(section).getByText('A simulação da cascata falhou')).toBeInTheDocument();
    expect(within(section).queryByText(/Proposta de ajuste/)).not.toBeInTheDocument();
  });

  it('falha ao ler a cascata: avisa e Tentar de novo lê outra vez e mostra a proposta', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json({ code: 'internal_error', title: 'x', status: 500 }, 500), json(cascade()));
    const { user } = renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByText('Não foi possível ler a proposta de ajuste.')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(section).findByText(/Proposta de ajuste: 412,30/)).toBeInTheDocument();
  });

  it('cascata sem ajuste proposto: diz que não propõe ajuste', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(cascade({ proposed_adjustment: null })));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(
      await within(section).findByText('O valor do estado já está certo: a cascata a partir deste reprocessamento não propõe ajuste.'),
    ).toBeInTheDocument();
    // Nothing to see in the state screen: no **Ver proposta**, and no proposal.
    expect(within(section).queryByRole('button', { name: /Ver proposta/ })).not.toBeInTheDocument();
    expect(within(section).queryByText(/Proposta de ajuste/)).not.toBeInTheDocument();
  });

  it('estado por chave: "3 chaves mudaram" com a lista e Simular cascata por chave, que abre o estado com a chave', async () => {
    const keys = [{ key: { cliente_id: '10' } }, { key: { cliente_id: '11' } }, { key: { cliente_id: '12' } }];
    api.respond(
      GET,
      json(reprocessed([{ state_id: CEILING_ID, state_name: 'Teto por cliente', keyed: true, cascade_simulation_id: null, keys_changed: keys, keys_changed_count: 3 }])),
    );
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('3 chaves mudaram')).toBeInTheDocument();
    const list = within(section).getByRole('list', { name: 'Chaves que mudaram em Teto por cliente' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    await user.click(within(list).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));
    expect(onOpenState).toHaveBeenCalledWith(CEILING_ID, { key: { cliente_id: '11' } });
  });

  it('mais de 100 chaves: a lista traz as 100 e diz quantas ficaram de fora', async () => {
    const keys = Array.from({ length: 100 }, (_, index) => ({ key: { cliente_id: String(index) } }));
    api.respond(
      GET,
      json(reprocessed([{ state_id: CEILING_ID, state_name: 'Teto por cliente', keyed: true, cascade_simulation_id: null, keys_changed: keys, keys_changed_count: 130 }])),
    );
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('130 chaves mudaram')).toBeInTheDocument();
    expect(within(section).getByText('e mais 30 chaves')).toBeInTheDocument();
  });

  it('execução sem reprocessamento de estado continua como no épico 9 (sem a lista nova)', async () => {
    api.respond(GET, json(completed({ id: ID, state_application: null })));
    renderPanel({ onOpenState: vi.fn() });

    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', { name: 'Estado' })).not.toBeInTheDocument();
  });
});

describe('Seção Estado: a cascata que roda e a leitura que falha', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const running = () => cascade({ status: 'running', proposed_adjustment: null, simulated_final: null, finished_at: null });

  /** Lets the 2 s poll of the cascade go by. */
  async function poll() {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CASCADE_REFRESH_MS);
    });
  }

  it('a cascata que passa de running para completed troca o "Simulando a cascata…" pela proposta', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(running()), json(cascade()));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByRole('status')).toHaveTextContent('Simulando a cascata…');

    await poll();

    expect(await within(section).findByText(/Proposta de ajuste: 412,30/)).toBeInTheDocument();
    expect(within(section).queryByText('Simulando a cascata…')).not.toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Ver proposta de Orçamento da campanha' })).toBeInTheDocument();
  });

  it('com o último dado running e um 403 na releitura, sai do "Simulando…" para um aviso com Tentar de novo', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(running()), problem(403, 'no_permission'), json(cascade()));
    const { user } = renderPanel({ onOpenState: vi.fn() });
    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByRole('status')).toHaveTextContent('Simulando a cascata…');

    await poll();

    expect(await within(section).findByText('Não foi possível acompanhar a simulação da cascata.')).toBeInTheDocument();
    expect(within(section).queryByText('Simulando a cascata…')).not.toBeInTheDocument();
    // A 403 will not pass by itself: the poll stops.
    const reads = api.callsTo(CASCADE).length;
    await poll();
    expect(api.callsTo(CASCADE)).toHaveLength(reads);

    await user.click(within(section).getByRole('button', { name: 'Tentar de novo' }));
    expect(await within(section).findByText(/Proposta de ajuste: 412,30/)).toBeInTheDocument();
  });

  it('com falhas seguidas na releitura (500), o aviso vem na terceira; uma só ainda diz "Simulando"', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(CASCADE, json(running()), problem(500, 'internal_error'), problem(500, 'internal_error'), problem(500, 'internal_error'));
    renderPanel({ onOpenState: vi.fn() });
    const section = await screen.findByRole('region', { name: 'Estado' });
    await within(section).findByText('Simulando a cascata…');

    await poll();
    await waitFor(() => expect(api.callsTo(CASCADE)).toHaveLength(2));
    expect(within(section).getByText('Simulando a cascata…')).toBeInTheDocument();
    await poll();
    await waitFor(() => expect(api.callsTo(CASCADE)).toHaveLength(3));
    expect(within(section).getByText('Simulando a cascata…')).toBeInTheDocument();

    await poll();
    expect(await within(section).findByText('Não foi possível acompanhar a simulação da cascata.')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('com a simulação concluída, uma releitura que falha (403, 404 ou três 500) não troca a proposta pelo aviso', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(
      CASCADE,
      json(cascade()),
      problem(403, 'no_permission'),
      problem(404, 'not_found'),
      problem(500, 'internal_error'),
      problem(500, 'internal_error'),
      problem(500, 'internal_error'),
    );
    const { queryClient } = renderPanel({ onOpenState: vi.fn() });
    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByText(/Proposta de ajuste: 412,30/)).toBeInTheDocument();

    for (let reads = 2; reads <= 6; reads += 1) {
      await act(async () => {
        await queryClient.refetchQueries({ queryKey: ['executions', 'state-cascade', CASCADE_ID] });
      });
      await waitFor(() => expect(api.callsTo(CASCADE)).toHaveLength(reads));
      expect(within(section).getByRole('button', { name: 'Ver proposta de Orçamento da campanha' })).toBeInTheDocument();
      expect(within(section).queryByText('Não foi possível acompanhar a simulação da cascata.')).not.toBeInTheDocument();
    }
    expect(within(section).getByText(/Proposta de ajuste: 412,30/)).toBeInTheDocument();
  });

  it('uma falha no meio e a leitura que volta zeram a conta das falhas seguidas', async () => {
    api.respond(GET, json(reprocessed([global()])));
    api.respond(
      CASCADE,
      json(running()),
      problem(500, 'internal_error'),
      json(running()),
      problem(500, 'internal_error'),
      problem(500, 'internal_error'),
      json(cascade()),
    );
    renderPanel({ onOpenState: vi.fn() });
    const section = await screen.findByRole('region', { name: 'Estado' });
    await within(section).findByText('Simulando a cascata…');

    for (let reads = 2; reads <= 5; reads += 1) {
      await poll();
      await waitFor(() => expect(api.callsTo(CASCADE)).toHaveLength(reads));
    }

    expect(within(section).getByText('Simulando a cascata…')).toBeInTheDocument();
    expect(within(section).queryByText('Não foi possível acompanhar a simulação da cascata.')).not.toBeInTheDocument();
  });
});
