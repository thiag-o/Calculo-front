import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo, Reviews, type FluxoCalculoProps } from '.';
import type { FluxoEvent } from './events';
import { API, INTEGRATOR_PERMISSIONS, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// The epic 10 inside <FluxoCalculo> and on its own (F181): the item Revisões (sidebar and tabs, `workflows.view`), the routes of the
// versions and of the description, the screen of a version opened from Revisões, from the Início and from the bell, the audit tabs in
// the route, "Abrir catálogo" of the execution panel, the `version_published` event and the standalone `<Reviews>`. The screens have
// their own tests (`workflows/versions`, `reviews`, `audit/configuration`...); the whole flow on the simulated API is
// `e2e/support/versions-module.spec.ts`.

// The editor has its own tests; here it is only what the module hands to it on the `/workflows/:id/editor` route.
vi.mock('../editor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../editor')>()),
  Editor: ({
    workflowId,
    onOpenTests,
    onOpenVersion,
    renderTestTrace,
  }: {
    workflowId: string;
    onOpenTests?: () => void;
    onOpenVersion?: (number: number) => void;
    renderTestTrace?: unknown;
  }) => (
    <section aria-label="Editor de teste">
      <p>Editando {workflowId}</p>
      <p>{typeof renderTestTrace === 'function' ? 'com o trace do teste' : 'sem o trace do teste'}</p>
      <button type="button" onClick={onOpenTests}>
        Abrir em Testes
      </button>
      <button type="button" onClick={() => onOpenVersion?.(2)}>
        Abrir a versão 2
      </button>
    </section>
  ),
}));

const CARLA = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01', name: 'Carla Dias' };
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };
const WORKFLOW_ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01';
const WORKFLOW_NAME = 'Campanha de referência — versões';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';

const WORKFLOW: Schemas['Workflow'] = {
  id: WORKFLOW_ID,
  name: WORKFLOW_NAME,
  objective: 'Pontos da campanha de fevereiro por item vendido.',
  kind: 'batch',
  updated_at: '2026-12-10T13:40:00Z',
  updated_by: CARLA,
  draft: { revision: 31, updated_at: '2026-12-10T13:40:00Z', updated_by: CARLA, node_count: 9, problem_count: 0 },
  published_version: { number: 1, message: 'Primeira versão', published_at: '2026-12-09T15:00:00Z', published_by: BRUNO },
  open_version: null,
  created_at: '2026-12-09T09:45:00Z',
  created_by: BRUNO,
  test_case_count: 5,
};

function version(status: Schemas['WorkflowVersion']['status'], partial: Partial<Schemas['WorkflowVersion']> = {}): Schemas['WorkflowVersion'] {
  return {
    workflow_id: WORKFLOW_ID,
    workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
    number: 2,
    status,
    message: 'Ajusta multiplicador de PE para 1,25',
    draft_revision: 31,
    base_version: 1,
    submitted_by: CARLA,
    submitted_at: '2026-12-10T14:00:00Z',
    decision: null,
    published_by: null,
    published_at: null,
    superseded_by: null,
    superseded_at: null,
    test_run: { ran_at: '2026-12-10T14:00:00Z', total: 5, passed: 5, failed: 0, invalid: 0 },
    test_changes: { total: 1, client_expected_changed: 1 },
    ...partial,
  };
}

const IN_REVIEW = version('in_review');
const APPROVED = version('approved', {
  decision: { kind: 'approved', by: BRUNO, at: '2026-12-10T14:30:00Z', reason: null },
});
const PUBLISHED = version('published', {
  decision: { kind: 'approved', by: BRUNO, at: '2026-12-10T14:30:00Z', reason: null },
  published_by: BRUNO,
  published_at: '2026-12-10T15:00:00Z',
});

const EMPTY_RUN: Schemas['TestRun'] = {
  target: { kind: 'version', revision: 31, version: 2 },
  ran_at: '2026-12-10T14:00:00Z',
  summary: { total: 5, passed: 5, failed: 0, invalid: 0 },
  results: [],
};

