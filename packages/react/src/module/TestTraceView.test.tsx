import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api';
import { FluxoRoot } from '../design-system';
import type { TestResult, TestTraceArgs } from '../test-cases';
import { renderTestTraceFor } from './TestTraceView';

const API = 'https://api.teste';
const WORKFLOW_ID = '30000000-0000-0000-0000-000000000001';
const DEFINITION = {
  schema_version: 1,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
  parameters: [],
  root: { batch_source: null, inputs: [{ name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 }], nodes: [], output: { fields: [{ name: 'pontos', variable: 'pontos' }] } },
};
const TRACE = {
  status: 'ok',
  record_key: null,
  inputs: [],
  nodes: [],
  outputs: { pontos: '16.50' },
  input_hash: 'sha256:aa',
  output_hash: 'sha256:bb',
  error: null,
  warnings: [],
} as unknown as TestTraceArgs['trace'];
const RESULT = { name: 'Teste' } as unknown as TestResult;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function reply(routes: Record<string, Response[]>) {
  const fetchMock = vi.fn((input: Request) => {
    const url = new URL(input.url);
    const queue = routes[`${input.method} ${url.pathname}`];
    const next = queue?.length ? queue.shift() : undefined;
    return Promise.resolve(next ?? new Response('{}', { status: 404, headers: { 'Content-Type': 'application/problem+json' } }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The reads of the definition (the analysis for the symbols is a POST and is not counted). */
const reads = (fetchMock: ReturnType<typeof reply>) => fetchMock.mock.calls.filter(([request]) => request.method === 'GET');

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const failure = () =>
  new Response(JSON.stringify({ type: 'about:blank', title: 'Erro', status: 500, detail: 'x', code: 'internal_error' }), {
    status: 500,
    headers: { 'Content-Type': 'application/problem+json' },
  });

function show(target: Parameters<typeof renderTestTraceFor>[1]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup({ delay: null });
  const trace = renderTestTraceFor(WORKFLOW_ID, target);
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{trace({ trace: TRACE, result: RESULT })}</QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user };
}

describe('o trace de um teste', () => {
  it('carregando, mostra o estado de espera e depois desenha o trace com a definição do rascunho salvo', async () => {
    const calls = reply({ [`GET /v1/workflows/${WORKFLOW_ID}/draft`]: [ok({ workflow_id: WORKFLOW_ID, revision: 3, definition: DEFINITION })] });
    show({ kind: 'draft' });

    expect(screen.getByText('Carregando a definição do teste')).toBeInTheDocument();
    expect(await screen.findByText(/pontos/)).toBeInTheDocument();
    expect(reads(calls)).toHaveLength(1);
  });

  it('com uma versão, lê a definição congelada dela', async () => {
    const calls = reply({ [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`]: [ok({ draft_revision: 3, definition: DEFINITION })] });
    show({ kind: 'version', number: 2 });

    expect(await screen.findByText(/pontos/)).toBeInTheDocument();
    expect(reads(calls)).toHaveLength(1);
  });

  it('pede a análise da definição para os símbolos, e uma análise recusada não quebra o trace', async () => {
    const calls = reply({
      [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`]: [ok({ draft_revision: 3, definition: DEFINITION })],
      [`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`]: [failure()],
    });
    show({ kind: 'version', number: 2 });

    expect(await screen.findByText(/pontos/)).toBeInTheDocument();
    expect(calls.mock.calls.some(([request]) => request.method === 'POST' && request.url.endsWith('/draft/analysis'))).toBe(true);
  });

  it('o erro da definição mostra a nota com "Tentar de novo", que lê de novo', async () => {
    reply({ [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`]: [failure(), ok({ draft_revision: 3, definition: DEFINITION })] });
    const { user } = show({ kind: 'version', number: 2 });

    expect(await screen.findByText('Não foi possível carregar a definição do teste')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText(/pontos/)).toBeInTheDocument();
  });
});

describe('as leituras do trace de um teste', () => {
  /** The queries in the cache whose key has the part `part`. */
  const queriesWith = (queryClient: QueryClient, part: string) => queryClient.getQueryCache().findAll().filter((query) => query.queryKey.includes(part));

  function showIn(queryClient: QueryClient, target: Parameters<typeof renderTestTraceFor>[1]) {
    const trace = renderTestTraceFor(WORKFLOW_ID, target);
    render(
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>{trace({ trace: TRACE, result: RESULT })}</QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>,
    );
  }

  it('o trace de uma versão não deixa no cache a leitura do rascunho, parada e sem uso', async () => {
    reply({ [`GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`]: [ok({ draft_revision: 3, definition: DEFINITION })] });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    showIn(queryClient, { kind: 'version', number: 2 });

    expect(await screen.findByText(/pontos/)).toBeInTheDocument();
    expect(queriesWith(queryClient, 'test-trace')).toHaveLength(0);
  });

  it('o trace do rascunho não deixa no cache a leitura da definição da "versão 0"', async () => {
    reply({ [`GET /v1/workflows/${WORKFLOW_ID}/draft`]: [ok({ workflow_id: WORKFLOW_ID, revision: 3, definition: DEFINITION })] });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    showIn(queryClient, { kind: 'draft' });

    expect(await screen.findByText(/pontos/)).toBeInTheDocument();
    expect(queriesWith(queryClient, 'definition')).toHaveLength(0);
  });
});
