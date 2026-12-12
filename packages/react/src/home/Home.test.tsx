import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../api';
import { FluxoRoot } from '../design-system';
import { NEEDS_ACTION_KEY } from '../notifications';
import { currentSession, replaceSessionInCache } from '../session';
import { Home, type HomeScreenProps } from '.';

// Browser features jsdom lacks and Radix uses (the "Novo workflow" dialog).
if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
const prototype = Element.prototype as Element & {
  hasPointerCapture?: (id: number) => boolean;
  setPointerCapture?: (id: number) => void;
  releasePointerCapture?: (id: number) => void;
  scrollIntoView?: () => void;
};
prototype.hasPointerCapture ??= () => false;
prototype.setPointerCapture ??= () => {};
prototype.releasePointerCapture ??= () => {};
prototype.scrollIntoView ??= () => {};

/** Local noon: the relative times ("há 2 h") never cross midnight, whatever the real hour is. */
const NOW = new Date(2026, 11, 10, 12, 0, 0);

beforeEach(() => {
  // Only Date is faked, so the async helpers of Testing Library keep their real timers.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const TENANT = { id: '20000000-0000-0000-0000-000000000001', name: 'Distribuidora Exemplo' };
const ANA = { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' };

function sessionOf(permissions: string[]): Schemas['Session'] {
  return { user: { ...ANA, email: 'ana@exemplo.com' }, tenants: [TENANT], current_tenant: TENANT, permissions };
}

const EDITOR = ['workflows.view', 'workflows.edit'];
const VIEWER = ['workflows.view'];

function workflow(name: string, id: string, problems = 0, blocks = 3): Schemas['WorkflowSummary'] {
  const when = '2026-11-18T14:05:00Z';
  return {
    id,
    name,
    objective: null,
    kind: 'batch',
    updated_at: when,
    updated_by: ANA,
    draft: { revision: 2, updated_at: when, updated_by: ANA, node_count: blocks, problem_count: problems },
    published_version: null,
    open_version: null,
  };
}

const SCORING = workflow('Pontuação de exemplo', '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f');
const BONUS = workflow('Bônus de metas', '0e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b', 2, 1);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'Erro', status, detail: 'Texto do servidor.', code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

type Routes = Record<string, (request: Request) => Response | Promise<Response>>;

function simulate(permissions: string[], routes: Routes = {}) {
  const calls: Request[] = [];
  const all: Routes = { 'GET /v1/session': () => json(sessionOf(permissions)), ...routes };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      calls.push(request.clone());
      const route = `${request.method} ${new URL(request.url).pathname}`;
      return all[route]?.(request) ?? problem(404, 'not_found');
    }),
  );
  return { calls: (route: string) => calls.filter((request) => `${request.method} ${new URL(request.url).pathname}` === route) };
}

function open(props: HomeScreenProps = {}) {
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl="https://api.teste">
        <QueryClientProvider client={queryClient}>
          <Home {...props} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, queryClient };
}

/** The module is `width` px wide (the root `.fc-root`): below 1180 the screen is narrow. */
function moduleWidth(width: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { width: this.classList.contains('fc-root') ? width : 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} };
  });
}

const recent = () => screen.findByRole('region', { name: 'Workflows recentes' });

