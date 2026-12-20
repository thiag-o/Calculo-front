// Support for the Description tests (not a test and not shipped in the package): API simulated per route, data in the
// shape of the contract examples, the providers the screen needs and the browser features jsdom lacks (used by Radix).
import '@testing-library/jest-dom/vitest';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { ApiProvider, createQueryClient, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';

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
export const WORKFLOW_ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01';
export const WORKFLOW_NAME = 'Campanha de referência — versões';

const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };

export function session(permissions: readonly string[] = ['workflows.view']): Schemas['Session'] {
  const tenant = { id: '20000000-0000-0000-0000-000000000001', name: 'Distribuidora Exemplo' };
  return {
    user: { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza', email: 'ana@exemplo.com' },
    tenants: [tenant],
    current_tenant: tenant,
    permissions: [...permissions],
  };
}

/** The workflow with v2 published. */
export const PUBLISHED_WORKFLOW: Schemas['Workflow'] = {
  id: WORKFLOW_ID,
  name: WORKFLOW_NAME,
  objective: 'Pontos da campanha de fevereiro por item vendido.',
  kind: 'batch',
  updated_at: '2026-12-10T13:00:00Z',
  updated_by: BRUNO,
  draft: { revision: 31, updated_at: '2026-12-10T13:00:00Z', updated_by: BRUNO, node_count: 5, problem_count: 0 },
  created_at: '2026-11-18T13:40:00Z',
  created_by: BRUNO,
  published_version: { number: 2, message: 'Ajusta multiplicador de PE para 1,25', published_at: '2026-12-10T14:00:00Z', published_by: BRUNO },
  open_version: null,
  test_case_count: 5,
};

/** A workflow without a published version. */
export const UNPUBLISHED_WORKFLOW: Schemas['Workflow'] = { ...PUBLISHED_WORKFLOW, published_version: null };

function version(number: number, status: Schemas['WorkflowVersion']['status']): Schemas['WorkflowVersion'] {
  return {
    workflow_id: WORKFLOW_ID,
    workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
    number,
    status,
    message: `Versão ${number}`,
    draft_revision: 10 + number,
    base_version: number > 1 ? number - 1 : null,
    submitted_by: BRUNO,
    submitted_at: '2026-12-10T12:00:00Z',
    decision: null,
    published_by: null,
    published_at: null,
    superseded_by: null,
    superseded_at: null,
    test_run: { total: 5, passed: 5, failed: 0, invalid: 0, ran_at: '2026-12-10T12:01:00Z' },
    test_changes: { total: 0, client_expected_changed: 0 },
  };
}

/** v2 published, v1 superseded (newest first, as the API lists). */
export const VERSIONS: Schemas['WorkflowVersionList'] = { items: [version(2, 'published'), version(1, 'superseded')], next_cursor: null };

const text = (value: string): Schemas['DescriptionSegment'] => ({ kind: 'text', text: value, workflow_id: null, version: null });
const code = (value: string): Schemas['DescriptionSegment'] => ({ kind: 'code', text: value, workflow_id: null, version: null });
const fixed = (value: string): Schemas['DescriptionSegment'] => ({ kind: 'value', text: value, workflow_id: null, version: null });

/** The description of v2 (shape of the contract example `DescriptionVersion2`, with fewer sections). */
export const DESCRIPTION_V2: Schemas['Description'] = {
  target: { kind: 'version', revision: 31, version: 2 },
  workflow: { id: WORKFLOW_ID, name: WORKFLOW_NAME },
  objective: 'Pontos da campanha de fevereiro por item vendido.',
  sections: [
    {
      key: 'records',
      title: 'De onde vêm os registros',
      items: [
        {
          node_id: 'src_itens',
          title: 'Campanha: itens',
          lines: [[text('Um registro por linha, identificado por '), code('nota_id'), text(' e '), code('item_seq'), text('.')]],
          children: [],
        },
      ],
    },
    {
      key: 'steps',
      title: 'Decisões e cálculos, em ordem',
      items: [
        {
          node_id: 'grp_pontuacao',
          title: 'Pontuação',
          lines: [[text('Grupo; entrega '), code('elegivel'), text(' e '), code('pontos'), text('.')]],
          children: [
            {
              node_id: 'td_multiplicador',
              title: 'Multiplicador',
              lines: [
                [text('Regra 4: se '), code('uf'), text(' = "PE", então '), code('multiplicador'), text(' = '), fixed('1,10')],
              ],
              children: [],
            },
          ],
        },
      ],
    },
    {
      key: 'output',
      title: 'Saída',
      items: [{ node_id: null, title: 'Saída', lines: [[text('Os campos '), code('pontos'), text('.')]], children: [] }],
    },
  ],
};

/** The description of the draft. */
export const DESCRIPTION_DRAFT: Schemas['Description'] = {
  ...DESCRIPTION_V2,
  target: { kind: 'draft', revision: 31, version: null },
  objective: 'Objetivo do rascunho.',
};

/** The diff of v2 against v1 (contract example `DescriptionDiffVersion2`). */
export const DIFF_V2: Schemas['DescriptionDiff'] = {
  from: { kind: 'version', revision: 12, version: 1 },
  to: { kind: 'version', revision: 31, version: 2 },
  changes: [
    {
      section: 'steps',
      node_id: 'td_multiplicador',
      kind: 'changed',
      segments: [text('Multiplicador, regra 4: multiplicador passou de '), fixed('1,10'), text(' para '), fixed('1,25'), text('.')],
    },
  ],
  tests: [],
};

export const EMPTY_DIFF: Schemas['DescriptionDiff'] = { ...DIFF_V2, changes: [], tests: [] };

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

type RouteResponse = Response | Promise<Response> | ((request: Request) => Response | Promise<Response>);

/**
 * fetch simulated per route ("METHOD /path", without the query). Each route has a queue of responses: the last one repeats.
 * A route without a configured response answers 599 (it becomes `unexpected_response` on screen).
 */
export function simulateApi(permissions: readonly string[] = ['workflows.view']) {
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

/** The routes of a published workflow with its two versions, the description of v2 and the draft. */
export function respondPublished(api: SimulatedApi) {
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}`, json(PUBLISHED_WORKFLOW));
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions`, json(VERSIONS));
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/2/description`, json(DESCRIPTION_V2));
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft/description`, json(DESCRIPTION_DRAFT));
}

