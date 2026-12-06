import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api';
import { FluxoRoot } from '../../design-system';
import { VersionUnitRun } from './VersionUnitRun';
import { API, DRAFT, DRAFT_WITH_SOURCES, RUN_OK, WORKFLOW_ID, json, problem, session, simulateApi, testQueryClient } from './unit-run.test-support';

const DEFINITION_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;
const RUN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/versions/2/unit-runs`;

function renderVersionRun() {
  const queryClient = testQueryClient();
  queryClient.setQueryData(['session'], session());
  const user = userEvent.setup({ delay: null });
  render(
    <FluxoRoot theme="light">
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={queryClient}>
          <VersionUnitRun workflowId={WORKFLOW_ID} version={2} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
  return { user };
}

const frozen = (draft: typeof DRAFT) => json({ draft_revision: draft.revision, definition: draft.definition });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Calcular na versão', () => {
  it('sem fonte do lote, calcula com os valores digitados na versão, sem salvar nada, e mostra o resultado', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT));
    api.respond(RUN_ROUTE, json(RUN_OK));
    const { user } = renderVersionRun();

    expect(screen.getByText('Carregando a definição da versão')).toBeInTheDocument();
    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));

    expect(await screen.findByText('Resultado do cálculo: ok')).toBeInTheDocument();
    const [body] = api.bodiesTo(RUN_ROUTE) as { inputs: Record<string, unknown>; parameters: unknown }[];
    expect(body?.inputs).toMatchObject({ valor_item: '100.00' });
    expect(body).not.toHaveProperty('revision');
    expect(api.routes().some((route) => route.startsWith('PUT '))).toBe(false);
  });

  it('com fonte do lote, pede a chave do registro e a manda como record_key', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT_WITH_SOURCES));
    api.respond(RUN_ROUTE, json(RUN_OK));
    const { user } = renderVersionRun();

    await user.type(await screen.findByRole('textbox', { name: 'nf_id' }), '10');
    await user.type(screen.getByRole('textbox', { name: 'item_seq' }), '1500');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));

    expect(await screen.findByText('Resultado do cálculo: ok')).toBeInTheDocument();
    expect(api.bodiesTo(RUN_ROUTE)).toEqual([{ record_key: { nf_id: '10', item_seq: '1500' }, parameters: {} }]);
  });

  it('a chave sem registro (404 record_not_found) é dita no campo da chave', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT_WITH_SOURCES));
    api.respond(RUN_ROUTE, problem(404, 'record_not_found'));
    const { user } = renderVersionRun();

    await user.type(await screen.findByRole('textbox', { name: 'nf_id' }), '99');
    await user.type(screen.getByRole('textbox', { name: 'item_seq' }), '1');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));

    expect(await screen.findByText('Registro não encontrado')).toBeInTheDocument();
    expect(screen.getAllByText('Nenhum registro com essa chave.').length).toBeGreaterThan(0);
  });

  it('a definição que não carrega mostra o erro e "Tentar de novo"', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, problem(500, 'internal_error'), frozen(DRAFT));
    const { user } = renderVersionRun();

    expect(await screen.findByText('Não foi possível carregar a versão para calcular')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('textbox', { name: 'valor_item' })).toBeInTheDocument();
  });
});
