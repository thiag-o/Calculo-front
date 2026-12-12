// The screen of a state opened by the address of the module (E11-24): `?cascade=<id>` opens the cascade simulation a reprocessing
// started, and leaving it takes the parameter out of the address.
import { act, screen, waitFor, within } from '@testing-library/react';
import type { NavigateFunction } from 'react-router';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUDITOR_PERMISSIONS, OPERATOR_PERMISSIONS, session, BUDGET_ID, CAP_ID, CAP_VALUES, budget, cap, firstExecutionStatement, json, page, problem, renderScreen, simulateApi } from '../api/states.test-support';
import { SECOND_SIMULATION_ID, budgetApplications, secondSimulation } from '../cascade/cascade.test-support';
import { States, statesLocation, statesPath } from '..';
import { pendingSimulation } from '../cascade/cascade.test-support';
import { StateDetail, readStateAddress, stateSearch } from '.';

afterEach(() => {
  vi.unstubAllGlobals();
});

function Address() {
  const location = useLocation();
  return (
    <>
      <output aria-label="Endereço">{`${location.pathname}${location.search}`}</output>
      <output aria-label="Origem">{JSON.stringify(location.state)}</output>
    </>
  );
}

function start() {
  const api = simulateApi();
  api.respond(`GET /v1/states/${BUDGET_ID}`, json(budget()));
  api.respond(`GET /v1/states/${BUDGET_ID}/statement`, page(firstExecutionStatement()));
  api.respond(`GET /v1/cascade-simulations/${SECOND_SIMULATION_ID}`, json(secondSimulation()));
}

describe('tela do estado aberta pelo endereço', () => {
  it('?cascade= abre a simulação de cascata, com a proposta de ajuste', async () => {
    start();
    renderScreen(
      <MemoryRouter initialEntries={[`/states/${BUDGET_ID}?cascade=${SECOND_SIMULATION_ID}`]}>
        <StateDetail stateId={BUDGET_ID} />
        <Address />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar para o estado' })).toBeInTheDocument();
  });

  it('Voltar para o estado tira o parâmetro do endereço e mostra a tela do estado', async () => {
    start();
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[`/states/${BUDGET_ID}?cascade=${SECOND_SIMULATION_ID}&outro=1`]}>
        <StateDetail stateId={BUDGET_ID} />
        <Address />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Voltar para o estado' }, { timeout: 4000 }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveTextContent(`/states/${BUDGET_ID}?outro=1`);
  });

  it('sem o parâmetro, abre a tela do estado', async () => {
    start();
    renderScreen(
      <MemoryRouter initialEntries={[`/states/${BUDGET_ID}`]}>
        <StateDetail stateId={BUDGET_ID} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('a rota do módulo (cascadeId) vale mais que o endereço', async () => {
    start();
    renderScreen(
      <MemoryRouter initialEntries={[`/states/${BUDGET_ID}?cascade=outra`]}>
        <StateDetail stateId={BUDGET_ID} cascadeId={SECOND_SIMULATION_ID} onCloseCascade={() => undefined} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 })).toBeInTheDocument();
  });
});

function startCap() {
  const api = simulateApi();
  api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
  api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
  api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
  api.respond(`GET /v1/states/${CAP_ID}/applications`, page(budgetApplications()));
  return api;
}

function keyAddress(key: unknown) {
  return `/states/${CAP_ID}?key=${encodeURIComponent(typeof key === 'string' ? key : JSON.stringify(key))}`;
}

/** A link inside the screen: goes to another address of the same state, as the module does with a `?key=` of a new execution. */
function GoTo({ to, label }: { to: string; label: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(to)}>
      {label}
    </button>
  );
}

