// Support for the Estado block tests (not a test and not shipped in the package): a draft with two Estado blocks (the global
// "Orçamento" and the per-key "Teto"), the states of the workflow, the catalog, the session and the editor simulated per
// route, and a probe that shows the definition being edited.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { DraftEditorProvider, useDraftEditor, type WorkflowDefinition } from '../draft';
import type { WorkflowState } from './queries';
import { StateBlockProperties } from './StateBlockProperties';
import { findStateNode, type StateNode } from './stateNode';
import { analysisResponse } from '../draft/analysis.test-support';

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

export const API = 'https://api.teste';
export const WORKFLOW_ID = '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f81';
const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };

export const CAMPANHAS = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e09';
export const CLIENTES = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e10';
export const CAMPANHA_ID = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c91';
export const CAMPANHA_NOME = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c92';
export const ORCAMENTO_TOTAL = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c93';
export const CLIENTE_ID = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c94';
export const TETO_INICIAL = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c95';

function variable(id: string, dataset: string, name: string, type: Schemas['DataType'], scale: number | null = null): Schemas['Variable'] {
  return { id, dataset_id: dataset, column: name.toUpperCase(), name, type, scale };
}

export const VARIABLES: Record<string, Schemas['Variable'][]> = {
  [CAMPANHAS]: [
    variable(CAMPANHA_ID, CAMPANHAS, 'id', 'integer'),
    variable(CAMPANHA_NOME, CAMPANHAS, 'nome', 'text'),
    variable(ORCAMENTO_TOTAL, CAMPANHAS, 'orcamento_total', 'decimal', 2),
  ],
  [CLIENTES]: [variable(CLIENTE_ID, CLIENTES, 'cliente_id', 'integer'), variable(TETO_INICIAL, CLIENTES, 'teto', 'decimal', 2)],
};

function dataset(id: string, name: string): Schemas['Dataset'] {
  return {
    id,
    name,
    type: 'table',
    connection_id: 'c0a1b2c3-d4e5-4f60-8a7b-9c0d1e2f3a4b',
    schema_name: 'campanha',
    object_name: name.split('.')[1] ?? name,
    sql: null,
    excel_file_id: null,
    sheet: null,
    columns: [],
    columns_refreshed_at: '2026-11-27T10:00:00Z',
  };
}

export const DATASETS: Schemas['Dataset'][] = [dataset(CAMPANHAS, 'campanha.campanhas'), dataset(CLIENTES, 'campanha.clientes')];

/** The global "Orçamento da campanha" of the contract (`StateDefinitionList`). */
export const ORCAMENTO: WorkflowState = {
  id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01',
  name: 'Orçamento da campanha',
  description: 'Pontos que a campanha ainda pode conceder.',
  value_type: 'decimal',
  scale: 2,
  key: [],
  initial_value: {
    kind: 'dataset',
    dataset_id: CAMPANHAS,
    variable_id: ORCAMENTO_TOTAL,
    key_variable_ids: [],
    filters: [{ variable_id: CAMPANHA_ID, operator: '=', values: ['1'] }],
  },
  workflow: { id: WORKFLOW_ID, name: 'Campanha de referência — orçamento' },
  created_by: ANA,
  created_at: '2026-11-27T13:00:00Z',
  updated_at: '2026-11-27T13:00:00Z',
};

/** The per-key "Teto por cliente" of the contract (`NewStateCap`). */
export const TETO: WorkflowState = {
  id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a02',
  name: 'Teto por cliente',
  description: 'Pontos que cada cliente ainda pode ganhar na campanha.',
  value_type: 'decimal',
  scale: 2,
  key: [{ name: 'cliente_id', type: 'integer' }],
  initial_value: { kind: 'fixed', value: '200.00' },
  workflow: { id: WORKFLOW_ID, name: 'Campanha de referência — orçamento' },
  created_by: ANA,
  created_at: '2026-11-27T13:10:00Z',
  updated_at: '2026-11-27T13:10:00Z',
};

