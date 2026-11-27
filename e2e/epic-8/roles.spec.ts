// Epic 8 · by role (roteiro 12): the Configurador edits the Fonte Múltiplo of a copy of the "Campanha de referência —
// histórico"; the Auditor sees the block only for reading and, in the panel of a run, the counts of the Múltiplo and the
// trace of a record, without changing anything. The Admin prepares, in a browser of their own (`epic8.newPage()`), the copy
// and the run. Both modes.
import type { Page } from '@playwright/test';
import { callApi, suffix } from '../epic-2/support/screens';
import { draftSaved, signInForApi } from '../epic-4/support/screens';
import { openEditor, openWorkflowEditor, watchWorkflowWrites } from '../epic-5/support/screens';
import { copyWorkflow, recordsTable } from '../epic-6/support/screens';
import { executionPanel, expectStatus, finishRun, keyText, openWorkflow, sourcesSection, traceDrawer } from '../epic-7/support/screens';
import type { Schemas } from '../support/contract';
import { signIn } from '../support/screens';
import { DATA_MONTH, HISTORY_BLOCKS, HISTORY_WORKFLOW } from './support/campaign';
import { SCORES_COUNTS } from './support/expected';
import { expect, test, type Epic8 } from './support/fixtures';
import { blockLayer, sourceProperties } from './support/screens';

/** The Admin, in a browser of their own, with a copy of the history: returns its page, the API origin and the copy's id. */
async function adminCopy(epic8: Epic8, name: string): Promise<{ admin: Page; apiOrigin: string; id: string }> {
  const admin = await epic8.newPage();
  const apiOrigin = await signInForApi(admin, epic8.account('admin'));
  const id = await copyWorkflow(admin, apiOrigin, HISTORY_WORKFLOW, name);
  return { admin, apiOrigin, id };
}

const SCOPE = HISTORY_BLOCKS.scores;

test('o Configurador edita o bloco Múltiplo', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 60_000);
  const name = `Campanha histórico Configurador e2e ${suffix()}`;
  await adminCopy(epic8, name);
  await signIn(page, epic8.account('configurator'));
  await openWorkflow(page, name);
  await openEditor(page, name);
  await blockLayer(page, SCOPE, 'Fonte Múltiplo').click();
  const limit = sourceProperties(page).getByRole('textbox', { name: `Limite de itens por registro (${SCOPE})`, exact: true });
  await expect(limit).toBeEnabled();
  const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('"row_limit":500'));
  await limit.fill('500');
  await limit.press('Enter');
  expect((await saved).status(), 'o Configurador grava o rascunho').toBe(200);
});

test('o Auditor vê o bloco, as Fontes e o trace do Múltiplo só para leitura', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 300_000 : 90_000);
  const name = `Campanha histórico Auditor e2e ${suffix()}`;
  const { admin, apiOrigin, id } = await adminCopy(epic8, name);
  const draft = (await callApi(admin, apiOrigin, 'GET', `/v1/workflows/${id}/draft`)).body as Schemas['Draft'];
  const body: Schemas['NewExecution'] = { revision: draft.revision, parameters: { periodo: { start: DATA_MONTH.start, end: DATA_MONTH.end } }, confirm_overlap: false };
  const triggered = await callApi(admin, apiOrigin, 'POST', `/v1/workflows/${id}/executions`, body);
  expect(triggered.status, `o Admin dispara o lote (${String(triggered.code)})`).toBe(202);
  const execution = triggered.body as Schemas['Execution'];
  finishRun(epic8, execution.id);

  await signIn(page, epic8.account('auditor'));
  const writes = watchWorkflowWrites(page);

  await test.step('o bloco Múltiplo, com os campos desabilitados', async () => {
    await openWorkflowEditor(page, HISTORY_WORKFLOW);
    await expect(page.getByText('Só leitura', { exact: true })).toBeVisible();
    await blockLayer(page, SCOPE, 'Fonte Múltiplo').click();
    const block = sourceProperties(page);
    await expect(block.getByRole('textbox', { name: `Nome da lista (${SCOPE})`, exact: true })).toBeDisabled();
    await expect(block.getByRole('combobox', { name: `Sem itens (${SCOPE})`, exact: true })).toBeDisabled();
    await expect(block.getByRole('textbox', { name: `Limite de itens por registro (${SCOPE})`, exact: true })).toBeDisabled();
  });

  await test.step('o painel: as contagens do Múltiplo e o trace de (1, 1), sem ações', async () => {
    await page.goto(`/executions/${execution.id}`);
    const panel = executionPanel(page, name);
    await expectStatus(page, epic8, panel, 'Com erros');
    await expect(sourcesSection(page).getByRole('list', { name: `Contagens de ${SCOPE}`, exact: true })).toContainText(`${SCORES_COUNTS.found} com itens`);
    await expect(panel.getByRole('button', { name: 'Executar lote', exact: true })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Cancelar execução', exact: true })).toHaveCount(0);
    await recordsTable(page).getByRole('button', { name: `Abrir o trace de ${keyText({ nota_id: '1', item_seq: '1' })}`, exact: true }).click();
    await expect(traceDrawer(page)).toContainText('2 itens');
  });

  expect(writes, 'o Auditor não grava nada').toEqual([]);
});