const EMPTY_DIFF: Schemas['DescriptionDiff'] = { from: null, to: { kind: 'version', revision: 31, version: 2 }, changes: [], tests: [] };

const VIEWER = ['workflows.view', 'executions.view'];
const APPROVER = ['workflows.view', 'versions.approve', 'versions.publish', 'client_test_cases.edit', 'executions.view', 'connections.view'];
const AUDITOR = ['workflows.view', 'executions.view', 'audit.view', 'connections.view', 'traces.view'];
const WITHOUT_WORKFLOWS = INTEGRATOR_PERMISSIONS.filter((code) => code !== 'workflows.view' && code !== 'executions.view');

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function simulateApiWith(permissions: string[], versions: Schemas['WorkflowVersion'][] = [IN_REVIEW], extra: Parameters<typeof simulateApi>[0] = {}) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    'GET /v1/workflows': json({ items: [WORKFLOW], next_cursor: null }),
    [`GET /v1/workflows/${WORKFLOW_ID}`]: json(WORKFLOW),
    'GET /v1/versions': (request) => {
      const wanted = new URL(request.url).searchParams.getAll('status');
      return json({ items: versions.filter((item) => wanted.length === 0 || wanted.includes(item.status)), next_cursor: null });
    },
    [`GET /v1/workflows/${WORKFLOW_ID}/versions`]: json({ items: versions, next_cursor: null }),
    [`GET /v1/workflows/${WORKFLOW_ID}/versions/2`]: json(versions[0] ?? IN_REVIEW),
    [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/test-results`]: json(EMPTY_RUN),
    [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/diff`]: json(EMPTY_DIFF),
    'GET /v1/notifications': json({ items: [], next_cursor: null }),
    'GET /v1/schedules': json({ items: [], next_cursor: null }),
    ...extra,
  });
}

function renderScreen(props: Partial<FluxoCalculoProps> = {}) {
  const user = userEvent.setup({ delay: null });
  render(<FluxoCalculo apiUrl={API} navigation="url" {...props} />);
  return { user };
}

const mainNavigation = () => screen.getByRole('navigation', { name: 'Navegação principal' });
const menuLinks = () => within(mainNavigation()).getAllByRole('link').map((link) => link.textContent);
const tabs = () => screen.getByRole('tablist', { name: 'Telas do Fluxo de Cálculo' });
const SLOW = { timeout: 4000 };