describe('a chave pelo endereço', () => {
  it('um segundo ?key= com a tela aberta abre o diálogo com a chave nova, e ela também sai do endereço', async () => {
    startCap();
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
        <GoTo to={keyAddress({ cliente_id: '22' })} label="Outra chave" />
      </MemoryRouter>,
    );
    const first = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    expect(within(within(first).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
    await user.click(within(first).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Outra chave' }));

    const second = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    expect(within(within(second).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('22');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
  });

  it('a falha na primeira leitura da sessão não descarta a chave: quando a sessão chega, o diálogo abre com ela', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
    api.respond(`GET /v1/states/${CAP_ID}/applications`, page(budgetApplications()));
    api.respond('GET /v1/session', problem(500, 'internal_error'), json(session(OPERATOR_PERMISSIONS)));
    const { queryClient } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['session'] });
    });

    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');
  });

  it('?key= abre o Simular cascata com a chave preenchida, e a chave sai do endereço (replace) assim que o diálogo abre', async () => {
    startCap();
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[{ pathname: `/states/${CAP_ID}`, search: `?key=${encodeURIComponent('{"cliente_id":"11"}')}`, state: { from: 'execucao' } }]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');
    // Read once: the key is already out of the address while the dialog is open.
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
    expect(screen.getByLabelText('Endereço')).toHaveTextContent(`/states/${CAP_ID}`);
    // The entry keeps where the person came from ("Voltar para a execução").
    expect(screen.getByLabelText('Origem')).toHaveTextContent('{"from":"execucao"}');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // A dialog opened later by the button starts empty: the key of the address was for the first opening only.
    await user.click(screen.getByRole('button', { name: 'Simular cascata' }));
    const again = await screen.findByRole('dialog', { name: 'Simular cascata' });
    expect(within(within(again).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('');
  });

  it.each([
    ['JSON malformado', '{cliente_id'],
    ['não é objeto', '["1"]'],
    ['valor que não é texto', '{"cliente_id":1}'],
    ['parte que não é do estado', '{"cliente_id":"11","outra":"x"}'],
  ])('?key= inválido (%s) é ignorado e a tela abre normal', async (_name, key) => {
    startCap();
    renderScreen(
      <MemoryRouter initialEntries={[keyAddress(key)]}>
        <StateDetail stateId={CAP_ID} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['JSON malformado', '{cliente_id'],
    ['parte que não é do estado', '{"cliente_id":"11","outra":"x"}'],
  ])('?key= ignorado (%s) também sai do endereço, com replace', async (_name, key) => {
    startCap();
    renderScreen(
      <MemoryRouter initialEntries={[{ pathname: `/states/${CAP_ID}`, search: `?key=${encodeURIComponent(key)}`, state: { from: 'execucao' } }]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
    expect(screen.getByLabelText('Origem')).toHaveTextContent('{"from":"execucao"}');
  });

  it('?key= sem permissão de simular (o Auditor) é ignorado e sai do endereço', async () => {
    const api = simulateApi(AUDITOR_PERMISSIONS);
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
    renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simular cascata' })).not.toBeInTheDocument();
  });

  it('?key= num estado sem valor não abre o diálogo: o botão mostra o motivo, e a chave sai do endereço', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap({ keys_count: 0 })));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page([]));
    renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simular cascata' })).toHaveAccessibleDescription('O estado ainda não tem valor: ele nasce na primeira execução.');
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
  });

  it('a chave ignorada por um estado sem valor não fica guardada: quando o estado ganha valor, o diálogo do botão começa vazio', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap({ keys_count: 0 })), json(cap()));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
    const { user, queryClient } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await act(async () => {
      await queryClient.invalidateQueries();
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Simular cascata' })).not.toHaveAccessibleDescription(/ainda não tem valor/), { timeout: 4000 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simular cascata' }));

    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('');
  });

  it('a chave ignorada por falta de permissão não fica guardada: a permissão que chega depois não abre o diálogo sozinha, e o do botão começa vazio', async () => {
    const api = simulateApi(AUDITOR_PERMISSIONS);
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
    const { user, queryClient } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key='));

    act(() => {
      queryClient.setQueryData(['session'], session(OPERATOR_PERMISSIONS));
    });
    const button = await screen.findByRole('button', { name: 'Simular cascata' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(button);

    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('');
  });

  it('?key= num estado global é ignorado', async () => {
    start();
    renderScreen(
      <MemoryRouter initialEntries={[`/states/${BUDGET_ID}?key=${encodeURIComponent('{"cliente_id":"1"}')}`]}>
        <StateDetail stateId={BUDGET_ID} />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Orçamento da campanha' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

/** The module's wiring: the location comes from the path and every change of location is a navigation. */
function RoutedStates() {
  const location = useLocation();
  const navigate = useNavigate();
  return <States location={statesLocation(location.pathname)} onLocationChange={(next) => void navigate(statesPath(next))} />;
}

describe('simular a cascata aberta pelo ?key=', () => {
  it('enviar a simulação leva à tela da cascata e a rota fica nela (a limpeza do key não a desfaz)', async () => {
    startCap();
    const api = simulateApi();
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
    api.respond(`GET /v1/states/${CAP_ID}/applications`, page(budgetApplications()));
    api.respond(`POST /v1/states/${CAP_ID}/cascade-simulations`, json({ ...pendingSimulation(), state_id: CAP_ID, key: { cliente_id: '11' } }, 202));
    api.respond(`GET /v1/cascade-simulations/${pendingSimulation().id}`, json({ ...pendingSimulation(), state_id: CAP_ID }));
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <RoutedStates />
        <Address />
      </MemoryRouter>,
    );

    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    await user.click(await within(dialog).findByRole('combobox', { name: 'Execução de partida' }));
    await user.click((await screen.findAllByRole('option'))[0]!);
    await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
    await user.paste('200,00');
    await user.click(within(dialog).getByRole('button', { name: 'Simular cascata' }));

    await waitFor(() =>
      expect(screen.getByLabelText('Endereço')).toHaveTextContent(`/states/${CAP_ID}/cascades/${pendingSimulation().id}`),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key=');
  });
});

function BackButton() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      Voltar do navegador
    </button>
  );
}

function pendingCascadeApi() {
  const api = simulateApi();
  api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
  api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
  api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
  api.respond(`GET /v1/states/${CAP_ID}/applications`, page(budgetApplications()));
  api.respond(`POST /v1/states/${CAP_ID}/cascade-simulations`, json({ ...pendingSimulation(), state_id: CAP_ID, key: { cliente_id: '11' } }, 202));
  api.respond(`GET /v1/cascade-simulations/${pendingSimulation().id}`, json({ ...pendingSimulation(), state_id: CAP_ID }));
}

async function sendSimulation(user: ReturnType<typeof renderScreen>['user']) {
  const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
  await user.click(await within(dialog).findByRole('combobox', { name: 'Execução de partida' }));
  await user.click((await screen.findAllByRole('option'))[0]!);
  await user.click(within(dialog).getByLabelText('Valor antes desta execução'));
  await user.paste('200,00');
  await user.click(within(dialog).getByRole('button', { name: 'Simular cascata' }));
}

/** Gives the test the `navigate` of the router, to follow a link that is behind a modal dialog. */
function Navigator({ holder }: { holder: { current: NavigateFunction | undefined } }) {
  holder.current = useNavigate();
  return null;
}

describe('a segunda chave pelo endereço', () => {
  it('com o diálogo da cascata aberto, a chave nova passa a valer nos campos', async () => {
    startCap();
    const navigation: { current: NavigateFunction | undefined } = { current: undefined };
    renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Navigator holder={navigation} />
      </MemoryRouter>,
    );
    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');

    await act(async () => {
      await navigation.current!(keyAddress({ cliente_id: '22' }));
    });

    await waitFor(() =>
      expect(within(within(screen.getByRole('dialog')).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('22'),
    );
  });

  it.each([
    ['a nota do erro', () => problem(500, 'internal_error', { detail: 'O servidor falhou.' }), 'O servidor falhou.'],
    ['o erro do campo da chave', () => problem(422, 'invalid_data', { fields: { key: 'A chave não tem valor neste estado.' } }), 'A chave não tem valor neste estado.'],
  ])('com um erro de envio na tela, a chave nova troca os campos e tira %s; o erro do envio seguinte aparece', async (_name, refusal, message) => {
    const api = startCap();
    api.respond(`POST /v1/states/${CAP_ID}/cascade-simulations`, refusal);
    const navigation: { current: NavigateFunction | undefined } = { current: undefined };
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Navigator holder={navigation} />
      </MemoryRouter>,
    );
    await sendSimulation(user);
    const dialog = screen.getByRole('dialog', { name: 'Simular cascata' });
    expect(await within(dialog).findByText(message)).toBeInTheDocument();

    await act(async () => {
      await navigation.current!(keyAddress({ cliente_id: '22' }));
    });

    await waitFor(() => expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('22'));
    expect(within(dialog).queryByText(message)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Simular cascata' }));
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(api.callsTo(`POST /v1/states/${CAP_ID}/cascade-simulations`)).toHaveLength(2);
  });

  it('durante o envio a chave nova é descartada: o que está sendo enviado não muda, e ela não volta depois', async () => {
    let release: (response: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const api = simulateApi();
    api.respond(`GET /v1/states/${CAP_ID}`, json(cap()));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page(CAP_VALUES));
    api.respond(`GET /v1/states/${CAP_ID}/applications`, page(budgetApplications()));
    api.respond(`POST /v1/states/${CAP_ID}/cascade-simulations`, () => held);
    api.respond(`GET /v1/cascade-simulations/${pendingSimulation().id}`, json({ ...pendingSimulation(), state_id: CAP_ID }));
    const navigation: { current: NavigateFunction | undefined } = { current: undefined };
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Navigator holder={navigation} />
      </MemoryRouter>,
    );
    await sendSimulation(user);
    await waitFor(() => expect(api.callsTo(`POST /v1/states/${CAP_ID}/cascade-simulations`)).toHaveLength(1));

    await act(async () => {
      await navigation.current!(keyAddress({ cliente_id: '22' }));
    });

    const dialog = screen.getByRole('dialog', { name: 'Simular cascata' });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');
    release(json({ ...pendingSimulation(), state_id: CAP_ID, key: { cliente_id: '11' } }, 202));
    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 })).toBeInTheDocument();
    expect(await api.callsTo(`POST /v1/states/${CAP_ID}/cascade-simulations`)[0]!.json()).toMatchObject({ key: { cliente_id: '11' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com a tela da simulação aberta, a chave espera: ao voltar para o estado o diálogo abre com ela', async () => {
    pendingCascadeApi();
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[`${keyAddress({ cliente_id: '11' })}&cascade=${pendingSimulation().id}`]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: 'Voltar para o estado' }, { timeout: 4000 }));

    const dialog = await screen.findByRole('dialog', { name: 'Simular cascata' }, { timeout: 4000 });
    expect(within(within(dialog).getByRole('group', { name: 'Chave' })).getByLabelText('cliente_id')).toHaveValue('11');
    expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key=');
  });
});

