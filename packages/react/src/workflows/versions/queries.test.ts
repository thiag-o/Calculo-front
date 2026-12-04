import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { WORKFLOW_LISTS_KEY, refreshAfterVersionChange, workflowDraftKey, workflowKey, workflowVersionKey, workflowVersionListKey } from '../queries';

const ID = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d01';

function seeded() {
  const queryClient = new QueryClient();
  const keys = {
    workflow: workflowKey(ID),
    draft: workflowDraftKey(ID),
    lists: [...WORKFLOW_LISTS_KEY, {}],
    versions: workflowVersionListKey(ID),
    version: workflowVersionKey(ID, 2),
    testRun: [...workflowVersionKey(ID, 2), 'test-run'],
    testResults: [...workflowVersionKey(ID, 2), 'test-results'],
    otherRun: [...workflowVersionKey(ID, 1), 'test-run'],
    description: [...workflowKey(ID), 'description', 'v2'],
  };
  for (const key of Object.values(keys)) queryClient.setQueryData(key, { seeded: true });
  return { queryClient, keys };
}

describe('Versões: o cache depois de enviar, decidir e publicar', () => {
  it('lê de novo o workflow, as listas, as versões e as descrições, sem tocar no rascunho', async () => {
    const { queryClient, keys } = seeded();
    await refreshAfterVersionChange(queryClient, ID);
    const stale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(stale(keys.workflow)).toBe(true);
    expect(stale(keys.lists)).toBe(true);
    expect(stale(keys.versions)).toBe(true);
    expect(stale(keys.version)).toBe(true);
    expect(stale(keys.testResults)).toBe(true);
    expect(stale(keys.description)).toBe(true);
    expect(stale(keys.draft)).toBe(false);
  });

  it('a rodada dos testes da versão decidida sai do cache; a das outras versões fica (ADR 0088)', async () => {
    const { queryClient, keys } = seeded();
    await refreshAfterVersionChange(queryClient, ID, 2);
    expect(queryClient.getQueryData(keys.testRun)).toBeUndefined();
    expect(queryClient.getQueryData(keys.otherRun)).toEqual({ seeded: true });
    expect(queryClient.getQueryState(keys.testResults)?.isInvalidated).toBe(true);
  });
});