function symbol(
  name: string,
  type: Schemas['DataType'],
  origin: Schemas['SymbolOrigin'],
  nodeId: string | null = null,
  extra: Partial<Schemas['Symbol']> = {},
): Schemas['Symbol'] {
  return { name, type, scale: type === 'decimal' ? 2 : null, cardinality: 'linear', list: null, origin, node_id: nodeId, group_id: null, scope: null, ...extra };
}

/** The global block "Orçamento": the rule `estado - MÍN(pontos, estado)` and two outputs. */
export function orcamentoBlock(changes: Partial<StateNode> = {}): StateNode {
  return {
    id: 'orcamento',
    type: 'state',
    name: 'Orçamento',
    description: null,
    position: { x: 480, y: 0 },
    state_id: ORCAMENTO.id,
    key: [],
    update: 'estado - MÍN(pontos, estado)',
    outputs: [
      { name: 'pontos_concedidos', type: 'decimal', scale: 2, expression: 'estado_antes - estado_depois' },
      { name: 'orcamento_restante', type: 'decimal', scale: 2, expression: 'estado_depois' },
    ],
    rounding_mode: null,
    ...changes,
  };
}

/** The per-key block "Teto": `cliente_id` linked to the input of the same name. */
export function tetoBlock(changes: Partial<StateNode> = {}): StateNode {
  return {
    id: 'teto',
    type: 'state',
    name: 'Teto',
    description: null,
    position: { x: 480, y: 160 },
    state_id: TETO.id,
    key: [{ part: 'cliente_id', variable: 'cliente_id' }],
    update: 'estado - MÍN(pontos, estado)',
    outputs: [{ name: 'teto_depois', type: 'decimal', scale: 2, expression: 'estado_depois' }],
    rounding_mode: null,
    ...changes,
  };
}

/** A draft with the declared inputs, the Calculation "Pontos", and the blocks "Orçamento" and "Teto". */
export function stateDraft(nodes: StateNode[] = [orcamentoBlock(), tetoBlock()], changes: Partial<Schemas['Draft']> = {}): Schemas['Draft'] {
  return {
    workflow_id: WORKFLOW_ID,
    revision: 3,
    definition: {
      schema_version: 6,
      kind: 'batch',
      settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
      parameters: [],
      root: {
        batch_source: null,
        inputs: [
          { name: 'cliente_id', cardinality: 'linear', type: 'integer' },
          { name: 'codigo_cliente', cardinality: 'linear', type: 'integer' },
          { name: 'cliente_nome', cardinality: 'linear', type: 'text' },
          { name: 'valor', cardinality: 'linear', type: 'decimal', scale: 2 },
        ],
        nodes: [
          {
            id: 'calc_pontos',
            type: 'calculation',
            name: 'Pontos',
            description: null,
            position: { x: 240, y: 0 },
            expression: 'valor * 0.1',
            output: { name: 'pontos', type: 'decimal', scale: 2 },
            rounding_mode: null,
            error_policy: null,
            default_value: null,
          },
          ...nodes,
        ],
        output: { fields: [{ name: 'pontos', variable: 'pontos' }] },
      },
    },
    problems: [],
    symbols: [
      symbol('cliente_id', 'integer', 'input'),
      symbol('codigo_cliente', 'integer', 'input'),
      symbol('cliente_nome', 'text', 'input'),
      symbol('valor', 'decimal', 'input'),
      symbol('pontos', 'decimal', 'calculation', 'calc_pontos'),
      symbol('pontos_concedidos', 'decimal', 'state', 'orcamento'),
      symbol('orcamento_restante', 'decimal', 'state', 'orcamento'),
      symbol('estado', 'decimal', 'state_value', 'orcamento', { scope: 'update' }),
      symbol('estado_antes', 'decimal', 'state_value', 'orcamento', { scope: 'outputs' }),
      symbol('estado_depois', 'decimal', 'state_value', 'orcamento', { scope: 'outputs' }),
    ],
    dependencies: [],
    order: ['calc_pontos', 'orcamento', 'teto'],
    components: [],
    workflow_dependencies: [],
    groups: [],
    updated_at: '2026-11-27T13:20:00Z',
    updated_by: ANA,
    ...changes,
  };
}

