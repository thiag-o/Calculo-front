import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import type { ComponentNavigation } from '../component-instance';
import {
  DRAFT_WITH_SOURCES,
  RUN_ROUTE,
  TRACE_OK,
  WORKFLOW_ID,
  json,
  problem,
  renderTab,
  session,
  simulateApi,
  testQueryClient,
  type SimulatedApi,
} from './unit-run.test-support';

// Monaco does not load in jsdom: the line editor of the dialog is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

// The module gives the way to open a component through a provider; here the hook answers with what the test sets.
let navigation: ComponentNavigation | null = null;
vi.mock('../component-instance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../component-instance')>()),
  useComponentNavigation: () => navigation,
}));

const FUNCTION_ID = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e01';
const DRAFT_WITHOUT_VERSION: Schemas['Draft'] = {
  ...DRAFT_WITH_SOURCES,
  problems: [
    {
      code: 'component_without_version',
      message: 'Publique o componente Pontuação manual e escolha a versão.',
      path: 'root.nodes[0].ref.version',
      node_id: 'grp_pontuacao',
      start: null,
      end: null,
      suggestion: null,
    },
  ],
  components: [
    { node_id: 'grp_pontuacao', workflow_id: FUNCTION_ID, workflow_name: 'Pontuação manual', version: null, latest_version: null, newer_available: false },
  ],
};

const PROPOSALS = `POST /v1/workflows/${WORKFLOW_ID}/test-cases/proposals`;
const LINE = 'nf_id = 10; item_seq = 1; valor_item = 1500.00 => pontos = 18.75';

const WITH_TEST_EDIT = ['workflows.view', 'workflows.edit', 'test_cases.edit'];
const WITHOUT_TEST_EDIT = ['workflows.view', 'workflows.edit'];

let api: SimulatedApi;

beforeEach(() => {
  navigation = null;
  api = simulateApi();
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft`, json(DRAFT_WITH_SOURCES));
  api.respond(RUN_ROUTE, json(TRACE_OK));
  api.respond(`POST /v1/workflows/${WORKFLOW_ID}/test-cases/line-analysis`, json({ problems: [], names: { inputs: [], parameters: [], states: [], outputs: [] } }));
  api.respond('GET /v1/formula-language', json({ functions: [], keywords: [], operators: [], where: { keyword: 'onde', connector: 'e', operators: ['='] } }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Calculates the record nf_id 10 · item_seq 1 with the permissions given. */
async function calculateAs(permissions: readonly string[]) {
  api.respond('GET /v1/session', json(session(undefined, permissions)));
  const queryClient = testQueryClient();
  queryClient.setQueryData(['session'], session(undefined, permissions));
  const screenOf = renderTab({ draft: DRAFT_WITH_SOURCES, queryClient });
  const { user } = screenOf;
  await user.click(screen.getByRole('textbox', { name: 'nf_id' }));
  await user.paste('10');
  await user.click(screen.getByRole('textbox', { name: 'item_seq' }));
  await user.paste('1');
  await user.click(screen.getByRole('button', { name: 'Calcular' }));
  await screen.findByRole('heading', { name: 'Resultado' });
  return screenOf;
}

describe('aba Calcular pela chave: Salvar como teste', () => {
  it('com test_cases.edit: propõe a linha do registro calculado (revisão, chave e parâmetros) e abre o diálogo', async () => {
    api.respond(PROPOSALS, json({ name: 'Registro nf_id 10, item_seq 1', line: LINE, warnings: [] }));
    const { user } = await calculateAs(WITH_TEST_EDIT);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));

    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    expect(api.bodiesTo(PROPOSALS)).toEqual([
      { source: { kind: 'draft_record', revision: 4, record_key: { nf_id: '10', item_seq: '1' }, parameters: {} } },
    ]);
    expect(within(dialog).getByRole('textbox', { name: 'Nome' })).toHaveValue('Registro nf_id 10, item_seq 1');
    expect(await within(dialog).findByRole('textbox', { name: 'Linha do teste' })).toHaveValue(LINE);
  });

  it('depois de Salvar teste (201), a nota "Teste X criado." continua visível no Calcular, sem calcular de novo', async () => {
    api.respond(PROPOSALS, json({ name: 'Registro nf_id 10, item_seq 1', line: LINE, warnings: [] }));
    api.respond(`POST /v1/workflows/${WORKFLOW_ID}/test-cases`, json({ id: '9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e09', name: 'Registro nf_id 10, item_seq 1' }, 201));
    const { user } = await calculateAs(WITH_TEST_EDIT);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    await within(dialog).findByRole('textbox', { name: 'Linha do teste' });
    await user.click(within(dialog).getByRole('button', { name: 'Salvar teste' }));

    expect(await screen.findByText('Teste Registro nf_id 10, item_seq 1 criado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Teste Registro nf_id 10, item_seq 1 criado.')).toBeInTheDocument();
    // Saving the test does not calculate again.
    expect(api.bodiesTo(RUN_ROUTE)).toHaveLength(1);
  });

  it('o 409 do Calcular de novo (rascunho com problemas) diz o texto da API sem abrir o diálogo', async () => {
    api.respond(PROPOSALS, problem(409, 'draft_has_problems'));
    const { user } = await calculateAs(WITH_TEST_EDIT);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));

    expect(await screen.findByText('Texto do servidor para draft_has_problems.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('com componente sem versão, Abrir componente do aviso abre o editor da função', async () => {
    api.respond(PROPOSALS, json({ name: 'Registro nf_id 10, item_seq 1', line: LINE, warnings: [] }));
    const openEditor = vi.fn<(workflowId: string) => void>();
    navigation = { openEditor, openVersion: vi.fn() };
    const { user } = await calculateAs(WITH_TEST_EDIT);
    // The draft the dialog reads (the one of the editor is already in memory).
    api.respond(`GET /v1/workflows/${WORKFLOW_ID}/draft`, json(DRAFT_WITHOUT_VERSION));

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));
    const dialog = await screen.findByRole('dialog', { name: 'Salvar como teste' });
    await user.click(await within(dialog).findByRole('button', { name: 'Abrir componente' }, { timeout: 4000 }));

    expect(openEditor).toHaveBeenCalledWith(FUNCTION_ID);
  });

  it('o foco volta à ação ao fechar o diálogo', async () => {
    api.respond(PROPOSALS, json({ name: 'Registro nf_id 10, item_seq 1', line: LINE, warnings: [] }));
    const { user } = await calculateAs(WITH_TEST_EDIT);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));
    await screen.findByRole('dialog', { name: 'Salvar como teste' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar como teste' })).toHaveFocus());
  });

  it('com o resultado de outro registro (a chave mudou depois do Calcular), a ação fica desabilitada dizendo o motivo', async () => {
    const { user } = await calculateAs(WITH_TEST_EDIT);
    expect(screen.getByRole('button', { name: 'Salvar como teste' })).not.toHaveAttribute('aria-disabled');

    await user.clear(screen.getByRole('textbox', { name: 'item_seq' }));
    await user.paste('2');

    const action = await screen.findByRole('button', { name: 'Salvar como teste' });
    expect(action).toHaveAttribute('aria-disabled', 'true');
    expect(action).toHaveAccessibleDescription('O resultado não é mais o dos campos. Calcule de novo para salvar como teste.');
    await user.click(action);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sem test_cases.edit a ação não aparece', async () => {
    await calculateAs(WITHOUT_TEST_EDIT);

    expect(screen.queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
  });
});
