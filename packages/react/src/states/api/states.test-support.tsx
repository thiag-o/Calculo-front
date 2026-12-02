// Support for the state screen tests (not a test and not shipped in the package): API simulated per route, data from the
// contract examples (e2e/support/contract.ts, epic 9: StateBudget, StateCap, StateLockedByExecution, StatementPage,
// StatementPageAdjustment and StateValuesCap), the providers the screens need and the browser features jsdom lacks.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import type { StatementLine, StateValue } from './queries';

/** A state as the contract writes it (with the `scale` of each key part). */
type State = Schemas['State'];

afterEach(cleanup);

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

/** The Operator: sees the states, adjusts them and simulates the cascade (`states.adjust`). */
export const OPERATOR_PERMISSIONS = ['workflows.view', 'executions.view', 'states.view', 'states.adjust'];
/** The Auditor: sees everything, adjusts nothing. */
export const AUDITOR_PERMISSIONS = ['workflows.view', 'executions.view', 'states.view', 'connections.view', 'traces.view'];
/** The Admin: sees the catalog too. */
export const ADMIN_PERMISSIONS = [...OPERATOR_PERMISSIONS, 'connections.view', 'simulations.run'];

export function session(permissions: readonly string[]): Schemas['Session'] {
  const tenant = { id: '20000000-0000-0000-0000-000000000001', name: 'Distribuidora Exemplo' };
  return {
    user: { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza', email: 'ana@exemplo.com' },
    tenants: [tenant],
    current_tenant: tenant,
    permissions: [...permissions],
  };
}

const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };

export const BUDGET_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01';
export const CAP_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a02';
export const LOCKED_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a04';
export const BUDGET_WORKFLOW_ID = '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f81';
export const DATASET_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e09';
export const VALUE_VARIABLE_ID = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c93';
export const ID_VARIABLE_ID = '5a6b7c8d-9e0f-4a1b-9c2d-3e4f5a6b7c91';
/** The first batch of February (the contract `StatementPage`): versions 1 to 49. */
export const FIRST_EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c21';
/** The execution that holds the lock of the state "Orçamento em paralelo". */
export const LOCK_EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c24';

/** "Orçamento da campanha" (contract `StateBudget`): global, `decimal(2)`, from `campanha.campanhas`, at 0,00 in version 49. */
export function budget(partial: Partial<State> = {}): State {
  return {
    id: BUDGET_ID,
    name: 'Orçamento da campanha',
    description: 'Pontos que a campanha ainda pode conceder.',
    value_type: 'decimal',
    scale: 2,
    key: [],
    initial_value: {
      kind: 'dataset',
      dataset_id: DATASET_ID,
      variable_id: VALUE_VARIABLE_ID,
      key_variable_ids: [],
      filters: [{ variable_id: ID_VARIABLE_ID, operator: '=', values: ['1'] }],
    },
    workflow: { id: BUDGET_WORKFLOW_ID, name: 'Campanha de referência — orçamento' },
    created_by: ANA,
    created_at: '2026-11-27T13:00:00Z',
    updated_at: '2026-11-27T13:00:00Z',
    current: { value: '0.00', version: 49, updated_at: '2026-11-27T14:05:12Z' },
    keys_count: null,
    lock: null,
    ...partial,
  };
}

/** "Teto por cliente" (contract `StateCap`): per `cliente_id`, fixed 200.00, with 8 keys. */
export function cap(partial: Partial<State> = {}): State {
  return {
    id: CAP_ID,
    name: 'Teto por cliente',
    description: 'Pontos que cada cliente ainda pode ganhar na campanha.',
    value_type: 'decimal',
    scale: 2,
    key: [{ name: 'cliente_id', type: 'integer', scale: null }],
    initial_value: { kind: 'fixed', value: '200.00' },
    workflow: { id: '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f82', name: 'Campanha de referência — teto por cliente' },
    created_by: ANA,
    created_at: '2026-11-27T13:10:00Z',
    updated_at: '2026-11-27T13:10:00Z',
    current: null,
    keys_count: 8,
    lock: null,
    ...partial,
  };
}

/** "Orçamento em paralelo" (contract `StateLockedByExecution`): still without a value, held by an execution. */
export function locked(partial: Partial<State> = {}): State {
  return {
    id: LOCKED_ID,
    name: 'Orçamento em paralelo',
    description: 'A cópia do orçamento com o valor inicial fixo.',
    value_type: 'decimal',
    scale: 2,
    key: [],
    initial_value: { kind: 'fixed', value: '2500.00' },
    workflow: { id: '4d0e2f3a-8b9c-4d5e-8f1a-2b3c4d5e6f83', name: 'Campanha de referência — orçamento em paralelo' },
    created_by: ANA,
    created_at: '2026-11-28T08:50:00Z',
    updated_at: '2026-11-28T08:50:00Z',
    current: null,
    keys_count: null,
    lock: { execution_id: LOCK_EXECUTION_ID, acquired_at: '2026-11-28T09:00:03Z' },
    ...partial,
  };
}

/** The 8 keys of the cap after the February batch (contract `StateValuesCap`). */
export const CAP_VALUES: readonly StateValue[] = (
  [
    ['1', '0.00', 10],
    ['2', '30.74', 7],
    ['3', '0.00', 8],
    ['4', '26.15', 6],
    ['5', '0.00', 5],
    ['6', '47.57', 7],
    ['7', '49.29', 6],
    ['8', '124.65', 7],
  ] as const
).map(([cliente, value, version]) => ({ key: { cliente_id: cliente }, value, version, updated_at: '2026-11-27T14:20:12Z' }));