/** A problem of the contract, at `path`. */
export function problem(code: Schemas['ProblemCode'], message: string, path: string | null, nodeId: string | null = null): Schemas['WorkflowProblem'] {
  return { code, message, path, node_id: nodeId, start: null, end: null, suggestion: null };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function problemResponse(status: number, code: string, detail: string, fields?: Record<string, string>): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'Erro', status, detail, code, ...(fields ? { fields } : {}) }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

export function session(permissions: readonly string[]): Schemas['Session'] {
  const tenant = { id: '20000000-0000-0000-0000-000000000001', name: 'Distribuidora Exemplo' };
  return {
    user: { id: ANA.id, name: ANA.name, email: 'ana@exemplo.com' },
    tenants: [tenant],
    current_tenant: tenant,
    permissions: [...permissions],
  };
}

/** What a simulated route answers: a body, a problem, or never (`'pending'`). */
export type Answer = { status: number; body: unknown } | { status: number; code: string; detail: string; fields?: Record<string, string> } | 'pending';

export interface Simulation {
  states?: WorkflowState[] | 'error';
  permissions?: readonly string[];
  /** The answer of `POST /v1/workflows/{id}/states` (default: the state created, with the id `…0a03`). */
  create?: (body: Schemas['NewState']) => Answer;
  /** The answer of `PUT /v1/states/{id}` (default: the state as changed). */
  updateState?: (id: string, body: Schemas['StateUpdate']) => Answer;
  /** `GET /v1/datasets/{id}/variables` fails (the variables of the dataset never load). */
  variablesFail?: boolean;
  /** The problems of each analysis. */
  analysis?: (definition: WorkflowDefinition) => Schemas['WorkflowProblem'][];
}

export const CREATED_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a03';

function answer(result: Answer): Response | Promise<Response> {
  if (result === 'pending') return new Promise<Response>(() => {});
  if ('code' in result) return problemResponse(result.status, result.code, result.detail, result.fields);
  return json(result.body, result.status);
}

/** The editor's API: the session, the states of the workflow, their creation and edit, the catalog and the draft. */
export function simulateApi({ states = [ORCAMENTO, TETO], permissions = ['workflows.view', 'workflows.edit', 'states.view'], create, updateState, analysis, variablesFail = false }: Simulation = {}) {
  const sent: { route: string; body: unknown }[] = [];
  let listed = states;
  const simulatedFetch = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    const body = request.method === 'GET' ? undefined : JSON.parse(await request.clone().text());
    sent.push({ route, body });
    if (route === 'GET /v1/session') return json(session(permissions));
    if (route === `GET /v1/workflows/${WORKFLOW_ID}/states`) return listed === 'error' ? problemResponse(500, 'internal_error', 'Erro.') : json({ items: listed });
    if (route === `POST /v1/workflows/${WORKFLOW_ID}/states`) {
      const created = { ...body, id: CREATED_ID, workflow: ORCAMENTO.workflow, created_by: ANA, created_at: '2026-12-02T10:00:00Z', updated_at: '2026-12-02T10:00:00Z', current: null, keys_count: null, lock: null };
      const result = create ? create(body) : { status: 201, body: created };
      if (result !== 'pending' && !('code' in result) && Array.isArray(listed)) listed = [...listed, created];
      return answer(result);
    }
    const put = /^PUT \/v1\/states\/([^/]+)$/.exec(route);
    if (put) {
      const id = put[1]!;
      const before = Array.isArray(listed) ? listed.find((state) => state.id === id) : undefined;
      const changed = { ...before, ...body, current: null, keys_count: null, lock: null };
      const result = updateState ? updateState(id, body) : { status: 200, body: changed };
      if (result !== 'pending' && !('code' in result) && Array.isArray(listed)) listed = listed.map((state) => (state.id === id ? changed : state));
      return answer(result);
    }
    if (route === 'GET /v1/datasets') return json({ items: DATASETS });
    const variables = /^GET \/v1\/datasets\/([^/]+)\/variables$/.exec(route);
    if (variables && variablesFail) return problemResponse(500, 'internal_error', 'Erro.');
    if (variables) return json({ items: VARIABLES[variables[1]!] ?? [] });
    if (route.endsWith('/draft/analysis')) {
      return json(analysisResponse({ problems: analysis?.(body.definition) ?? [], symbols: stateDraft().symbols }));
    }
    if (request.method === 'PUT' && route.endsWith('/draft')) return json({ ...stateDraft(), revision: body.revision + 1, definition: body.definition });
    return new Response(`rota não simulada: ${route}`, { status: 599 });
  });
  vi.stubGlobal('fetch', simulatedFetch);
  return {
    fetch: simulatedFetch,
    /** The bodies sent to a route (`POST /v1/workflows/…/states`). */
    bodies: (route: string) => sent.filter((call) => call.route === route).map((call) => call.body),
  };
}

