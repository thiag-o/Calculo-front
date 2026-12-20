import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { useSavedDraft, useVersionDefinition } from './queries';

// The two reads of "Simular" on the Testes screen complete the definition where they take it (D327).

const API = 'https://api.teste';
const WORKFLOW_ID = '30000000-0000-0000-0000-000000000001';
const DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 7,
  kind: 'function',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: { inputs: [], nodes: [], output: { fields: [] } },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function wrapperFor(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <ApiProvider apiUrl={API}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiProvider>
  );
}

describe('leituras do Simular', () => {
  it('useSavedDraft completa o rascunho de uma função sem parameters', async () => {
    const draft: Schemas['Draft'] = {
      workflow_id: WORKFLOW_ID,
      revision: 2,
      definition: DEFINITION,
      problems: [],
      symbols: [],
      dependencies: [],
      order: [],
      groups: [],
      components: [],
      workflow_dependencies: [],
      updated_at: '2026-12-19T10:00:00Z',
      updated_by: { id: '5f0c2a8e-4b1d-4c3e-9a77-1d2e3f4a5b6c', name: 'Ana Souza' },
    };
    const { result } = renderHook(() => useSavedDraft(WORKFLOW_ID), { wrapper: wrapperFor(draft) });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.definition.parameters).toEqual([]);
    expect(result.current.data?.definition.root.batch_source).toBeNull();
  });

  it('useVersionDefinition completa a definição da versão', async () => {
    const body: Schemas['WorkflowVersionDefinition'] = { draft_revision: 3, definition: DEFINITION };
    const { result } = renderHook(() => useVersionDefinition(WORKFLOW_ID, 1), { wrapper: wrapperFor(body) });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.definition.parameters).toEqual([]);
    expect(result.current.data?.definition.settings).toMatchObject({ error_limit_percent: '5' });
  });
});