describe('Início, workflows recentes', () => {
  it('mostra os workflows recentes com os dados reais, pedindo só 6', async () => {
    const api = simulate(EDITOR, { 'GET /v1/workflows': () => json({ items: [SCORING, BONUS], next_cursor: null }) });
    open();

    const section = await recent();
    expect(await within(section).findByText('Pontuação de exemplo')).toBeInTheDocument();
    expect(within(section).getByText('Bônus de metas')).toBeInTheDocument();
    expect(within(section).getByText('Rascunho · 3 blocos')).toBeInTheDocument();
    expect(within(section).getByText('Rascunho · 1 bloco')).toBeInTheDocument();
    expect(within(section).getByText('2 problemas')).toBeInTheDocument();
    expect(within(section).getAllByText(/editado por Ana Souza/)).toHaveLength(2);
    expect(screen.getByText('2 workflows recentes')).toBeInTheDocument();
    expect(new URL(api.calls('GET /v1/workflows')[0]!.url).searchParams.get('limit')).toBe('6');
  });

  it('o nome abre a Visão geral e "Ver todos" abre a lista', async () => {
    simulate(EDITOR, { 'GET /v1/workflows': () => json({ items: [SCORING], next_cursor: null }) });
    const onOpenWorkflow = vi.fn();
    const onOpenWorkflows = vi.fn();
    const { user } = open({ onOpenWorkflow, onOpenWorkflows });

    await user.click(await screen.findByRole('button', { name: 'Pontuação de exemplo' }));
    expect(onOpenWorkflow).toHaveBeenCalledWith(SCORING.id);
    await user.click(screen.getByRole('button', { name: 'Ver todos os workflows' }));
    expect(onOpenWorkflows).toHaveBeenCalledTimes(1);
  });

  it('sem workflows, mostra o estado vazio com Novo workflow', async () => {
    simulate(EDITOR, { 'GET /v1/workflows': () => json({ items: [], next_cursor: null }) });
    open();

    const section = await recent();
    expect(await within(section).findByText('Nenhum workflow ainda')).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Novo workflow' })).toBeEnabled();
  });

  it('enquanto carrega, mostra o esqueleto anunciado', async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => (release = resolve));
    simulate(EDITOR, { 'GET /v1/workflows': () => pending });
    open();
    expect(await screen.findByText('Carregando workflows recentes')).toBeInTheDocument();
    release(json({ items: [SCORING], next_cursor: null }));
    expect(await screen.findByText('Pontuação de exemplo')).toBeInTheDocument();
  });

  it('com a lista falhando, diz o que houve e oferece Tentar de novo', async () => {
    let fails = true;
    simulate(EDITOR, {
      'GET /v1/workflows': () => (fails ? problem(500, 'internal_error') : json({ items: [SCORING], next_cursor: null })),
    });
    const { user } = open();

    expect(await screen.findByText('Não foi possível carregar os workflows')).toBeInTheDocument();
    fails = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Pontuação de exemplo')).toBeInTheDocument();
  });

  it('sem permissão na lista, diz isso e não oferece Tentar de novo', async () => {
    simulate(VIEWER, { 'GET /v1/workflows': () => problem(403, 'no_permission') });
    open();
    expect(await screen.findByText('Você não tem permissão para ver os workflows deste cliente.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });
});

describe('Início, por permissão', () => {
  it('quem só vê workflows tem Novo workflow desabilitado com o motivo', async () => {
    simulate(VIEWER, { 'GET /v1/workflows': () => json({ items: [SCORING], next_cursor: null }) });
    open();

    await screen.findByText('Pontuação de exemplo');
    const button = screen.getByRole('button', { name: 'Novo workflow' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Você não tem permissão para criar workflows');
  });

  it('quem não tem workflows.view não vê a seção nem Novo workflow, e a API não é consultada', async () => {
    const api = simulate(['connections.view']);
    open();

    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Execuções recentes' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Workflows recentes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo workflow' })).not.toBeInTheDocument();
    expect(api.calls('GET /v1/workflows')).toHaveLength(0);
  });

  it('mantém "Precisa de você" e "Execuções recentes" com os estados vazios', async () => {
    simulate(EDITOR, { 'GET /v1/workflows': () => json({ items: [SCORING], next_cursor: null }) });
    open();

    const needs = await screen.findByRole('region', { name: 'Precisa de você' });
    expect(within(needs).getByText('Nada precisa de você agora')).toBeInTheDocument();
    const executions = screen.getByRole('region', { name: 'Execuções recentes' });
    expect(within(executions).getByText('Nenhuma execução ainda')).toBeInTheDocument();
    const run = within(executions).getByRole('button', { name: 'Executar lote' });
    expect(run).toHaveAttribute('aria-disabled', 'true');
    expect(run).toHaveAccessibleDescription('Disponível quando houver um workflow publicado');
  });
});

describe('Início, Novo workflow', () => {
  it('cria o workflow, abre a Visão geral dele e atualiza a lista', async () => {
    let items = [SCORING];
    const created = { ...BONUS, created_at: BONUS.updated_at, created_by: ANA };
    const api = simulate(EDITOR, {
      'GET /v1/workflows': () => json({ items, next_cursor: null }),
      'POST /v1/workflows': () => {
        items = [BONUS, SCORING];
        return json(created, 201);
      },
    });
    const onOpenWorkflow = vi.fn();
    const { user } = open({ onOpenWorkflow });

    await screen.findByText('Pontuação de exemplo');
    await user.click(screen.getByRole('button', { name: 'Novo workflow' }));
    await user.type(await screen.findByRole('textbox', { name: /Nome/ }), 'Bônus de metas');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await vi.waitFor(() => expect(onOpenWorkflow).toHaveBeenCalledWith(BONUS.id));
    expect(api.calls('POST /v1/workflows')).toHaveLength(1);
    expect(await screen.findByText('Bônus de metas')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

const CARLA = { id: '7a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d', name: 'Carla Dias' };
const BRUNO = { id: '9b2c3d4e-5f6a-4b7c-9d8e-9f0a1b2c3d4e', name: 'Bruno Lima' };
const CAMPAIGN = { id: '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f', name: 'Campanha de referência — versões' };

function version(partial: Partial<Schemas['WorkflowVersion']> = {}): Schemas['WorkflowVersion'] {
  return {
    workflow_id: CAMPAIGN.id,
    workflow: CAMPAIGN,
    number: 2,
    status: 'in_review',
    message: 'Ajusta multiplicador de PE para 1,25',
    draft_revision: 31,
    base_version: 1,
    submitted_by: CARLA,
    submitted_at: new Date(NOW.getTime() - 2 * 3_600_000).toISOString(),
    decision: null,
    published_by: null,
    published_at: null,
    superseded_by: null,
    superseded_at: null,
    test_run: { ran_at: '2026-12-10T14:00:00Z', total: 5, passed: 5, failed: 0, invalid: 0 },
    test_changes: { total: 0, client_expected_changed: 0 },
    ...partial,
  };
}

const APPROVED = version({
  status: 'approved',
  decision: { kind: 'approved', by: BRUNO, at: new Date(NOW.getTime() - 30 * 60_000).toISOString(), reason: null },
});

const WORKFLOWS_ROUTE = { 'GET /v1/workflows': () => json({ items: [SCORING], next_cursor: null }) };
/** The section is drawn again when the session arrives, so each query looks it up anew. */
const needsRegion = () => screen.getByRole('region', { name: 'Precisa de você' });
const NO_ALERTS = { 'GET /v1/notifications': () => json({ items: [], next_cursor: null, unread_count: 0 }) };

describe('Início, Precisa de você: as versões aprovadas (E10-33)', () => {
  it('com versions.publish, mostra a aprovada com Publicar versão e quem aprovou', async () => {
    const api = simulate([...VIEWER, 'versions.publish'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/versions': () => json({ items: [APPROVED], next_cursor: null }),
    });
    const onOpenVersion = vi.fn();
    const { user } = open({ onOpenVersion });

    const row = (await screen.findByText('Campanha de referência — versões', { exact: false })).closest('li')!;
    expect(within(row).getByText('Aprovada')).toBeInTheDocument();
    expect(within(row).getByText('v2')).toBeInTheDocument();
    expect(within(row).getByText('aprovada por Bruno Lima há 30 min')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Revisar versão' })).not.toBeInTheDocument();
    expect(new URL(api.calls('GET /v1/versions')[0]!.url).searchParams.getAll('status')).toEqual(['approved']);

    await user.click(within(row).getByRole('button', { name: 'Publicar versão' }));
    expect(onOpenVersion).toHaveBeenCalledWith(CAMPAIGN.id, 2);
  });

  it('abaixo de 1180 px de largura do módulo, a versão mostra só o item e a ação, sem quem e quando', async () => {
    simulate([...VIEWER, 'versions.publish'], { ...WORKFLOWS_ROUTE, 'GET /v1/versions': () => json({ items: [APPROVED], next_cursor: null }) });
    moduleWidth(900);
    open({ onOpenVersion: vi.fn() });

    const row = (await screen.findByText('Campanha de referência — versões', { exact: false })).closest('li')!;
    expect(within(row).getByText('Aprovada')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    expect(within(row).queryByText('aprovada por Bruno Lima há 30 min')).not.toBeInTheDocument();
  });

  it('o Operador (sem versions.publish nem executions.view) vê o vazio e nenhuma lista é consultada', async () => {
    const api = simulate(EDITOR, WORKFLOWS_ROUTE);
    open();

    await screen.findByText('Pontuação de exemplo');
    expect(within(needsRegion()).getByText('Nada precisa de você agora')).toBeInTheDocument();
    expect(api.calls('GET /v1/versions')).toHaveLength(0);
    expect(api.calls('GET /v1/notifications')).toHaveLength(0);
  });

  it('quem aprova num papel sem executions.view continua vendo a versão em revisão, com Revisar versão', async () => {
    const api = simulate([...VIEWER, 'versions.approve'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/versions': () => json({ items: [version()], next_cursor: null }),
    });
    const onOpenVersion = vi.fn();
    const { user } = open({ onOpenVersion });

    const row = (await screen.findByText('enviada por Carla Dias há 2 h')).closest('li')!;
    expect(within(row).getByText('Em revisão')).toBeInTheDocument();
    expect(within(row).getByText('v2')).toBeInTheDocument();
    expect(new URL(api.calls('GET /v1/versions')[0]!.url).searchParams.getAll('status')).toEqual(['in_review']);
    // Without `executions.view` the alerts cannot be read: they are never asked.
    expect(api.calls('GET /v1/notifications')).toHaveLength(0);

    await user.click(within(row).getByRole('button', { name: 'Revisar versão' }));
    expect(onOpenVersion).toHaveBeenCalledWith(CAMPAIGN.id, 2);
  });

  it('quem aprova e publica sem executions.view vê a em revisão e a aprovada, numa consulta só', async () => {
    const api = simulate([...VIEWER, 'versions.approve', 'versions.publish'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/versions': () => json({ items: [version({ number: 3 }), APPROVED], next_cursor: null }),
    });
    open({ onOpenVersion: vi.fn() });

    expect(await screen.findByRole('button', { name: 'Revisar versão' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    expect(api.calls('GET /v1/versions')).toHaveLength(1);
    expect(new URL(api.calls('GET /v1/versions')[0]!.url).searchParams.getAll('status')).toEqual(['in_review', 'approved']);
  });

  it('quem aprova com executions.view recebe a revisão como alerta, e a lista de versões em revisão não é consultada', async () => {
    const api = simulate([...VIEWER, 'executions.view', 'versions.approve'], { ...WORKFLOWS_ROUTE, ...NO_ALERTS });
    open();

    await waitFor(() => expect(api.calls('GET /v1/notifications')).toHaveLength(1));
    expect(await within(needsRegion()).findByText('Nada precisa de você agora')).toBeInTheDocument();
    expect(api.calls('GET /v1/versions')).toHaveLength(0);
  });

  it('sem nada esperando, o vazio de hoje continua', async () => {
    simulate([...VIEWER, 'versions.publish'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/versions': () => json({ items: [], next_cursor: null }),
    });
    open();

    expect(await screen.findByText('Nada precisa de você agora')).toBeInTheDocument();
  });

  it('enquanto carrega, mostra o esqueleto anunciado', async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => (release = resolve));
    simulate([...VIEWER, 'versions.publish'], { ...WORKFLOWS_ROUTE, 'GET /v1/versions': () => pending });
    open({ onOpenVersion: vi.fn() });

    expect(await screen.findByText('Carregando o que precisa de você')).toBeInTheDocument();
    release(json({ items: [APPROVED], next_cursor: null }));
    expect(await screen.findByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    expect(await screen.findByText('aprovada por Bruno Lima há 30 min')).toBeInTheDocument();
  });

  it('com a lista falhando, diz o que houve e Tentar de novo carrega as versões', async () => {
    let fails = true;
    simulate([...VIEWER, 'versions.publish'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/versions': () => (fails ? problem(500, 'internal_error') : json({ items: [APPROVED], next_cursor: null })),
    });
    const { user } = open();

    expect(await screen.findByText('Não foi possível carregar as versões que esperam você')).toBeInTheDocument();
    fails = false;
    await user.click(within(needsRegion()).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('aprovada por Bruno Lima há 30 min')).toBeInTheDocument();
  });

  it('sem workflows.view, mesmo com versions.publish, não consulta as versões', async () => {
    const api = simulate(['versions.publish']);
    const { queryClient } = open();

    // Nothing visible tells the session arrived (without `workflows.view` there is no workflows section): waits for it in
    // the cache, because before that `hasPermission` is false for everything.
    await waitFor(() => expect(currentSession(queryClient)?.permissions).toEqual(['versions.publish']));
    expect(within(needsRegion()).getByText('Nada precisa de você agora')).toBeInTheDocument();
    expect(api.calls('GET /v1/versions')).toHaveLength(0);
  });

  it('com workflows.view e versions.publish, a mesma tela consulta as versões', async () => {
    const api = simulate([...VIEWER, 'versions.publish'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/versions': () => json({ items: [], next_cursor: null }),
    });
    open();

    await waitFor(() => expect(api.calls('GET /v1/versions')).toHaveLength(1));
  });
});

const EXECUTIONS_VIEWER = [...VIEWER, 'executions.view'];
const EXECUTION_IDS = ['6a7b8c9d-0e1f-4a2b-8c3d-000000000001', '6a7b8c9d-0e1f-4a2b-8c3d-000000000002'];

let alertSequence = 0;
/** A pending alert like the contract example; `partial` changes the kind and the texts. */
function pendingAlert(partial: Partial<Schemas['Notification']> = {}): Schemas['Notification'] {
  alertSequence += 1;
  const suffix = String(alertSequence).padStart(12, '0');
  return {
    id: `0f1a2b3c-4d5e-4f6a-8b7c-${suffix}`,
    kind: 'awaiting_decision',
    title: 'Execução aguarda decisão',
    detail: 'Campanha de referência — versões: a pré-validação encontrou campos vazios acima do limite.',
    created_at: new Date(NOW.getTime() - 5 * 60_000).toISOString(),
    read: false,
    workflow: CAMPAIGN,
    execution: { id: `6a7b8c9d-0e1f-4a2b-8c3d-${suffix}` },
    schedule: null,
    version_number: null,
    ...partial,
  };
}

/** One pending alert of each kind the API sends with `needs_action=true`, with the texts of the contract. */
function oneOfEachPending(): Schemas['Notification'][] {
  return [
    pendingAlert({ kind: 'awaiting_decision', title: 'Execução aguarda decisão', execution: { id: EXECUTION_IDS[0]! } }),
    pendingAlert({
      kind: 'pre_validation_alert',
      title: 'Alerta na pré-validação',
      detail: 'Campanha de referência — versões: a execução agendada seguiu com campos vazios acima do limite (cod_prod).',
      execution: { id: EXECUTION_IDS[1]! },
      created_at: new Date(NOW.getTime() - 2 * 3_600_000).toISOString(),
    }),
    pendingAlert({
      kind: 'version_submitted',
      title: 'Versão para revisão',
      detail: 'Versão 2 de Campanha de referência — versões enviada para revisão por Carla Dias.',
      execution: null,
      version_number: 2,
    }),
    pendingAlert({
      kind: 'reprocessing_awaiting_confirmation',
      title: 'Reprocessamento aguardando confirmação',
      detail: 'O reprocessamento de Campanha de referência — versões está pronto: 48 mudam, 552 iguais. Confirme até 18/12 às 06:02.',
    }),
    pendingAlert({
      kind: 'execution_delivery_stalled',
      title: 'Arquivo da execução atrasado',
      detail: 'O estado de Campanha de referência — versões foi aplicado, mas o arquivo ainda não foi gerado.',
    }),
  ];
}

function pendingPage(items: Schemas['Notification'][], nextCursor: string | null = null) {
  return json({ items, next_cursor: nextCursor, unread_count: items.filter((item) => !item.read).length });
}

describe('Início, Precisa de você: os alertas pendentes (E11-25)', () => {
  it('pede só os alertas com ação pendente, com executions.view', async () => {
    const api = simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, ...NO_ALERTS });
    open();

    await waitFor(() => expect(api.calls('GET /v1/notifications')).toHaveLength(1));
    expect(new URL(api.calls('GET /v1/notifications')[0]!.url).searchParams.get('needs_action')).toBe('true');
    expect(await screen.findByText('Nada precisa de você agora')).toBeInTheDocument();
  });

  it('mostra um item de cada tipo, com o ponto e o título, o detalhe, quando e a ação certa', async () => {
    const alerts = oneOfEachPending();
    simulate([...EXECUTIONS_VIEWER, 'versions.approve'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': () => pendingPage(alerts),
      'POST /v1/notifications/read': () => new Response(null, { status: 204 }),
    });
    const onOpenExecution = vi.fn();
    const onOpenVersion = vi.fn();
    const { user } = open({ onOpenExecution, onOpenVersion });

    await screen.findByText('Execução aguarda decisão');
    const rows = within(needsRegion()).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    const expected = [
      { title: 'Execução aguarda decisão', action: 'Decidir', when: 'há 5 min' },
      { title: 'Alerta na pré-validação', action: 'Ver alerta', when: 'há 2 h' },
      { title: 'Versão para revisão', action: 'Revisar versão', when: 'há 5 min' },
      { title: 'Reprocessamento aguardando confirmação', action: 'Confirmar entrega', when: 'há 5 min' },
      { title: 'Arquivo da execução atrasado', action: 'Ver execução', when: 'há 5 min' },
    ];
    expected.forEach((item, index) => {
      const row = within(rows[index]!);
      expect(row.getByText(item.title).closest('.fc-status')).toHaveClass('fc-status-amber');
      expect(row.getByText(alerts[index]!.detail)).toBeInTheDocument();
      expect(row.getByText(item.when)).toBeInTheDocument();
      const action = row.getByRole('button', { name: item.action });
      expect(action).toHaveAccessibleDescription(item.title);
    });

    await user.click(within(rows[0]!).getByRole('button', { name: 'Decidir' }));
    expect(onOpenExecution).toHaveBeenLastCalledWith(EXECUTION_IDS[0]);
    await user.click(within(rows[1]!).getByRole('button', { name: 'Ver alerta' }));
    expect(onOpenExecution).toHaveBeenLastCalledWith(EXECUTION_IDS[1]);
    await user.click(within(rows[2]!).getByRole('button', { name: 'Revisar versão' }));
    expect(onOpenVersion).toHaveBeenCalledWith(CAMPAIGN.id, 2);
    await user.click(within(rows[3]!).getByRole('button', { name: 'Confirmar entrega' }));
    expect(onOpenExecution).toHaveBeenLastCalledWith(alerts[3]!.execution!.id);
    await user.click(within(rows[4]!).getByRole('button', { name: 'Ver execução' }));
    expect(onOpenExecution).toHaveBeenLastCalledWith(alerts[4]!.execution!.id);
    expect(onOpenExecution).toHaveBeenCalledTimes(4);
  });

  it('uma página vazia com cursor (teto de varredura do back) não esconde os alertas: lê a seguinte, com o cursor', async () => {
    const [decision] = oneOfEachPending();
    let reads = 0;
    const api = simulate(EXECUTIONS_VIEWER, {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': () => {
        reads += 1;
        return reads === 1 ? pendingPage([], 'cursor-1') : pendingPage([decision!]);
      },
    });
    open({ onOpenExecution: vi.fn() });

    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    const urls = api.calls('GET /v1/notifications').map((request) => new URL(request.url).searchParams);
    expect(urls).toHaveLength(2);
    expect(urls[0]!.get('cursor')).toBeNull();
    expect(urls[1]!.get('cursor')).toBe('cursor-1');
    expect(urls[1]!.get('needs_action')).toBe('true');
  });

  it('segue o cursor no máximo 5 vezes: com todas as páginas vazias, para e diz que nada recente precisa de você', async () => {
    const api = simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage([], 'mais') });
    open({ onOpenAlerts: vi.fn() });

    await waitFor(() => expect(api.calls('GET /v1/notifications')).toHaveLength(5));
    expect(await screen.findByText('Nada recente precisa de você.')).toBeInTheDocument();
    expect(screen.queryByText('Nada precisa de você agora')).not.toBeInTheDocument();
    // Nothing more is asked after the fifth call.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.calls('GET /v1/notifications')).toHaveLength(5);
  });

  it('abaixo de 1180 px de largura do módulo, cada alerta mostra só o item e a ação, sem o detalhe nem o horário', async () => {
    const alerts = oneOfEachPending();
    simulate([...EXECUTIONS_VIEWER, 'versions.approve'], { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(alerts) });
    moduleWidth(900);
    open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });

    await screen.findByText('Execução aguarda decisão');
    const rows = within(needsRegion()).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(within(rows[0]!).getByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(within(rows[0]!).getByRole('button', { name: 'Decidir' })).toBeInTheDocument();
    expect(within(needsRegion()).queryByText(alerts[0]!.detail)).not.toBeInTheDocument();
    expect(within(needsRegion()).queryByText('há 5 min')).not.toBeInTheDocument();
    expect(within(needsRegion()).queryByText('há 2 h')).not.toBeInTheDocument();
  });

  it('abaixo de 1180 px, a linha do alerta diz de qual workflow é, e com a versão quando o alerta traz uma', async () => {
    const alerts = oneOfEachPending();
    simulate([...EXECUTIONS_VIEWER, 'versions.approve'], { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(alerts) });
    moduleWidth(900);
    open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });

    await screen.findByText('Execução aguarda decisão');
    const rows = within(needsRegion()).getAllByRole('listitem');
    // An alert of an execution: title, workflow and action; no version.
    expect(within(rows[0]!).getByText(CAMPAIGN.name)).toBeInTheDocument();
    expect(within(rows[0]!).queryByText('v2')).not.toBeInTheDocument();
    // An alert with a version number (the version submitted): the number goes with the name.
    expect(within(rows[2]!).getByText(CAMPAIGN.name)).toBeInTheDocument();
    expect(within(rows[2]!).getByText('v2')).toBeInTheDocument();
    expect(within(rows[0]!).getByRole('button', { name: 'Decidir' })).toHaveAccessibleDescription(`Execução aguarda decisão ${CAMPAIGN.name}`);
    expect(within(rows[2]!).getByRole('button', { name: 'Revisar versão' })).toHaveAccessibleDescription(`Versão para revisão ${CAMPAIGN.name} v2`);
  });

  it('abaixo de 1180 px, dois alertas do mesmo tipo se distinguem pelo workflow no nome acessível da ação', async () => {
    const alerts = [
      pendingAlert({ workflow: { id: CAMPAIGN.id, name: 'Campanha de referência — orçamento' }, execution: { id: EXECUTION_IDS[0]! } }),
      pendingAlert({ workflow: { id: CAMPAIGN.id, name: 'Campanha de referência — falhas' }, execution: { id: EXECUTION_IDS[1]! } }),
    ];
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(alerts) });
    moduleWidth(900);
    open({ onOpenExecution: vi.fn() });

    await screen.findAllByText('Execução aguarda decisão');
    const [first, second] = within(needsRegion()).getAllByRole('button', { name: 'Decidir' });
    expect(first).toHaveAccessibleDescription('Execução aguarda decisão Campanha de referência — orçamento');
    expect(second).toHaveAccessibleDescription('Execução aguarda decisão Campanha de referência — falhas');
  });

  it('a partir de 1180 px o alerta não mostra o workflow à parte e a ação só tem o título como descrição', async () => {
    const alerts = oneOfEachPending();
    simulate([...EXECUTIONS_VIEWER, 'versions.approve'], { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(alerts) });
    moduleWidth(1180);
    open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });

    await screen.findByText('Execução aguarda decisão');
    const rows = within(needsRegion()).getAllByRole('listitem');
    expect(within(rows[0]!).queryByText(CAMPAIGN.name)).not.toBeInTheDocument();
    expect(within(rows[2]!).queryByText('v2')).not.toBeInTheDocument();
    expect(within(rows[0]!).getByRole('button', { name: 'Decidir' })).toHaveAccessibleDescription('Execução aguarda decisão');
  });

  it('a partir de 1180 px o alerta continua com o detalhe e o horário', async () => {
    const alerts = oneOfEachPending();
    simulate([...EXECUTIONS_VIEWER, 'versions.approve'], { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(alerts) });
    moduleWidth(1180);
    open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });

    await screen.findByText('Execução aguarda decisão');
    expect(within(needsRegion()).getByText(alerts[0]!.detail)).toBeInTheDocument();
    expect(within(needsRegion()).getAllByText('há 5 min').length).toBeGreaterThan(0);
  });

  it('abrir um alerta pela ação marca como lido, como no sino, e pede de novo os pendentes', async () => {
    const [decision] = oneOfEachPending();
    const api = simulate(EXECUTIONS_VIEWER, {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': () => pendingPage([decision!]),
      'POST /v1/notifications/read': () => new Response(null, { status: 204 }),
    });
    const { user } = open({ onOpenExecution: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Decidir' }));
    await waitFor(() => expect(api.calls('POST /v1/notifications/read')).toHaveLength(1));
    expect(JSON.parse(await api.calls('POST /v1/notifications/read')[0]!.text())).toEqual({ ids: [decision!.id] });
    await waitFor(() => expect(api.calls('GET /v1/notifications')).toHaveLength(2));
  });

  it('mostra até 10 alertas e, com mais, Ver todos abre o sino', async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      pendingAlert({ title: `Execução aguarda decisão ${index + 1}` }),
    );
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(many) });
    const onOpenAlerts = vi.fn();
    const { user } = open({ onOpenExecution: vi.fn(), onOpenAlerts });

    await screen.findByText('Execução aguarda decisão 1');
    expect(within(needsRegion()).getAllByRole('listitem')).toHaveLength(10);
    expect(within(needsRegion()).queryByText('Execução aguarda decisão 11')).not.toBeInTheDocument();

    await user.click(within(needsRegion()).getByRole('button', { name: 'Ver todos' }));
    expect(onOpenAlerts).toHaveBeenCalledTimes(1);
  });

  it('com 10 ou menos e sem outra página, não oferece Ver todos; com outra página, oferece', async () => {
    const ten = Array.from({ length: 10 }, (_, index) => pendingAlert({ title: `Pendência ${index + 1}` }));
    let cursor: string | null = null;
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(ten, cursor) });
    const { queryClient } = open({ onOpenExecution: vi.fn(), onOpenAlerts: vi.fn() });

    await screen.findByText('Pendência 1');
    expect(within(needsRegion()).queryByRole('button', { name: 'Ver todos' })).not.toBeInTheDocument();

    cursor = 'c2';
    await queryClient.invalidateQueries({ queryKey: ['notifications', 'needs-action'] });
    expect(await screen.findByRole('button', { name: 'Ver todos' })).toBeInTheDocument();
  });

  it('sem quem abra o sino, os 10 primeiros aparecem sem Ver todos', async () => {
    const many = Array.from({ length: 11 }, () => pendingAlert());
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage(many) });
    open({ onOpenExecution: vi.fn() });

    await waitFor(() => expect(within(needsRegion()).getAllByRole('listitem')).toHaveLength(10));
    expect(within(needsRegion()).queryByRole('button', { name: 'Ver todos' })).not.toBeInTheDocument();
  });

  it('sem nenhum alerta pendente, o vazio de hoje continua', async () => {
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, ...NO_ALERTS });
    open();

    expect(await screen.findByText('Nada precisa de você agora')).toBeInTheDocument();
    expect(within(needsRegion()).queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('os alertas vêm antes das versões aprovadas, na mesma lista', async () => {
    const [decision] = oneOfEachPending();
    simulate([...EXECUTIONS_VIEWER, 'versions.publish'], {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': () => pendingPage([decision!]),
      'GET /v1/versions': () => json({ items: [APPROVED], next_cursor: null }),
    });
    open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });

    await screen.findByRole('button', { name: 'Publicar versão' });
    const rows = within(needsRegion()).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByRole('button', { name: 'Decidir' })).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
  });

  it('sem quem abra a execução, o alerta aparece sem a ação', async () => {
    const [decision] = oneOfEachPending();
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pendingPage([decision!]) });
    open();

    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(within(needsRegion()).queryByRole('button', { name: 'Decidir' })).not.toBeInTheDocument();
  });

  it('enquanto carrega, mostra o esqueleto anunciado', async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => (release = resolve));
    simulate(EXECUTIONS_VIEWER, { ...WORKFLOWS_ROUTE, 'GET /v1/notifications': () => pending });
    open({ onOpenExecution: vi.fn() });

    expect(await screen.findByText('Carregando o que precisa de você')).toBeInTheDocument();
    release(pendingPage([pendingAlert()]));
    expect(await screen.findByRole('button', { name: 'Decidir' })).toBeInTheDocument();
  });

  it('com a lista falhando, diz o que houve e Tentar de novo carrega os alertas', async () => {
    let fails = true;
    simulate(EXECUTIONS_VIEWER, {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': () => (fails ? problem(500, 'internal_error') : pendingPage([pendingAlert()])),
    });
    const { user } = open({ onOpenExecution: vi.fn() });

    expect(await screen.findByText('Não foi possível carregar os alertas que esperam você')).toBeInTheDocument();
    fails = false;
    await user.click(within(needsRegion()).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('button', { name: 'Decidir' })).toBeInTheDocument();
  });

  it('a ação se alcança pelo Tab e abre com Enter', async () => {
    const [decision] = oneOfEachPending();
    simulate(EXECUTIONS_VIEWER, {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': () => pendingPage([decision!]),
      'POST /v1/notifications/read': () => new Response(null, { status: 204 }),
    });
    const onOpenExecution = vi.fn();
    const { user } = open({ onOpenExecution });

    const action = await screen.findByRole('button', { name: 'Decidir' });
    action.focus();
    await user.keyboard('{Enter}');
    expect(onOpenExecution).toHaveBeenCalledWith(EXECUTION_IDS[0]);
  });
});

