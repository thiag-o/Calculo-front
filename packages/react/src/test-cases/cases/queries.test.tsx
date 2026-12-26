import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { draftRevisionKey, useDraftComponentNames, useDraftRevision } from './queries';
import { savedDraft } from '../reference-files/reference-files.test-support';

const API = 'https://api.example.test';
const WORKFLOW = 'wf-1';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('leituras do rascunho salvo nos testes do workflow', () => {
  it.each([
    ['a revisão', useDraftRevision],
    ['os nomes dos componentes', useDraftComponentNames],
  ])('%s completa a definição que vem sem parameters nem dependencies', async (_name, useRead) => {
    const draft = savedDraft(7);
    const answered = { ...draft, definition: { ...draft.definition, parameters: undefined } } satisfies Schemas['Draft'];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(answered), { headers: { 'content-type': 'application/json' } }));
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </ApiProvider>
    );

    const { result } = renderHook(() => useRead(WORKFLOW), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());

    const cached = client.getQueryData<Schemas['Draft']>(draftRevisionKey(WORKFLOW));
    expect(cached?.definition.parameters).toEqual([]);
    expect(cached?.definition.dependencies).toEqual([]);
  });
});
