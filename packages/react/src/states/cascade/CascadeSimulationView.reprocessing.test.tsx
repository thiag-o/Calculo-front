// The cascade of a reprocessing (E11-8, D187 and D188 of the backend): **Simular de novo** starts from the reprocessing and never
// sends the value before; a key without a value yet shows the proposal and **Ajustar valor** works with version 0; the kept
// records are warned before the adjustment; and the refusals of an old reprocessing show the text of the API.
import { screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  ADMIN_PERMISSIONS,
  CAP_ID,
  adjustmentLine,
  cap,
  json,
  page,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/states.test-support';
import { StateDetail } from '../detail';
import { SECOND_EXECUTION_ID } from './cascade.test-support';

const CAP_STATE = `GET /v1/states/${CAP_ID}`;
const VALUES = `GET /v1/states/${CAP_ID}/values`;
const STATEMENT = `GET /v1/states/${CAP_ID}/statement`;
const POST_ADJUSTMENT = `POST /v1/states/${CAP_ID}/adjustments`;
const POST_SIMULATION = `POST /v1/states/${CAP_ID}/cascade-simulations`;

const REPROCESSING_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c49';
const ORIGIN_ID = SECOND_EXECUTION_ID;
const SIMULATION_ID = '9f0a1b2c-3d4e-4f5a-9b6c-7d8e9f0a1b88';
const NEW_SIMULATION_ID = 'a0b1c2d3-0000-4000-8000-000000000009';
const SIMULATION = `GET /v1/cascade-simulations/${SIMULATION_ID}`;
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };

let api: SimulatedApi;

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The cascade a reprocessing opened for the key 9 of the cap: no value yet (version 0), the base is the initial value. */
function reprocessingCascade(partial: Partial<Schemas['CascadeSimulation']> = {}): Schemas['CascadeSimulation'] {
  return {
    id: SIMULATION_ID,
    state_id: CAP_ID,
    state_name: 'Teto por cliente',
    key: { cliente_id: '9' },
    from_execution: { id: ORIGIN_ID, created_at: '2026-11-27T15:00:00Z' },
    before_value: '200.00',
    status: 'completed',
    progress: { steps_done: 1, steps_total: 1 },
    created_by: BRUNO,
    created_at: '2026-12-11T14:20:00Z',
    finished_at: '2026-12-11T14:20:12Z',
    base: { value: '200.00', version: 0 },
    steps: [
      {
        index: 1,
        kind: 'execution',
        execution: {
          id: REPROCESSING_ID,
          workflow_name: 'Campanha de referência — teto por cliente',
          created_at: '2026-12-11T14:00:00Z',
          parameters: { periodo: { start: '2026-02-01', end: '2026-02-28' } },
        },
        adjustment: null,
        original: { before: '200.00', after: '200.00' },
        simulated: { before: '200.00', after: '169.26' },
        records: { applied: 3, changed: 3, equal: 0, failed: 0 },
      },
    ],
    simulated_final: '169.26',
    proposed_adjustment: { value: '169.26', delta: '-30.74' },
    stale: false,
    failure: null,
    origin: { kind: 'reprocessing', execution_id: REPROCESSING_ID },
    kept_records: { failed: 0, not_in_result: 0 },
    ...partial,
  } as Schemas['CascadeSimulation'];
}

function prepare(simulation: Schemas['CascadeSimulation'] = reprocessingCascade(), keysCount: number | null = 0) {
  api = simulateApi(ADMIN_PERMISSIONS);
  api.respond(CAP_STATE, json(cap({ keys_count: keysCount })));
  api.respond(VALUES, page([]));
  api.respond(STATEMENT, page([]));
  api.respond(SIMULATION, json(simulation));
}

/** The module's route in miniature: the simulation open by id, and leaving it clears the id. */
function RouteOfSimulation() {
  const [cascadeId, setCascadeId] = useState<string | undefined>(SIMULATION_ID);
  return <StateDetail stateId={CAP_ID} cascadeId={cascadeId} onOpenCascade={setCascadeId} onCloseCascade={() => setCascadeId(undefined)} />;
}

const resultBox = () => screen.getByRole('region', { name: 'Resultado' });

