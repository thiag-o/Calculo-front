import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LIST_ROUTE as CASES_ROUTE, T1, changesRoute, respondEditor, testList } from './cases/cases.test-support';
import {
  COMPARED_FILE,
  DRAFT_ROUTE,
  LIST_ROUTE,
  fileList,
  fileOf,
  json,
  problemBody,
  renderTestCases,
  savedDraft,
  simulateApi,
  simulateUploads,
} from './reference-files/reference-files.test-support';

const OTHER_WORKFLOW_ID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const OTHER_LIST_ROUTE = `GET /v1/workflows/${OTHER_WORKFLOW_ID}/reference-files`;
const OTHER_CASES_ROUTE = `GET /v1/workflows/${OTHER_WORKFLOW_ID}/test-cases`;

// Monaco does not load in jsdom: the line editor is the plain text field of the formula (E4-21).
vi.mock('monaco-editor/editor/editor.api', () => {
  throw new Error('Monaco não carrega no jsdom');
});

function fileInput(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>('Arquivo de referência (.csv)');
}

describe('Testes › troca de workflow com a tela aberta', () => {
  it('com um envio que falhou: o workflow novo começa do zero, sem o arquivo nem o Tentar de novo', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([]));
    api.respond(OTHER_LIST_ROUTE, fileList([]));
    api.respond(OTHER_CASES_ROUTE, json({ items: [] }));
    const uploads = simulateUploads();
    const { user, showWorkflow } = renderTestCases();
    await screen.findByText('Nenhum arquivo de referência');

    await user.upload(fileInput(), fileOf('esperado.csv'));
    (await uploads.nth(1)).respond(500, problemBody(500, 'internal_error'));
    await screen.findByRole('button', { name: 'Tentar de novo' });

    showWorkflow(OTHER_WORKFLOW_ID);

    await waitFor(() => expect(api.callsTo(OTHER_LIST_ROUTE)).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    expect(screen.queryByText(/esperado\.csv/)).not.toBeInTheDocument();
    expect(uploads.sent).toHaveLength(1);
  });

  it('com um envio em andamento: o envio é cancelado e o workflow novo não mostra o progresso', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([]));
    api.respond(OTHER_LIST_ROUTE, fileList([]));
    api.respond(OTHER_CASES_ROUTE, json({ items: [] }));
    const uploads = simulateUploads();
    const { user, showWorkflow } = renderTestCases();
    await screen.findByText('Nenhum arquivo de referência');

    await user.upload(fileInput(), fileOf('esperado.csv', 2048));
    const sent = await uploads.nth(1);
    let aborted = false;
    sent.addEventListener('abort', () => {
      aborted = true;
    });
    sent.progress(1024, 2048);

    showWorkflow(OTHER_WORKFLOW_ID);

    expect(aborted).toBe(true);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(OTHER_LIST_ROUTE)).toHaveLength(1));
    expect(screen.queryByText(/Não foi possível enviar/)).not.toBeInTheDocument();
  });

  it('com o diálogo Simular aberto: o diálogo fecha e nada é simulado no workflow novo', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(DRAFT_ROUTE, json(savedDraft(5)));
    api.respond(OTHER_LIST_ROUTE, fileList([]));
    api.respond(OTHER_CASES_ROUTE, json({ items: [] }));
    const { user, showWorkflow } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: 'Simular com esperado-outubro.csv' }));
    await screen.findByRole('dialog', { name: 'Simular' });

    showWorkflow(OTHER_WORKFLOW_ID);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Nenhum arquivo de referência')).toBeInTheDocument();
  });

  it('com o diálogo Remover arquivo aberto: o diálogo fecha e o arquivo do workflow anterior não é removido', async () => {
    const api = simulateApi();
    api.respond(LIST_ROUTE, fileList([COMPARED_FILE]));
    api.respond(OTHER_LIST_ROUTE, fileList([]));
    api.respond(OTHER_CASES_ROUTE, json({ items: [] }));
    const { user, showWorkflow } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: 'Mais ações para o arquivo esperado-outubro.csv' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remover arquivo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remover arquivo' });
    expect(within(dialog).getByRole('button', { name: 'Remover arquivo' })).toBeInTheDocument();

    showWorkflow(OTHER_WORKFLOW_ID);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Nenhum arquivo de referência')).toBeInTheDocument();
    expect(api.callsTo(`DELETE /v1/workflows/${OTHER_WORKFLOW_ID}/reference-files/${COMPARED_FILE.id}`)).toHaveLength(0);
  });

  it('com a gaveta do histórico de um teste aberta: a gaveta fecha e o workflow novo mostra os testes dele', async () => {
    const api = simulateApi(['workflows.view', 'test_cases.edit']);
    api.respond(LIST_ROUTE, fileList([]));
    api.respond(CASES_ROUTE, testList());
    api.respond(changesRoute(T1.id), json({ items: [], next_cursor: null }));
    api.respond(OTHER_LIST_ROUTE, fileList([]));
    api.respond(OTHER_CASES_ROUTE, json({ items: [] }));
    const { user, showWorkflow } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: `Mais ações para o teste ${T1.name}` }));
    await user.click(await screen.findByRole('menuitem', { name: 'Ver histórico' }));
    await screen.findByRole('dialog', { name: 'Histórico do teste' });

    showWorkflow(OTHER_WORKFLOW_ID);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Nenhum teste ainda')).toBeInTheDocument();
    expect(screen.queryByText(T1.name)).not.toBeInTheDocument();
  });

  it('com o editor de um teste aberto: o editor fecha e nada é salvo no workflow novo', async () => {
    const api = simulateApi(['workflows.view', 'test_cases.edit', 'client_test_cases.edit']);
    api.respond(LIST_ROUTE, fileList([]));
    api.respond(CASES_ROUTE, testList());
    respondEditor(api);
    api.respond(OTHER_LIST_ROUTE, fileList([]));
    api.respond(OTHER_CASES_ROUTE, json({ items: [] }));
    const { user, showWorkflow } = renderTestCases();

    await user.click(await screen.findByRole('button', { name: `Mais ações para o teste ${T1.name}` }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar' }));
    await screen.findByRole('dialog', { name: 'Editar teste' });

    showWorkflow(OTHER_WORKFLOW_ID);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Nenhum teste ainda')).toBeInTheDocument();
    expect(api.callsTo(`PUT /v1/workflows/${OTHER_WORKFLOW_ID}/test-cases/${T1.id}`)).toHaveLength(0);
  });
});