/**
 * The amounts of the first execution of the budget, by version: the contract gives 25 (9, 3) 61,74 → 61,74, 26 (10, 1)
 * 61,74 → 29,95 and 27 (10, 2) 29,95 → 0,00; the others go down from 1.000,00 to 61,74 on the way, and from 28 on stay at 0,00.
 */
function budgetAfter(version: number): string {
  if (version === 1) return '1000.00';
  if (version <= 24) return (1000 - ((version - 1) * (1000 - 61.74)) / 23).toFixed(2);
  if (version === 25) return '61.74';
  if (version === 26) return '29.95';
  return '0.00';
}

/** The record of each version: (nota, item) going from (1, 1) to (10, 2) at version 27, and on to (16, 2) at 49. */
function budgetRecord(version: number): Record<string, string> {
  if (version === 25) return { nota_id: '9', item_seq: '3' };
  if (version === 26) return { nota_id: '10', item_seq: '1' };
  if (version === 27) return { nota_id: '10', item_seq: '2' };
  const index = version < 25 ? version - 2 : version - 28 + 27;
  return { nota_id: String(Math.floor(index / 2) + 1), item_seq: String((index % 2) + 1) };
}

/** A line of the budget statement (like the lines of the contract `StatementPage`). */
export function statementLine(version: number, partial: Partial<StatementLine> = {}): StatementLine {
  const initial = version === 1;
  return {
    id: `7b8c9d0e-1f2a-4b3c-9d4e-${String(version).padStart(12, '0')}`,
    state_id: BUDGET_ID,
    key: null,
    version,
    origin: {
      kind: initial ? 'initial' : 'record',
      execution_id: FIRST_EXECUTION_ID,
      result_key: initial ? null : `result-${version}`,
      record_key: initial ? null : budgetRecord(version),
      cascade_simulation_id: null,
    },
    before: initial ? null : budgetAfter(version - 1),
    after: budgetAfter(version),
    at: '2026-11-27T14:05:12Z',
    by: ANA,
    reason: null,
    ...partial,
  };
}

/** The 49 lines of the first execution of the budget, newest first: v49 to v1 ("Valor inicial"). */
export function firstExecutionStatement(): StatementLine[] {
  return Array.from({ length: 49 }, (_, index) => statementLine(49 - index));
}

/** The adjustment to 500,00 with the reason (contract `StatementLineAdjustment`, version 50). */
export function adjustmentLine(partial: Partial<StatementLine> = {}): StatementLine {
  return {
    id: '7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d50',
    state_id: BUDGET_ID,
    key: null,
    version: 50,
    origin: { kind: 'adjustment', execution_id: null, result_key: null, record_key: null, cascade_simulation_id: null },
    before: '0.00',
    after: '500.00',
    at: '2026-11-27T14:30:00Z',
    by: ANA,
    reason: 'Aporte extra aprovado pela diretoria',
    ...partial,
  };
}

/** The dataset of the budget initial value and its variables (catalog, `connections.view`). */
export function catalogDatasets(): Response {
  return json({
    items: [
      {
        id: DATASET_ID,
        name: 'campanha.campanhas',
      },
    ],
  });
}

export function catalogVariables(): Response {
  return json({
    items: [
      { id: ID_VARIABLE_ID, name: 'id', dataset_id: DATASET_ID, column: 'id', type: 'integer', scale: null },
      { id: VALUE_VARIABLE_ID, name: 'orcamento_total', dataset_id: DATASET_ID, column: 'orcamento_total', type: 'decimal', scale: 2 },
    ],
  });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** A page of a list (`{items, next_cursor}`). */
export function page(items: readonly unknown[], nextCursor: string | null = null): Response {
  return json({ items, next_cursor: nextCursor });
}

/** problem+json error of the contract. */
export function problem(status: number, code: string, extra: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: 'about:blank', title: 'Erro', status, detail: `Texto do servidor para ${code}.`, code, ...extra }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type RouteResponse = Response | Promise<Response> | ((request: Request) => Response | Promise<Response>);

/**
 * fetch simulated per route ("METHOD /path", without the query). Each route has a queue of responses: the last one repeats.
 * A route without a configured response answers 599 (it becomes `unexpected_response` on screen). `GET /v1/session`
 * starts with the given permissions (the Operator's by default).
 */
export function simulateApi(permissions: readonly string[] = OPERATOR_PERMISSIONS) {
  const queues = new Map<string, RouteResponse[]>();
  const calls: Request[] = [];
  queues.set('GET /v1/session', [json(session(permissions))]);
  const simulatedFetch = vi.fn(async (request: Request) => {
    calls.push(request.clone());
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    const queue = queues.get(route);
    if (!queue || queue.length === 0) return new Response(`rota não simulada: ${route}`, { status: 599 });
    const next = queue.length > 1 ? queue.shift()! : queue[0]!;
    if (typeof next === 'function') return next(request);
    return next instanceof Response ? next.clone() : (await next).clone();
  });
  vi.stubGlobal('fetch', simulatedFetch);

  return {
    /** Sets the route responses, in order (the last one repeats). */
    respond(route: string, ...responses: RouteResponse[]) {
      queues.set(route, responses);
    },
    /** The requests made to a route ("METHOD /path"), in order. */
    callsTo(route: string): Request[] {
      return calls.filter((req) => `${req.method} ${new URL(req.url).pathname}` === route);
    },
  };
}

export type SimulatedApi = ReturnType<typeof simulateApi>;

export interface Screen {
  user: UserEvent;
  queryClient: QueryClient;
}

/** Renders a screen with the API (cookie mode), the product QueryClient (without retries) and the module root. */
export function renderScreen(screenElement: ReactElement): Screen {
  // No pause between actions: the default (a macrotask per keystroke or click) piles up when the machine is busy (F43).
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{screenElement}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, queryClient };
}