describe('o Voltar do navegador depois do ?key=', () => {
  it('da simulação volta ao estado, sem abrir o diálogo de novo', async () => {
    pendingCascadeApi();
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[`/states/${CAP_ID}`, keyAddress({ cliente_id: '11' })]} initialIndex={1}>
        <RoutedStates />
        <BackButton />
        <Address />
      </MemoryRouter>,
    );

    await sendSimulation(user);
    await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 });

    await user.click(screen.getByRole('button', { name: 'Voltar do navegador' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).toHaveTextContent(`/states/${CAP_ID}`);
    expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key=');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a simulação sem rota que a guarde (sem onOpenCascade)', () => {
  it('a tela abre a simulação sozinha, e "Voltar para o estado" volta ao estado, sem o diálogo', async () => {
    pendingCascadeApi();
    const { user } = renderScreen(
      <MemoryRouter initialEntries={[keyAddress({ cliente_id: '11' })]}>
        <StateDetail stateId={CAP_ID} />
        <Address />
      </MemoryRouter>,
    );

    await sendSimulation(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Simulação de cascata' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key=');

    await user.click(screen.getByRole('button', { name: 'Voltar para o estado' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Teto por cliente' }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Endereço')).not.toHaveTextContent('key=');
  });
});

describe('endereço da tela do estado', () => {
  it('lê e monta o ?cascade=', () => {
    expect(readStateAddress('?cascade=abc')).toEqual({ cascadeId: 'abc' });
    expect(readStateAddress('?cascade=')).toEqual({});
    expect(readStateAddress('')).toEqual({});
    expect(stateSearch({ cascadeId: 'a b' })).toBe('?cascade=a+b');
    expect(stateSearch({})).toBe('');
    expect(readStateAddress(stateSearch({ key: { a: '1' } }))).toEqual({ key: { a: '1' } });
    expect(readStateAddress('?key=%7Bruim')).toEqual({});
  });
});
