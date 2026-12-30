import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../api';
import { FluxoCalculo } from '.';
import { API, json, sessionWith, simulateApi, simulateWidth } from './module.test-support';

// The epic 12 inside <FluxoCalculo> (F220, E12-32): the editor gets the way to open a component (**Abrir componente**, ADR 0104) and
// the way to open the panel of the simulation that **Simular com a v2** starts (ADR 0108); the trace drawer of the execution panel
// gets the versions the execution froze, so what ran inside a component is named and typed (D249); and the Auditor reads the
// component, its Interface and the "Usado em" without writing anything. The editor, the Overview and the panel have their own tests;
// the whole flow on the simulated API is `e2e/epic-12/`.

// React Flow measures the nodes and reads the zoom of the viewport; jsdom has neither layout nor DOMMatrix.
class Matrix {
  m22 = 1;
}
(globalThis as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly ??= Matrix;
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 200 },
  offsetHeight: { configurable: true, get: () => 80 },
});
(SVGElement.prototype as SVGElement & { getBBox?: () => DOMRect }).getBBox ??= () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;

// Monaco does not load in jsdom: the formula fields are the plain text field (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };
const WORKFLOW_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22';
const FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c61';
const RESULT_KEY = 'c'.repeat(64);
const INSTANCE_ID = 'grp_pontuacao';
const SLOW = { timeout: 4000 };

const CONFIGURATOR = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view'];
const AUDITOR = ['workflows.view', 'executions.view', 'traces.view', 'audit.view'];

const PLACE = { description: null, rounding_mode: null, error_policy: null } as const;
const SETTINGS = { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' } as const;

const INPUT_NAMES = ['categoria', 'valor_item', 'quantidade', 'uf', 'teto_pontos_item'] as const;

const INSTANCE: Extract<Schemas['WorkflowDefinition']['root']['nodes'][number], { type: 'component' }> = {
  id: INSTANCE_ID,
  type: 'component',
  name: 'Pontuação',
  description: null,
  position: { x: 480, y: 0 },
  collapsed: true,
  ref: { workflow_id: FUNCTION_ID, version: 1 },
  inputs: INPUT_NAMES.map((name) => ({ name, variable: name })),
  outputs: [
    { field: 'elegivel', name: 'elegivel' },
    { field: 'pontos', name: 'pontos' },
  ],
};

const DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 7,
  kind: 'batch',
  settings: SETTINGS,
  parameters: [],
  root: {
    batch_source: null,
    inputs: [
      { name: 'categoria', cardinality: 'linear', type: 'text', scale: null },
      { name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 },
      { name: 'quantidade', cardinality: 'linear', type: 'integer', scale: null },
      { name: 'uf', cardinality: 'linear', type: 'text', scale: null },
      { name: 'teto_pontos_item', cardinality: 'linear', type: 'decimal', scale: 2 },
    ],
    nodes: [INSTANCE],
    output: { fields: [{ name: 'pontos', variable: 'pontos' }] },
  },
};

const symbol = (name: string, type: Schemas['Symbol']['type'], scale: number | null, origin: Schemas['SymbolOrigin'], nodeId: string | null): Schemas['Symbol'] => ({
  name,
  type,
  scale,
  cardinality: 'linear',
  list: null,
  origin,
  node_id: nodeId,
  group_id: null,
  scope: null,
});

/** The campaign workflow with the instance pinned to v1, where the analysis knows a v2 is published. */
const USAGE: Schemas['ComponentUsage'] = {
  node_id: INSTANCE_ID,
  workflow_id: FUNCTION_ID,
  workflow_name: 'Pontuação da campanha',
  version: 1,
  latest_version: 2,
  newer_available: true,
};

