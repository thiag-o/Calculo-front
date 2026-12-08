// Epic 10 · roteiro 16 to 18 (global plan) on copies of the "Campanha de referência — versões":
// - Descrição of the published v2 and of the draft (the multiplier of each), and "Baixar Markdown";
// - "Importar testes": a file with a line of the wrong type is refused whole, with the line; a right one creates the tests of
//   the client, with the name and the SHA-256 of the file;
// - "Salvar como teste" from "Calcular" of the editor and from the trace drawer of a batch: the test saved passes.
import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { choose } from '../epic-4/support/screens';
import { openBottomTab, openWorkflowEditor, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import { fixPeriod, recordsTable, triggerDialog } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { executionPanel, keyText, openWorkflow, panelStatus, traceDrawer, triggerConfirmingOverlap } from '../epic-7/support/screens';
import { T1_NAME } from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import {
  openWorkflowItem,
  prepareVersion2,
  prepareVersionsCopy,
  readTests,
  runTestsInEditor,
  setMultiplier,
  signInAfterApi,
  testResult,
  testRow,
  useApiAs,
} from './support/screens';

/** The item of rule 4 of Multiplicador in the description (the innermost item that tells it). */
const rule4 = (page: Page) => page.getByRole('main').getByRole('listitem').filter({ hasText: /Regra 4: se/ }).last();

test('a Descrição da v2 publicada e a do rascunho dizem o multiplicador de cada uma, e o Markdown baixa', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 240_000 : 90_000);
  const copy = await prepareVersion2(page, epic10, `Campanha versões e2e ${suffix()}`, { publish: true });
  // The draft goes on after the publication: the Configurador saves the multiplier of PE 1.30.
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  await setMultiplier(page, copy.apiOrigin, copy.id, '1.30');
  await signInAfterApi(page, epic10, copy.apiOrigin, 'auditor');

  await openWorkflowItem(page, copy.name, 'Descrição');
  const selector = page.getByRole('combobox', { name: 'Versão', exact: true });
  await expect(selector).toContainText('Versão publicada (v2)');
  await expect(rule4(page)).toContainText('1,25');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar Markdown', exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/v2\.md$/);
  const text = await download.createReadStream().then(async (stream) => {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
  });
  expect(text).toContain(`# ${copy.name}`);
  expect(text).toContain('`multiplicador` = 1,25');

  await choose(page, selector, 'Rascunho');
  await expect(rule4(page)).toContainText('1,30');
});

test('Importar testes: o arquivo com uma linha errada é recusado inteiro; o certo cria os testes do cliente com o SHA-256', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 240_000 : 90_000);
  const copy = await prepareVersionsCopy(page, epic10, `Campanha versões e2e ${suffix()}`);
  const t1 = (await readTests(page, copy.apiOrigin, copy.id)).find((test) => test.name === T1_NAME);
  expect(t1?.line, 'a linha de T1 tem a UF').toContain('uf = "PE"');
  await signInAfterApi(page, epic10, copy.apiOrigin, 'configurator');
  await openWorkflowItem(page, copy.name, 'Testes');
  const count = await testsCount(page);

  await test.step('a linha 3 com a UF em número: a lista de erros por linha, e nada muda', async () => {
    const wrong = ['# Testes novos do cliente', `teste "PE novo e2e" ${t1!.line}`, `teste "UF em número e2e" ${t1!.line.replace('uf = "PE"', 'uf = 26')}`].join('\n');
    await importFile(page, 'testes-com-erro.txt', wrong);
    const dialog = page.getByRole('dialog', { name: 'Importar testes' });
    const note = dialog.getByRole('alert');
    await expect(note.getByRole('listitem')).toHaveCount(1);
    await expect(note.getByRole('listitem').first()).toHaveText(/^Linha 3: /);
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(await readTests(page, copy.apiOrigin, copy.id)).toHaveLength(count);
  });

  await test.step('o arquivo certo cria 2 testes do cliente, com o nome e o SHA-256 do arquivo', async () => {
    const right = [`teste "PE novo e2e" ${t1!.line}`, `teste "PE de novo e2e" ${t1!.line}`].join('\n');
    const sha256 = createHash('sha256').update(Buffer.from(right, 'utf8')).digest('hex');
    await importFile(page, 'testes-novos.txt', right);
    await expect(page.getByText('2 testes importados de testes-novos.txt.')).toBeVisible();
    const row = testRow(page, 'PE novo e2e');
    await expect(row).toContainText('Cliente');
    await row.getByRole('button', { name: 'PE novo e2e', exact: true }).click();
    await expect(row).toContainText('testes-novos.txt');
    await expect(row.getByText(`${sha256.slice(0, 12)}…`)).toHaveAttribute('title', sha256);
    const saved = (await readTests(page, copy.apiOrigin, copy.id)).filter((test) => test.source_file?.name === 'testes-novos.txt');
    expect(saved.map((test) => ({ origin: test.origin, sha256: test.source_file?.sha256 }))).toEqual([
      { origin: 'client', sha256 },
      { origin: 'client', sha256 },
    ]);
  });
});