export const CREATE_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/states`;

/** Shows the definition being edited and the Estado block `id` in it. */
function Probe({ id, onOpenState }: { id: string | null; onOpenState?: (stateId: string) => void }) {
  const { definition, undo } = useDraftEditor();
  const node = id === null ? null : findStateNode(definition, id);
  return (
    <>
      <output aria-label="Definição">{JSON.stringify(definition)}</output>
      <button type="button" onClick={undo}>
        Desfazer
      </button>
      {node ? <StateBlockProperties key={node.id} node={node} onOpenState={onOpenState} /> : null}
    </>
  );
}

export interface RenderOptions {
  draft?: Schemas['Draft'];
  readOnly?: boolean;
  /** The Estado block shown (`null`: none). Default: `orcamento`. */
  id?: string | null;
  onOpenState?: (stateId: string) => void;
  /** Something else inside the editor's providers (a dialog). */
  extra?: ReactNode;
}

/** Renders the properties of an Estado block over the draft, with the editor's providers. */
export function renderState({ draft = stateDraft(), readOnly = false, id = 'orcamento', onOpenState, extra }: RenderOptions = {}): { user: UserEvent } {
  // No pause between actions: the default piles up when the machine is busy (F43).
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>
          <DraftEditorProvider draft={draft} readOnly={readOnly}>
            <Probe id={id} onOpenState={onOpenState} />
            {extra}
          </DraftEditorProvider>
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user };
}

/** The definition on screen (the probe's). */
export function currentDefinition(): WorkflowDefinition {
  // By the label and not by the role: while a dialog is open, the rest of the module is hidden from assistive technology.
  const probe = document.querySelector('output[aria-label="Definição"]');
  if (!probe) throw new Error('sem a definição na tela');
  return JSON.parse(probe.textContent ?? '{}') as WorkflowDefinition;
}

/** The Estado block `id` of the definition on screen. */
export function currentBlock(id = 'orcamento'): StateNode {
  const node = findStateNode(currentDefinition(), id);
  if (!node) throw new Error(`sem o bloco de Estado ${id}`);
  return node;
}

/** The accessible name of a field: its label, and what it belongs to in parentheses. */
export function scoped(label: string, scope?: string): RegExp | string {
  return scope ? `${label} (${scope})` : new RegExp(`^${label.replace(/[()]/g, '\\$&')}( \\(.+\\))?$`);
}

/** Opens the select `name` and picks `option`. */
export async function choose(user: UserEvent, name: RegExp | string, option: string | RegExp) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}