const ANALYSIS: Schemas['Analysis'] = {
  problems: [],
  symbols: [
    symbol('categoria', 'text', null, 'input', null),
    symbol('valor_item', 'decimal', 2, 'input', null),
    symbol('quantidade', 'integer', null, 'input', null),
    symbol('uf', 'text', null, 'input', null),
    symbol('teto_pontos_item', 'decimal', 2, 'input', null),
    symbol('elegivel', 'boolean', null, 'component', INSTANCE_ID),
    symbol('pontos', 'decimal', 2, 'component', INSTANCE_ID),
  ],
  dependencies: [{ node_id: INSTANCE_ID, reads: ['categoria', 'quantidade', 'teto_pontos_item', 'valor_item'] }],
  order: [INSTANCE_ID],
  components: [USAGE],
  workflow_dependencies: [],
  groups: [],
};

const DRAFT: Schemas['Draft'] = {
  workflow_id: WORKFLOW_ID,
  revision: 9,
  definition: DEFINITION,
  ...ANALYSIS,
  updated_at: '2026-12-14T08:00:00Z',
  updated_by: ANA,
};

const WORKFLOW: Schemas['Workflow'] = {
  id: WORKFLOW_ID,
  name: 'Campanha de referência — componente',
  objective: null,
  kind: 'batch',
  updated_at: '2026-12-14T08:00:00Z',
  updated_by: ANA,
  draft: { revision: 9, updated_at: '2026-12-14T08:00:00Z', updated_by: ANA, node_count: 1, problem_count: 0 },
  published_version: null,
  open_version: null,
  created_at: '2026-12-10T09:00:00Z',
  created_by: ANA,
  test_case_count: 0,
};

const FUNCTION: Schemas['Workflow'] = {
  ...WORKFLOW,
  id: FUNCTION_ID,
  name: 'Pontuação da campanha',
  objective: 'Calcula os pontos de um item de nota fiscal.',
  kind: 'function',
  draft: { revision: 4, updated_at: '2026-12-13T08:00:00Z', updated_by: ANA, node_count: 4, problem_count: 0 },
  published_version: { number: 2, message: 'Teto por categoria', published_at: '2026-12-09T12:00:00Z', published_by: ANA },
};

const INTERFACE: Schemas['ComponentInterface'] = {
  workflow_id: FUNCTION_ID,
  version: 2,
  inputs: [
    { name: 'categoria', type: 'text', scale: null, cardinality: 'linear', fields: [], feeds_source: true },
    { name: 'valor_item', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], feeds_source: false },
  ],
  outputs: [{ name: 'pontos', type: 'decimal', scale: 2 }],
};

const VERSIONS = [
  { number: 2, status: 'published', message: 'Teto por categoria', published_at: '2026-12-09T12:00:00Z', published_by: ANA },
  { number: 1, status: 'superseded', message: 'Primeira versão', published_at: '2026-12-01T12:00:00Z', published_by: ANA },
];