describe('o item Revisões', () => {
  it('no casca, vem entre Estados e Auditoria, com workflows.view; sem ela, some e a rota não abre', async () => {
    simulateApiWith([...AUDITOR, 'states.view']);
    renderScreen();
    await screen.findByRole('heading', { level: 1, name: 'Início' }, SLOW);
    expect(menuLinks()).toEqual(['Início', 'Catálogo', 'Workflows', 'Execuções', 'Estados', 'Revisões', 'Auditoria']);
    cleanup();
    vi.unstubAllGlobals();

    window.history.replaceState(null, '', '/reviews');
    simulateApiWith(WITHOUT_WORKFLOWS);
    renderScreen();
    // The session has to be in before the absence counts: the module goes to the first allowed screen.
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' }, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Revisões' })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/home');
  });

  it('incorporado, é uma aba com workflows.view e abre a lista', async () => {
    simulateApiWith(VIEWER);
    renderScreen({ token: 'token-de-incorporacao', navigation: 'memory' });
    await screen.findByRole('tablist', { name: 'Telas do Fluxo de Cálculo' }, SLOW);
    expect(within(tabs()).getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Início', 'Workflows', 'Execuções', 'Revisões']);
    const user = userEvent.setup({ delay: null });
    await user.click(within(tabs()).getByRole('tab', { name: 'Revisões' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Revisões' }, SLOW)).toBeInTheDocument();
  });

  it('screen="reviews" abre as Revisões, e a linha abre a tela da versão pela rota do workflow', async () => {
    const api = simulateApiWith(APPROVER);
    const { user } = renderScreen({ screen: 'reviews' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Revisões' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/reviews');
    expect(within(mainNavigation()).getByRole('link', { name: 'Revisões' })).toHaveAttribute('aria-current', 'page');

    await user.click(await screen.findByRole('button', { name: /^Revisar versão/ }, SLOW));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Versão 2/ })).toBeInTheDocument(), SLOW);
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/versions/2`);
    expect(api.calls()).toContain(`GET /v1/workflows/${WORKFLOW_ID}/versions/2`);
  });
});

describe('Calcular na versão', () => {
  const DEFINITION = {
    schema_version: 1,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
    parameters: [],
    root: { batch_source: null, inputs: [{ name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 }], nodes: [], output: { fields: [{ name: 'pontos', variable: 'pontos' }] } },
  };
  const RUN = { status: 'ok', record_key: null, inputs: [], nodes: [], outputs: { pontos: '16.50' }, input_hash: 'sha256:aa', output_hash: 'sha256:bb', error: null, warnings: [] };

  it('a tela da versão abre o Calcular do editor com a versão, e a rodada vai para a rota da versão', async () => {
    const api = simulateApiWith([...APPROVER, 'simulations.run'], [IN_REVIEW], {
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`]: json({ draft_revision: 31, definition: DEFINITION }),
      [`POST /v1/workflows/${WORKFLOW_ID}/versions/2/unit-runs`]: json(RUN),
    });
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions/2`);
    const { user } = renderScreen();
    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }, SLOW), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    expect(await screen.findByText('Resultado do cálculo: ok', undefined, SLOW)).toBeInTheDocument();
    expect(api.calls()).toContain(`POST /v1/workflows/${WORKFLOW_ID}/versions/2/unit-runs`);
  });

  it('sem simulations.run nem workflows.edit, a seção Calcular não aparece', async () => {
    // The definition is simulated: without the rule, the form would be drawn from it.
    const api = simulateApiWith(APPROVER, [IN_REVIEW], {
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`]: json({ draft_revision: 31, definition: DEFINITION }),
    });
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions/2`);
    renderScreen();
    await screen.findByRole('heading', { level: 1, name: /Versão 2/ }, SLOW);
    expect(screen.queryByRole('textbox', { name: 'valor_item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Calcular' })).not.toBeInTheDocument();
    expect(api.calls()).not.toContain(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`);
  });
});

describe('o menu e as rotas do workflow', () => {
  it('o menu é Visão geral, Versões, Execuções, Testes e Descrição, e cada item abre a sua rota', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}`);
    simulateApiWith(VIEWER, [PUBLISHED], {
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/1/description`]: json({ target: { kind: 'version', revision: 12, version: 1 }, workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME }, objective: null, sections: [] }),
    });
    const { user } = renderScreen();
    await screen.findByRole('heading', { level: 1, name: WORKFLOW_NAME }, SLOW);
    expect(menuLinks()).toEqual(['Visão geral', 'Versões', 'Execuções', 'Testes', 'Descrição']);

    await user.click(within(mainNavigation()).getByRole('link', { name: 'Versões' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Versões' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/versions`);
    expect(within(mainNavigation()).getByRole('link', { name: 'Versões' })).toHaveAttribute('aria-current', 'page');

    await user.click(within(mainNavigation()).getByRole('link', { name: 'Descrição' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Descrição' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/description`);
  });

  it('um número que não é de versão abre a lista, e o editor recebe o caminho dos testes, o da versão e o trace do teste', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions/abc`);
    simulateApiWith(VIEWER);
    const { user } = renderScreen();
    expect(await screen.findByRole('heading', { level: 1, name: 'Versões' }, SLOW)).toBeInTheDocument();

    window.history.pushState(null, '', `/workflows/${WORKFLOW_ID}/editor`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(await screen.findByRole('region', { name: 'Editor de teste' }, SLOW)).toBeInTheDocument();
    expect(screen.getByText('com o trace do teste')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir a versão 2' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Versão 2/ })).toBeInTheDocument(), SLOW);
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/versions/2`);
  });

  it('o editor abre os Testes do workflow', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/editor`);
    simulateApiWith(VIEWER, [PUBLISHED], { [`GET /v1/workflows/${WORKFLOW_ID}/test-cases`]: json({ items: [], next_cursor: null }) });
    const { user } = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Abrir em Testes' }, SLOW));
    await waitFor(() => expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/tests`), SLOW);
    expect(await screen.findByRole('heading', { level: 1, name: /Testes/ }, SLOW)).toBeInTheDocument();
  });
});

