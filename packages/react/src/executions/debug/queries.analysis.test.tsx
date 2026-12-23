import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, completeDefinition, type Schemas } from '../../api';
import { useDefinitionAnalysis } from './queries';

// Depurar sends the frozen definition to the analysis in the current version of the schema (the backend refuses a version 1 to 3
// that has fields of a later one); the definition the screen shows keeps the version it came from (D327).

const API = 'https://api.teste';
const WORKFLOW_ID = '30000000-0000-0000-0000-000000000001';

const OLD: Schemas['WorkflowDefinition'] = {
  schema_version: 2,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: {
    inputs: [],
    nodes: [
      {
        id: 'grp_pontuacao',
        type: 'component',
        name: 'Pontuação',
        description: null,
        position: { x: 0, y: 0 },
        collapsed: false,
        ref: { workflow_id: 'f0000000-0000-4000-8000-000000000001', version: 1 },
        inputs: [],
        outputs: [],
      },
    ],
    output: { fields: [] },
  },
};
const ANALYSIS: Schemas['Analysis'] = { problems: [], symbols: [], dependencies: [], order: [], groups: [], components: [], workflow_dependencies: [] };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useDefinitionAnalysis', () => {
  it('manda a definição de uma execução de versão antiga, com componente, na versão 7 e completa; a que a tela vê fica na de origem', async () => {
    const bodies: { definition: Schemas['WorkflowDefinition'] }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request) => {
        bodies.push((await request.clone().json()) as { definition: Schemas['WorkflowDefinition'] });
        return new Response(JSON.stringify(ANALYSIS), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiProvider>
    );
    const shown = completeDefinition(OLD);
    const { result } = renderHook(() => useDefinitionAnalysis('exec-1', WORKFLOW_ID, shown), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(bodies).toHaveLength(1);
    expect(bodies[0]?.definition).toMatchObject({ schema_version: 8, parameters: [], dependencies: [], root: { batch_source: null } });
    expect(bodies[0]?.definition.root.nodes).toEqual(OLD.root.nodes);
    expect(shown.schema_version).toBe(2);
  });
});