const EXECUTION: Schemas['Execution'] = {
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
  id: EXECUTION_ID,
  workflow_id: WORKFLOW_ID,
  workflow_name: WORKFLOW.name,
  draft_revision: 9,
  workflow_version: null,
  component_overrides: [{ node_id: INSTANCE_ID, version: 2 }],
  mode: 'simulation',
  status: 'completed',
  abort_reason: null,
  cancel_requested_at: null,
  next_retry_at: null,
  parameters: {},
  now: '2026-12-14T09:00:00Z',
  trace_level: 'full',
  error_limit_percent: '5',
  triggered_by: ANA,
  schedule: null,
  created_at: '2026-12-14T09:00:00Z',
  started_at: '2026-12-14T09:00:01Z',
  data_read_at: '2026-12-14T09:00:02Z',
  finished_at: '2026-12-14T09:00:09Z',
  total_records: 1,
  progress: { chunks_done: 1, records_done: 1 },
  totals: { read: 1, ok: 1, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [],
  output: { available: false, expires_at: null, rows: null },
  pre_validation: null,
  source_counts: [],
  overlap_of: null,
  reference_file: null,
  comparison: null,
  state_application: null,
  origin_execution: null,
  confirmation: null,
  diff_summary: null,
  files_read: [],
  cancellation_reason: null,
  state_reprocessing: null,
};

/** The editor and the panel of the simulation, for the person who can edit and simulate. */
function simulateEditor(permissions: string[]) {
  return simulateApi({
    'GET /v1/session': json(sessionWith(permissions)),
    [`GET /v1/workflows/${WORKFLOW_ID}`]: json(WORKFLOW),
    [`GET /v1/workflows/${WORKFLOW_ID}/draft`]: json(DRAFT),
    [`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`]: json(ANALYSIS),
    [`PUT /v1/workflows/${WORKFLOW_ID}/draft`]: json({ ...DRAFT, revision: 10 }),
    [`GET /v1/workflows/${FUNCTION_ID}`]: json(FUNCTION),
    [`GET /v1/workflows/${FUNCTION_ID}/versions`]: json({ items: VERSIONS, next_cursor: null }),
    [`GET /v1/workflows/${FUNCTION_ID}/versions/1/interface`]: json({ ...INTERFACE, version: 1 }),
    [`GET /v1/workflows/${FUNCTION_ID}/versions/2/interface`]: json(INTERFACE),
    [`POST /v1/workflows/${WORKFLOW_ID}/simulations`]: json({ ...EXECUTION, status: 'pending' }, 202),
    [`GET /v1/executions/${EXECUTION_ID}`]: json(EXECUTION),
    [`GET /v1/executions/${EXECUTION_ID}/definition`]: json({ draft_revision: 9, workflow_version: null, variable_types: null, components: {}, definition: DEFINITION } satisfies Schemas['ExecutionDefinition']),
    [`GET /v1/executions/${EXECUTION_ID}/records`]: json({ items: [], next_cursor: null }),
  });
}

beforeEach(() => {
  window.history.replaceState(null, '', `/workflows/${WORKFLOW_ID}/editor`);
  simulateWidth(1440);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function selectInstance(user: ReturnType<typeof userEvent.setup>) {
  const tree = await screen.findByRole('tree', { name: 'Camadas' }, SLOW);
  await user.click(await within(tree).findByRole('treeitem', { name: /Pontuação/ }, SLOW));
  return screen.findByRole('region', { name: 'Versão nova do componente' }, SLOW);
}

describe('O editor no módulo: o componente (E12-32)', () => {
  it('Simular com a v2 aparece, envia a troca de versão sem salvar e leva ao painel da execução', async () => {
    const api = simulateEditor(CONFIGURATOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const notice = await selectInstance(user);
    await user.click(await within(notice).findByRole('button', { name: 'Simular com a v2' }, SLOW));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' }, SLOW);
    expect(await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação', {}, SLOW)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await screen.findByRole('heading', { level: 1, name: WORKFLOW.name }, SLOW)).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/executions/${EXECUTION_ID}`);
    const posted = api.simulatedFetch.mock.calls.map(([request]) => request).find((request) => request.method === 'POST' && request.url.endsWith('/simulations'))!;
    expect(await posted.clone().json()).toMatchObject({ component_versions: [{ node_id: INSTANCE_ID, version: 2 }] });
    // The swap is for the simulation only: the draft keeps v1.
    expect(api.calls()).not.toContain(`PUT /v1/workflows/${WORKFLOW_ID}/draft`);
  });

  it('Abrir componente leva à tela da versão fixada da função', async () => {
    simulateEditor(CONFIGURATOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await selectInstance(user);
    await user.click(await screen.findByRole('button', { name: /^Abrir componente/ }, SLOW));

    await waitFor(() => expect(window.location.pathname).toBe(`/workflows/${FUNCTION_ID}/versions/1`));
  });

  it('sem executions.view a simulação é criada e o aviso da barra aparece, sem abrir o painel', async () => {
    const api = simulateEditor(['workflows.view', 'workflows.edit', 'simulations.run']);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const notice = await selectInstance(user);
    expect(within(notice).getByRole('button', { name: 'Atualizar para a v2' })).toBeInTheDocument();
    await user.click(await within(notice).findByRole('button', { name: 'Simular com a v2' }, SLOW));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' }, SLOW);
    await within(dialog).findByText('Pontuação: v1 → v2 só nesta simulação', {}, SLOW);
    const path = window.location.pathname;
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await within(notice).findByRole('status', {}, SLOW)).toHaveTextContent('Simulação criada. Você não tem permissão para acompanhar as execuções.');
    expect(window.location.pathname).toBe(path);
    const posted = api.simulatedFetch.mock.calls.map(([request]) => request).filter((request) => request.method === 'POST' && request.url.endsWith('/simulations'));
    expect(posted).toHaveLength(1);
  });

  it('sem simulations.run o botão Simular com a v2 não aparece, com ou sem executions.view', async () => {
    simulateEditor(['workflows.view', 'workflows.edit', 'executions.view']);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const notice = await selectInstance(user);

    expect(within(notice).getByRole('button', { name: 'Atualizar para a v2' })).toBeInTheDocument();
    expect(within(notice).queryByRole('button', { name: 'Simular com a v2' })).not.toBeInTheDocument();
  });
});

/** The campaign workflow before **Componentizar**: the group \`grp_pontuacao\` with one Calculation inside, the one the person turns into a function. */
const GROUP_DRAFT: Schemas['Draft'] = {
  ...DRAFT,
  definition: {
    ...DEFINITION,
    root: {
      ...DEFINITION.root,
      inputs: [{ name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 }],
      nodes: [
        {
          id: INSTANCE_ID,
          type: 'group',
          name: 'Pontuação',
          description: null,
          position: { x: 0, y: 0 },
          collapsed: false,
          nodes: [
            { id: 'calc_pontos', type: 'calculation', name: 'Pontos', position: { x: 0, y: 0 }, expression: 'valor_item * 0.05', output: { name: 'pontos', type: 'decimal', scale: 2 }, default_value: null, ...PLACE },
          ],
          outputs: ['pontos'],
        },
      ],
    },
  },
  symbols: [symbol('valor_item', 'decimal', 2, 'input', null), { ...symbol('pontos', 'decimal', 2, 'calculation', 'calc_pontos'), group_id: INSTANCE_ID }],
  dependencies: [{ node_id: INSTANCE_ID, reads: ['valor_item'] }, { node_id: 'calc_pontos', reads: ['valor_item'] }],
  order: [INSTANCE_ID],
  components: [],
  groups: [{ node_id: INSTANCE_ID, inputs: ['valor_item'], outputs: ['pontos'], order: ['calc_pontos'] }],
};

/** The draft the API gives back after the componentization: the component, without a version, where the group was. */
const COMPONENTIZED_DRAFT: Schemas['Draft'] = {
  ...DRAFT,
  revision: 10,
  definition: { ...DEFINITION, root: { ...DEFINITION.root, nodes: [{ ...INSTANCE, ref: { workflow_id: FUNCTION_ID, version: null } }] } },
  components: [{ ...USAGE, version: null, latest_version: null, newer_available: false }],
};

describe('Componentizar no módulo (E12-32)', () => {
  it('avisa o hospedeiro com group_componentized, o workflow de origem e a função criada, uma vez só', async () => {
    const api = simulateEditor(CONFIGURATOR);
    let drafts = 0;
    api.set({
      [`GET /v1/workflows/${WORKFLOW_ID}/draft`]: () => json(++drafts === 1 ? GROUP_DRAFT : COMPONENTIZED_DRAFT),
      [`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`]: () => json(drafts > 1 ? COMPONENTIZED_DRAFT : GROUP_DRAFT),
      [`POST /v1/workflows/${WORKFLOW_ID}/draft/componentizations`]: json({ function: { ...FUNCTION, published_version: null }, draft: { revision: 10, problems: [] }, test_cases_renamed: 0 } satisfies Schemas['ComponentizationResult'], 201),
    });
    const onEvent = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" onEvent={onEvent} />);

    const tree = await screen.findByRole('tree', { name: 'Camadas' }, SLOW);
    await user.click(await within(tree).findByRole('treeitem', { name: /Pontuação/ }, SLOW));
    await user.click(await screen.findByRole('button', { name: 'Componentizar' }, SLOW));
    const dialog = await screen.findByRole('dialog', { name: 'Componentizar o grupo Pontuação' }, SLOW);
    await user.click(within(dialog).getByRole('button', { name: 'Componentizar' }));

    await waitFor(() => expect(onEvent).toHaveBeenCalledWith({ type: 'group_componentized', workflowId: WORKFLOW_ID, functionWorkflowId: FUNCTION_ID }), SLOW);
    expect(onEvent).toHaveBeenCalledTimes(1);
  });
});

describe('O Auditor lê o componente, a interface e o Usado em', () => {
  it('no editor vê a instância e Abrir componente, com Atualizar desabilitado, sem Simular e sem nenhuma escrita', async () => {
    const api = simulateEditor(AUDITOR);
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    const notice = await selectInstance(user);

    expect(screen.getByRole('button', { name: /^Abrir componente/ })).toBeInTheDocument();
    // Read-only: the swap stays there but cannot be done, and the simulation is not offered to who cannot run one.
    expect(within(notice).getByRole('button', { name: 'Atualizar para a v2' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(notice).queryByRole('button', { name: 'Simular com a v2' })).not.toBeInTheDocument();
    // The analysis and the run of the tests are POSTs that change nothing; any other write would be a change to the draft.
    const reads = ['/draft/analysis', '/draft/test-runs'];
    expect(api.calls().filter((call) => !call.startsWith('GET ') && !reads.some((read) => call.endsWith(read)))).toEqual([]);
  });

  it('na Visão geral da função vê a Interface e o Usado em com o badge da versão antiga', async () => {
    window.history.replaceState(null, '', `/workflows/${FUNCTION_ID}`);
    const api = simulateEditor(AUDITOR);
    api.set({
      [`GET /v1/workflows/${FUNCTION_ID}/usages`]: json({
        latest_version: 2,
        items: [{ workflow: { id: WORKFLOW_ID, name: WORKFLOW.name, kind: 'batch' }, relation: 'contains', alias: null, node_id: INSTANCE_ID, node_name: 'Pontuação', draft_version: 1, published_version: 1 }],
      } satisfies Schemas['WorkflowUsages']),
    });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Interface' }, SLOW)).toBeInTheDocument();
    expect(await screen.findByText('valor_item', {}, SLOW)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 2, name: 'Usado em' }, SLOW)).toBeInTheDocument();
    expect((await screen.findAllByText('v1 · há uma mais nova', {}, SLOW)).length).toBeGreaterThan(0);
    expect(api.calls().filter((call) => !call.startsWith('GET '))).toEqual([]);
  });
});

/** The trace of the record (10, 2) with the component, as the contract example `UnitRunComponent` gives it. */
const COMPONENT_TRACE: Schemas['UnitRunTrace'] = {
  status: 'ok',
  record_key: { nota_id: '10', item_seq: '2' },
  inputs: [{ variable: 'grp_pontuacao.fator', value: '0.05', origin: null }],
  nodes: [
    {
      type: 'component',
      node_id: INSTANCE_ID,
      status: 'ok',
      component: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1 },
      inputs: { categoria: 'A', valor_item: '300.00', quantidade: '2', uf: 'PE', teto_pontos_item: '150.00' },
      inputs_truncated: {},
      outputs: { elegivel: true, pontos: '16.50' },
      nodes: [{ type: 'calculation', node_id: 'calc_pontos_base', status: 'ok', values: { pontos_base: '15.00' }, matched_rule: null, warnings: [], error: null }],
    },
  ],
  outputs: { pontos: '16.50' },
  input_hash: 'sha256:5f1a3c7e9b2d4f6a8c0e2b4d6f8a1c3e5b7d9f0a2c4e6b8d1f3a5c7e9b0d2f4a',
  output_hash: 'sha256:8d2f4a6c8e0b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3c5e7b9d1f',
  error: null,
  warnings: [],
};

/** What version 1 of the function froze: the names of the blocks inside, which only the frozen definition gives to the drawer. */
const FROZEN: Schemas['ExecutionDefinition']['components'] = {
  [INSTANCE_ID]: {
    workflow_id: FUNCTION_ID,
    workflow_name: 'Pontuação da campanha',
    version: 1,
    definition: {
      schema_version: 7,
      kind: 'function',
      settings: SETTINGS,
      parameters: [],
      root: {
        batch_source: null,
        inputs: [{ name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 }],
        nodes: [
          { id: 'calc_pontos_base', type: 'calculation', name: 'Pontos base', position: { x: 0, y: 0 }, expression: 'valor_item * 0.05', output: { name: 'pontos_base', type: 'decimal', scale: 2 }, default_value: null, ...PLACE },
        ],
        output: { fields: [{ name: 'pontos', variable: 'pontos_base' }] },
      },
    },
    variable_types: { valor_item: { type: 'decimal', scale: 2 }, pontos_base: { type: 'decimal', scale: 2 } },
  },
};

describe('A gaveta do trace no módulo: o componente (D249)', () => {
  it('nomeia os blocos de dentro do componente pela versão congelada da execução', async () => {
    window.history.replaceState(null, '', `/executions/${EXECUTION_ID}`);
    const api = simulateEditor(AUDITOR);
    api.set({
      [`GET /v1/executions/${EXECUTION_ID}/definition`]: json({ draft_revision: 9, workflow_version: null, variable_types: null, components: FROZEN, definition: DEFINITION } satisfies Schemas['ExecutionDefinition']),
      [`GET /v1/executions/${EXECUTION_ID}/records`]: json({ items: [{ result_key: RESULT_KEY, record_key: COMPONENT_TRACE.record_key, status: 'ok', error_node_id: null, error_code: null }], next_cursor: null }),
      [`GET /v1/executions/${EXECUTION_ID}/records/${RESULT_KEY}`]: json({
        execution_id: EXECUTION_ID,
        trace_level: 'full',
        record_key: COMPONENT_TRACE.record_key,
        status: 'ok',
        input_hash: COMPONENT_TRACE.input_hash,
        output_hash: COMPONENT_TRACE.output_hash,
        outputs: COMPONENT_TRACE.outputs,
        trace: COMPONENT_TRACE,
      }),
    });
    const user = userEvent.setup({ delay: null });
    render(<FluxoCalculo apiUrl={API} navigation="url" />);

    await user.click(await screen.findByRole('button', { name: 'Abrir o trace de nota_id 10 · item_seq 2' }, SLOW));
    const drawer = await screen.findByRole('dialog', { name: 'Trace do registro' }, SLOW);

    expect(await within(drawer).findByText('Pontuação da campanha · v1', {}, SLOW)).toBeInTheDocument();
    // "Pontos base" is the name the frozen definition gives to `calc_pontos_base`; the id alone would be shown otherwise.
    expect(await within(drawer).findByText('Pontos base', {}, SLOW)).toBeInTheDocument();
    // The function's own definition was never read: the drawer used the frozen one.
    expect(api.calls().some((call) => call.includes(`/workflows/${FUNCTION_ID}/versions/1/definition`))).toBe(false);
  });
});
