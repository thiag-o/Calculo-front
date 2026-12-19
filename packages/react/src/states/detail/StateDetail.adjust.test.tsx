import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDITOR_PERMISSIONS,
  BUDGET_ID,
  CAP_ID,
  CAP_VALUES,
  OPERATOR_PERMISSIONS,
  adjustmentLine,
  budget,
  cap,
  firstExecutionStatement,
  json,
  page,
  problem,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../api/states.test-support';
import { StateDetail } from '.';
import { HIGHLIGHT_MS } from './StateDetail';

const BUDGET = `GET /v1/states/${BUDGET_ID}`;
const CAP = `GET /v1/states/${CAP_ID}`;
const STATEMENT = `GET /v1/states/${BUDGET_ID}/statement`;
const POST_BUDGET = `POST /v1/states/${BUDGET_ID}/adjustments`;
const POST_CAP = `POST /v1/states/${CAP_ID}/adjustments`;

let api: SimulatedApi;

/**
 * The first wait of a test is for the whole screen (the session, the state and its values): with the machine busy it took more than
 * the 1 s of the default. The wait is still for the same sign on the screen, only with room to arrive (the general timeouts do not change).
 */
const LOADED = { timeout: 4000 };

const AFTER_ADJUSTMENT = { value: '500.00', version: 50, updated_at: '2026-11-27T14:30:00Z' };

function prepare(permissions: readonly string[] = OPERATOR_PERMISSIONS) {
  api = simulateApi(permissions);
  api.respond(BUDGET, json(budget()));
  api.respond(CAP, json(cap()));
  api.respond(STATEMENT, page(firstExecutionStatement()));
  api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
  api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
}

beforeEach(() => prepare());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const box = (title: string) => screen.getByRole('heading', { name: title, hidden: true }).closest('section')!;
const statementRows = () =>
  within(within(screen.getByRole('region', { name: 'Tabela do extrato' })).getByRole('table')).getAllByRole('row').slice(1);

async function fillAndSubmit(user: ReturnType<typeof renderScreen>['user'], value: string, reason: string) {
  const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
  const field = within(dialog).getByLabelText('Novo valor');
  await user.clear(field);
  await user.paste(value);
  await user.click(within(dialog).getByLabelText('Motivo'));
  await user.paste(reason);
  await user.click(within(dialog).getByRole('button', { name: 'Ajustar valor' }));
  return dialog;
}

