// Epic 10 · roteiro 1 to 6 (global plan): on a copy of the "Campanha de referência — versões" (v1 published, five tests), the
// Configurador changes rule 4 of Multiplicador to 1.25 and runs the tests: "4 passando · 1 falhando", T1 expected 16,50 and
// obtained 18,75, and "Enviar para revisão" disabled with "Resolva 1 teste para enviar". The test of the client is not the
// Configurador's to change. The Aprovador changes T1: the confirmation waits for the justification, the history shows the
// change. The Configurador runs the tests again and sends the v2 with its message.
import type { Locator } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { draftSaved, properties, writeFormula } from '../epic-4/support/screens';
import { openWorkflowEditor } from '../epic-5/support/screens';
import { MULTIPLIER_TABLE, PE_RULE, T1_JUSTIFICATION, T1_NAME, T1_V1_POINTS, T1_V2_POINTS, V2_MESSAGE, V2_MULTIPLIER } from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import {
  expectedGrid,
  historyDrawer,
  openTestMenu,
  openWorkflowItem,
  prepareVersionsCopy,
  readTests,
  readVersions,
  runTestsInEditor,
  signInAfterApi,
  switchAccount,
  testResult,
  testRow,
} from './support/screens';

/** Types a Decision Table cell: a double click edits it, Tab leaves it. */
async function fillCell(grid: Locator, rule: number, column: number, text: string): Promise<void> {
  const row = grid.getByRole('row').filter({ has: grid.page().getByRole('rowheader', { name: `Regra ${String(rule)}`, exact: true }) });
  await row.getByRole('gridcell').nth(column).dblclick();
  const input = grid.getByRole('textbox', { name: new RegExp(`^Regra ${String(rule)}, `) });
  await input.fill(text);
  await input.press('Tab');
}

/** "16.50" as the screen writes it ("16,50"). */
const brazilian = (value: string) => value.replace('.', ',');