const PUBLISHER = [...VIEWER, 'versions.publish'];
const APPROVED_ROUTE = { 'GET /v1/versions': () => json({ items: [APPROVED], next_cursor: null }) };

describe('Início, Precisa de você: Procurar nos mais antigos', () => {
  const SEARCH = 'Procurar nos mais antigos';
  const noticeTitle = 'Não foi possível procurar nos alertas mais antigos';

  /** The reads of the alerts, in order: each answer is a function of the cursor the call carries (`null`: the first one). */
  function pages(answer: (cursor: string | null, read: number) => Response | Promise<Response>) {
    let read = 0;
    return {
      ...WORKFLOWS_ROUTE,
      'GET /v1/notifications': (request: Request) => {
        read += 1;
        return answer(new URL(request.url).searchParams.get('cursor'), read);
      },
    };
  }
  const cursors = (api: ReturnType<typeof simulate>) =>
    api.calls('GET /v1/notifications').map((request) => new URL(request.url).searchParams.get('cursor'));
  /**
   * A history of empty pages chained by `cursor-1`, `cursor-2`…: the first read (5 calls) ends with `cursor-5`, where the
   * search starts; the page of `cursor-5` has `found`.
   */
  const chain = (found: Schemas['Notification'][]) => (cursor: string | null) => {
    const position = cursor === null ? 0 : Number(cursor.slice('cursor-'.length));
    return pendingPage(position === 5 ? found : [], `cursor-${position + 1}`);
  };

  it('com a varredura esgotada e ainda com cursor, oferece o botão; sem cursor, a frase de hoje', async () => {
    simulate(EXECUTIONS_VIEWER, pages((_cursor, read) => pendingPage([], read < 5 ? `cursor-${read}` : 'cursor-5')));
    open({ onOpenAlerts: vi.fn() });

    expect(await screen.findByText('Nada recente precisa de você.')).toBeInTheDocument();
    expect(within(needsRegion()).getByRole('button', { name: SEARCH })).toBeEnabled();
    expect(screen.queryByText('Nada precisa de você agora')).not.toBeInTheDocument();
  });

  it('o clique lê mais 5 páginas a partir do cursor, e o que achou entra na lista; o foco vai para a caixa e o resultado é anunciado', async () => {
    const [decision, preValidation] = oneOfEachPending();
    const api = simulate(
      EXECUTIONS_VIEWER,
      pages((cursor, read) => {
        if (read <= 5) return pendingPage([], read < 5 ? `cursor-${read}` : 'cursor-5');
        return read === 8 ? pendingPage([decision!, preValidation!], 'cursor-8') : pendingPage([], `cursor-${read}`);
      }),
    );
    const { user } = open({ onOpenExecution: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));

    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(screen.getByText('Alerta na pré-validação')).toBeInTheDocument();
    // The cursor of the 6th call is the one the first read ended with; the search stops when it found a page, or after 5 reads.
    expect(cursors(api).slice(5)).toEqual(['cursor-5', 'cursor-6', 'cursor-7', 'cursor-8', 'cursor-9']);
    expect(screen.queryByRole('button', { name: SEARCH })).not.toBeInTheDocument();
    await waitFor(() => expect(needsRegion().querySelector('.fc-home-needs-focus')).toHaveFocus());
    expect(within(needsRegion()).getByRole('status')).toHaveTextContent('2 alertas encontrados nos mais antigos.');
  });

  it('enquanto lê, o botão fica ocupado e não manda outra leitura', async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const api = simulate(
      EXECUTIONS_VIEWER,
      pages(async (_cursor, read) => {
        if (read > 5) await held;
        return pendingPage([], read < 5 ? `cursor-${read}` : 'cursor-5');
      }),
    );
    const { user } = open({ onOpenAlerts: vi.fn() });
    const button = await screen.findByRole('button', { name: SEARCH });

    await user.click(button);
    await waitFor(() => expect(screen.getByRole('button', { name: SEARCH })).toHaveAttribute('aria-busy', 'true'));
    await user.click(screen.getByRole('button', { name: SEARCH }));
    expect(api.calls('GET /v1/notifications')).toHaveLength(6);
    release();

    await waitFor(() => expect(screen.getByRole('button', { name: SEARCH })).not.toHaveAttribute('aria-busy'));
  });

  /** Two clicks before the screen knows that a search started: the button is not busy yet for the second one. */
  async function clickTwice(button: HTMLElement) {
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
  }

  it('dois cliques no mesmo instante em Procurar nos mais antigos fazem uma busca só', async () => {
    let release: (response: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const api = simulate(EXECUTIONS_VIEWER, pages((_cursor, read) => (read <= 5 ? pendingPage([], `cursor-${read}`) : held)));
    const { queryClient } = open({ onOpenAlerts: vi.fn() });

    await clickTwice(await screen.findByRole('button', { name: SEARCH }));

    expect(queryClient.isMutating()).toBe(1);
    expect(api.calls('GET /v1/notifications')).toHaveLength(6);
    release(pendingPage([], null));
    expect(await screen.findByText('Nada precisa de você agora')).toBeInTheDocument();
  });

  it('dois cliques no mesmo instante em Tentar de novo fazem uma busca só', async () => {
    let release: (response: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const api = simulate(
      EXECUTIONS_VIEWER,
      pages((_cursor, read) => {
        if (read <= 5) return pendingPage([], `cursor-${read}`);
        return read === 6 ? problem(500, 'internal_error') : held;
      }),
    );
    const { user, queryClient } = open({ onOpenAlerts: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    expect(await screen.findByText(noticeTitle)).toBeInTheDocument();

    await clickTwice(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(queryClient.isMutating()).toBe(1);
    expect(api.calls('GET /v1/notifications')).toHaveLength(7);
    release(pendingPage([], null));
    expect(await screen.findByText('Nada precisa de você agora')).toBeInTheDocument();
  });

  it('nada de novo e ainda com cursor: a mesma frase e o botão, e o botão continua com o foco; nova busca segue do cursor novo', async () => {
    const api = simulate(EXECUTIONS_VIEWER, pages((_cursor, read) => pendingPage([], `cursor-${read}`)));
    const { user } = open({ onOpenAlerts: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));

    await waitFor(() => expect(api.calls('GET /v1/notifications')).toHaveLength(10));
    await waitFor(() => expect(screen.getByRole('button', { name: SEARCH })).not.toHaveAttribute('aria-busy'));
    expect(screen.getByText('Nada recente precisa de você.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SEARCH })).toHaveFocus();
    expect(within(needsRegion()).getByRole('status')).toHaveTextContent('Nenhum alerta pendente nesta busca. Ainda há alertas mais antigos.');

    await user.click(screen.getByRole('button', { name: SEARCH }));
    await waitFor(() => expect(api.calls('GET /v1/notifications')).toHaveLength(15));
    expect(cursors(api)[10]).toBe('cursor-10');
  });

  it('chegando ao fim do histórico sem achar nada, volta a dizer "Nada precisa de você agora" e o foco não se perde', async () => {
    simulate(EXECUTIONS_VIEWER, pages((_cursor, read) => pendingPage([], read < 5 ? `cursor-${read}` : read === 5 ? 'cursor-5' : null)));
    const { user } = open({ onOpenAlerts: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));

    expect(await screen.findByText('Nada precisa de você agora')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: SEARCH })).not.toBeInTheDocument();
    await waitFor(() => expect(needsRegion().querySelector('.fc-home-needs-focus')).toHaveFocus());
    expect(within(needsRegion()).getByRole('status')).toHaveTextContent('Nenhum alerta mais antigo precisa de você.');
  });

  it('se uma leitura falha: a nota e o Tentar de novo no lugar do botão; tentar de novo refaz as mesmas páginas', async () => {
    const [decision] = oneOfEachPending();
    let failing = true;
    const api = simulate(
      EXECUTIONS_VIEWER,
      pages((_cursor, read) => {
        if (read <= 5) return pendingPage([], read < 5 ? `cursor-${read}` : 'cursor-5');
        if (failing && read === 7) return problem(500, 'internal_error');
        return read === 6 ? pendingPage([], 'cursor-6') : pendingPage([decision!]);
      }),
    );
    const { user } = open({ onOpenExecution: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));

    expect(await screen.findByText(noticeTitle)).toBeInTheDocument();
    expect(screen.getByText('A lista não respondeu. Tente de novo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: SEARCH })).not.toBeInTheDocument();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(screen.queryByText(noticeTitle)).not.toBeInTheDocument();
    // The failed search kept nothing: the retry starts at the same cursor.
    expect(cursors(api).slice(5)).toEqual(['cursor-5', 'cursor-6', 'cursor-5']);
  });

  it('a atualização do primeiro trecho não apaga o que foi achado nem repete a varredura antiga', async () => {
    const [decision] = oneOfEachPending();
    const api = simulate(EXECUTIONS_VIEWER, pages(chain([decision!])));
    const { user, queryClient } = open({ onOpenExecution: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    const before = api.calls('GET /v1/notifications').length;

    await act(() => queryClient.invalidateQueries({ queryKey: NEEDS_ACTION_KEY, exact: true }));

    // The refresh reads the first scan again (the first cursor-less call and the ones that follow it) and nothing else.
    await waitFor(() => expect(api.calls('GET /v1/notifications').length).toBe(before + 5));
    expect(screen.getByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(cursors(api).slice(before)).toEqual([null, 'cursor-1', 'cursor-2', 'cursor-3', 'cursor-4']);
    expect(screen.queryByText('Nada recente precisa de você.')).not.toBeInTheDocument();
  });

  it('depois de uma busca, uma atualização do primeiro trecho não puxa o foco de volta para a caixa; a busca seguinte, ao terminar, ainda o leva', async () => {
    let state: 'empty' | 'ended' = 'empty';
    const api = simulate(
      EXECUTIONS_VIEWER,
      pages((_cursor, read) => {
        if (read <= 5) return pendingPage([], 'cursor-5');
        // The first search finds nothing and the history goes on; the second one reaches the end of it.
        return state === 'ended' ? pendingPage([], null) : pendingPage([], `cursor-${read}`);
      }),
    );
    const { user, queryClient } = open({ onOpenAlerts: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    await waitFor(() => expect(within(needsRegion()).getByRole('status')).toHaveTextContent('Nenhum alerta pendente nesta busca.'));
    // The person clicks on an empty area: the focus goes to the body.
    act(() => (document.activeElement as HTMLElement).blur());
    expect(document.body).toHaveFocus();
    const before = api.calls('GET /v1/notifications').length;

    await act(() => queryClient.invalidateQueries({ queryKey: NEEDS_ACTION_KEY, exact: true }));
    await waitFor(() => expect(api.calls('GET /v1/notifications').length).toBeGreaterThan(before));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    expect(document.body).toHaveFocus();

    state = 'ended';
    await user.click(screen.getByRole('button', { name: SEARCH }));
    await waitFor(() => expect(needsRegion().querySelector('.fc-home-needs-focus')).toHaveFocus());
  });

  it('duas buscas seguidas sem achar nada: a região de aviso esvazia enquanto a segunda lê, e a frase volta ao terminar', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    simulate(
      EXECUTIONS_VIEWER,
      pages(async (_cursor, read) => {
        if (read > 10) await gate;
        return pendingPage([], `cursor-${read}`);
      }),
    );
    const { user } = open({ onOpenAlerts: vi.fn() });
    const phrase = 'Nenhum alerta pendente nesta busca. Ainda há alertas mais antigos.';
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    await waitFor(() => expect(within(needsRegion()).getByRole('status')).toHaveTextContent(phrase));

    await user.click(screen.getByRole('button', { name: SEARCH }));

    // Same words as before: it is the empty region in between that makes the screen reader say them again.
    await waitFor(() => expect(within(needsRegion()).getByRole('status')).toBeEmptyDOMElement());
    release();
    await waitFor(() => expect(within(needsRegion()).getByRole('status')).toHaveTextContent(phrase));
  });

  it('sem a permissão de ver execuções, os alertas da primeira leitura saem da tela', async () => {
    const [decision] = oneOfEachPending();
    simulate(EXECUTIONS_VIEWER, { ...pages(() => pendingPage([decision!])), ...APPROVED_ROUTE });
    const { queryClient } = open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });
    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();

    // Still a person who publishes (so the section stays), but who cannot see the executions' alerts anymore.
    act(() => queryClient.setQueryData(['session'], sessionOf(PUBLISHER)));

    expect(await screen.findByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    expect(screen.queryByText('Execução aguarda decisão')).not.toBeInTheDocument();
  });

  it('sem a permissão de ver execuções, o que a busca achou e o aviso dela também saem da tela', async () => {
    const [decision] = oneOfEachPending();
    simulate(EXECUTIONS_VIEWER, { ...pages(chain([decision!])), ...APPROVED_ROUTE });
    const { user, queryClient } = open({ onOpenExecution: vi.fn(), onOpenVersion: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    expect(within(needsRegion()).getByRole('status')).toHaveTextContent('1 alerta encontrado nos mais antigos.');

    act(() => queryClient.setQueryData(['session'], sessionOf(PUBLISHER)));

    expect(await screen.findByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    expect(screen.queryByText('Execução aguarda decisão')).not.toBeInTheDocument();
    expect(within(needsRegion()).getByRole('status')).toBeEmptyDOMElement();
  });

  it('sem a permissão de ver execuções, a falha da busca também sai da tela', async () => {
    simulate(EXECUTIONS_VIEWER, {
      ...pages((_cursor, read) => (read <= 5 ? pendingPage([], `cursor-${read}`) : problem(500, 'internal_error'))),
      ...APPROVED_ROUTE,
    });
    const { user, queryClient } = open({ onOpenVersion: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    expect(await screen.findByText(noticeTitle)).toBeInTheDocument();

    // An Admin takes the permission away while the failure is on screen; the person still publishes versions.
    act(() => queryClient.setQueryData(['session'], sessionOf(PUBLISHER)));

    expect(await screen.findByRole('button', { name: 'Publicar versão' })).toBeInTheDocument();
    expect(screen.queryByText(noticeTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('trocar de tenant zera o que foi achado: a varredura recomeça do primeiro trecho', async () => {
    const [decision] = oneOfEachPending();
    const api = simulate(EXECUTIONS_VIEWER, pages(chain([decision!])));
    const { user, queryClient } = open({ onOpenExecution: vi.fn() });
    await user.click(await screen.findByRole('button', { name: SEARCH }));
    expect(await screen.findByText('Execução aguarda decisão')).toBeInTheDocument();
    const before = api.calls('GET /v1/notifications').length;

    const other = { id: '20000000-0000-0000-0000-000000000002', name: 'Outra Distribuidora' };
    await act(() => replaceSessionInCache(queryClient, { ...sessionOf(EXECUTIONS_VIEWER), tenants: [TENANT, other], current_tenant: other }));

    expect(await screen.findByText('Nada recente precisa de você.')).toBeInTheDocument();
    expect(screen.queryByText('Execução aguarda decisão')).not.toBeInTheDocument();
    expect(api.calls('GET /v1/notifications').length).toBeGreaterThan(before);
  });
});
