// Epic 8 · the `onde` in the formula editor (fluxo 7, roteiro 3), on a copy of the "Campanha de referência — histórico": an
// `onde` with a field that does not exist is a problem of the formula, and so is an `onde` outside an aggregation
// (`where_outside_aggregation`, with the contract's text); the right formula clears them. The autocomplete of a new `onde`
// (the fields of the list) has its test written and waiting (`test.fixme`, below). Both modes.
import { suffix } from '../epic-2/support/screens';
import { draftSaved, formulaOf, writeFormula } from '../epic-4/support/screens';
import { openBottomTab, openEditor } from '../epic-5/support/screens';
import { openWorkflow } from '../epic-7/support/screens';
import { EARNED_POINTS_FORMULA, HISTORY_BLOCKS } from './support/campaign';
import { expect, test } from './support/fixtures';
import { blockLayer, copyHistory } from './support/screens';

const UNKNOWN_FIELD = 'SOMA(valor_compra[] * taxa[] onde campanha_x = 1)';
const OUTSIDE = 'ARRED(valor_item onde campanha_id = 1, 2)';
const WHERE_OUTSIDE_MESSAGE = 'onde só vale dentro de uma agregação, como SOMA(valor_compra[] onde campanha_id = 1).';

// Defect found by F150 (in the report): the formula field loads only `monaco-editor/editor/editor.api`
// (packages/react/src/formula/loadMonaco.ts), which has none of Monaco's contributions, so no suggest widget ever opens in
// the browser (not even for a plain name): the autocomplete flow waits for that fix.
test.fixme('o autocomplete depois do onde oferece os campos da lista', async ({ page, epic8 }) => {
  const name = `Campanha histórico autocomplete e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await openWorkflow(page, name);
  await openEditor(page, name);
  await blockLayer(page, HISTORY_BLOCKS.earnedPoints, 'Cálculo').click();
  await formulaOf(page, HISTORY_BLOCKS.earnedPoints).focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('SOMA(valor_compra[] onde');
  await page.keyboard.type(' c');
  for (const field of ['campanha_id', 'taxa', 'data_pontuacao']) {
    await expect(page.getByRole('option', { name: new RegExp(`^${field}\b`) }).first()).toBeVisible();
  }
});

test('um onde com um campo que não existe e um onde fora de uma agregação são problemas da fórmula', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 60_000);
  const name = `Campanha histórico onde e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await openWorkflow(page, name);
  await openEditor(page, name);
  await blockLayer(page, HISTORY_BLOCKS.earnedPoints, 'Cálculo').click();
  const formula = formulaOf(page, HISTORY_BLOCKS.earnedPoints);

  await test.step('um campo que não existe no onde é um problema', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('campanha_x'));
    await writeFormula(page, formula, UNKNOWN_FIELD);
    await saved;
    const problems = await openBottomTab(page, 'Problemas');
    await expect(page.getByRole('tab', { name: /^Problemas [1-9]/ })).toBeVisible();
    await expect(problems).toContainText('campanha_x');
    await expect(problems).toContainText(HISTORY_BLOCKS.earnedPoints);
  });

  await test.step('o onde fora de uma agregação é um problema, com o texto do contrato', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('ARRED(valor_item onde'));
    await writeFormula(page, formula, OUTSIDE);
    await saved;
    const problems = await openBottomTab(page, 'Problemas');
    await expect(problems).toContainText(WHERE_OUTSIDE_MESSAGE);
    await expect(problems).not.toContainText('campanha_x');
  });

  await test.step('a fórmula certa tira os problemas', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes(EARNED_POINTS_FORMULA));
    await writeFormula(page, formula, EARNED_POINTS_FORMULA);
    await saved;
    await expect(page.getByRole('tab', { name: /^Problemas \d+/ })).toHaveCount(0);
  });
});
