// Support for the Revisões tests (not a test and not shipped in the package): API simulated per route, versions in the shape
// of the contract examples (`VersionListInReview`), the providers the screen needs and the permissions of each role.
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../api';
import { FluxoRoot } from '../design-system';

if (!('ResizeObserver' in globalThis)) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

export const API = 'https://api.teste';
export const WORKFLOW_ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01';
export const OTHER_WORKFLOW_ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d02';

const CARLA = { id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c01', name: 'Carla Dias' };
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };

/** The Approver. */
export const APPROVER = ['workflows.view', 'versions.approve'];
/** Publishes the approved versions. */
export const PUBLISHER = ['workflows.view', 'versions.publish'];
/** The Admin of the example: approves and publishes. */
export const ADMIN = ['workflows.view', 'versions.approve', 'versions.publish'];
/** The Auditor: only sees. */
export const AUDITOR = ['workflows.view', 'audit.view'];

/** "Now" in the tests: half an hour after the submission of v2. */
export const NOW = new Date('2026-12-10T14:30:00Z');

export type Version = Schemas['WorkflowVersion'];

/** v2 of the example workflow in review, sent by Carla (`VersionListInReview`). */
export const V2_IN_REVIEW: Version = {
  workflow_id: WORKFLOW_ID,
  workflow: { id: WORKFLOW_ID, name: 'Campanha de referência — versões' },
  number: 2,
  status: 'in_review',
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
  test_run: { ran_at: '2026-12-10T14:00:00Z', total: 5, passed: 4, failed: 1, invalid: 0 },
  test_changes: { total: 1, client_expected_changed: 1 },
};

/** A version of another workflow, approved by Bruno and waiting to be published. */
export const V3_APPROVED: Version = {
  ...V2_IN_REVIEW,
  workflow_id: OTHER_WORKFLOW_ID,
  workflow: { id: OTHER_WORKFLOW_ID, name: 'Campanha de verão' },
  number: 3,
  status: 'approved',
  message: 'Inclui a categoria D',
  submitted_at: '2026-12-10T11:00:00Z',
  decision: { kind: 'approved', by: BRUNO, at: '2026-12-10T12:00:00Z', reason: null },
  test_run: { ran_at: '2026-12-10T12:00:00Z', total: 3, passed: 3, failed: 0, invalid: 0 },
};

/** v1 published by Bruno. */
export const V1_PUBLISHED: Version = {
  ...V2_IN_REVIEW,
  number: 1,
  status: 'published',
  message: 'Versão inicial',
  base_version: null,
  submitted_at: '2026-12-09T10:00:00Z',
  decision: { kind: 'approved', by: BRUNO, at: '2026-12-09T10:30:00Z', reason: null },
  published_by: BRUNO,
  published_at: '2026-12-09T11:00:00Z',
  test_run: { ran_at: '2026-12-09T10:30:00Z', total: 0, passed: 0, failed: 0, invalid: 0 },
  test_changes: { total: 0, client_expected_changed: 0 },
};

/** v4 returned by Bruno, with the reason. */
export const V4_RETURNED: Version = {
  ...V2_IN_REVIEW,
  number: 4,
  status: 'returned',
  message: 'Atualiza o objetivo',
  decision: { kind: 'returned', by: BRUNO, at: '2026-12-10T13:00:00Z', reason: 'Falta o aceite do cliente.' },
};

export function page(items: Version[], next_cursor: string | null = null): Schemas['WorkflowVersionList'] {
  return { items, next_cursor };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** problem+json error of the contract. */
export function problem(status: number, code: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'Erro', status, detail: `Texto do servidor para ${code}.`, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

type Answer = Response | ((request: Request) => Response | Promise<Response>);

/**
 * fetch simulated: `GET /v1/session` and `GET /v1/versions`, which answers by the `status` of the request
 * (`in_review`, `approved` or `published` + `returned`), as the API filters. A section with no answer set gets an empty page.
 */
export function simulateApi(permissions: readonly string[] = ADMIN) {
  const answers = new Map<string, Answer>();
  const calls: Request[] = [];
  const tenant = { id: '20000000-0000-0000-0000-000000000001', name: 'Distribuidora Exemplo' };
  const session: Schemas['Session'] = {
    user: { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza', email: 'ana@exemplo.com' },
    tenants: [tenant],
    current_tenant: tenant,
    permissions: [...permissions],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      calls.push(request.clone());
      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/v1/session') return json(session);
      if (request.method === 'GET' && url.pathname === '/v1/versions') {
        const key = url.searchParams.getAll('status').join('+');
        const answer = answers.get(key);
        if (answer === undefined) return json(page([]));
        return typeof answer === 'function' ? answer(request) : answer.clone();
      }
      return new Response(`rota não simulada: ${request.method} ${url.pathname}`, { status: 599 });
    }),
  );
  return {
    /** Sets the answer of a section: `in_review`, `approved` or `published+returned`. */
    respond(statuses: string, answer: Answer) {
      answers.set(statuses, answer);
    },
    /** The requests to `GET /v1/versions`, in order. */
    versionCalls(): Request[] {
      return calls.filter((request) => new URL(request.url).pathname === '/v1/versions');
    },
  };
}

export type SimulatedApi = ReturnType<typeof simulateApi>;

export interface Screen {
  user: UserEvent;
  queryClient: QueryClient;
}

/** The product QueryClient, without retrying failed queries: the error tests do not wait for the 3 retries. */
export function testQueryClient(): QueryClient {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  return queryClient;
}

/** Renders a screen with the API (cookie mode), the product QueryClient and the module root. */
export function renderScreen(screenElement: ReactElement, queryClient: QueryClient = testQueryClient()): Screen {
  // No pause between actions: the default (a macrotask per keystroke or click) piles up when the machine is busy (F43).
  const user = userEvent.setup({ delay: null });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{screenElement}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user, queryClient };
}