describe('Simular de novo a partir do reprocessamento', () => {
  it('com stale, parte do reprocessamento da origem da cascata, sem o valor de antes, e abre a nova', async () => {
    prepare(reprocessingCascade({ stale: true }));
    api.respond(POST_SIMULATION, json({ ...reprocessingCascade({ status: 'pending' }), id: NEW_SIMULATION_ID }, 202));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} onOpenCascade={onOpenCascade} />);

    const result = await waitFor(() => resultBox());
    await user.click(within(result).getByRole('button', { name: 'Simular de novo' }));

    await waitFor(() => expect(onOpenCascade).toHaveBeenCalledWith(NEW_SIMULATION_ID));
    // The origin execution (the one with the old version) is not the start: the reprocessing is, and the value comes from the statement.
    expect(await api.callsTo(POST_SIMULATION)[0]!.json()).toEqual({ from_execution_id: REPROCESSING_ID, key: { cliente_id: '9' } });
  });

  it('a simulação que falhou também parte do reprocessamento, sem o valor de antes', async () => {
    prepare(reprocessingCascade({ status: 'failed', simulated_final: null, proposed_adjustment: null, failure: { code: 'trace_unavailable', message: 'O trace saiu da retenção.' } }));
    api.respond(POST_SIMULATION, json({ ...reprocessingCascade({ status: 'pending' }), id: NEW_SIMULATION_ID }, 202));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} onOpenCascade={onOpenCascade} />);

    await user.click(await within(await waitFor(() => resultBox())).findByRole('button', { name: 'Simular cascata' }));

    await waitFor(() => expect(onOpenCascade).toHaveBeenCalledWith(NEW_SIMULATION_ID));
    expect(await api.callsTo(POST_SIMULATION)[0]!.json()).toEqual({ from_execution_id: REPROCESSING_ID, key: { cliente_id: '9' } });
  });

  it('um só que sumiu da origem, no singular', async () => {
    prepare(reprocessingCascade({ kept_records: { failed: 0, not_in_result: 1 } }));
    renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} />);

    const result = await waitFor(() => resultBox());
    expect(within(result).getByText('1 registro continua entregue, mas não consome do Estado nesta conta. Ele não aparece mais na origem. Confira antes de ajustar.')).toBeInTheDocument();
  });

  it.each([
    ['execution_not_applied', 'Este reprocessamento já foi refeito por outro. Reprocesse de novo.'],
    ['cascade_needs_trace', 'Os dados deste reprocessamento não estão mais disponíveis. Reprocesse o período de novo.'],
  ])('o 409 %s mostra o texto da API e não oferece tentar de novo', async (code, detail) => {
    prepare(reprocessingCascade({ stale: true }));
    api.respond(POST_SIMULATION, json({ type: 'about:blank', title: 'Conflito', status: 409, detail, code }, 409));
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} onOpenCascade={vi.fn()} />);

    const result = await waitFor(() => resultBox());
    await user.click(within(result).getByRole('button', { name: 'Simular de novo' }));

    expect(await within(result).findByText(detail)).toBeInTheDocument();
    expect(within(result).queryByRole('button', { name: 'Simular de novo' })).not.toBeInTheDocument();
    expect(within(result).queryByRole('button', { name: /Tentar de novo/ })).not.toBeInTheDocument();
  });

  it('uma falha que passa (500) mostra o texto e deixa o Simular de novo', async () => {
    prepare(reprocessingCascade({ stale: true }));
    api.respond(POST_SIMULATION, problem(500, 'internal_error'));
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} onOpenCascade={vi.fn()} />);

    const result = await waitFor(() => resultBox());
    await user.click(within(result).getByRole('button', { name: 'Simular de novo' }));

    expect(await within(result).findByText('Texto do servidor para internal_error.')).toBeInTheDocument();
    expect(within(result).getByRole('button', { name: 'Simular de novo' })).toBeInTheDocument();
  });
});