describe('a tela da versão a partir do Início, do sino e da Auditoria', () => {
  it('sem workflows.view, o Início não oferece Revisar versão nem lê as versões', async () => {
    const api = simulateApiWith(['versions.approve', 'executions.view']);
    renderScreen();
    await screen.findByRole('navigation', { name: 'Navegação principal' }, SLOW);
    expect(screen.queryByRole('button', { name: /^Revisar versão/ })).not.toBeInTheDocument();
    expect(api.calls()).not.toContain('GET /v1/versions');
  });

  it('"Revisar versão" do Início leva à tela da versão; quem não vê workflows não vê o item', async () => {
    // Since E11-25 the version in review reaches who approves as a pending alert (`needs_action=true`).
    simulateApiWith(APPROVER, [IN_REVIEW], {
      'GET /v1/notifications': json({
        items: [
          {
            id: '0f1a2b3c-4d5e-4f6a-8b7c-8d9e0f1a2b10',
            kind: 'version_submitted',
            title: 'Versão para revisão',
            detail: 'Versão 2 de Campanha de referência — versões enviada para revisão por Carla Dias.',
            created_at: '2026-12-10T14:00:00Z',
            read: false,
            workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
            execution: null,
            schedule: null,
            version_number: 2,
          },
        ],
        next_cursor: null,
        unread_count: 1,
      }),
      'POST /v1/notifications/read': new Response(null, { status: 204 }),
    });
    const { user } = renderScreen();
    await user.click(await screen.findByRole('button', { name: /^Revisar versão/ }, SLOW));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Versão 2/ })).toBeInTheDocument(), SLOW);
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/versions/2`);
  });

  it('quem aprova num papel personalizado sem executions.view vê a versão em revisão no Início e a abre', async () => {
    const api = simulateApiWith(['workflows.view', 'versions.approve']);
    const { user } = renderScreen();
    await user.click(await screen.findByRole('button', { name: /^Revisar versão/ }, SLOW));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Versão 2/ })).toBeInTheDocument(), SLOW);
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/versions/2`);
    expect(api.calls()).not.toContain('GET /v1/notifications');
  });

  it('o alerta de versão do sino abre a tela da versão', async () => {
    simulateApiWith(VIEWER, [IN_REVIEW], {
      'GET /v1/notifications': json({
        items: [
          {
            id: '0f1a2b3c-4d5e-4f6a-8b7c-8d9e0f1a2b11',
            kind: 'version_submitted',
            title: 'Versão enviada para revisão',
            detail: 'Carla Dias enviou a versão 2 de Campanha de referência — versões.',
            created_at: '2026-12-10T14:00:00Z',
            read: false,
            workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
            execution: null,
            schedule: null,
            version_number: 2,
          },
        ],
        next_cursor: null,
      }),
    });
    const { user } = renderScreen();
    await user.click(await screen.findByRole('button', { name: /Alertas/ }, SLOW));
    await user.click(await screen.findByRole('button', { name: 'Abrir versão' }, SLOW));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Versão 2/ })).toBeInTheDocument(), SLOW);
    expect(window.location.pathname).toBe(`/workflows/${WORKFLOW_ID}/versions/2`);
  });

  it('a Auditoria tem as abas Acessos e Configuração nas rotas, e o endereço filtra pelo workflow', async () => {
    window.history.replaceState(null, '', `/audit/configuration?entity=workflow&entity_id=${WORKFLOW_ID}`);
    const api = simulateApiWith(AUDITOR, [IN_REVIEW], {
      'GET /v1/audit/configuration-events': json({ items: [], next_cursor: null }),
      'GET /v1/audit/access-events': json({ items: [], next_cursor: null }),
    });
    const { user } = renderScreen();
    expect(await screen.findByRole('heading', { level: 1, name: 'Auditoria' }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Configuração' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(api.calls()).toContain('GET /v1/audit/configuration-events'), SLOW);
    const asked = api.simulatedFetch.mock.calls.map(([request]) => new URL(request.url)).find((url) => url.pathname === '/v1/audit/configuration-events');
    expect(asked?.searchParams.get('entity_id')).toBe(WORKFLOW_ID);

    await user.click(screen.getByRole('tab', { name: 'Acessos' }));
    await waitFor(() => expect(window.location.pathname).toBe('/audit'), SLOW);
    expect(screen.getByRole('tab', { name: 'Acessos' })).toHaveAttribute('aria-selected', 'true');
  });

  it('um entity_id que não é um id no endereço não filtra a auditoria', async () => {
    window.history.replaceState(null, '', '/audit/configuration?entity=workflow&entity_id=abc');
    const api = simulateApiWith(AUDITOR, [IN_REVIEW], { 'GET /v1/audit/configuration-events': json({ items: [], next_cursor: null }) });
    renderScreen();
    expect(await screen.findByRole('heading', { level: 1, name: 'Auditoria' }, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(api.calls()).toContain('GET /v1/audit/configuration-events'), SLOW);
    const asked = api.simulatedFetch.mock.calls.map(([request]) => new URL(request.url)).find((url) => url.pathname === '/v1/audit/configuration-events');
    expect(asked?.searchParams.has('entity_id')).toBe(false);
  });

  it('sem audit.view, a lista de versões não oferece "Ver histórico na auditoria"', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions`);
    simulateApiWith(VIEWER, [PUBLISHED]);
    renderScreen();
    await screen.findByRole('heading', { level: 1, name: 'Versões' }, SLOW);
    expect(screen.queryByRole('button', { name: /Ver histórico na auditoria/ })).not.toBeInTheDocument();
  });

  it('"Ver histórico na auditoria" da lista de versões abre a configuração do workflow, só com audit.view', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions`);
    simulateApiWith(AUDITOR, [PUBLISHED], {
      'GET /v1/audit/configuration-events': json({ items: [], next_cursor: null }),
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/1/description`]: json({ target: { kind: 'version', revision: 12, version: 1 }, workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME }, objective: null, sections: [] }),
    });
    const { user } = renderScreen();
    await user.click(await screen.findByRole('button', { name: /Ver histórico na auditoria/ }, SLOW));
    await waitFor(() => expect(window.location.pathname).toBe('/audit/configuration'), SLOW);
    expect(window.location.search).toBe(`?entity=workflow&entity_id=${WORKFLOW_ID}`);
  });
});

describe('Abrir catálogo no painel da execução', () => {
  const ABORTED: Schemas['Execution'] = {
    parent_execution: null,
    propagated_from: null,
    dependencies: [],
    id: EXECUTION_ID,
    workflow_id: WORKFLOW_ID,
    workflow_name: WORKFLOW_NAME,
    draft_revision: 31,
    workflow_version: 2,
    component_overrides: null,
    mode: 'batch',
    status: 'aborted',
    abort_reason: { code: 'catalog_changed', message: 'A variável valor_item do dataset Campanha: itens mudou desde a versão 2.' },
    cancel_requested_at: null,
    next_retry_at: null,
    parameters: {},
    now: '2026-11-21T13:30:00Z',
    trace_level: 'standard',
    error_limit_percent: '5',
    triggered_by: BRUNO,
    schedule: null,
    created_at: '2026-11-21T13:30:00Z',
    started_at: '2026-11-21T13:30:01Z',
    data_read_at: null,
    finished_at: '2026-11-21T13:35:12Z',
    total_records: 1200,
    progress: { chunks_done: 0, records_done: 0 },
    totals: { read: 0, ok: 0, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    error_groups: [],
    output: { available: false, expires_at: null, rows: null },
    pre_validation: null,
    source_counts: [],
    overlap_of: null,
    reference_file: null,
    state_application: null,
    origin_execution: null,
    confirmation: null,
    diff_summary: null,
    files_read: [],
    cancellation_reason: null,
    state_reprocessing: null,
    comparison: null,
  };

  it('uma execução abortada pelo catálogo oferece Abrir catálogo, que leva ao Catálogo, com connections.view', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
    simulateApiWith(AUDITOR, [PUBLISHED], {
      [`GET /v1/executions/${EXECUTION_ID}`]: json(ABORTED),
      'GET /v1/connections': json({ items: [], next_cursor: null }),
    });
    const { user } = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Abrir catálogo' }, SLOW));
    expect(await screen.findByRole('heading', { level: 1, name: 'Catálogo' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/catalog');
  });

  it('sem connections.view, o botão não aparece', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
    simulateApiWith(['workflows.view', 'executions.view'], [PUBLISHED], { [`GET /v1/executions/${EXECUTION_ID}`]: json(ABORTED) });
    renderScreen();
    expect(await screen.findByText(/mudou desde a versão 2/, undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir catálogo' })).not.toBeInTheDocument();
  });
});

describe('o evento version_published', () => {
  it('Publicar versão avisa o hospedeiro uma vez, com o workflow e o número', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions/2`);
    const events: FluxoEvent[] = [];
    const published = version('published', { decision: APPROVED.decision, published_by: BRUNO, published_at: '2026-12-10T15:00:00Z' });
    simulateApiWith(APPROVER, [APPROVED], {
      [`POST /v1/workflows/${WORKFLOW_ID}/versions/2/publication`]: json(published),
    });
    const { user } = renderScreen({ onEvent: (event) => events.push(event) });
    await user.click(await screen.findByRole('button', { name: 'Publicar versão' }, SLOW));
    const dialog = await screen.findByRole('dialog', undefined, SLOW);
    expect(events).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Publicar versão' }));
    await waitFor(() => expect(events).toEqual([{ type: 'version_published', workflowId: WORKFLOW_ID, number: 2 }]), SLOW);
  });

  it('ler uma versão já publicada não avisa', async () => {
    window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/versions/2`);
    const events: FluxoEvent[] = [];
    simulateApiWith(APPROVER, [PUBLISHED]);
    renderScreen({ onEvent: (event) => events.push(event) });
    await screen.findByRole('heading', { level: 1, name: /Versão 2/ }, SLOW);
    expect(events).toEqual([]);
  });
});

describe('<Reviews> avulso', () => {
  it('abre a lista sozinho, e a linha abre a tela da versão, com o Voltar para a lista', async () => {
    simulateApiWith(APPROVER);
    const user = userEvent.setup({ delay: null });
    render(<Reviews apiUrl={API} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Revisões' }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');

    await user.click(await screen.findByRole('button', { name: /^Revisar versão/ }, SLOW));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /Versão 2/ })).toBeInTheDocument(), SLOW);
    // On its own it never touches the address of the host page.
    expect(window.location.pathname).toBe('/');

    await user.click(screen.getByRole('button', { name: /Voltar/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Revisões' }, SLOW)).toBeInTheDocument();
  });

  it('sem workflows.view, mostra que não há acesso', async () => {
    simulateApiWith(WITHOUT_WORKFLOWS);
    render(<Reviews apiUrl={API} />);
    expect(await screen.findByText('Você não tem acesso às Revisões', undefined, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Revisões' })).not.toBeInTheDocument();
  });
});