describe('Ajustar valor no estado global', () => {
  it('ajusta de 0,00 para 500,00 com o motivo: o valor e o extrato se atualizam e a linha v50 fica destacada', async () => {
    api.respond(BUDGET, json(budget()), json(budget({ current: AFTER_ADJUSTMENT })));
    api.respond(STATEMENT, page(firstExecutionStatement()), page([adjustmentLine(), ...firstExecutionStatement()]));
    api.respond(POST_BUDGET, json(adjustmentLine(), 201));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    const button = await within(await waitFor(() => box('Valor atual'))).findByRole('button', { name: 'Ajustar valor' });
    await waitFor(() => expect(statementRows()).toHaveLength(49));
    await user.click(button);
    await fillAndSubmit(user, '500,00', 'Aporte extra aprovado pela diretoria');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.callsTo(POST_BUDGET)[0]!.json()).toEqual({
      key: null,
      expected_version: 49,
      value: '500.00',
      reason: 'Aporte extra aprovado pela diretoria',
      cascade_simulation_id: null,
    });
    // The value on screen is the one the API says now.
    const current = box('Valor atual');
    await waitFor(() => expect(within(current).getByText('500,00')).toBeInTheDocument());
    expect(within(current).getByText(/versão 50/)).toBeInTheDocument();
    // The new line is on top of the statement, highlighted, with the reason and the origin "Ajuste".
    await waitFor(() => expect(statementRows()).toHaveLength(50));
    const row = statementRows()[0]!;
    expect(row.querySelector('[data-highlighted="true"]')).not.toBeNull();
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('50 (nova)');
    expect(within(row).getByText('Ajuste')).toBeInTheDocument();
    expect(within(row).getByText('Aporte extra aprovado pela diretoria')).toBeInTheDocument();
    expect(statementRows().filter((other) => other.querySelector('[data-highlighted]'))).toHaveLength(1);
    // The focus is back on the button that opened the modal.
    expect(within(current).getByRole('button', { name: 'Ajustar valor' })).toHaveFocus();
  });

  it('a linha nova deixa de ficar destacada depois de um tempo', async () => {
    api.respond(BUDGET, json(budget()), json(budget({ current: AFTER_ADJUSTMENT })));
    api.respond(STATEMENT, page(firstExecutionStatement()), page([adjustmentLine(), ...firstExecutionStatement()]));
    api.respond(POST_BUDGET, json(adjustmentLine(), 201));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    const button = await within(await waitFor(() => box('Valor atual'))).findByRole('button', { name: 'Ajustar valor' });
    await waitFor(() => expect(statementRows()).toHaveLength(49));
    await user.click(button);
    await fillAndSubmit(user, '500,00', 'Aporte extra');
    await waitFor(() => expect(statementRows()[0]!.querySelector('[data-highlighted="true"]')).not.toBeNull());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(HIGHLIGHT_MS + 100);
    });
    expect(document.querySelector('[data-highlighted]')).toBeNull();
    expect(within(statementRows()[0]!).getAllByRole('cell')[0]).toHaveTextContent(/^50$/);
  });

  it('fechar o modal durante o envio não perde o destaque da linha nova, e o POST não é reenviado', async () => {
    api.respond(BUDGET, json(budget()), json(budget({ current: AFTER_ADJUSTMENT })));
    api.respond(STATEMENT, page(firstExecutionStatement()), page([adjustmentLine(), ...firstExecutionStatement()]));
    let release: (response: Response) => void = () => {};
    api.respond(POST_BUDGET, () => new Promise<Response>((resolve) => (release = resolve)));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    const button = await within(await waitFor(() => box('Valor atual'))).findByRole('button', { name: 'Ajustar valor' });
    await waitFor(() => expect(statementRows()).toHaveLength(49));
    await user.click(button);
    const dialog = await fillAndSubmit(user, '500,00', 'Aporte extra');
    await waitFor(() => expect(api.callsTo(POST_BUDGET)).toHaveLength(1));
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    release(json(adjustmentLine(), 201));

    await waitFor(() => expect(statementRows()[0]!.querySelector('[data-highlighted="true"]')).not.toBeNull());
    expect(api.callsTo(POST_BUDGET)).toHaveLength(1);
  });

  it('409 state_version_conflict: o texto diz o valor e a versão de agora, e o valor por trás é recarregado', async () => {
    api.respond(BUDGET, json(budget()), json(budget({ current: { value: '120.00', version: 51, updated_at: '2026-11-27T15:00:00Z' } })));
    api.respond(POST_BUDGET, problem(409, 'state_version_conflict', { current: { value: '120.00', version: 51 } }));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    await user.click(await within(await waitFor(() => box('Valor atual'))).findByRole('button', { name: 'Ajustar valor' }));
    const dialog = await fillAndSubmit(user, '500,00', 'Aporte extra');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'O valor mudou desde que você abriu (agora 120,00, versão 51). Confira e ajuste de novo.',
    );
    await waitFor(() => expect(within(box('Valor atual')).getByText('120,00')).toBeInTheDocument());
    expect(within(box('Valor atual')).getByText(/versão 51/)).toBeInTheDocument();
  });

  it('409 state_locked: o texto da API, e o botão passa a mostrar a trava quando o estado é lido de novo', async () => {
    const lock = { execution_id: '3f2a1c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22', acquired_at: '2026-11-27T15:00:03Z' };
    api.respond(BUDGET, json(budget()), json(budget({ lock })));
    api.respond(POST_BUDGET, problem(409, 'state_locked', { execution: { id: lock.execution_id } }));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    await user.click(await within(await waitFor(() => box('Valor atual'))).findByRole('button', { name: 'Ajustar valor' }));
    const dialog = await fillAndSubmit(user, '500,00', 'Aporte extra');

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Texto do servidor para state_locked.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(within(box('Valor atual')).getByRole('button', { name: 'Ajustar valor' })).toHaveAccessibleDescription(
        'A execução 3f2a1c está aplicando este estado.',
      ),
    );
  });

  it('com a trava presa, o botão está desabilitado e não abre o modal', async () => {
    api.respond(BUDGET, json(budget({ lock: { execution_id: '3f2a1c9d-0e1f-4a2b-8c3d-4e5f6a7b8c22', acquired_at: '2026-11-27T15:00:03Z' } })));
    const { user } = renderScreen(<StateDetail stateId={BUDGET_ID} />);

    const button = await within(await waitFor(() => box('Valor atual'))).findByRole('button', { name: 'Ajustar valor' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sem states.adjust, o botão Ajustar valor não aparece', async () => {
    prepare(AUDITOR_PERMISSIONS);
    renderScreen(<StateDetail stateId={BUDGET_ID} />);

    await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' });
    expect(screen.queryByRole('button', { name: 'Ajustar valor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Ajustar valor de uma chave do teto', () => {
  it('abre o modal da chave 2 e manda a chave e a versão dela; a linha da tabela mostra o valor novo', async () => {
    api.respond(
      `GET /v1/states/${CAP_ID}/values`,
      page(CAP_VALUES),
      page(CAP_VALUES.map((row) => (row.key?.cliente_id === '2' ? { ...row, value: '100.00', version: 8 } : row))),
    );
    api.respond(POST_CAP, json(adjustmentLine({ state_id: CAP_ID, key: { cliente_id: '2' }, version: 8, before: '30.74', after: '100.00' }), 201));
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    const button = await screen.findByRole('button', { name: 'Ajustar valor da chave 2' });
    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Ajustar valor' });
    expect(dialog).toHaveAccessibleDescription('Chave 2 · Valor atual 30,74 · versão 7');
    await fillAndSubmit(user, '100,00', 'Bônus do cliente 2');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await api.callsTo(POST_CAP)[0]!.json()).toEqual({
      key: { cliente_id: '2' },
      expected_version: 7,
      value: '100.00',
      reason: 'Bônus do cliente 2',
      cascade_simulation_id: null,
    });
    const table = within(screen.getByRole('heading', { name: 'Valores por chave' }).closest('section')!).getByRole('table');
    await waitFor(() => {
      const cells = within(within(table).getAllByRole('row')[2]!).getAllByRole('cell');
      expect(cells.slice(0, 3).map((cell) => cell.textContent)).toEqual(['2', '100,00', '8']);
    });
    // The focus is back on the button of that key.
    expect(screen.getByRole('button', { name: 'Ajustar valor da chave 2' })).toHaveFocus();
  });

  it('uma linha com a chave nula não abre o ajuste global: o botão fica desabilitado com o motivo', async () => {
    api.respond(
      `GET /v1/states/${CAP_ID}/values`,
      page([...CAP_VALUES, { key: null, value: '5.00', version: 1, updated_at: '2026-11-27T14:20:12Z' }]),
    );
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    const button = await screen.findByRole('button', { name: 'Ajustar valor da linha sem chave' }, LOADED);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Esta linha não tem chave.');
    await user.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o botão de cada linha abre o modal da própria chave', async () => {
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    await user.click(await screen.findByRole('button', { name: 'Ajustar valor da chave 8' }));

    expect(await screen.findByRole('dialog', { name: 'Ajustar valor' })).toHaveAccessibleDescription('Chave 8 · Valor atual 124,65 · versão 7');
  });
});
