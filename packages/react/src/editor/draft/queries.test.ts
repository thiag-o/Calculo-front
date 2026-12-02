import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import { createElement as h, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, createApiClient, type Schemas } from '../../api';
import { clearSessionData, useSwitchTenant, type Session } from '../../session';
import { workflowDraftKey } from '../../workflows';
import {
  API,
  DRAFT,
  DRAFT_ROUTE,
  EDITOR_PERMISSIONS,
  SAVE_ROUTE,
  draftWith,
  json,
  pendingResponse,
  session,
  setCsrfCookie,
  simulateApi,
  testQueryClient,
} from './editor.test-support';
import { fetchDraftAgain, saveDraft } from './queries';

const BRANCH_TENANT = { id: '20000000-0000-0000-0000-000000000002', name: 'Filial Sul' };
/** Ana in another tenant, after "Trocar de cliente" (the PUT answer). */
const branchSession: Session = {
  ...session(EDITOR_PERMISSIONS),
  tenants: [session(EDITOR_PERMISSIONS).current_tenant, BRANCH_TENANT],
  current_tenant: BRANCH_TENANT,
};

const SAVED: Schemas['Draft'] = draftWith({ revision: 4, expression: 'valor_item * 7' });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'fc_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

/** The module's QueryClient with Ana's session, and "Trocar de cliente" as the shell runs it. */
function moduleWithSession() {
  const queryClient = testQueryClient();
  queryClient.setQueryData(['session'], session(EDITOR_PERMISSIONS));
  const wrapper = ({ children }: { children: ReactNode }) =>
    h(ApiProvider, { apiUrl: API, children: h(QueryClientProvider, { client: queryClient }, children) });
  const switchTenant = renderHook(() => useSwitchTenant(), { wrapper });
  return { queryClient, switchTenant: () => act(() => switchTenant.result.current.mutateAsync(BRANCH_TENANT.id)) };
}

function save(queryClient: QueryClient) {
  return saveDraft(queryClient, createApiClient({ apiUrl: API }), DRAFT.workflow_id, { revision: 3, definition: SAVED.definition });
}

const draftKeyInCache = (queryClient: QueryClient) =>
  queryClient.getQueryCache().find({ queryKey: workflowDraftKey(DRAFT.workflow_id), exact: true }) !== undefined;

describe('versão gravada da definição', () => {
  it.each([1, 2, 3, 4, 5] as const)('um rascunho aberto na versão %i é salvo na versão 6, com parameters vazio e os settings padrão (alerta da pré-validação "1")', async (version) => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    api.respond(SAVE_ROUTE, json(SAVED));
    const { queryClient } = moduleWithSession();
    // A draft read in an older version: no `parameters` and the old settings.
    const opened: Record<string, unknown> = { ...SAVED.definition, schema_version: version, settings: { ...SAVED.definition.settings } };
    delete opened.parameters;
    delete (opened.settings as Record<string, unknown>).error_limit_percent;
    delete (opened.settings as Record<string, unknown>).trace_level;
    delete (opened.settings as Record<string, unknown>).pre_validation_alert_percent;

    await saveDraft(queryClient, createApiClient({ apiUrl: API }), DRAFT.workflow_id, { revision: 3,
      definition: opened as unknown as Schemas['WorkflowDefinition'],
    });

    const [body] = api.bodiesTo(SAVE_ROUTE) as Schemas['DraftUpdate'][];
    expect(body!.definition.schema_version).toBe(6);
    expect(body!.definition.parameters).toEqual([]);
    expect(body!.definition.settings).toEqual({ ...SAVED.definition.settings, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' });
    expect(body!.definition.root).toEqual(SAVED.definition.root);
  });

  it('um rascunho v3 com parameters e settings próprios é salvo na versão 6, só com o alerta padrão a mais', async () => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    api.respond(SAVE_ROUTE, json(SAVED));
    const { queryClient } = moduleWithSession();
    const opened: Record<string, unknown> = { ...SAVED.definition, schema_version: 3, settings: { ...SAVED.definition.settings, error_limit_percent: '2.5' } };
    delete (opened.settings as Record<string, unknown>).pre_validation_alert_percent;

    await saveDraft(queryClient, createApiClient({ apiUrl: API }), DRAFT.workflow_id, { revision: 3, definition: opened as unknown as Schemas['WorkflowDefinition'] });

    const [body] = api.bodiesTo(SAVE_ROUTE) as Schemas['DraftUpdate'][];
    expect(body!.definition.schema_version).toBe(6);
    expect(body!.definition.settings).toMatchObject({ error_limit_percent: '2.5', pre_validation_alert_percent: '1' });
    expect(body!.definition.parameters).toEqual(SAVED.definition.parameters);
  });

  it('um rascunho v4 aberto no editor é salvo na versão 6, sem mudar os parâmetros nem os settings que já tem', async () => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    api.respond(SAVE_ROUTE, json(SAVED));
    const { queryClient } = moduleWithSession();
    const opened: Schemas['WorkflowDefinition'] = {
      ...SAVED.definition,
      schema_version: 4,
      settings: { ...SAVED.definition.settings, error_limit_percent: '2.5', trace_level: 'minimal', pre_validation_alert_percent: '3' },
    };

    await saveDraft(queryClient, createApiClient({ apiUrl: API }), DRAFT.workflow_id, { revision: 3, definition: opened });

    expect(api.bodiesTo(SAVE_ROUTE)).toEqual([{ revision: 3, definition: { ...opened, schema_version: 6 } }]);
  });

  it('uma definição já na versão 6 segue como está, com os parâmetros e os settings que tem', async () => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    api.respond(SAVE_ROUTE, json(SAVED));
    const { queryClient } = moduleWithSession();
    const definition: Schemas['WorkflowDefinition'] = {
      ...SAVED.definition,
      schema_version: 6,
      settings: { ...SAVED.definition.settings, error_limit_percent: '2.5', trace_level: 'minimal', pre_validation_alert_percent: '3' },
    };

    await saveDraft(queryClient, createApiClient({ apiUrl: API }), DRAFT.workflow_id, { revision: 3, definition });

    expect(api.bodiesTo(SAVE_ROUTE)).toEqual([{ revision: 3, definition }]);
  });
});

