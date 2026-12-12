import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api';
import { FluxoRoot } from '../../design-system';
import { CONFLICT_MESSAGE } from './messages';
import { VersionUnitRun } from './VersionUnitRun';
import {
  API,
  DRAFT,
  DRAFT_WITH_PARAMETERS,
  DRAFT_WITH_SOURCES,
  RUN_OK,
  WORKFLOW_ID,
  json,
  problem,
  renderTab,
  session,
  simulateApi,
  testQueryClient,
} from './unit-run.test-support';

const DEFINITION_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/versions/2/definition`;
const RUN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/versions/2/unit-runs`;

function renderVersionRun(queryClient = testQueryClient()) {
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
  return { user, queryClient };
}

/** A version without inputs, with the declared parameters: "Calcular" is only the parameters and the formulas. */
const WITH_PARAMETERS = {
  ...DRAFT_WITH_PARAMETERS,
  definition: { ...DRAFT_WITH_PARAMETERS.definition, root: { ...DRAFT_WITH_PARAMETERS.definition.root, inputs: [] } },
};

const frozen = (draft: typeof DRAFT) => json({ draft_revision: draft.revision, definition: draft.definition });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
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

  it('o "Recarregar rascunho" que falha mostra o erro da recarga no lugar do aviso de conflito', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT), problem(500, 'internal_error'));
    api.respond(RUN_ROUTE, problem(409, 'draft_conflict'));
    const { user } = renderVersionRun();

    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    await user.click(await screen.findByRole('button', { name: 'Recarregar rascunho' }));

    expect(await screen.findByText('Não foi possível recarregar o rascunho. Tente de novo em instantes.')).toBeInTheDocument();
  });

  it('uma releitura de fundo que falha não mostra o erro da recarga: só o clique em "Recarregar rascunho" que falha', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT), problem(500, 'internal_error'), frozen(DRAFT), problem(500, 'internal_error'));
    api.respond(RUN_ROUTE, problem(409, 'draft_conflict'));
    const queryClient = testQueryClient();
    const { user } = renderVersionRun(queryClient);

    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    await screen.findByRole('button', { name: 'Recarregar rascunho' });
    await act(async () => {
      await queryClient.refetchQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
    });
    await waitFor(() => expect(api.bodiesTo(DEFINITION_ROUTE).length).toBeGreaterThanOrEqual(2));

    expect(screen.queryByText('Não foi possível recarregar o rascunho. Tente de novo em instantes.')).not.toBeInTheDocument();
    expect(screen.getByText(CONFLICT_MESSAGE)).toBeInTheDocument();
  });

  it('a falha do Recarregar no mesmo instante do clique também aparece: o erro vem da marca do clique, não do horário', async () => {
    // The clock stands still: the failure has the very millisecond of the click.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT), problem(500, 'internal_error'));
    api.respond(RUN_ROUTE, problem(409, 'draft_conflict'));
    const { user } = renderVersionRun();

    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    await user.click(await screen.findByRole('button', { name: 'Recarregar rascunho' }));

    expect(await screen.findByText('Não foi possível recarregar o rascunho. Tente de novo em instantes.')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('o clique no Recarregar de uma versão não vale para a outra: trocar de versão limpa o erro, e uma falha de fundo na nova não vira erro de recarga', async () => {
    const api = simulateApi();
    const definition3 = `GET /v1/workflows/${WORKFLOW_ID}/versions/3/definition`;
    const run3 = `POST /v1/workflows/${WORKFLOW_ID}/versions/3/unit-runs`;
    api.respond(DEFINITION_ROUTE, frozen(DRAFT), problem(500, 'internal_error'));
    api.respond(RUN_ROUTE, problem(409, 'draft_conflict'));
    api.respond(definition3, frozen(DRAFT), problem(500, 'internal_error'));
    api.respond(run3, problem(409, 'draft_conflict'));
    const queryClient = testQueryClient();
    queryClient.setQueryData(['session'], session());
    const user = userEvent.setup({ delay: null });
    const tree = (version: number) => (
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>
            <VersionUnitRun workflowId={WORKFLOW_ID} version={version} />
          </QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>
    );
    // Only the date is faked, so the click and the failure in the background are far apart for the old "horário" comparison.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
    const { rerender } = render(tree(2));
    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    await user.click(await screen.findByRole('button', { name: 'Recarregar rascunho' }));
    await waitFor(() => expect(api.bodiesTo(DEFINITION_ROUTE).length).toBeGreaterThanOrEqual(2));

    rerender(tree(3));
    await user.type(await screen.findByRole('textbox', { name: 'valor_item' }), '100,00');
    await user.click(screen.getByRole('button', { name: 'Calcular' }));
    expect(await screen.findByText(CONFLICT_MESSAGE)).toBeInTheDocument();
    vi.setSystemTime(new Date('2026-12-12T12:05:00Z'));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['workflows', WORKFLOW_ID, 'versions', 3, 'definition'] });
    });
    await waitFor(() => expect(api.bodiesTo(definition3).length).toBeGreaterThanOrEqual(2));

    expect(screen.queryByText('Não foi possível recarregar o rascunho. Tente de novo em instantes.')).not.toBeInTheDocument();
    expect(screen.getByText(CONFLICT_MESSAGE)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('o erro 422 de parâmetro cai no campo do parâmetro, não na área do resultado', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(WITH_PARAMETERS));
    api.respond(RUN_ROUTE, problem(422, 'missing_parameter', { fields: { meta: 'Informe o valor de meta.' } }));
    const { user } = renderVersionRun();

    await user.click(await screen.findByRole('button', { name: 'Calcular' }));

    expect(await screen.findByText('Informe o valor de meta.')).toBeInTheDocument();
    expect(screen.getByLabelText('meta')).toBeInvalid();
    expect(screen.queryByText('Não foi possível calcular')).not.toBeInTheDocument();
    expect(screen.getByText('Nenhum cálculo ainda')).toBeInTheDocument();
  });

  it('a entrada múltipla é uma tabela de itens e vai como lista no corpo', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(DRAFT));
    api.respond(RUN_ROUTE, json(RUN_OK));
    const { user } = renderVersionRun();

    await user.click(await screen.findByRole('button', { name: 'Incluir item em pontuacoes' }));
    await user.paste('100,5');
    await user.click(screen.getByRole('button', { name: 'Incluir item em pontuacoes' }));
    await user.click(screen.getByRole('textbox', { name: 'taxa do item 2' }));
    await user.paste('0,15');
    expect(screen.getByText('Lista com 2 itens')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Calcular' }));

    expect(await screen.findByText('Resultado do cálculo: ok')).toBeInTheDocument();
    const [body] = api.bodiesTo(RUN_ROUTE) as { inputs: Record<string, unknown> }[];
    expect(body?.inputs.pontuacoes).toEqual([
      { valor_compra: '100.5', taxa: null },
      { valor_compra: null, taxa: '0.15' },
    ]);
  });

  it('os parâmetros do rascunho não passam para o Calcular da versão, e os da versão ficam lembrados só nela', async () => {
    const api = simulateApi();
    api.respond(DEFINITION_ROUTE, frozen(WITH_PARAMETERS));
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/3/definition`, frozen(WITH_PARAMETERS));
    const queryClient = testQueryClient();
    const draftTab = renderTab({ draft: WITH_PARAMETERS, queryClient });
    await draftTab.user.click(screen.getByLabelText('regiao'));
    await draftTab.user.paste('Sul');
    draftTab.unmount();

    const first = renderVersionRun(queryClient);
    const region = await screen.findByLabelText('regiao');
    expect(region).toHaveValue('');
    await first.user.click(region);
    await first.user.paste('Norte');
    cleanup();

    renderVersionRun(queryClient);
    expect(await screen.findByLabelText('regiao')).toHaveValue('Norte');
    cleanup();

    // Another version of the same workflow has its own memory too.
    const other = render(
      <FluxoRoot theme="light">
        <ApiProvider apiUrl={API}>
          <QueryClientProvider client={queryClient}>
            <VersionUnitRun workflowId={WORKFLOW_ID} version={3} />
          </QueryClientProvider>
        </ApiProvider>
      </FluxoRoot>,
    );
    expect(await screen.findByLabelText('regiao')).toHaveValue('');
    other.unmount();
  });
});
