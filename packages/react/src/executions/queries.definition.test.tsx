import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../api';
import { useSimulationDraft, useSimulationVersion } from './simulation/queries';
import { usePublishedDefinition } from './trigger/queries';

// Every read of a definition completes it where it takes it: a function (new, or born from Componentizar) comes from the
// backend without `parameters`, without `root.batch_source` and with two settings only (ensaio do épico 12, item 1).

const API = 'https://api.teste';
const WORKFLOW_ID = '30000000-0000-0000-0000-000000000001';

const FUNCTION_DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 7,
  kind: 'function',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: { inputs: [], nodes: [], output: { fields: [] } },
};

const COMPLETE_SETTINGS = { error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' };

afterEach(() => {
  vi.unstubAllGlobals();
});

function reading(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider apiUrl={API}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiProvider>
  );
  return wrapper;
}

describe('a definição de uma função chega completa', () => {
  it('a definição publicada do disparo (usePublishedDefinition)', async () => {
    const wrapper = reading({ draft_revision: 3, definition: FUNCTION_DEFINITION } satisfies Schemas['WorkflowVersionDefinition']);
    const { result } = renderHook(() => usePublishedDefinition(WORKFLOW_ID, 1), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.definition.parameters).toEqual([]);
    expect(result.current.data?.definition.root.batch_source).toBeNull();
  });

  it('a versão da simulação (useSimulationVersion)', async () => {
    const wrapper = reading({ draft_revision: 3, definition: FUNCTION_DEFINITION } satisfies Schemas['WorkflowVersionDefinition']);
    const { result } = renderHook(() => useSimulationVersion(WORKFLOW_ID, 1), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.definition.parameters).toEqual([]);
  });

  it('o rascunho da simulação (useSimulationDraft)', async () => {
    const draft: Schemas['Draft'] = {
      workflow_id: WORKFLOW_ID,
      revision: 2,
      definition: FUNCTION_DEFINITION,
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
    const wrapper = reading(draft);
    const { result } = renderHook(() => useSimulationDraft(WORKFLOW_ID), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.definition.parameters).toEqual([]);
    expect(result.current.data?.definition.settings).toMatchObject(COMPLETE_SETTINGS);
  });
});
