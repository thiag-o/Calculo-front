// Epic 8 · the `onde` in the formula editor (fluxo 7, roteiro 3), on a copy of the "Campanha de referência — histórico": an
// `onde` with a field that does not exist is a problem of the formula, and so is an `onde` outside an aggregation
// (`where_outside_aggregation`, with the contract's text); the right formula clears them. The autocomplete of a new `onde`
// offers the fields of the list, then the linear variables, then the parameters; the autocomplete of a plain name (epic 4)
// completes it; the hover over a marked problem shows its message (Monaco's contributions, ADR 0080). Both modes.
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { draftSaved, formulaOf, writeFormula } from '../epic-4/support/screens';
import { escape, openBottomTab, openEditor } from '../epic-5/support/screens';
import { openWorkflow } from '../epic-7/support/screens';
import { EARNED_POINTS_FORMULA, HISTORY_BLOCKS } from './support/campaign';
import { expect, test } from './support/fixtures';
import { blockLayer, copyHistory } from './support/screens';

const UNKNOWN_FIELD = 'SOMA(valor_compra[] * taxa[] onde campanha_x = 1)';
const OUTSIDE = 'ARRED(valor_item onde campanha_id = 1, 2)';
const WHERE_OUTSIDE_MESSAGE = 'onde só vale dentro de uma agregação, como SOMA(valor_compra[] onde campanha_id = 1).';

/**
 * The suggestion list of the formula field (Monaco's suggest widget, loaded with the editor since F154, ADR 0080). Each item
 * is named by its aria-label: name, type, origin and Monaco's kind ("campanha_id inteiro, Campo de pontuacoes, Field"). The
 * kind tells a field of a list (`Field`) from a linear variable (`Variable`, `Constant`, `EnumMember`) and from a parameter
 * (`Value`). Monaco gives the items the role `option`, or `listitem` on Windows: they are found by the label, not the role.
 */
const suggestions = (page: Page) => page.getByRole('listbox');
const suggestion = (page: Page, name: string) => suggestions(page).getByLabel(new RegExp(`^${escape(name)} `));
/** The item the keyboard is on (Monaco marks it with the `focused` class; the input points to it by aria-activedescendant). */
const focusedSuggestion = (page: Page) => suggestions(page).locator('.monaco-list-row.focused');

/** The labels of the items the list shows, in the list order (Monaco draws only the visible rows, each with its index). */
async function shownSuggestions(page: Page): Promise<string[]> {
  const rows = await suggestions(page)
    .locator('[data-index][aria-label]')
    .evaluateAll((elements) => elements.map((element) => ({ index: Number(element.getAttribute('data-index')), label: element.getAttribute('aria-label') ?? '' })));
  return rows.sort((a, b) => a.index - b.index).map((row) => row.label);
}

const isField = (label: string) => label.endsWith(', Field');
const isParameter = (label: string) => label.startsWith('@') && label.endsWith(', Value');

test('o autocomplete depois do onde oferece os campos da lista, depois as variáveis e os parâmetros', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 60_000);
  const name = `Campanha histórico autocomplete e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await openWorkflow(page, name);
  await openEditor(page, name);
  await blockLayer(page, HISTORY_BLOCKS.earnedPoints, 'Cálculo').click();
  const formula = formulaOf(page, HISTORY_BLOCKS.earnedPoints);
  // The cursor inside the aggregation, right after `onde `.
  await writeFormula(page, formula, 'SOMA(valor_compra[] onde )');
  await page.keyboard.press('ArrowLeft');

  await test.step('digitar depois do onde abre a lista, com o campo da lista antes das variáveis', async () => {
    await page.keyboard.type('c');
    await expect(suggestion(page, 'campanha_id')).toBeVisible();
    await expect(focusedSuggestion(page)).toHaveAttribute('aria-label', /^campanha_id .*, Field$/);
    // Monaco filters by the start of a word ("c" matches campanha_id, valor_compra, cod_produto...): the field comes first.
    await expect.poll(async () => (await shownSuggestions(page)).findIndex((label) => !isField(label))).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(suggestions(page)).toBeHidden();
    await page.keyboard.press('Backspace');
  });

  await test.step('Ctrl Espaço depois do onde oferece todos os campos da lista, depois as variáveis e por fim os parâmetros', async () => {
    await page.keyboard.press('Control+Space');
    for (const field of ['campanha_id', 'valor_compra', 'taxa', 'data_pontuacao']) {
      await expect(suggestion(page, field), field).toHaveAttribute('aria-label', /, Field$/);
    }
    const shown = await shownSuggestions(page);
    const firstOther = shown.findIndex((label) => !isField(label));
    expect(firstOther, 'os campos da lista vêm primeiro').toBeGreaterThanOrEqual(4);
    expect(shown.slice(firstOther).filter(isField), 'nenhum campo depois das variáveis').toEqual([]);
    expect(isParameter(shown[firstOther]!), 'depois dos campos vêm as variáveis').toBe(false);
    // From the first item, ↑ goes round to the last one: a parameter of the workflow.
    await expect(focusedSuggestion(page)).toHaveAttribute('aria-label', /, Field$/);
    await page.keyboard.press('ArrowUp');
    await expect(focusedSuggestion(page)).toHaveAttribute('aria-label', /^@\S+ .*, Value$/);
  });

  await test.step('escolher um campo escreve o nome dele, sem []', async () => {
    await page.keyboard.type('ta');
    await expect(suggestion(page, 'campanha_id')).toHaveCount(0);
    await expect(focusedSuggestion(page)).toHaveAttribute('aria-label', /^taxa .*, Field$/);
    await page.keyboard.press('Enter');
    await expect(suggestions(page)).toBeHidden();
    await expect(formula).toHaveValue('SOMA(valor_compra[] onde taxa)');
  });
});

test('o autocomplete de um nome simples completa o nome, e o hover do sublinhado mostra a mensagem do problema', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 60_000);
  const name = `Campanha histórico sugestões e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await openWorkflow(page, name);
  await openEditor(page, name);
  await blockLayer(page, HISTORY_BLOCKS.earnedPoints, 'Cálculo').click();
  const formula = formulaOf(page, HISTORY_BLOCKS.earnedPoints);

  await test.step('digitar o começo de um nome (épico 4) abre a lista, e Enter completa o nome', async () => {
    await writeFormula(page, formula, 'valor_');
    await page.keyboard.type('i');
    await expect(suggestion(page, 'valor_item')).toBeVisible();
    await expect(focusedSuggestion(page)).toHaveAttribute('aria-label', /^valor_item /);
    await page.keyboard.press('Enter');
    await expect(suggestions(page)).toBeHidden();
    await expect(formula).toHaveValue('valor_item');
  });

  await test.step('o hover sobre o sublinhado mostra a mensagem do problema', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('campanha_x'));
    await writeFormula(page, formula, UNKNOWN_FIELD);
    await saved;
    const underline = page.locator('.fc-formula-monaco .squiggly-error');
    await expect(underline).toHaveCount(1);
    // The underline is drawn under the text, which takes the pointer: the mouse goes to the middle of the underlined name.
    const box = (await underline.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.fc-formula-widgets .monaco-hover').getByText('campanha_x não existe neste ponto do fluxo.')).toBeVisible();
  });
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
