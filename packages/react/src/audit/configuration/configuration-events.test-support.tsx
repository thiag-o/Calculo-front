// Support for the configuration screen tests (not a test and not shipped in the package): API simulated per route, data
// from the contract, the providers the screen needs and the browser features jsdom lacks (used by Radix).
// Repeats the simulateApi of the access screen; a shared test support would be a task of its own.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { createQueryClient, ApiProvider, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { ConfigurationEvents } from '.';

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
export const CONFIGURATION_ROUTE = 'GET /v1/audit/configuration-events';

/**
 * A contract event with a loose `detail`: the generated type of `before` and `after` is `Record<string, never>` (a free-form
 * object in the contract), which cannot hold the recorded values.
 */
export type ConfigurationEvent = Omit<Schemas['ConfigurationEvent'], 'detail'> & {
  detail: { before: Record<string, unknown> | null; after: Record<string, unknown> | null };
};

/** Local date (in the time zone of whoever runs the test), as ISO/UTC like the API sends. */
export function localIso(year: number, month: number, day: number, time = 0, minute = 0): string {
  return new Date(year, month - 1, day, time, minute).toISOString();
}

export const WORKFLOW_ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01';
export const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };
export const CARLA = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01', name: 'Carla Dias' };

let sequence = 0;
/** A contract event; the rest comes from `partial`. */
export function event(partial: Partial<ConfigurationEvent> = {}): ConfigurationEvent {
  sequence += 1;
  return {
    id: `60000000-0000-0000-0000-${String(sequence).padStart(12, '0')}`,
    occurred_at: localIso(2026, 12, 10, 13, 55),
    type: 'workflow_updated',
    entity: 'workflow',
    entity_id: WORKFLOW_ID,
    entity_label: 'Campanha de referência — versões',
    user: BRUNO,
    detail: { before: null, after: null },
    ...partial,
  };
}

/** The page of the contract example: published, approved, submitted and the changed test. */
export const PUBLISHED = event({
  occurred_at: localIso(2026, 12, 10, 15, 0),
  type: 'workflow_version_published',
  entity_label: null,
  detail: { before: { published: 1 }, after: { published: 2 } },
});
export const TEST_UPDATED = event({
  occurred_at: localIso(2026, 12, 10, 13, 55),
  type: 'workflow_test_case_updated',
  entity_label: 'PE com 2 unidades',
  detail: {
    before: {
      test_case_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01',
      name: 'PE com 2 unidades',
      line: 'valor_item = 300.00 => pontos = 16.50',
    },
    after: {
      test_case_id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e01',
      name: 'PE com 2 unidades',
      line: 'valor_item = 300.00 => pontos = 18.75',
      expected_changed: true,
      justification: 'Cliente aprovou o multiplicador de 1,25 para PE.',
    },
  },
});

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** A page of the event list. */
export function pageResponse(items: readonly ConfigurationEvent[], nextCursor: string | null = null): Response {
  return json({ items: items, next_cursor: nextCursor });
}

/** problem+json error of the contract. */
export function problem(status: number, code: string, extra: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({ type: 'about:blank', title: 'Erro', status, detail: `Texto do servidor para ${code}.`, code: code, ...extra }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

type RouteResponse = Response | Promise<Response> | ((request: Request) => Response | Promise<Response>);

/**
 * fetch simulated per route ("METHOD /path"). Each route has a queue of responses: the last one repeats.
 * A route without a configured response answers 599 (it becomes `unexpected_response` on screen).
 */
export function simulateApi() {
  const queues = new Map<string, RouteResponse[]>();
  const calls: Request[] = [];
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
    /** The search params of the requests made to a route ("METHOD /path"), in order. */
    fetchesOf(route: string): URLSearchParams[] {
      return calls
        .filter((req) => `${req.method} ${new URL(req.url).pathname}` === route)
        .map((req) => new URL(req.url).searchParams);
    },
  };
}

export type SimulatedApi = ReturnType<typeof simulateApi>;

/** A response that only arrives when the test calls `release`. */
export function pendingResponse(response: () => Response) {
  let release: () => void = () => {};
  const promise = new Promise<Response>((resolver) => {
    release = () => resolver(response());
  });
  return { promise, release: () => release() };
}

export interface ConfigurationEventsScreen {
  user: UserEvent;
  queryClient: QueryClient;
}

/** Renders the screen (by default, `<ConfigurationEvents>`) with the API (cookie mode), the product QueryClient and the root. */
export function renderConfigurationEvents(screen: ReactElement = <ConfigurationEvents />): ConfigurationEventsScreen {
  const user = userEvent.setup({ delay: null });
  const queryClient = createQueryClient();
  // Without retrying failed queries: the error tests do not wait for the 3 retries.
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{screen}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, queryClient };
}