export interface Screen {
  user: UserEvent;
  queryClient: QueryClient;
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

/** The product QueryClient, without retrying failed queries: the error tests do not wait for the 3 retries. */
export function testQueryClient(): QueryClient {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false }, mutations: { retry: false } });
  return queryClient;
}

/** The description of the "— componente" workflow: the instance is a step, the function name in mono (E12-31, D243). */
export const DESCRIPTION_WITH_COMPONENT: Schemas['Description'] = {
  ...DESCRIPTION_V2,
  sections: [
    {
      key: 'steps',
      title: 'Decisões e cálculos, em ordem',
      items: [
        {
          node_id: 'grp_pontuacao',
          title: 'Pontuação',
          lines: [
            [text('Componente '), code('Pontuação da campanha'), text(' na versão 1.')],
            [text('Entradas: '), code('categoria'), text(' ← '), code('categoria'), text(', '), code('valor_item'), text(' ← '), code('valor_item'), text('.')],
            [text('Saídas: '), code('elegivel'), text(', '), code('pontos'), text('.')],
          ],
          children: [],
        },
      ],
    },
  ],
};

/** The description of a function: the first section is "Entradas do componente", with the inputs in mono and their types. */
export const DESCRIPTION_OF_FUNCTION: Schemas['Description'] = {
  ...DESCRIPTION_V2,
  workflow: { id: WORKFLOW_ID, name: 'Pontuação da campanha' },
  sections: [
    {
      key: 'records',
      title: 'Entradas do componente',
      items: [
        {
          node_id: null,
          title: 'Entradas',
          lines: [
            [code('categoria'), text(': '), text('texto'), text('.')],
            [code('valor_item'), text(': '), text('decimal com 2 casas'), text('.')],
            [code('itens'), text(': '), text('lista'), text('.')],
          ],
          children: [],
        },
      ],
    },
  ],
};

/** The diff of a group that became a component pinned to a version (contract example `DescriptionDiffComponentVersion`). */
export const DIFF_COMPONENT_VERSION: Schemas['DescriptionDiff'] = {
  from: { kind: 'version', revision: 9, version: 1 },
  to: { kind: 'version', revision: 10, version: 2 },
  changes: [
    {
      section: 'steps',
      node_id: 'grp_pontuacao',
      kind: 'changed',
      segments: [text('Pontuação: o componente passou da '), fixed('v1'), text(' para a '), fixed('v2'), text('.')],
    },
  ],
  tests: [],
};