describe('a chave que ainda não tem valor', () => {
  it('mostra a proposta e o Ajustar valor, que envia expected_version 0 e o cascade_simulation_id, e a chave entra na lista', async () => {
    prepare();
    const line = adjustmentLine({ state_id: CAP_ID, key: { cliente_id: '9' }, version: 2, before: '200.00', after: '169.26' });
    api.respond(POST_ADJUSTMENT, json(line, 201));
    const { user } = renderScreen(<RouteOfSimulation />);

    const result = await waitFor(() => resultBox());
    expect(within(result).getByText('Valor atual 200,00 · pela simulação 169,26 · diferença -30,74')).toBeInTheDocument();
    const adjust = within(result).getByRole('button', { name: 'Ajustar valor' });
    expect(adjust).toBeEnabled();

    // The adjustment makes the key: the state and its values are read again with it.
    api.respond(CAP_STATE, json(cap({ keys_count: 1 })));
    api.respond(VALUES, page([{ key: { cliente_id: '9' }, value: '169.26', version: 2, updated_at: '2026-12-11T14:30:00Z' }]));
    await user.click(adjust);
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    expect(dialog).toHaveTextContent('Chave 9 · Valor atual 200,00 · versão 0');
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));

    await waitFor(() => expect(api.callsTo(POST_ADJUSTMENT)).toHaveLength(1));
    expect(await api.callsTo(POST_ADJUSTMENT)[0]!.json()).toMatchObject({
      key: { cliente_id: '9' },
      expected_version: 0,
      value: '169.26',
      cascade_simulation_id: SIMULATION_ID,
    });
    // Back to the state, with the key in the list of values.
    expect(await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' })).toBeInTheDocument();
    expect(await screen.findByText('169,26')).toBeInTheDocument();
  });

  it('o 409 execution_not_applied do ajuste de um reprocessamento antigo mostra o texto da API', async () => {
    prepare();
    const detail = 'Este reprocessamento já foi refeito por outro. Simule de novo.';
    api.respond(POST_ADJUSTMENT, json({ type: 'about:blank', title: 'Conflito', status: 409, detail, code: 'execution_not_applied' }, 409));
    const { user } = renderScreen(<RouteOfSimulation />);

    await user.click(await within(await waitFor(() => resultBox())).findByRole('button', { name: 'Ajustar valor' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(detail);
  });

  it('depois do 409 execution_not_applied o Ajustar valor do modal fica desabilitado, com o texto da API como motivo, mesmo se algo for digitado', async () => {
    prepare();
    const detail = 'Este reprocessamento já foi refeito por outro. Simule de novo.';
    api.respond(POST_ADJUSTMENT, json({ type: 'about:blank', title: 'Conflito', status: 409, detail, code: 'execution_not_applied' }, 409));
    const { user } = renderScreen(<RouteOfSimulation />);

    await user.click(await within(await waitFor(() => resultBox())).findByRole('button', { name: 'Ajustar valor' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    const submit = () => within(dialog).getByRole('button', { name: 'Ajustar valor' });
    await user.click(submit());
    await within(dialog).findByRole('alert');

    expect(submit()).toHaveAttribute('aria-disabled', 'true');
    expect(submit()).toHaveAccessibleDescription(detail);
    await user.click(submit());
    expect(api.callsTo(POST_ADJUSTMENT)).toHaveLength(1);
    // The refusal does not depend on what is typed: typing the reason again does not bring the button back.
    await user.type(within(dialog).getByLabelText('Motivo'), '!');
    expect(submit()).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(detail);
  });

  it('no estado global sem valor o Ajustar valor continua desabilitado, com o motivo', async () => {
    api = simulateApi(ADMIN_PERMISSIONS);
    api.respond(CAP_STATE, json(cap({ key: [], keys_count: null, current: null })));
    api.respond(VALUES, page([]));
    api.respond(STATEMENT, page([]));
    api.respond(SIMULATION, json(reprocessingCascade({ key: null })));
    renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} />);

    const result = await waitFor(() => resultBox());
    expect(within(result).getByRole('button', { name: 'Ajustar valor' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('os registros que continuam entregues (D188)', () => {
  it('avisa antes do Ajustar valor: falhas e os que sumiram da origem', async () => {
    prepare(reprocessingCascade({ kept_records: { failed: 3, not_in_result: 2 } }));
    renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} />);

    const result = await waitFor(() => resultBox());
    const failed = within(result).getByText('3 registros continuam entregues, mas não consomem do Estado nesta conta. Reprocesse as falhas para consumirem de novo.');
    const missing = within(result).getByText('2 registros continuam entregues, mas não consomem do Estado nesta conta. Eles não aparecem mais na origem. Confira antes de ajustar.');
    const adjust = within(result).getByRole('button', { name: 'Ajustar valor' });
    expect(failed.compareDocumentPosition(adjust) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(missing.compareDocumentPosition(adjust) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('um registro só, no singular', async () => {
    prepare(reprocessingCascade({ kept_records: { failed: 1, not_in_result: 0 } }));
    renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} />);

    const result = await waitFor(() => resultBox());
    expect(within(result).getByText('1 registro continua entregue, mas não consome do Estado nesta conta. Reprocesse a falha para consumir de novo.')).toBeInTheDocument();
  });

  it.each([
    ['sem kept_records (cascata manual)', null],
    ['com zero nas duas contas', { failed: 0, not_in_result: 0 }],
  ])('%s: não avisa nada', async (_name, kept) => {
    prepare(reprocessingCascade({ kept_records: kept }));
    renderScreen(<StateDetail stateId={CAP_ID} cascadeId={SIMULATION_ID} />);

    const result = await waitFor(() => resultBox());
    await within(result).findByRole('button', { name: 'Ajustar valor' });
    expect(within(result).queryByText(/continuam entregues|continua entregue/)).not.toBeInTheDocument();
  });
});
