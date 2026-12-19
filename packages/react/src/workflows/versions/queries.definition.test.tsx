import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { useVersionDefinition } from './queries';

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
  it('a definição de uma versão (useVersionDefinition)', async () => {
    const wrapper = reading({ draft_revision: 3, definition: FUNCTION_DEFINITION } satisfies Schemas['WorkflowVersionDefinition']);
    const { result } = renderHook(() => useVersionDefinition(WORKFLOW_ID, 1), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.parameters).toEqual([]);
    expect(result.current.data?.root.batch_source).toBeNull();
    expect(result.current.data?.settings).toMatchObject(COMPLETE_SETTINGS);
    expect(result.current.data?.schema_version).toBe(7);
  });
});
