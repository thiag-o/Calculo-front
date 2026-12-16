import { screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_PERMISSIONS,
  AUDITOR_PERMISSIONS,
  BUDGET_ID,
  OPERATOR_PERMISSIONS,
  adjustmentLine,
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
import {
  FIRST_SIMULATION_ID,
  SECOND_EXECUTION_ID,
  SECOND_SIMULATION_ID,
  firstSimulation,
  pendingSimulation,
  recordPage,
  runningSimulation,
  secondSimulation,
} from './cascade.test-support';

const BUDGET = `GET /v1/states/${BUDGET_ID}`;
const SECOND = `GET /v1/cascade-simulations/${SECOND_SIMULATION_ID}`;
const FIRST = `GET /v1/cascade-simulations/${FIRST_SIMULATION_ID}`;
const RECORDS = `GET /v1/cascade-simulations/${FIRST_SIMULATION_ID}/steps/3/records`;
const POST_ADJUSTMENT = `POST /v1/states/${BUDGET_ID}/adjustments`;
const POST_SIMULATION = `POST /v1/states/${BUDGET_ID}/cascade-simulations`;

/** The budget after the second execution: 0,00 in version 98, the base of the simulations of the contract. */
const AFTER_SECOND = { value: '0.00', version: 98, updated_at: '2026-11-27T15:00:12Z' };

let api: SimulatedApi;

function prepare(permissions: readonly string[] = ADMIN_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(BUDGET, json(budget({ current: AFTER_SECOND })));
  api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
  api.respond(SECOND, json(secondSimulation()));
  api.respond(FIRST, json(firstSimulation()));
}

beforeEach(() => prepare());

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The module's route in miniature: the simulation open by id, and leaving it clears the id. */
function RouteOfSimulation() {
  const [cascadeId, setCascadeId] = useState<string | undefined>(SECOND_SIMULATION_ID);
  return <StateDetail stateId={BUDGET_ID} cascadeId={cascadeId} onOpenCascade={setCascadeId} onCloseCascade={() => setCascadeId(undefined)} />;
}

const stepItems = () => within(screen.getByRole('region', { name: 'Passos' })).getAllByRole('listitem');
const resultBox = () => screen.getByRole('region', { name: 'Resultado' });

describe('a tela da simulação de cascata', () => {
  it('a da segunda execução: 1 passo, a diferença +585,60 e o Ajustar valor pré-preenchido, com cascade_simulation_id', async () => {
    api.respond(POST_ADJUSTMENT, json(adjustmentLine({ version: 99, before: '0.00', after: '585.60' }), 201));
    const onCloseCascade = vi.fn();
    const { user } = renderScreen(
      <StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} onOpenCascade={vi.fn()} onCloseCascade={onCloseCascade} />,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' })).toBeInTheDocument();
    expect(screen.getByText(/^Orçamento da campanha · a partir da execução 6a7b8c de 27\/11 \d{2}:\d{2} · valor antes 2\.500,00$/)).toBeInTheDocument();
    expect(screen.getByText('Concluída')).toBeInTheDocument();

    const steps = stepItems();
    expect(steps).toHaveLength(1);
    expect(within(steps[0]!).getByText('Execução 6a7b8c · fev/2026')).toBeInTheDocument();
    expect(within(steps[0]!).getByText('original 500,00 → 0,00')).toBeInTheDocument();
    expect(within(steps[0]!).getByText('simulado 2.500,00 → 585,60')).toBeInTheDocument();
    expect(within(steps[0]!).getByText('48 mudam · 0 iguais')).toBeInTheDocument();

    expect(within(resultBox()).getByText('Valor atual 0,00 · pela simulação 585,60 · diferença +585,60')).toBeInTheDocument();
    await user.click(within(resultBox()).getByRole('button', { name: 'Ajustar valor' }));

    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    expect(dialog).toHaveAccessibleDescription('Valor atual 0,00 · versão 98');
    expect(within(dialog).getByLabelText('Novo valor')).toHaveValue('585,60');
    expect(within(dialog).getByLabelText('Motivo')).toHaveValue('Correção pela simulação de cascata de 27/11/2026.');
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));

    await waitFor(() => expect(onCloseCascade).toHaveBeenCalled());
    expect(await api.callsTo(POST_ADJUSTMENT)[0]!.json()).toEqual({
      key: null,
      expected_version: 98,
      value: '585.60',
      reason: 'Correção pela simulação de cascata de 27/11/2026.',
      cascade_simulation_id: SECOND_SIMULATION_ID,
    });
  });

  it('o motivo pré-preenchido é editável', async () => {
    api.respond(POST_ADJUSTMENT, json(adjustmentLine({ version: 99 }), 201));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} onCloseCascade={vi.fn()} />);

    await user.click(await within(await waitFor(() => resultBox())).findByRole('button', { name: 'Ajustar valor' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    const reason = within(dialog).getByLabelText('Motivo');
    await user.clear(reason);
    await user.paste('Correção aprovada pela diretoria');
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));

    await waitFor(() => expect(api.callsTo(POST_ADJUSTMENT)).toHaveLength(1));
    expect((await api.callsTo(POST_ADJUSTMENT)[0]!.json()).reason).toBe('Correção aprovada pela diretoria');
  });

  it('a da primeira execução: 3 passos, o ajuste como +500,00 e "O valor atual já é o da simulação.", sem ação', async () => {
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={FIRST_SIMULATION_ID} />);

    await waitFor(() => expect(stepItems()).toHaveLength(3));
    const [first, adjustment, third] = stepItems();
    expect(within(first!).getByText('Execução 6a7b8c · fev/2026')).toBeInTheDocument();
    expect(within(first!).getByText('original 1.000,00 → 0,00')).toBeInTheDocument();
    expect(within(first!).getByText('simulado 2.000,00 → 85,60')).toBeInTheDocument();
    expect(within(adjustment!).getByText('Ajuste de 27/11 por Ana Souza: +500,00')).toBeInTheDocument();
    expect(within(adjustment!).getByText('simulado 85,60 → 585,60')).toBeInTheDocument();
    expect(within(adjustment!).queryByRole('button', { name: /Ver registros/ })).not.toBeInTheDocument();
    expect(within(third!).getByText('14 mudam · 34 iguais')).toBeInTheDocument();

    expect(within(resultBox()).getByText('Valor atual 0,00 · pela simulação 0,00')).toBeInTheDocument();
    expect(within(resultBox()).getByText('O valor atual já é o da simulação.')).toBeInTheDocument();
    expect(within(resultBox()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('com stale: a nota e Simular de novo, que dispara a mesma simulação e abre a nova', async () => {
    api.respond(SECOND, json(secondSimulation({ stale: true })));
    api.respond(POST_SIMULATION, json({ ...pendingSimulation(), id: 'a0b1c2d3-0000-4000-8000-000000000001' }, 202));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} onOpenCascade={onOpenCascade} />);

    const result = await waitFor(() => resultBox());
    expect(within(result).getByRole('status')).toHaveTextContent('O estado mudou depois desta simulação. Simule de novo para ajustar.');
    expect(within(result).queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    await user.click(within(result).getByRole('button', { name: 'Simular de novo' }));

    await waitFor(() => expect(onOpenCascade).toHaveBeenCalledWith('a0b1c2d3-0000-4000-8000-000000000001'));
    expect(await api.callsTo(POST_SIMULATION)[0]!.json()).toEqual({
      from_execution_id: SECOND_EXECUTION_ID,
      key: null,
      before_value: '2500.00',
    });
  });

  it('a falha: a nota de erro com a mensagem', async () => {
    api.respond(
      SECOND,
      json(
        secondSimulation({
          status: 'failed',
          simulated_final: null,
          proposed_adjustment: null,
          failure: { code: 'trace_unavailable', message: 'O trace da execução 6a7b8c não está mais disponível.' },
        }),
      ),
    );
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    const alert = await within(await waitFor(() => resultBox())).findByRole('alert');
    expect(alert).toHaveTextContent('A simulação falhou');
    expect(alert).toHaveTextContent('O trace da execução 6a7b8c não está mais disponível.');
    expect(screen.getByText('Falhou')).toBeInTheDocument();
  });

  it('a falha oferece Simular cascata de novo, com a mesma execução, chave e valor, e abre a nova', async () => {
    const failed = secondSimulation({
      status: 'failed',
      simulated_final: null,
      proposed_adjustment: null,
      failure: { code: 'trace_unavailable', message: 'O trace da execução 6a7b8c não está mais disponível.' },
    });
    api.respond(SECOND, json(failed));
    api.respond(POST_SIMULATION, json({ ...pendingSimulation(), id: 'a0b1c2d3-0000-4000-8000-000000000002' }, 202));
    const onOpenCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} onOpenCascade={onOpenCascade} />);

    await user.click(await within(await waitFor(() => resultBox())).findByRole('button', { name: 'Simular cascata' }));

    await waitFor(() => expect(onOpenCascade).toHaveBeenCalledWith('a0b1c2d3-0000-4000-8000-000000000002'));
    expect(await api.callsTo(POST_SIMULATION)[0]!.json()).toEqual({ from_execution_id: SECOND_EXECUTION_ID, key: null, before_value: '2500.00' });
  });

  it('uma simulação de outro estado não é mostrada: "não encontrada", sem Ajustar valor', async () => {
    api.respond(SECOND, json({ ...secondSimulation(), state_id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1aff' }));
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Simulação não encontrada.');
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Resultado' })).not.toBeInTheDocument();
  });

  it('depois do Ajustar valor da proposta, o foco vai para o título do estado, não se perde', async () => {
    api.respond(POST_ADJUSTMENT, json(adjustmentLine({ version: 99, before: '0.00', after: '585.60' }), 201));
    const { user } = renderScreen(<RouteOfSimulation />);

    await user.click(await within(await waitFor(() => resultBox())).findByRole('button', { name: 'Ajustar valor' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));

    const title = await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' });
    await waitFor(() => expect(title).toHaveFocus());
  });

  it('o andamento: "Simulando o passo 2 de 3", consultado a cada 2 s até terminar', async () => {
    api.respond(FIRST, json(runningSimulation()), json(firstSimulation()));
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={FIRST_SIMULATION_ID} />);

    expect(await screen.findByText('Simulando o passo 2 de 3')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Passos refeitos' })).toHaveAttribute('aria-valuenow', '1');
    expect(screen.queryByRole('region', { name: 'Resultado' })).not.toBeInTheDocument();
    expect(within(stepItems()[0]!).getByRole('button', { name: 'Ver registros do passo 1' })).toHaveAccessibleDescription(
      'A simulação ainda não terminou.',
    );

    expect(await screen.findByText('Concluída', undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(api.callsTo(FIRST)).toHaveLength(2);
    expect(within(resultBox()).getByText('O valor atual já é o da simulação.')).toBeInTheDocument();
  });

  it('na fila: "● Na fila"', async () => {
    api.respond(SECOND, json(pendingSimulation()));
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    expect(await screen.findByText('Na fila')).toBeInTheDocument();
  });

  it('a simulação que não existe: o texto da API, sem Tentar de novo', async () => {
    api.respond(SECOND, problem(404, 'cascade_simulation_not_found', { detail: 'A simulação de cascata não existe ou foi removida.' }));
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A simulação de cascata não existe ou foi removida.');
    expect(within(alert.parentElement!).queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('Voltar para o estado sai da simulação', async () => {
    const onCloseCascade = vi.fn();
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} onCloseCascade={onCloseCascade} />);

    await user.click(await screen.findByRole('button', { name: 'Voltar para o estado' }));
    expect(onCloseCascade).toHaveBeenCalled();
  });
});

describe('Ver registros', () => {
  it('fica escondido sem traces.view e sem simulations.run; o Ajustar valor continua', async () => {
    prepare(OPERATOR_PERMISSIONS);
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    await waitFor(() => expect(stepItems()).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /Ver registros/ })).not.toBeInTheDocument();
    expect(within(resultBox()).getByRole('button', { name: 'Ajustar valor' })).toBeInTheDocument();
  });

  it('com traces.view (o Auditor) aparece; sem states.adjust nem simulations.run, não há Ajustar valor nem Simular de novo', async () => {
    prepare(AUDITOR_PERMISSIONS);
    api.respond(SECOND, json(secondSimulation({ stale: true })));
    renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} />);

    expect(await screen.findByRole('button', { name: 'Ver registros do passo 1' })).toBeInTheDocument();
    expect(within(resultBox()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a página de registros do passo 3: (6, 1) com "pontos_concedidos 59,92 → 150,00", e o filtro "Só os que mudam"', async () => {
    api.respond(RECORDS, page(recordPage(), 'eyJpIjoxNX0'));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={FIRST_SIMULATION_ID} />);

    const open = await screen.findByRole('button', { name: 'Ver registros do passo 3' });
    await user.click(open);

    const records = await screen.findByRole('region', { name: 'Registros do passo 3 · Execução 6a7b8c · fev/2026' });
    expect(within(records).getByRole('heading', { name: 'Registros do passo 3 · Execução 6a7b8c · fev/2026' })).toHaveFocus();
    const table = within(records).getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Registro',
      'Antes',
      'Depois',
      'Campos que mudam (original → simulado)',
    ]);
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(4));
    const row = within(table).getAllByRole('row')[2]!;
    const cells = within(row).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent('(6, 1)');
    expect(cells[1]).toHaveTextContent('59,92 → 2.059,92');
    expect(cells[2]).toHaveTextContent('0,00 → 1.909,92');
    expect(within(cells[3]!).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'pontos_concedidos 59,92 → 150,00',
      'orcamento_restante 0,00 → 1.909,92',
    ]);
    expect(within(records).getByRole('button', { name: 'Carregar mais' })).toBeInTheDocument();
    expect(new URL(api.callsTo(RECORDS)[0]!.url).searchParams.getAll('outcome')).toEqual([]);

    await user.click(within(records).getByRole('checkbox', { name: 'Só os que mudam' }));
    await waitFor(() => expect(api.callsTo(RECORDS)).toHaveLength(2));
    expect(new URL(api.callsTo(RECORDS)[1]!.url).searchParams.getAll('outcome')).toEqual(['changed']);

    await user.click(within(records).getByRole('button', { name: 'Fechar registros' }));
    expect(screen.queryByRole('region', { name: /Registros do passo/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver registros do passo 3' })).toHaveFocus();
  });

  it('um registro que falhou no recálculo mostra o erro', async () => {
    const [record] = recordPage();
    api.respond(
      RECORDS,
      page([
        {
          ...record!,
          outcome: 'failed',
          simulated: { before: '2176.62', after: null, outputs: {} },
          error: { node_id: 'n1', code: 'division_by_zero', message: 'Divisão por zero em pontos.', values: {} },
        },
      ]),
    );
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={FIRST_SIMULATION_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Ver registros do passo 3' }));
    const records = await screen.findByRole('region', { name: /Registros do passo 3/ });
    expect(await within(records).findByText('Falhou no recálculo: Divisão por zero em pontos.')).toBeInTheDocument();
    expect(within(records).getByText('59,92 → —')).toBeInTheDocument();
  });

  it('um registro que só existe no reprocessamento (original nulo) mostra só o valor novo, com "—" no lado original', async () => {
    const [record] = recordPage();
    api.respond(
      RECORDS,
      page([
        {
          ...record!,
          original: null,
          outcome: 'changed',
          simulated: { before: '0.00', after: '150.00', outputs: { pontos_concedidos: '150.00' } },
        },
      ]),
    );
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} cascadeId={FIRST_SIMULATION_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Ver registros do passo 3' }));
    const records = await screen.findByRole('region', { name: /Registros do passo 3/ });
    const table = within(records).getByRole('table');
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(2));
    const cells = within(within(table).getAllByRole('row')[1]!).getAllByRole('cell');
    expect(cells[1]).toHaveTextContent('— → 0,00');
    expect(cells[2]).toHaveTextContent('— → 150,00');
    expect(within(cells[3]!).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['pontos_concedidos — → 150,00']);
  });
});
