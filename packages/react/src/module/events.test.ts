import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSessionData } from '../session';
import { workflowVersionKey } from '../workflows';
import { watchModuleEvents, type FluxoEvent } from './events';

const WORKFLOW_ID = '30000000-0000-0000-0000-000000000001';
const PUBLISHED = { status: 'published' };

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const queryClient = new QueryClient();
  const events: FluxoEvent[] = [];
  const stop = watchModuleEvents(queryClient, (event) => events.push(event));
  return { queryClient, events, stop };
}

describe('watchModuleEvents', () => {
  it('avisa quando a resposta de Publicar versão é escrita na chave da versão, e só uma vez', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    expect(events).toEqual([{ type: 'version_published', workflowId: WORKFLOW_ID, number: 2 }]);
  });

  it('uma versão lida da API (fetch) que já vem publicada não avisa, nem depois de um refetch', async () => {
    const { queryClient, events } = setup();
    const key = workflowVersionKey(WORKFLOW_ID, 2);
    await queryClient.fetchQuery({ queryKey: key, queryFn: () => Promise.resolve(PUBLISHED) });
    await queryClient.refetchQueries({ queryKey: key });
    expect(events).toEqual([]);
  });

  it('só a chave da versão conta: uma chave mais funda ou outra não avisa', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData([...workflowVersionKey(WORKFLOW_ID, 2), 'definition'], PUBLISHED);
    queryClient.setQueryData(['executions', WORKFLOW_ID, 'versions', 2], PUBLISHED);
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 3), { status: 'approved' });
    expect(events).toEqual([]);
  });

  it('depois de parar de observar (desmonte), não avisa mais', () => {
    const { queryClient, events, stop } = setup();
    stop();
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    expect(events).toEqual([]);
  });

  it('no StrictMode (observar, parar, observar de novo) avisa uma vez só', () => {
    const queryClient = new QueryClient();
    const events: FluxoEvent[] = [];
    watchModuleEvents(queryClient, (event) => events.push(event))();
    watchModuleEvents(queryClient, (event) => events.push(event));
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    expect(events).toHaveLength(1);
  });

  it('depois de limpar a sessão, a escrita de outra pessoa volta a poder avisar', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    clearSessionData(queryClient);
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    expect(events).toHaveLength(2);
  });

  it('um onEvent que lança erro é reportado e não quebra a escrita no cache', () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const queryClient = new QueryClient();
    const boom = new Error('hospedeiro');
    watchModuleEvents(queryClient, () => {
      throw boom;
    });
    const key = workflowVersionKey(WORKFLOW_ID, 2);
    expect(() => queryClient.setQueryData(key, PUBLISHED)).not.toThrow();
    expect(queryClient.getQueryData(key)).toEqual(PUBLISHED);
    expect(reported).toHaveBeenCalledWith(boom);
  });
});
