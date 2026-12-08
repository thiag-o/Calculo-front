import { screen, waitFor, within } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BUDGET_ID,
  CAP_ID,
  adjustmentLine,
  budget,
  cap,
  json,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/states.test-support';
import type { StatementLine } from '../api';
import { AdjustValueDialog, type AdjustTarget } from '.';

const POST_BUDGET = `POST /v1/states/${BUDGET_ID}/adjustments`;
const POST_CAP = `POST /v1/states/${CAP_ID}/adjustments`;

let api: SimulatedApi;
const onAdjusted = vi.fn<(line: StatementLine) => void>();

afterEach(() => {
  vi.unstubAllGlobals();
  onAdjusted.mockReset();
});

/** Opens the modal from a button, as the screens do, with the focus going back to it. */
function Harness({ stateKind = 'budget', ...extra }: { stateKind?: 'budget' | 'cap'; initialValue?: string; initialReason?: string; cascadeSimulationId?: string }) {
  const opener = useRef<HTMLButtonElement>(null);
  const [target, setTarget] = useState<AdjustTarget | null>(null);
  const state = stateKind === 'budget' ? budget() : cap();
  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() =>
          setTarget(
            stateKind === 'budget'
              ? { key: null, value: '0.00', version: 49 }
              : { key: { cliente_id: '2' }, value: '30.74', version: 7 },
          )
        }
      >
        Abrir
      </button>
      <AdjustValueDialog
        state={state}
        target={target}
        onClose={() => setTarget(null)}
        onAdjusted={onAdjusted}
        focusOnClose={opener}
        {...extra}
      />
    </>
  );
}

async function open(kind: 'budget' | 'cap' = 'budget', extra: Parameters<typeof Harness>[0] = {}) {
  const screenApi = renderScreen(<Harness stateKind={kind} {...extra} />);
  await screenApi.user.click(screen.getByRole('button', { name: 'Abrir' }));
  const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
  return { ...screenApi, dialog };
}

const submitButton = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Ajustar valor' });

