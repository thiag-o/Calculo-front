// Epic 12 · the qualified names in the tests (global plan, epic 12): Componentizar moves the tests of the workflow to the qualified
// names (`fator` becomes `grp_pontuacao.fator`), and the line editor offers the qualified name, with where it is read, in the
// autocomplete. On a copy made by the test, with the tests of the client imported before the group is componentized.
import { suffix } from '../epic-2/support/screens';
import { writeFormula } from '../epic-4/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { openTestMenu, openWorkflowItem, testRow } from '../epic-10/support/screens';
import { expect, test } from './support/fixtures';
import { publishSavedDraft } from '../support/published-version';
import { GROUP_ID, GROUP_NAME, componentizeThroughApi, importFunctionTests, pinInstance, prepareComponentizeCopy } from './support/screens';

const TEST_NAME = 'PE com 2 unidades';

test('Componentizar passa os testes aos nomes qualificados e o editor da linha oferece o nome qualificado', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 300_000 : 180_000);
  const copy = await prepareComponentizeCopy(page, epic12, `Campanha testes qualificados e2e ${suffix()}`);
  await importFunctionTests(page, epic12, copy.apiOrigin, copy.id);
  const made = await componentizeThroughApi(page, copy, `${GROUP_NAME} qualificado e2e ${suffix()}`);
  expect(made.renamedTests, 'os testes que leem o fator de dentro do grupo passam ao nome qualificado').toBeGreaterThan(0);
  // Without a version the component has no interface to read (rule Q1): the function is published and the instance pinned to the v1
  // before the editor of the line is asked for the names.
  await publishSavedDraft(page, copy.apiOrigin, made.functionId, 'Pontuação para os testes qualificados (e2e)');
  await pinInstance(page, copy, GROUP_ID, 1);

  await signInAfterApi(page, epic12, copy.apiOrigin, 'approver');
  await openWorkflowItem(page, copy.name, 'Testes');

  await test.step('a linha do teste já escreve o fator com o nome qualificado', async () => {
    const row = testRow(page, TEST_NAME);
    await expect(row).toContainText(`${GROUP_ID}.fator = 0.05`);
  });

  await test.step('o editor da linha oferece grp_pontuacao.fator, lido em Pontuação', async () => {
    await openTestMenu(page, TEST_NAME);
    await page.getByRole('menuitem', { name: 'Editar', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Editar teste' });
    await writeFormula(page, editor.getByRole('textbox', { name: 'Linha do teste' }), `valor_item = 100.00; ${GROUP_ID.slice(0, 4)}`);
    await page.keyboard.press('Control+Space');
    const suggestion = page.locator('.suggest-widget .monaco-list-row').filter({ hasText: `${GROUP_ID}.fator` });
    await expect(suggestion).toBeVisible();
    await expect(suggestion).toContainText('decimal(2)');
    await expect(suggestion).toContainText(`Entrada de ${GROUP_NAME}`);
    await editor.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(editor).toHaveCount(0);
  });
});
