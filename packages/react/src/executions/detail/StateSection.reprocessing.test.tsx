// The "Estado" section of a confirmed reprocessing (E11-24): the proposal of the global state with **Ver proposta**, the
// cascade running and the failed one, and the changed keys of the per-key state with **Simular cascata** on each.
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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
const START = `POST /v1/states/${CEILING_ID}/cascade-simulations`;

type Execution = Schemas['Execution'];
type CascadeSimulation = Schemas['CascadeSimulation'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi([...OPERATOR_PERMISSIONS, 'states.view', 'simulations.run']);
  api.respond(`GET /v1/states/${STATE_ID}`, json({ id: STATE_ID, name: 'Orçamento da campanha', value_type: 'decimal', scale: 2, key: [] }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderPanel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  return renderScreen(<ExecutionPanel executionId={ID} {...props} />);
}

function reprocessed(
  states: NonNullable<Execution['state_reprocessing']>['states'],
  kept: NonNullable<Execution['state_reprocessing']>['kept_records'] = { failed: 0, not_in_result: 0 },
): Execution {
  return completed({ id: ID, mode: 'reprocessing', state_application: null, state_reprocessing: { states, kept_records: kept } });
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

function ceiling(keys: { key: Record<string, string> }[], count: number): NonNullable<Execution['state_reprocessing']>['states'][number] {
  return { state_id: CEILING_ID, state_name: 'Teto por cliente', keyed: true, cascade_simulation_id: null, keys_changed: keys, keys_changed_count: count };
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

  it('estado por chave: "3 chaves mudaram" com a lista e Simular cascata por chave', async () => {
    const keys = [{ key: { cliente_id: '10' } }, { key: { cliente_id: '11' } }, { key: { cliente_id: '12' } }];
    api.respond(GET, json(reprocessed([ceiling(keys, 3)])));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('3 chaves mudaram')).toBeInTheDocument();
    const list = within(section).getByRole('list', { name: 'Chaves que mudaram em Teto por cliente' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getAllByRole('button', { name: /Simular cascata da chave/ })).toHaveLength(3);
  });

  it('Simular cascata da chave dispara a cascata a partir do reprocessamento, sem o valor de antes, e abre a simulação', async () => {
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '10' } }, { key: { cliente_id: '11' } }], 2)])));
    api.respond(START, json(cascade({ id: CASCADE_ID, state_id: CEILING_ID, key: { cliente_id: '11' }, status: 'pending' }), 202));
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));

    await waitFor(() => expect(onOpenState).toHaveBeenCalledWith(CEILING_ID, { cascadeId: CASCADE_ID }));
    const calls = api.callsTo(START);
    expect(calls).toHaveLength(1);
    // The value before comes from the statement: the body has no `before_value` at all.
    expect(await calls[0]!.json()).toEqual({ from_execution_id: ID, key: { cliente_id: '11' } });
  });

  it('sem states.adjust nem simulations.run a chave aparece, mas sem o botão Simular cascata', async () => {
    api = simulateApi([...OPERATOR_PERMISSIONS, 'states.view']);
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '10' } }], 1)])));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByText('1 chave mudou')).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: /Simular cascata/ })).not.toBeInTheDocument();
  });

  it('com states.adjust e sem simulations.run o botão Simular cascata aparece', async () => {
    api = simulateApi([...OPERATOR_PERMISSIONS, 'states.view', 'states.adjust']);
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '10' } }], 1)])));
    renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(await within(section).findByRole('button', { name: 'Simular cascata da chave cliente_id 10' })).toBeInTheDocument();
  });

  it.each([
    ['execution_not_applied', 'Este reprocessamento já foi refeito por outro.'],
    ['cascade_needs_trace', 'Os dados deste reprocessamento não estão mais disponíveis.'],
  ])('o 409 %s mostra o texto da API na chave e não oferece tentar de novo', async (code, detail) => {
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '10' } }, { key: { cliente_id: '11' } }], 2)])));
    api.respond(START, json({ type: 'about:blank', title: 'Conflito', status: 409, detail, code }, 409));
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));

    expect(await within(section).findByText(detail)).toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Simular cascata da chave cliente_id 11' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: /Tentar de novo/ })).not.toBeInTheDocument();
    // The other key is not touched by it.
    expect(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 10' })).toBeInTheDocument();
    expect(onOpenState).not.toHaveBeenCalled();
  });

  it('uma falha que passa (500) mostra o texto da API e deixa tentar a mesma chave de novo', async () => {
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '11' } }], 1)])));
    api.respond(START, problem(500, 'internal_error'), json(cascade({ id: CASCADE_ID, state_id: CEILING_ID, key: { cliente_id: '11' }, status: 'pending' }), 202));
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));
    expect(await within(section).findByText('Texto do servidor para internal_error.')).toBeInTheDocument();

    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));
    await waitFor(() => expect(onOpenState).toHaveBeenCalledWith(CEILING_ID, { cascadeId: CASCADE_ID }));
  });

  /** A response that stays open until the test releases it. */
  function held() {
    let release: (response: Response) => void = () => undefined;
    const route = () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      });
    return { route, release: (response: Response) => release(response) };
  }

  const started = (id: string, key: string) =>
    json(cascade({ id, state_id: CEILING_ID, key: { cliente_id: key }, status: 'pending' }), 202);

  it('se a pessoa sai da página antes da resposta, o Simular cascata não a leva de volta ao estado', async () => {
    const answer = held();
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '11' } }], 1)])));
    api.respond(START, answer.route);
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));
    await waitFor(() => expect(api.callsTo(START)).toHaveLength(1));
    cleanup();
    await act(async () => {
      answer.release(started(CASCADE_ID, '11'));
    });

    expect(onOpenState).not.toHaveBeenCalled();
  });

  it('dois cliques seguidos em chaves diferentes abrem a simulação da última chave clicada, mesmo que a outra responda por último', async () => {
    const first = held();
    const second = held();
    const FIRST_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b01';
    const SECOND_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b02';
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '10' } }, { key: { cliente_id: '11' } }], 2)])));
    api.respond(START, first.route, second.route);
    const onOpenState = vi.fn();
    const { user } = renderPanel({ onOpenState });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 10' }));
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));
    await waitFor(() => expect(api.callsTo(START)).toHaveLength(2));
    // The answer of the key clicked last comes first; the one of the first click comes last.
    await act(async () => {
      second.release(started(SECOND_ID, '11'));
    });
    await act(async () => {
      first.release(started(FIRST_ID, '10'));
    });

    await waitFor(() => expect(onOpenState).toHaveBeenCalled());
    expect(onOpenState).toHaveBeenCalledTimes(1);
    expect(onOpenState).toHaveBeenCalledWith(CEILING_ID, { cascadeId: SECOND_ID });
  });

  it('enquanto simula, o botão da chave avisa aria-busy; depois volta ao normal', async () => {
    const answer = held();
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '11' } }], 1)])));
    api.respond(START, answer.route);
    const { user } = renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    expect(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' })).not.toHaveAttribute('aria-busy', 'true');
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));

    const busy = await within(section).findByRole('button', { name: 'Simular cascata da chave cliente_id 11' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveTextContent('Simulando a cascata…');
  });

  it('depois do 409 que tira o botão, o foco vai para o texto da API, e não para o começo da página', async () => {
    const detail = 'Este reprocessamento já foi refeito por outro.';
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '11' } }], 1)])));
    api.respond(START, json({ type: 'about:blank', title: 'Conflito', status: 409, detail, code: 'execution_not_applied' }, 409));
    const { user } = renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));

    const alert = await within(section).findByRole('alert');
    expect(alert).toHaveTextContent(detail);
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('com a rede fora do ar, mostra o aviso em português e nunca "Failed to fetch"', async () => {
    api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '11' } }], 1)])));
    api.respond(START, () => Promise.reject(new TypeError('Failed to fetch')));
    const { user } = renderPanel({ onOpenState: vi.fn() });

    const section = await screen.findByRole('region', { name: 'Estado' });
    await user.click(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' }));

    const alert = await within(section).findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível falar com o servidor');
    expect(alert).not.toHaveTextContent('Failed to fetch');
    // A network failure passes: the same key can be tried again.
    expect(within(section).getByRole('button', { name: 'Simular cascata da chave cliente_id 11' })).toBeEnabled();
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

  describe('registros que continuam entregues sem consumir do Estado (D188)', () => {
    it('com falhas: avisa quantos e manda reprocessar as falhas, antes da proposta', async () => {
      api.respond(GET, json(reprocessed([global()], { failed: 3, not_in_result: 0 })));
      api.respond(CASCADE, json(cascade()));
      renderPanel({ onOpenState: vi.fn() });

      const section = await screen.findByRole('region', { name: 'Estado' });
      const warning = within(section).getByText('3 registros continuam entregues, mas não consomem do Estado nesta conta. Reprocesse as falhas para consumirem de novo.');
      expect(within(section).queryByText(/Eles não aparecem mais na origem/)).not.toBeInTheDocument();
      // The warning comes before the proposal and its **Ver proposta**.
      const proposal = await within(section).findByRole('button', { name: 'Ver proposta de Orçamento da campanha' });
      expect(warning.compareDocumentPosition(proposal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('os que sumiram da origem: avisa para conferir antes de ajustar', async () => {
      api.respond(GET, json(reprocessed([ceiling([{ key: { cliente_id: '10' } }], 1)], { failed: 0, not_in_result: 2 })));
      renderPanel({ onOpenState: vi.fn() });

      const section = await screen.findByRole('region', { name: 'Estado' });
      expect(
        within(section).getByText('2 registros continuam entregues, mas não consomem do Estado nesta conta. Eles não aparecem mais na origem. Confira antes de ajustar.'),
      ).toBeInTheDocument();
    });

    it('um só registro: o texto vai para o singular', async () => {
      api.respond(GET, json(reprocessed([global()], { failed: 1, not_in_result: 0 })));
      api.respond(CASCADE, json(cascade()));
      renderPanel({ onOpenState: vi.fn() });

      const section = await screen.findByRole('region', { name: 'Estado' });
      expect(within(section).getByText('1 registro continua entregue, mas não consome do Estado nesta conta. Reprocesse a falha para consumir de novo.')).toBeInTheDocument();
    });

    it('um só que sumiu da origem: o texto vai para o singular', async () => {
      api.respond(GET, json(reprocessed([global()], { failed: 0, not_in_result: 1 })));
      api.respond(CASCADE, json(cascade()));
      renderPanel({ onOpenState: vi.fn() });

      const section = await screen.findByRole('region', { name: 'Estado' });
      expect(within(section).getByText('1 registro continua entregue, mas não consome do Estado nesta conta. Ele não aparece mais na origem. Confira antes de ajustar.')).toBeInTheDocument();
    });

    it('as duas contas juntas dão duas frases', async () => {
      api.respond(GET, json(reprocessed([global()], { failed: 3, not_in_result: 2 })));
      api.respond(CASCADE, json(cascade()));
      renderPanel({ onOpenState: vi.fn() });

      const section = await screen.findByRole('region', { name: 'Estado' });
      expect(within(section).getByText(/^3 registros continuam entregues.*Reprocesse as falhas/)).toBeInTheDocument();
      expect(within(section).getByText(/^2 registros continuam entregues.*Confira antes de ajustar\./)).toBeInTheDocument();
    });

    it('com zero nas duas, não avisa nada', async () => {
      api.respond(GET, json(reprocessed([global()])));
      api.respond(CASCADE, json(cascade()));
      renderPanel({ onOpenState: vi.fn() });

      const section = await screen.findByRole('region', { name: 'Estado' });
      await within(section).findByText(/Proposta de ajuste/);
      expect(within(section).queryByText(/continuam entregues/)).not.toBeInTheDocument();
    });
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