test('o Configurador muda a regra 4 e o teste do cliente falha; o Aprovador altera o teste com a justificativa; a v2 é enviada', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 300_000 : 150_000);
  const copy = await prepareVersionsCopy(page, epic10, `Campanha versões e2e ${suffix()}`);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'configurator');

  await test.step('o Configurador muda a regra 4 de Multiplicador para 1.25 e o rascunho é salvo', async () => {
    await openWorkflowEditor(page, copy.name);
    await expect(page.getByText('baseado na v1')).toBeVisible();
    await page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: new RegExp(`^${MULTIPLIER_TABLE}, Tabela de Decisão`) }).click();
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes(`"${V2_MULTIPLIER}"`));
    await properties(page).getByRole('button', { name: 'Abrir tabela', exact: true }).click();
    const region = page.getByRole('region', { name: `Tabela de Decisão ${MULTIPLIER_TABLE}` });
    await fillCell(region.getByRole('grid', { name: `Regras de ${MULTIPLIER_TABLE}` }), PE_RULE, 4, V2_MULTIPLIER);
    expect((await saved).status(), 'salvar o rascunho').toBe(200);
    await region.getByRole('button', { name: 'Voltar ao canvas', exact: true }).click();
  });

  await test.step('Rodar testes: 4 passando e 1 falhando, T1 com 16,50 esperado e 18,75 obtido, e o envio desabilitado', async () => {
    expect((await runTestsInEditor(page)).status(), 'rodar os testes').toBe(200);
    await expect(page.getByText('4 passando · 1 falhando').first()).toBeVisible();
    await expect(testResult(page, T1_NAME)).toContainText('falhou');
    const grid = expectedGrid(page, T1_NAME);
    await expect(grid).toContainText(brazilian(T1_V1_POINTS));
    await expect(grid).toContainText(brazilian(T1_V2_POINTS));
    const submit = page.getByRole('button', { name: 'Enviar para revisão', exact: true });
    await expect(submit).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('Resolva 1 teste para enviar')).toBeVisible();
  });

  await test.step('o Configurador não altera o teste do cliente: Editar desabilitado com o motivo', async () => {
    await openWorkflowItem(page, copy.name, 'Testes');
    await openTestMenu(page, T1_NAME);
    const edit = page.getByRole('menuitem', { name: 'Editar', exact: true });
    await expect(edit).toHaveAttribute('aria-disabled', 'true');
    await expect(edit).toHaveAccessibleDescription('Só quem pode alterar testes do cliente muda este teste.');
    await page.keyboard.press('Escape');
  });

  await switchAccount(page, epic10, 'configurator', 'approver');

  await test.step('o Aprovador altera T1: sem a justificativa o botão espera; com ela, salva', async () => {
    await openWorkflowItem(page, copy.name, 'Testes');
    await openTestMenu(page, T1_NAME);
    await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Editar teste' });
    // The line field (Monaco) only has its text while focused: the new line is the stored one with the new output.
    const stored = (await readTests(page, copy.apiOrigin, copy.id)).find((each) => each.name === T1_NAME)?.line ?? '';
    await writeFormula(page, dialog.getByRole('textbox', { name: 'Linha do teste' }), stored.replace(`pontos = ${T1_V1_POINTS}`, `pontos = ${T1_V2_POINTS}`));
    await dialog.getByRole('button', { name: 'Salvar teste', exact: true }).click();
    const justification = page.getByRole('dialog', { name: 'Justificativa da mudança' });
    const confirm = justification.getByRole('button', { name: 'Salvar teste', exact: true });
    await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await expect(justification.getByText('Escreva a justificativa')).toBeVisible();
    await justification.getByRole('textbox', { name: 'Justificativa' }).fill(T1_JUSTIFICATION);
    await confirm.click();
    await expect(page.getByText(`Teste ${T1_NAME} salvo.`)).toBeVisible();
    const saved = (await readTests(page, copy.apiOrigin, copy.id)).find((each) => each.name === T1_NAME);
    expect(saved?.line).toContain(`pontos = ${T1_V2_POINTS}`);
  });

  await test.step('o histórico de T1 mostra a mudança da saída esperada, com a justificativa e quem', async () => {
    await openTestMenu(page, T1_NAME);
    await page.getByRole('menuitem', { name: 'Ver histórico', exact: true }).click();
    const changes = historyDrawer(page).getByRole('list', { name: 'Mudanças do teste', exact: true });
    const updated = changes.getByRole('listitem').first();
    await expect(updated).toContainText('Alterado');
    await expect(updated).toContainText('saída esperada alterada');
    await expect(updated).toContainText(T1_JUSTIFICATION);
    await expect(updated).toContainText(epic10.accountName('approver'));
    await page.keyboard.press('Escape');
    await expect(historyDrawer(page)).toHaveCount(0);
  });

  await switchAccount(page, epic10, 'approver', 'configurator');

  await test.step('o Configurador roda os testes de novo e envia a v2 com a mensagem', async () => {
    await openWorkflowEditor(page, copy.name);
    expect((await runTestsInEditor(page)).status(), 'rodar os testes').toBe(200);
    await expect(page.getByText('5 passando').first()).toBeVisible();
    await page.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Enviar para revisão' });
    await dialog.getByRole('textbox', { name: 'Mensagem' }).fill(V2_MESSAGE);
    await dialog.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    await expect(page.getByText('Versão 2 enviada para revisão.')).toBeVisible();
    const [latest] = await readVersions(page, copy.apiOrigin, copy.id);
    expect(latest).toMatchObject({ number: 2, status: 'in_review', message: V2_MESSAGE, base_version: 1 });
  });

  await test.step('o Configurador cria um teste: ele é do configurador e passa', async () => {
    const name = 'PE com 1 unidade e2e';
    const t1 = (await readTests(page, copy.apiOrigin, copy.id)).find((each) => each.name === T1_NAME);
    await openWorkflowItem(page, copy.name, 'Testes');
    await page.getByRole('button', { name: 'Novo teste', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Novo teste' });
    await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill(name);
    await writeFormula(page, dialog.getByRole('textbox', { name: 'Linha do teste' }), t1!.line);
    await dialog.getByRole('button', { name: 'Salvar teste', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(`Teste ${name} criado.`)).toBeVisible();
    await expect(testRow(page, name)).toContainText('Configurador');
    const created = (await readTests(page, copy.apiOrigin, copy.id)).find((each) => each.name === name);
    expect(created?.origin).toBe('configurator');
    await page.getByRole('button', { name: 'Rodar testes', exact: true }).first().click();
    await expect(page.getByRole('status').filter({ hasText: /^6 passando · / })).toBeVisible();
    await expect(testRow(page, name)).toContainText('passou');
  });
});
