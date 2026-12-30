import { act, screen, waitFor, within } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  OPERATOR_PERMISSIONS,
  completed,
  execution,
  json,
  problem,
  renderScreen,
  session,
  simulateApi,
  type SimulatedApi,
} from '../api/executions.test-support';
import { ExecutionPanel } from '.';

type Dependent = Schemas['ExecutionDependent'];
type Listing = Schemas['ExecutionDependentList'];

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d01';
const NEWEST = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d09';
const DEPENDENTS = `GET /v1/executions/${ID}/dependents`;
const PROPAGATIONS = `POST /v1/executions/${ID}/propagations`;
const PERMISSIONS = [...OPERATOR_PERMISSIONS, 'executions.reprocess'];

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(PERMISSIONS);
  serve();
});

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function serve(partial: Parameters<typeof completed>[0] = {}) {
  api.respond(`GET /v1/executions/${ID}`, json(completed({ id: ID, ...partial })));
  api.respond(`GET /v1/executions/${ID}/records`, json({ items: [], next_cursor: null }));
}

function dependent(name: string, partial: Partial<Dependent> = {}): Dependent {
  return {
    workflow: { id: `wf-${name}`, name },
    base_execution: { id: `base-${name}`, mode: 'batch', status: 'completed' },
    parameters: {},
    delivered_version: 1,
    version: 2,
    origin_version: 2,
    uses_state: false,
    status: 'ready',
    reason: null,
    message: null,
    related_execution: null,
    related_workflow: null,
    also_runs: [],
    stays_behind: [],
    ...partial,
  };
}

function listing(items: Dependent[], partial: Partial<Listing> = {}): Listing {
  return {
    execution: { id: ID, workflow: { id: 'wf-a', name: 'Origem' }, version: 2 },
    result_expires_at: null,
    failed_records: 0,
    removed_records: 0,
    items,
    next_cursor: null,
    ...partial,
  };
}

function dependents(...answers: (Listing | Response)[]) {
  api.respond(DEPENDENTS, ...answers.map((answer) => (answer instanceof Response ? answer : json(answer))));
}

const notPropagatable = () => problem(409, 'not_propagatable', { newest_execution: { id: NEWEST } });
const section = () => screen.findByRole('region', { name: 'Dependentes' });
const lines = async () => within(await within(await section()).findByRole('list', { name: 'Lista de dependentes' })).getAllByRole('listitem');
const action = () => screen.getByRole('button', { name: 'Reprocessar dependentes' });
const box = (name: string) => screen.getByRole('checkbox', { name: `Selecionar ${name}` });
const dialog = () => screen.findByRole('dialog');

function panel(props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
  return <ExecutionPanel executionId={ID} {...props} />;
}

/** The panel is on screen and every read it starts has been answered. */
async function settled() {
  await screen.findByRole('region', { name: 'Totais' });
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
}