describe('resposta que chega depois de a sessão sair do módulo', () => {
  it('um salvamento em voo na troca de tenant responde depois e não grava o rascunho no cache do tenant novo', async () => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    const late = pendingResponse(() => json(SAVED));
    api.respond(SAVE_ROUTE, late.promise);
    api.respond('PUT /v1/session/tenant', json(branchSession));
    const { queryClient, switchTenant } = moduleWithSession();

    const saving = save(queryClient);
    await vi.waitFor(() => expect(api.calledTimes(SAVE_ROUTE)).toBe(1));
    await switchTenant();
    expect(queryClient.getQueryData(['session'])).toEqual(branchSession);

    late.release();
    // The editor that saved still gets the answer (it is gone from the screen); the cache does not.
    expect(await saving).toEqual(SAVED);
    expect(draftKeyInCache(queryClient)).toBe(false);
    expect(queryClient.getQueryCache().getAll().map((query) => query.queryKey)).toEqual([['session']]);
  });

  it('um salvamento em voo no logout ou no 401 responde depois da limpeza e o cache continua vazio', async () => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    const late = pendingResponse(() => json(SAVED));
    api.respond(SAVE_ROUTE, late.promise);
    const { queryClient } = moduleWithSession();

    const saving = save(queryClient);
    await vi.waitFor(() => expect(api.calledTimes(SAVE_ROUTE)).toBe(1));
    act(() => clearSessionData(queryClient));

    late.release();
    await saving;
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('uma leitura do rascunho em voo na limpeza não grava a resposta antiga no cache', async () => {
    const api = simulateApi();
    const late = pendingResponse(() => json(DRAFT));
    api.respond(DRAFT_ROUTE, late.promise, json(SAVED));
    const { queryClient } = moduleWithSession();

    const reading = fetchDraftAgain(queryClient, createApiClient({ apiUrl: API }), DRAFT.workflow_id).catch(() => null);
    await vi.waitFor(() => expect(api.calledTimes(DRAFT_ROUTE)).toBe(1));
    act(() => clearSessionData(queryClient));

    late.release();
    await reading;
    expect(draftKeyInCache(queryClient)).toBe(false);
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('com a mesma sessão, o salvamento grava o rascunho no cache como sempre', async () => {
    setCsrfCookie('csrf-123');
    const api = simulateApi();
    api.respond(SAVE_ROUTE, json(SAVED));
    const { queryClient } = moduleWithSession();

    await save(queryClient);

    expect(queryClient.getQueryData(workflowDraftKey(DRAFT.workflow_id))).toEqual(SAVED);
  });
});
