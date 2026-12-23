import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { useDefinitionSymbols } from './queries';

const API = 'https://api.teste';
const WORKFLOW_ID = '30000000-0000-0000-0000-000000000001';

type Definition = Schemas['WorkflowDefinition'];
const definitionWith = (scale: number): Definition =>
  ({
    schema_version: 1,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
    parameters: [],
    root: { batch_source: null, inputs: [{ name: 'valor', cardinality: 'linear', type: 'decimal', scale }], nodes: [], output: { fields: [] } },
  }) as unknown as Definition;

/** The answer of the analysis with one symbol: every field of the contract, typed by it. */
function analysis(name: string): Schemas['Analysis'] {
  const symbol: Schemas['Symbol'] = { name, type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'input', node_id: null, group_id: null, scope: null };
  return { problems: [], symbols: [symbol], dependencies: [], order: [], groups: [], components: [], workflow_dependencies: [] };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useDefinitionSymbols', () => {
  it('uma definição nova (o rascunho mudou) pede a análise de novo, e os símbolos são os da definição nova', async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        const body = (await request.clone().json()) as { definition: Definition };
        bodies.push(body);
        const scale = (body.definition.root.inputs[0] as { scale: number }).scale;
        return new Response(JSON.stringify(analysis(`valor_${String(scale)}`)), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiProvider>
    );
    const { result, rerender } = renderHook(({ definition }) => useDefinitionSymbols(WORKFLOW_ID, ['test-trace'], definition), {
      wrapper,
      initialProps: { definition: definitionWith(2) },
    });
    await waitFor(() => expect(result.current?.map((symbol) => symbol.name)).toEqual(['valor_2']));

    rerender({ definition: definitionWith(4) });

    await waitFor(() => expect(result.current?.map((symbol) => symbol.name)).toEqual(['valor_4']));
    expect(bodies).toHaveLength(2);
  });
});

describe('useDefinitionSymbols: versão do schema', () => {
  it('manda a definição de uma versão antiga na versão 7 e completa', async () => {
    const bodies: { definition: Definition }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        bodies.push((await request.clone().json()) as { definition: Definition });
        return new Response(JSON.stringify(analysis('x')), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiProvider>
    );
    const old: Definition = { schema_version: 2, kind: 'function', settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } }, root: { inputs: [], nodes: [], output: { fields: [] } } };
    const { result } = renderHook(() => useDefinitionSymbols(WORKFLOW_ID, ['v'], old), { wrapper });

    await waitFor(() => expect(result.current).toBeDefined());
    expect(bodies[0]?.definition).toMatchObject({ schema_version: 8, parameters: [], dependencies: [], root: { batch_source: null } });
  });
});