describe('Painel da execução: seção Dependentes', () => {
  it.each([
    ['up_to_date', null, 'Já usa este resultado.', 'Em dia'],
    ['pending', 'reprocessing_pending', 'Já tem um reprocessamento pendente.', 'Pendente'],
    ['pending', 'dependent_running', 'Está rodando agora. Espere terminar.', 'Pendente'],
    ['blocked', 'no_published_version', 'Não tem versão publicada.', 'Impedido'],
    ['blocked', 'pins_other_version', 'Usa a v1; atualize a versão em B.', 'Impedido'],
    ['blocked', 'no_longer_uses', 'A versão publicada não usa mais este resultado.', 'Impedido'],
    ['blocked', 'result_not_available', 'O resultado desta execução não está mais guardado.', 'Impedido'],
    ['blocked', 'dependency_needs_execution', 'Execute a origem antes.', 'Impedido'],
    ['blocked', 'waits_for_dependent', 'Também usa C, que ainda está com o resultado anterior.', 'Impedido'],
    ['ready', null, null, 'Pronto'],
  ] as const)('%s (%s) mostra o estado e a mensagem da API; só o pronto tem caixa, desmarcada', async (status, reason, message, label) => {
    dependents(listing([dependent('B', { status, reason, message })]));
    renderScreen(panel());

    const [line] = await lines();
    expect(line).toHaveTextContent(label);
    if (message) expect(line).toHaveTextContent(message);
    if (status === 'ready') expect(box('B')).not.toBeChecked();
    else expect(within(line!).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it.each([
    [1, 2, 'Entregue com a v1; vai rodar a v2'],
    [2, 2, 'Entregue com a v2'],
    [1, null, 'Entregue com a v1'],
    [null, 3, 'Vai rodar a v3'],
  ])('versões entregue %s e publicada %s: "%s"', async (delivered_version, version, text) => {
    dependents(listing([dependent('B', { delivered_version, version })]));
    renderScreen(panel());

    expect(within((await lines())[0]!).getByText(text)).toBeInTheDocument();
  });

  it.each([
    [1, 1, '1 registro de Origem falhou: os registros que dependem dele ficam com a entrega anterior.', '1 registro saiu do resultado de Origem. Nos dependentes, ele conta como não encontrado.'],
    [2, 3, '2 registros de Origem falharam: os registros que dependem deles ficam com a entrega anterior.', '3 registros saíram do resultado de Origem. Nos dependentes, eles contam como não encontrados.'],
  ])('avisa sobre %i falha(s) e %i registro(s) que saíram', async (failed_records, removed_records, failed, removed) => {
    dependents(listing([dependent('B')], { failed_records, removed_records, result_expires_at: '2026-12-27T14:00:00Z' }));
    renderScreen(panel());

    const found = await section();
    expect(within(found).getByText(failed)).toBeInTheDocument();
    expect(within(found).getByText(removed)).toBeInTheDocument();
    expect(within(found).getByText(/^O resultado fica guardado até \d{2}\/12\/2026 às \d{2}:00\.$/)).toBeInTheDocument();
  });

  it('mostra parâmetros, "Usa Estado" e os avisos com um e com dois nomes', async () => {
    const workflow = (name: string) => ({ id: name, name });
    dependents(
      listing([
        dependent('B', {
          parameters: { periodo: { start: '2026-02-01', end: '2026-02-28' } },
          uses_state: true,
          also_runs: [workflow('D')],
          stays_behind: [workflow('E')],
        }),
        dependent('C', { also_runs: [workflow('D'), workflow('E')], stays_behind: [workflow('F'), workflow('G')] }),
      ]),
    );
    renderScreen(panel());

    const [first, second] = await lines();
    expect(first).toHaveTextContent('periodo: 01/02/2026 a 28/02/2026');
    expect(first).toHaveTextContent('Usa Estado');
    expect(first).toHaveTextContent('Também vai calcular D, sem entregar.');
    expect(first).toHaveTextContent('E continua com o resultado anterior.');
    expect(second).toHaveTextContent('Também vai calcular D e E, sem entregar.');
    expect(second).toHaveTextContent('F e G continuam com o resultado anterior.');
  });

  it('o nome é link só com onOpenWorkflow, e a execução relacionada tem "Abrir execução"', async () => {
    dependents(listing([dependent('B', { status: 'pending', related_execution: { id: NEWEST } })]));
    const onOpenWorkflow = vi.fn();
    const onOpenExecution = vi.fn();
    const { user } = renderScreen(panel({ onOpenWorkflow, onOpenExecution }));

    await user.click(within(await section()).getByRole('button', { name: 'B' }));
    expect(onOpenWorkflow).toHaveBeenCalledWith('wf-B');
    await user.click(screen.getByRole('button', { name: 'Abrir execução de B' }));
    expect(onOpenExecution).toHaveBeenCalledWith(NEWEST);
  });

  it('sem onOpenWorkflow o nome é texto', async () => {
    dependents(listing([dependent('B')]));
    renderScreen(panel());

    const found = await section();
    await lines();
    expect(within(found).getByText('B')).toBeInTheDocument();
    expect(within(found).queryByRole('button', { name: 'B' })).not.toBeInTheDocument();
  });

  it('sem executions.reprocess não há caixas, botão nem contagem', async () => {
    api = simulateApi(OPERATOR_PERMISSIONS);
    serve();
    dependents(listing([dependent('B')]));
    renderScreen(panel());

    const found = await section();
    await lines();
    expect(within(found).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(found).queryByRole('button', { name: 'Reprocessar dependentes' })).not.toBeInTheDocument();
    expect(within(found).queryByText(/selecionad/)).not.toBeInTheDocument();
  });

  it('o motivo fica ligado ao botão com zero e com 21 selecionados, e a contagem acompanha', async () => {
    dependents(listing(Array.from({ length: 21 }, (_, index) => dependent(`W${index}`))));
    const { user } = renderScreen(panel());
    await lines();

    expect(action()).toHaveAttribute('aria-disabled', 'true');
    expect(action()).toHaveAccessibleDescription('Selecione ao menos um dependente pronto.');
    await user.click(box('W0'));
    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
    expect(action()).not.toHaveAttribute('aria-disabled');
    for (let index = 1; index < 21; index += 1) await user.click(box(`W${index}`));
    expect(screen.getByText('21 selecionados')).toBeInTheDocument();
    expect(action()).toHaveAccessibleDescription('Selecione até 20 por vez.');
    await user.click(action());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('carregar mais pede pelo next_cursor e mantém a escolha', async () => {
    dependents(listing([dependent('B')], { next_cursor: 'c1' }), listing([dependent('C')]));
    const { user } = renderScreen(panel());
    await lines();
    await user.click(box('B'));
    await user.click(screen.getByRole('button', { name: 'Carregar mais dependentes' }));

    await waitFor(async () => expect(await lines()).toHaveLength(2));
    expect(box('B')).toBeChecked();
    expect(box('C')).not.toBeChecked();
    expect(new URL(api.callsTo(DEPENDENTS)[1]!.url).searchParams.get('cursor')).toBe('c1');
    expect(screen.queryByRole('button', { name: 'Carregar mais dependentes' })).not.toBeInTheDocument();
  });

  const created = (name: string) => ({ base_execution_id: `base-${name}`, execution: { id: `new-${name}` } });
  const refused = (name: string, related: string | null = null) => ({
    base_execution_id: `base-${name}`,
    code: 'reprocessing_pending',
    message: `Recusa de ${name}.`,
    related_execution: related ? { id: related } : null,
  });

  async function request(answer: Schemas['ExecutionPropagation'] | Response, props: Partial<Parameters<typeof ExecutionPanel>[0]> = {}) {
    dependents(listing([dependent('B'), dependent('C')]));
    api.respond(PROPAGATIONS, answer instanceof Response ? answer : json(answer, 202));
    const rendered = renderScreen(panel(props));
    await lines();
    await rendered.user.click(box('B'));
    await rendered.user.click(box('C'));
    await rendered.user.click(action());
    const open = await dialog();
    await rendered.user.click(within(open).getByRole('button', { name: 'Reprocessar dependentes' }));
    return { ...rendered, open };
  }

  it.each([
    ['parte recusada', { created: [created('B')], refused: [refused('C', 'pendente')] }, true, true],
    ['todas recusadas', { created: [], refused: [refused('B'), refused('C')] }, false, true],
    ['todas criadas', { created: [created('B'), created('C')], refused: [] }, true, false],
  ])('%s: mostra só os grupos com itens, anuncia o resultado e limpa a escolha', async (_case, answer, hasCreated, hasRefused) => {
    const { open } = await request(answer);

    const status = await within(open).findByRole('list', { name: hasCreated ? 'Reprocessamentos criados' : 'Não criados' });
    expect(status.closest('[role="status"]')).not.toBeNull();
    expect(within(open).queryByRole('heading', { name: 'Reprocessamentos criados' }) !== null).toBe(hasCreated);
    expect(within(open).queryByRole('heading', { name: 'Não criados' }) !== null).toBe(hasRefused);
    for (const item of answer.refused) expect(within(open).getByText(item.message)).toBeInTheDocument();
    // Behind the modal dialog, the boxes are hidden from the roles.
    const hidden = (name: string) => screen.getByRole('checkbox', { name: `Selecionar ${name}`, hidden: true });
    await waitFor(() => expect(hidden('B')).not.toBeChecked());
    expect(hidden('C')).not.toBeChecked();
    expect(await api.callsTo(PROPAGATIONS)[0]!.json()).toEqual({ execution_ids: ['base-B', 'base-C'] });
    await waitFor(() => expect(api.callsTo(DEPENDENTS).length).toBeGreaterThan(1));
    expect(api.callsTo(`GET /v1/executions/${ID}`).length).toBeGreaterThan(1);
  });

  it('o recusado leva ao pendente, e o criado à execução nova', async () => {
    const onOpenExecution = vi.fn();
    const { open, user } = await request({ created: [created('B')], refused: [refused('C', 'pendente')] }, { onOpenExecution });

    await user.click(await within(open).findByRole('button', { name: 'Abrir execução de C' }));
    expect(onOpenExecution).toHaveBeenCalledWith('pendente');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o diálogo lista os escolhidos com versões e avisos; pelo teclado, Voltar devolve o foco ao botão', async () => {
    dependents(listing([dependent('B', { also_runs: [{ id: 'd', name: 'D' }] })]));
    const { user } = renderScreen(panel());
    await lines();

    act(() => box('B').focus());
    await user.keyboard(' ');
    act(() => action().focus());
    await user.keyboard('{Enter}');
    const open = await dialog();
    expect(open).toHaveAccessibleName('Reprocessar 1 dependente?');
    expect(open).toHaveAccessibleDescription('O Fluxo simula primeiro. Nada é entregue sem a sua confirmação em cada um.');
    expect(open).toHaveTextContent('Entregue com a v1; vai rodar a v2');
    expect(open).toHaveTextContent('Também vai calcular D, sem entregar.');
    act(() => within(open).getByRole('button', { name: 'Voltar' }).focus());
    await user.keyboard('{Enter}');

    await waitFor(() => expect(action()).toHaveFocus());
    expect(box('B')).toBeChecked();
  });

  it.each([
    ['um erro da API', () => problem(422, 'invalid_data'), 'Texto do servidor para invalid_data.'],
    [
      'uma falha de rede',
      () => Promise.reject(new TypeError('offline')),
      'Não foi possível concluir agora. Tente de novo em instantes.',
    ],
  ])('%s fica no diálogo, sem perder a escolha', async (_case, answer, message) => {
    dependents(listing([dependent('B'), dependent('C')]));
    api.respond(PROPAGATIONS, answer);
    const { user } = renderScreen(panel());
    await lines();
    await user.click(box('B'));
    await user.click(box('C'));
    await user.click(action());
    const open = await dialog();
    expect(open).toHaveAccessibleName('Reprocessar 2 dependentes?');
    await user.click(within(open).getByRole('button', { name: 'Reprocessar dependentes' }));

    expect(await within(open).findByRole('alert')).toHaveTextContent(message);
    expect(within(within(open).getByRole('list', { name: 'Dependentes selecionados' })).getAllByRole('listitem')).toHaveLength(2);
    await user.click(within(open).getByRole('button', { name: 'Voltar' }));
    expect(box('B')).toBeChecked();
    expect(screen.getByText('2 selecionados')).toBeInTheDocument();
  });

  it('not_propagatable no pedido fecha o diálogo e mostra o texto com a execução mais nova', async () => {
    const onOpenExecution = vi.fn();
    const { user } = await request(notPropagatable(), { onOpenExecution });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const found = await section();
    expect(within(found).getByText('Texto do servidor para not_propagatable.')).toBeInTheDocument();
    expect(within(found).queryByRole('list')).not.toBeInTheDocument();
    await user.click(within(found).getByRole('button', { name: 'Abrir execução de Origem' }));
    expect(onOpenExecution).toHaveBeenCalledWith(NEWEST);
  });

  it.each([
    ['simulação', { mode: 'simulation' }],
    ['cálculo para outro workflow', { mode: 'dependency' }],
    ['abortada', { status: 'aborted' }],
    ['aguardando confirmação', { mode: 'reprocessing', status: 'awaiting_confirmation' }],
  ] as const)('%s: nenhuma busca de dependentes', async (_case, partial) => {
    api.respond(`GET /v1/executions/${ID}`, json(execution({ id: ID, status: 'completed', ...partial })));
    dependents(listing([dependent('B')]));
    renderScreen(panel());
    await settled();

    expect(api.callsTo(DEPENDENTS)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Dependentes' })).not.toBeInTheDocument();
  });

  it.each([
    ['lista vazia', () => json(listing([]))],
    ['primeiro 409 not_propagatable', notPropagatable],
  ])('%s: nenhuma seção', async (_case, answer) => {
    api.respond(DEPENDENTS, answer());
    renderScreen(panel());
    await settled();

    expect(api.callsTo(DEPENDENTS)).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Dependentes' })).not.toBeInTheDocument();
  });

  it('409 com a lista na tela troca a lista pelo texto e pelo link', async () => {
    dependents(listing([dependent('B', { status: 'pending' })]), notPropagatable());
    const { queryClient } = renderScreen(panel({ onOpenExecution: vi.fn() }));
    await lines();
    await act(() => queryClient.refetchQueries({ queryKey: ['executions', ID, 'dependents'] }));

    const found = await section();
    expect(await within(found).findByText('Texto do servidor para not_propagatable.')).toBeInTheDocument();
    expect(within(found).queryByRole('list')).not.toBeInTheDocument();
    expect(within(found).getByRole('button', { name: 'Abrir execução de Origem' })).toBeInTheDocument();
  });

  it('erro na primeira busca mostra só a nota, e Tentar de novo traz a lista', async () => {
    dependents(problem(403, 'no_permission'), listing([dependent('B')]));
    const { user } = renderScreen(panel());

    const found = await section();
    expect(within(found).getByRole('alert')).toHaveTextContent('Texto do servidor para no_permission.');
    expect(within(found).queryByRole('list')).not.toBeInTheDocument();
    await user.click(within(found).getByRole('button', { name: 'Tentar de novo' }));
    expect(await lines()).toHaveLength(1);
    expect(within(await section()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('erro numa atualização mantém a lista, com a nota', async () => {
    dependents(listing([dependent('B')]), problem(403, 'no_permission'));
    const { queryClient } = renderScreen(panel());
    await lines();
    await act(() => queryClient.refetchQueries({ queryKey: ['executions', ID, 'dependents'] }));

    expect(await within(await section()).findByRole('alert')).toHaveTextContent('Texto do servidor para no_permission.');
    expect(await lines()).toHaveLength(1);
  });

  const NO_PERMISSION = 'Você não tem permissão para reprocessar execuções neste tenant. Peça acesso a um Admin.';

  async function losePermission(queryClient: ReturnType<typeof renderScreen>['queryClient']) {
    api.respond('GET /v1/session', json(session(OPERATOR_PERMISSIONS)));
    await act(() => queryClient.refetchQueries());
  }

  it('sem a permissão com o diálogo aberto, o envio fica desabilitado e diz por quê', async () => {
    dependents(listing([dependent('B')]));
    const { user, queryClient } = renderScreen(panel());
    await lines();
    await user.click(box('B'));
    await user.click(action());
    const open = await dialog();
    await losePermission(queryClient);

    // The reason wraps the button in another element: looked up again.
    const send = () => within(open).getByRole('button', { name: 'Reprocessar dependentes' });
    await waitFor(() => expect(send()).toHaveAccessibleDescription(NO_PERMISSION));
    await user.click(send());
    expect(api.callsTo(PROPAGATIONS)).toHaveLength(0);
    await user.click(within(open).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Dependentes' }).contains(document.activeElement)).toBe(true));
  });

  it('sem a permissão durante o envio, o diálogo continua e mostra a resposta', async () => {
    let answer!: (response: Response) => void;
    dependents(listing([dependent('B')]));
    api.respond(PROPAGATIONS, () => new Promise<Response>((resolve) => (answer = resolve)));
    const { user, queryClient } = renderScreen(panel());
    await lines();
    await user.click(box('B'));
    await user.click(action());
    const open = await dialog();
    await user.click(within(open).getByRole('button', { name: 'Reprocessar dependentes' }));
    await losePermission(queryClient);
    expect(open).toBeInTheDocument();

    await act(async () => answer(json({ created: [created('B')], refused: [] }, 202)));
    expect(await within(open).findByRole('list', { name: 'Reprocessamentos criados' })).toBeInTheDocument();
  });

  it('um erro do pedido também busca a lista e a execução de novo', async () => {
    const { open } = await request(problem(422, 'invalid_data'));
    await within(open).findByRole('alert');

    await waitFor(() => expect(api.callsTo(DEPENDENTS).length).toBeGreaterThan(1));
    expect(api.callsTo(`GET /v1/executions/${ID}`).length).toBeGreaterThan(1);
  });

  it('um dependente repetido aparece uma vez só', async () => {
    dependents(listing([dependent('B'), dependent('B')]));
    const { user } = renderScreen(panel());
    expect(await lines()).toHaveLength(1);
    await user.click(box('B'));

    expect(screen.getByText('1 selecionado')).toBeInTheDocument();
  });

  const heading = () => screen.getByRole('heading', { name: 'Dependentes' }).parentElement;
  const reread = (queryClient: ReturnType<typeof renderScreen>['queryClient']) =>
    act(() => queryClient.refetchQueries({ queryKey: ['executions', ID, 'dependents'] }));

  it('"Carregar mais" na última página leva o foco ao primeiro item novo', async () => {
    dependents(listing([dependent('B')], { next_cursor: 'c1' }), listing([dependent('C')]));
    const { user } = renderScreen(panel());
    await lines();
    await user.click(screen.getByRole('button', { name: 'Carregar mais dependentes' }));

    await waitFor(async () => expect((await lines())[1]).toHaveFocus());
  });

  it('"Tentar de novo" que dá certo leva o foco ao título da seção', async () => {
    dependents(problem(403, 'no_permission'), listing([dependent('B')]));
    const { user } = renderScreen(panel());
    await user.click(within(await section()).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('a caixa focada de um item que deixa de ser pronto leva o foco ao título da seção', async () => {
    dependents(listing([dependent('B')]), listing([dependent('B', { status: 'up_to_date' })]));
    const { queryClient } = renderScreen(panel());
    await lines();
    act(() => box('B').focus());
    await reread(queryClient);

    await waitFor(() => expect(heading()).toHaveFocus());
  });

  it('a seção que some com o foco leva ao título do painel', async () => {
    dependents(listing([dependent('B')]), listing([]));
    const { queryClient } = renderScreen(panel());
    await lines();
    act(() => box('B').focus());
    await reread(queryClient);

    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveFocus());
  });

  it('quem já saiu da seção não tem o foco puxado de volta', async () => {
    dependents(listing([dependent('B')]), listing([dependent('B', { status: 'up_to_date' })]));
    const { queryClient } = renderScreen(panel());
    await lines();
    act(() => box('B').focus());
    await act(async () => box('B').blur());
    await reread(queryClient);
    await waitFor(() => expect(screen.queryByRole('checkbox')).not.toBeInTheDocument());

    expect(document.body).toHaveFocus();
  });

  it('fechar o diálogo com a lista relida vazia leva o foco ao título do painel', async () => {
    dependents(listing([dependent('B')]), listing([]));
    api.respond(PROPAGATIONS, json({ created: [created('B')], refused: [] }, 202));
    const { user } = renderScreen(panel());
    await lines();
    await user.click(box('B'));
    await user.click(action());
    const open = await dialog();
    await user.click(within(open).getByRole('button', { name: 'Reprocessar dependentes' }));
    await within(open).findByRole('list', { name: 'Reprocessamentos criados' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Dependentes', hidden: true })).not.toBeInTheDocument());
    await user.click(within(open).getAllByRole('button', { name: 'Fechar' })[0]!);

    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveFocus());
  });

  it('com item pendente busca a cada 30 s, nunca com a aba escondida; ao voltar, uma busca; o que deixou de ser pronto sai da escolha', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const pending = dependent('C', { status: 'pending' });
    dependents(
      listing([dependent('B'), pending]),
      listing([dependent('B', { status: 'pending' }), pending]),
      listing([dependent('B'), pending]),
    );
    const { user } = renderScreen(panel(), { advanceTimers: (ms) => vi.advanceTimersByTimeAsync(ms) });
    await lines();
    await user.click(box('B'));
    expect(api.callsTo(DEPENDENTS)).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(api.callsTo(DEPENDENTS)).toHaveLength(2);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    act(() => focusManager.setFocused(false));
    await act(() => vi.advanceTimersByTimeAsync(90_000));
    expect(api.callsTo(DEPENDENTS)).toHaveLength(2);

    await act(async () => {
      focusManager.setFocused(true);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(api.callsTo(DEPENDENTS)).toHaveLength(3);
    expect(box('B')).not.toBeChecked();
  });

  it('sem item pendente não há busca periódica', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    dependents(listing([dependent('B'), dependent('C', { status: 'blocked' })]));
    renderScreen(panel());
    await lines();
    await act(() => vi.advanceTimersByTimeAsync(90_000));

    expect(api.callsTo(DEPENDENTS)).toHaveLength(1);
  });
});
