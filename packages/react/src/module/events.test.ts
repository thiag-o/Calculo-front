import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSessionData } from '../session';
import { executionKey } from '../executions';
import { workflowVersionKey } from '../workflows';
import { watchComponentization, watchModuleEvents, type FluxoEvent } from './events';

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

  it('sem o reportError do ambiente, o erro do onEvent vai para o console.error e a escrita no cache termina', () => {
    vi.stubGlobal('reportError', undefined);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const queryClient = new QueryClient();
    const boom = new Error('hospedeiro');
    watchModuleEvents(queryClient, () => {
      throw boom;
    });
    const key = workflowVersionKey(WORKFLOW_ID, 2);
    expect(() => queryClient.setQueryData(key, PUBLISHED)).not.toThrow();
    expect(queryClient.getQueryData(key)).toEqual(PUBLISHED);
    expect(logged).toHaveBeenCalledWith(boom);
    logged.mockRestore();
  });
});

const EXECUTION_ID = '60000000-0000-0000-0000-000000000002';
const ORIGIN_ID = '60000000-0000-0000-0000-000000000001';

/** The answer of **Confirmar entrega** (`POST …/confirmation`): the reprocessing `delivering`, with who confirmed and when. */
const CONFIRMED = {
  id: EXECUTION_ID,
  workflow_id: WORKFLOW_ID,
  mode: 'reprocessing',
  status: 'delivering',
  cancel_requested_at: null,
  origin_execution: { id: ORIGIN_ID, mode: 'batch', created_at: '2026-12-10T09:00:00Z' },
  confirmation: { expires_at: '2026-12-17T14:00:00Z', confirmed_by: { id: 'u1', name: 'Ana' }, confirmed_at: '2026-12-10T14:00:00Z' },
};

describe('watchModuleEvents: o reprocessamento confirmado', () => {
  it('avisa quando a resposta de Confirmar entrega é escrita na chave da execução, e só uma vez', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData(executionKey(EXECUTION_ID), CONFIRMED);
    queryClient.setQueryData(executionKey(EXECUTION_ID), { ...CONFIRMED, status: 'delivering' });
    expect(events).toEqual([{ type: 'reprocessing_confirmed', executionId: EXECUTION_ID, originExecutionId: ORIGIN_ID, workflowId: WORKFLOW_ID }]);
  });

  it('um reprocessamento que ainda espera a confirmação, ou o disparo do reprocessamento, não avisa', () => {
    const { queryClient, events } = setup();
    const waiting = { ...CONFIRMED, status: 'awaiting_confirmation', confirmation: { ...CONFIRMED.confirmation, confirmed_by: null, confirmed_at: null } };
    queryClient.setQueryData(executionKey(EXECUTION_ID), { ...waiting, status: 'pending', confirmation: null });
    queryClient.setQueryData(executionKey(EXECUTION_ID), waiting);
    expect(events).toEqual([]);
  });

  it('só o reprocessamento conta: um lote entregando, ou um cancelamento pedido, não avisa', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData(executionKey(EXECUTION_ID), { ...CONFIRMED, mode: 'batch' });
    queryClient.setQueryData(executionKey(ORIGIN_ID), { ...CONFIRMED, id: ORIGIN_ID, cancel_requested_at: '2026-12-10T14:01:00Z' });
    expect(events).toEqual([]);
  });

  it('uma execução lida da API (fetch) que já vem confirmada não avisa, nem depois de um refetch', async () => {
    const { queryClient, events } = setup();
    const key = executionKey(EXECUTION_ID);
    await queryClient.fetchQuery({ queryKey: key, queryFn: () => Promise.resolve(CONFIRMED) });
    await queryClient.refetchQueries({ queryKey: key });
    expect(events).toEqual([]);
  });

  it('só a chave da execução conta: uma chave mais funda não avisa', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData([...executionKey(EXECUTION_ID), 'diff'], CONFIRMED);
    expect(events).toEqual([]);
  });

  it('a publicação da versão e a confirmação do reprocessamento avisam, cada uma uma vez', () => {
    const { queryClient, events } = setup();
    queryClient.setQueryData(workflowVersionKey(WORKFLOW_ID, 2), PUBLISHED);
    queryClient.setQueryData(executionKey(EXECUTION_ID), CONFIRMED);
    expect(events.map((event) => event.type)).toEqual(['version_published', 'reprocessing_confirmed']);
  });
});

const FUNCTION_ID = '80000000-0000-0000-0000-000000000002';

/** The body and the answer of **Componentizar** (`POST …/draft/componentizations`): the function created and the draft in its new revision. */
const COMPONENTIZE = { revision: 7, group_id: 'grp_pontuacao', name: 'Pontuação', objective: null };
const COMPONENTIZED = { function: { id: FUNCTION_ID, kind: 'function', name: 'Pontuação' }, draft: { revision: 8, problems: [] }, test_cases_renamed: 0 };

/** Runs a mutation the way a screen does, and waits for it to settle. */
async function mutate(queryClient: QueryClient, variables: unknown, answer: () => Promise<unknown>) {
  await new MutationObserver<unknown, Error, unknown>(queryClient, { mutationFn: answer }).mutate(variables).catch(() => undefined);
}

describe('watchComponentization: o grupo componentizado', () => {
  function watch() {
    const queryClient = new QueryClient();
    const events: FluxoEvent[] = [];
    const stop = watchComponentization(queryClient, WORKFLOW_ID, (event) => events.push(event));
    return { queryClient, events, stop };
  }

  it('avisa quando a resposta de Componentizar chega, com o workflow aberto e a função criada, e só uma vez', async () => {
    const { queryClient, events } = watch();
    await mutate(queryClient, COMPONENTIZE, () => Promise.resolve(COMPONENTIZED));
    expect(events).toEqual([{ type: 'group_componentized', workflowId: WORKFLOW_ID, functionWorkflowId: FUNCTION_ID }]);
  });

  it('um 409 (o rascunho mudou, tem problemas, usa parâmetros) não avisa: nada foi componentizado', async () => {
    const { queryClient, events } = watch();
    await mutate(queryClient, COMPONENTIZE, () => Promise.reject(new Error('draft_conflict')));
    expect(events).toEqual([]);
  });

  it('outra escrita que também devolve um workflow função (Novo workflow) não avisa', async () => {
    const { queryClient, events } = watch();
    await mutate(queryClient, { name: 'Pontuação', kind: 'function' }, () => Promise.resolve(COMPONENTIZED.function));
    await mutate(queryClient, COMPONENTIZE, () => Promise.resolve({ ...COMPONENTIZED, function: { ...COMPONENTIZED.function, kind: 'batch' } }));
    expect(events).toEqual([]);
  });

  it('depois de parar de observar (o editor saiu da tela), não avisa mais', async () => {
    const { queryClient, events, stop } = watch();
    stop();
    await mutate(queryClient, COMPONENTIZE, () => Promise.resolve(COMPONENTIZED));
    expect(events).toEqual([]);
  });

  it('um onEvent que lança erro é reportado e não quebra a resposta da componentização', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const queryClient = new QueryClient();
    const boom = new Error('hospedeiro');
    watchComponentization(queryClient, WORKFLOW_ID, () => {
      throw boom;
    });
    const result = await new MutationObserver<unknown, Error, unknown>(queryClient, { mutationFn: () => Promise.resolve(COMPONENTIZED) }).mutate(COMPONENTIZE);
    expect(result).toEqual(COMPONENTIZED);
    expect(reported).toHaveBeenCalledWith(boom);
  });
});
