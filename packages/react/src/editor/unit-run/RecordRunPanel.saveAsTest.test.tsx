import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const PROPOSALS = `POST /v1/workflows/${WORKFLOW_ID}/test-cases/proposals`;
const LINE = 'nf_id = 10; item_seq = 1; valor_item = 1500.00 => pontos = 18.75';

const WITH_TEST_EDIT = ['workflows.view', 'workflows.edit', 'test_cases.edit'];
const WITHOUT_TEST_EDIT = ['workflows.view', 'workflows.edit'];

let api: SimulatedApi;

beforeEach(() => {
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

  it('o 409 do Calcular de novo (rascunho com problemas) diz o texto da API sem abrir o diálogo', async () => {
    api.respond(PROPOSALS, problem(409, 'draft_has_problems'));
    const { user } = await calculateAs(WITH_TEST_EDIT);

    await user.click(await screen.findByRole('button', { name: 'Salvar como teste' }));

    expect(await screen.findByText('Texto do servidor para draft_has_problems.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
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

  it('sem test_cases.edit a ação não aparece', async () => {
    await calculateAs(WITHOUT_TEST_EDIT);

    expect(screen.queryByRole('button', { name: 'Salvar como teste' })).not.toBeInTheDocument();
  });
});