describe('modal Ajustar valor', () => {
  it('mostra o valor atual e a versão, o Novo valor já com o atual e o Motivo com o contador', async () => {
    api = simulateApi();
    const { dialog } = await open();

    expect(dialog).toHaveAccessibleDescription('Valor atual 0,00 · versão 49');
    expect(within(dialog).getByLabelText('Novo valor')).toHaveValue('0,00');
    expect(within(dialog).getByLabelText('Motivo')).toHaveValue('');
    expect(within(dialog).getByText('0/500 caracteres')).toBeInTheDocument();
  });

  it('no estado por chave, diz a chave', async () => {
    api = simulateApi();
    const { dialog } = await open('cap');

    expect(dialog).toHaveAccessibleDescription('Chave 2 · Valor atual 30,74 · versão 7');
  });

  it('ajusta de 0,00 para 500,00 com o motivo e manda o corpo do contrato', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, json(adjustmentLine(), 201));
    const { user, dialog } = await open();

    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    // The value is new, but there is still no reason.
    expect(submitButton(dialog)).toHaveAccessibleDescription('Escreva o motivo.');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte extra aprovado pela diretoria');
    expect(within(dialog).getByText('36/500 caracteres')).toBeInTheDocument();
    expect(submitButton(dialog)).not.toHaveAttribute('aria-disabled');

    await user.click(submitButton(dialog));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const [request] = api.callsTo(POST_BUDGET);
    expect(await request!.json()).toEqual({
      key: null,
      expected_version: 49,
      value: '500.00',
      reason: 'Aporte extra aprovado pela diretoria',
      cascade_simulation_id: null,
    });
    expect(onAdjusted).toHaveBeenCalledWith(expect.objectContaining({ version: 50, after: '500.00' }));
  });

  it('o motivo vazio e o motivo só com espaços deixam o botão desabilitado, com o motivo ao lado', async () => {
    api = simulateApi();
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');

    expect(submitButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Escreva o motivo.')).toBeInTheDocument();

    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('     ');
    expect(submitButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton(dialog)).toHaveAccessibleDescription('Escreva o motivo.');

    await user.click(submitButton(dialog));
    expect(api.callsTo(POST_BUDGET)).toHaveLength(0);
  });

  it('o valor igual ao atual deixa o botão desabilitado: "O novo valor é igual ao atual."', async () => {
    api = simulateApi();
    const { user, dialog } = await open();
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Conferido');

    // It starts with the current value.
    expect(submitButton(dialog)).toHaveAccessibleDescription('O novo valor é igual ao atual.');
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('0');
    expect(submitButton(dialog)).toHaveAccessibleDescription('O novo valor é igual ao atual.');
  });

  it('"500,001" é recusado com "Use no máximo 2 casas.", sem arredondar', async () => {
    api = simulateApi();
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,001');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte');

    expect(submitButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton(dialog)).toHaveAccessibleDescription('Use no máximo 2 casas.');
    await user.click(submitButton(dialog));
    expect(api.callsTo(POST_BUDGET)).toHaveLength(0);
  });

  it('o Enter no campo ajusta quando está tudo certo, e não faz nada quando o botão está desabilitado', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, json(adjustmentLine(), 201));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.type(value, '{Enter}');
    expect(api.callsTo(POST_BUDGET)).toHaveLength(0);

    await user.clear(value);
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte');
    await user.click(value);
    await user.keyboard('{Enter}');

    await waitFor(() => expect(api.callsTo(POST_BUDGET)).toHaveLength(1));
  });

  it('409 state_version_conflict: diz o valor e a versão de agora, e o ajuste seguinte vai com a versão nova', async () => {
    api = simulateApi();
    api.respond(
      POST_BUDGET,
      problem(409, 'state_version_conflict', { current: { value: '120.00', version: 51 } }),
      json(adjustmentLine({ version: 52, before: '120.00' }), 201),
    );
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte extra');
    await user.click(submitButton(dialog));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'O valor mudou desde que você abriu (agora 120,00, versão 51). Confira e ajuste de novo.',
    );
    // The modal stays open, shows what the state has now and keeps what was typed.
    expect(dialog).toHaveAccessibleDescription('Valor atual 120,00 · versão 51');
    expect(value).toHaveValue('500,00');
    expect(onAdjusted).not.toHaveBeenCalled();

    await user.click(submitButton(dialog));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const bodies = await Promise.all(api.callsTo(POST_BUDGET).map((request) => request.json()));
    expect(bodies.map((body) => body.expected_version)).toEqual([49, 51]);
  });

  it('409 state_locked: mostra o texto da API e mantém o modal aberto', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, problem(409, 'state_locked', { execution: { id: '3f2a1c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22' } }));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte extra');
    await user.click(submitButton(dialog));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Texto do servidor para state_locked.');
    expect(screen.getByRole('dialog', { name: 'Ajustar valor' })).toBeInTheDocument();
  });

  it('fechar o modal durante o envio não perde o resultado: o ajuste gravado chama onAdjusted', async () => {
    api = simulateApi();
    let release: (response: Response) => void = () => {};
    api.respond(POST_BUDGET, () => new Promise<Response>((resolve) => (release = resolve)));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte');
    await user.click(submitButton(dialog));
    await waitFor(() => expect(api.callsTo(POST_BUDGET)).toHaveLength(1));

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    release(json(adjustmentLine(), 201));

    await waitFor(() => expect(onAdjusted).toHaveBeenCalledWith(expect.objectContaining({ version: 50 })));
    expect(onAdjusted).toHaveBeenCalledTimes(1);
    expect(api.callsTo(POST_BUDGET)).toHaveLength(1);
  });

  it('um onAdjusted que lança erro não deixa o modal aberto nem uma rejeição sem tratamento: o erro é relatado', async () => {
    api = simulateApi();
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    const failure = new Error('falha do hospedeiro');
    onAdjusted.mockImplementation(() => {
      throw failure;
    });
    api.respond(POST_BUDGET, json(adjustmentLine(), 201));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte');
    await user.click(submitButton(dialog));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(report).toHaveBeenCalledWith(failure);
  });

  it('a mensagem de erro do Motivo entra no aria-describedby do campo, antes do contador', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, problem(422, 'invalid_data', { fields: { reason: 'O motivo não pode ficar em branco.' } }));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    const reason = within(dialog).getByLabelText('Motivo');
    await user.click(reason);
    await user.paste('Aporte');
    await user.click(submitButton(dialog));

    await within(dialog).findByText('O motivo não pode ficar em branco.');
    expect(reason).toHaveAccessibleDescription('O motivo não pode ficar em branco. 6/500 caracteres');
  });

  it('depois de 409 state_locked o botão fica desabilitado com a trava como motivo, até mudar algo', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, problem(409, 'state_locked', { execution: { id: '3f2a1c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22' } }));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    const reason = within(dialog).getByLabelText('Motivo');
    await user.click(reason);
    await user.paste('Aporte');
    await user.click(submitButton(dialog));
    await within(dialog).findByRole('alert');

    expect(submitButton(dialog)).toHaveAttribute('aria-disabled', 'true');
    expect(submitButton(dialog)).toHaveAccessibleDescription('A execução 3f2a1c está aplicando este estado.');
    await user.click(submitButton(dialog));
    expect(api.callsTo(POST_BUDGET)).toHaveLength(1);

    await user.type(reason, '!');
    expect(submitButton(dialog)).not.toHaveAttribute('aria-disabled');
  });

  it('422 com o campo: a mensagem da API aparece sob o campo e some quando ele é digitado de novo', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, problem(422, 'invalid_data', { fields: { reason: 'O motivo não pode ficar em branco.' } }));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    const reason = within(dialog).getByLabelText('Motivo');
    await user.click(reason);
    await user.paste('Aporte');
    await user.click(submitButton(dialog));

    expect(await within(dialog).findByText('O motivo não pode ficar em branco.')).toBeInTheDocument();
    expect(reason).toBeInvalid();

    await user.type(reason, '!');
    expect(within(dialog).queryByText('O motivo não pode ficar em branco.')).not.toBeInTheDocument();
  });

  it('a chave sem valor (404) mostra o texto da API', async () => {
    api = simulateApi();
    api.respond(POST_CAP, problem(404, 'state_key_not_found'));
    const { user, dialog } = await open('cap');
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('10,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Correção');
    await user.click(submitButton(dialog));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Texto do servidor para state_key_not_found.');
  });

  it('o ajuste de uma chave manda a chave inteira e a versão dela', async () => {
    api = simulateApi();
    api.respond(POST_CAP, json(adjustmentLine({ state_id: CAP_ID, key: { cliente_id: '2' }, version: 8 }), 201));
    const { user, dialog } = await open('cap');
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('100,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Bônus do cliente 2');
    await user.click(submitButton(dialog));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.callsTo(POST_CAP)[0]!.json()).toEqual({
      key: { cliente_id: '2' },
      expected_version: 7,
      value: '100.00',
      reason: 'Bônus do cliente 2',
      cascade_simulation_id: null,
    });
  });

  it('com o valor, o motivo e a simulação de partida (cascata), manda o cascade_simulation_id', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, json(adjustmentLine(), 201));
    const simulationId = '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f';
    const { user, dialog } = await open('budget', {
      initialValue: '585,60',
      initialReason: 'Correção pela simulação de cascata de 27/11/2026.',
      cascadeSimulationId: simulationId,
    });

    expect(within(dialog).getByLabelText('Novo valor')).toHaveValue('585,60');
    expect(within(dialog).getByLabelText('Motivo')).toHaveValue('Correção pela simulação de cascata de 27/11/2026.');
    await user.click(submitButton(dialog));

    await waitFor(() => expect(api.callsTo(POST_BUDGET)).toHaveLength(1));
    expect(await api.callsTo(POST_BUDGET)[0]!.json()).toMatchObject({ value: '585.60', cascade_simulation_id: simulationId });
  });

  it('o foco volta ao botão que abriu o modal ao cancelar e ao apertar Esc', async () => {
    api = simulateApi();
    const { user, dialog } = await open();
    const opener = screen.getByText('Abrir');

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();

    await user.click(opener);
    await screen.findByRole('dialog', { name: 'Ajustar valor' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('ao abrir de novo, começa limpo: o valor atual, sem o motivo e sem o erro de antes', async () => {
    api = simulateApi();
    api.respond(POST_BUDGET, problem(409, 'state_locked'));
    const { user, dialog } = await open();
    const value = within(dialog).getByLabelText('Novo valor');
    await user.clear(value);
    await user.paste('500,00');
    await user.click(within(dialog).getByLabelText('Motivo'));
    await user.paste('Aporte');
    await user.click(submitButton(dialog));
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    const again = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    expect(within(again).getByLabelText('Novo valor')).toHaveValue('0,00');
    expect(within(again).getByLabelText('Motivo')).toHaveValue('');
    expect(within(again).queryByRole('alert')).not.toBeInTheDocument();
  });
});