test('Salvar como teste pelo Calcular do editor e pelo trace do lote: o teste salvo passa', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 300_000 : 120_000);
  const copy = await prepareVersionsCopy(page, epic10, `Campanha versões e2e ${suffix()}`);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'admin');
  const fromCalculate = 'Registro 1 e 1 e2e';
  const fromTrace = 'Registro 1 e 2 e2e';

  await test.step('pelo Calcular do editor', async () => {
    await openWorkflowEditor(page, copy.name);
    await openBottomTab(page, 'Calcular');
    const form = unitRunForm(page);
    await fixPeriod(form, 'periodo', DATA_MONTH);
    await typeRecordKey(form, { nota_id: '1', item_seq: '1' });
    await form.getByRole('button', { name: 'Calcular', exact: true }).click();
    await expect(form.getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
    await saveAsTest(page, fromCalculate, false);
  });

  await test.step('pelo trace de um registro do lote', async () => {
    await openWorkflow(page, copy.name);
    await page.getByRole('main').getByRole('button', { name: 'Executar lote', exact: true }).first().click();
    await fixPeriod(triggerDialog(page), 'periodo', DATA_MONTH);
    await triggerConfirmingOverlap(page);
    await expect(panelStatus(executionPanel(page, copy.name))).toHaveText('Com erros', { timeout: 120_000 });
    await recordsTable(page).getByRole('button', { name: `Abrir o trace de ${keyText({ nota_id: '1', item_seq: '2' })}`, exact: true }).click();
    await expect(traceDrawer(page)).toBeVisible();
    await saveAsTest(page, fromTrace, true);
    await traceDrawer(page).press('Escape');
    await expect(traceDrawer(page)).toHaveCount(0);
  });

  await test.step('os dois testes salvos passam no rascunho', async () => {
    await openWorkflowEditor(page, copy.name);
    expect((await runTestsInEditor(page)).status(), 'rodar os testes').toBe(200);
    await expect(testResult(page, fromCalculate)).toContainText('passou');
    await expect(testResult(page, fromTrace)).toContainText('passou');
    const saved = (await readTests(page, copy.apiOrigin, copy.id)).filter((test) => test.name === fromCalculate || test.name === fromTrace);
    expect(saved.map((test) => test.origin)).toEqual(['configurator', 'configurator']);
  });
});

/** How many tests the Testes screen says ("7 testes · 6 do cliente"). */
async function testsCount(page: Page): Promise<number> {
  const summary = page.getByText(/^\d+ testes · \d+ do cliente$/);
  await expect(summary).toBeVisible();
  return Number(/^(\d+)/.exec((await summary.textContent()) ?? '')?.[1] ?? 0);
}

/** "Importar testes" with a file: the dialog, the file and the button. */
async function importFile(page: Page, name: string, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Importar testes', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Importar testes' });
  await dialog.getByLabel('Arquivo de testes (.txt)').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text, 'utf8') });
  await dialog.getByRole('button', { name: 'Importar testes', exact: true }).click();
}

/** "Salvar como teste" of what is on screen, with `name`: the dialog proposes the line, the test is created. */
async function saveAsTest(page: Page, name: string, note: boolean): Promise<void> {
  await page.getByRole('button', { name: 'Salvar como teste', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Salvar como teste' });
  await expect(dialog.getByText('Confira as saídas esperadas: elas vieram do resultado de hoje.')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(name);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/v1\/workflows\/[^/]+\/test-cases$/.test(new URL(r.url()).pathname)),
    dialog.getByRole('button', { name: 'Salvar teste', exact: true }).click(),
  ]);
  expect(response.status(), `salvar o teste ${name} (${await response.text()})`).toBe(201);
  await expect(dialog).toHaveCount(0);
  if (note) await expect(page.getByText(`Teste ${name} criado.`)).toBeVisible();
}
