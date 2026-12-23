import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { useExecutionDefinition } from './definition';

// The frozen definition of an execution is completed where it is read, the one of the batch and the ones of the components inside
// it, and keeps the `schema_version` of its origin (ensaio do épico 12, item 1; D327).

const API = 'https://api.teste';
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01';

const OLD_BATCH: Schemas['WorkflowDefinition'] = {
  schema_version: 2,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: { inputs: [], nodes: [], output: { fields: [] } },
};
const FUNCTION_WITHOUT_FIELDS: Schemas['WorkflowDefinition'] = {
  schema_version: 7,
  kind: 'function',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: { inputs: [], nodes: [], output: { fields: [] } },
};

function frozen(definition: Schemas['WorkflowDefinition'], componentDefinition: Schemas['WorkflowDefinition']): Schemas['ExecutionDefinition'] {
  return {
    draft_revision: 3,
    workflow_version: 1,
    variable_types: null,
    definition,
    components: {
      grp_pontuacao: { workflow_id: 'f0000000-0000-4000-8000-000000000001', workflow_name: 'Pontuação', version: 1, definition: componentDefinition, variable_types: {} },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function read(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider apiUrl={API}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiProvider>
  );
  return renderHook(() => useExecutionDefinition(EXECUTION_ID), { wrapper });
}

describe('useExecutionDefinition', () => {
  it('completa a função sem parameters que vem dentro do componente, e a definição de uma versão antiga, sem mudar o schema_version', async () => {
    const { result } = read(frozen(OLD_BATCH, FUNCTION_WITHOUT_FIELDS));

    await waitFor(() => expect(result.current.data).toBeDefined());
    const { definition, components } = result.current.data!;
    expect(definition.schema_version).toBe(2);
    expect(definition.parameters).toEqual([]);
    expect(definition.root.batch_source).toBeNull();
    expect(definition.settings).toMatchObject({ error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' });
    const inside = components.grp_pontuacao!.definition;
    expect(inside.schema_version).toBe(7);
    expect(inside.parameters).toEqual([]);
    expect(inside.root.batch_source).toBeNull();
  });

  it('uma definição já completa chega com o mesmo conteúdo', async () => {
    const complete: Schemas['WorkflowDefinition'] = {
      ...OLD_BATCH,
      schema_version: 8,
      settings: { ...OLD_BATCH.settings, error_limit_percent: '8', trace_level: 'full', pre_validation_alert_percent: '3' },
      parameters: [],
      dependencies: [],
      root: { ...OLD_BATCH.root, batch_source: null },
    };
    const body = frozen(complete, complete);
    const { result } = read(body);

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual(body);
  });
});
