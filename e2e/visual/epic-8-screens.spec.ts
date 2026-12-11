// Visual proof of the screens of epic 8 (project `visual`, simulated mode), in each theme and at the three widths (estilos.md
// §15), with the same checks as screens.spec.ts (scroll bar, text contrast): the properties of the Fonte Múltiplo "Pontuações
// anteriores", its filter with the relative date (the anchor list open), the formula with the `onde`, the "Prévia" with the
// counts of the Múltiplo, "Calcular" of (1, 1) with its items, and the trace drawer of a run with the full trace, with the
// items. The run is of a copy of the history with the trace level "Completo".
// Pixel comparison (F134, D45 option C): every screen is compared with the baseline. In the drawer, the dates and hours of
// the simulated server and the ids vary from run to run, so `clockAreas` paints them over. No screen of this spec is
// save-only.
// The autocomplete of the `onde` (the suggestion list open right after `onde`, with Ctrl+Space) entered with F154 (ADR 0080):
// the list opens without changing the formula, so the shared workflow stays as it is.
import type { Locator, Page } from '@playwright/test';
import { formulaOf, layers, waitForFormulaField } from '../epic-4/support/screens';
import { openBottomTab, openWorkflowEditor, previewCounts, previewPanel, runPreview, traceBlock } from '../epic-5/support/screens';
import { fixPeriod, recordsTable } from '../epic-6/support/screens';
import { executionPanel, expectStatus, finishRun, keyText, openTriggerFor, openWorkflow, traceDrawer, triggerConfirmingOverlap } from '../epic-7/support/screens';
import { DATA_MONTH, HISTORY_BLOCKS, HISTORY_WORKFLOW, withTraceLevel } from '../epic-8/support/campaign';
import { expect, test as epic8Test } from '../epic-8/support/fixtures';
import { blockLayer, calculateRecord, copyHistory, sourceProperties } from '../epic-8/support/screens';
import { FIXED_CLOCK_FIXTURES, THEMES, VIEWPORT_HEIGHT, WIDTHS, inspect } from './support';

// The browser clock and the simulated server clock stop at the same instant (F225): the relative texts ("Salvo há 1 h", "há 2 min",
// "ontem") and the dates the simulation writes do not depend on the machine's date and hour.
const test = epic8Test.extend(FIXED_CLOCK_FIXTURES);

/** The texts that vary at each run: dates and hours of the simulated server, relative times, durations and ids. */
function clockAreas(page: Page): Locator[] {
  return [
    page.getByText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/),
    page.getByText(/^há /),
    page.locator('time'),
    page.getByText(/^\d+[hms]( \d+[ms])?$/),
    page.getByText(/^(Execução )?[0-9a-f]{8}$/),
  ];
}

/** The copy with the full trace (" e2e " in the name, as `copyWorkflow` asks). */
const COPY = 'Campanha histórico trace e2e visual';

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`épico 8, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('o bloco Múltiplo, a data relativa, o onde, a Prévia, o Calcular e a gaveta do trace não rolam na horizontal e têm contraste', async ({ page, epic8 }) => {
        test.setTimeout(180_000);
        // The copy with the full trace first: copying signs the Admin in.
        const name = `${COPY} ${theme} ${width}`;
        await copyHistory(page, epic8, name, withTraceLevel('full'));
        await openWorkflowEditor(page, HISTORY_WORKFLOW);

        // The properties of the Fonte Múltiplo, from the top.
        await blockLayer(page, HISTORY_BLOCKS.scores, 'Fonte Múltiplo').click();
        await expect(sourceProperties(page).getByRole('radio', { name: 'Múltiplo', exact: true })).toBeChecked();
        await inspect(page, 'epic8-multiple-properties', theme, width);

        // The filter with the relative date, with the list of anchors open.
        const filter = sourceProperties(page).getByRole('group', { name: 'Filtro 1', exact: true });
        await filter.scrollIntoViewIfNeeded();
        await filter.getByRole('combobox', { name: 'Dias antes de (filtro 1)', exact: true }).click();
        await expect(page.getByRole('option', { name: 'Hoje', exact: true })).toBeVisible();
        await inspect(page, 'epic8-relative-date', theme, width);
        await page.keyboard.press('Escape');

        // The formula with the `onde` of "Pontos já ganhos".
        await blockLayer(page, HISTORY_BLOCKS.earnedPoints, 'Cálculo').click();
        await waitForFormulaField(formulaOf(page, HISTORY_BLOCKS.earnedPoints));
        await inspect(page, 'epic8-where-formula', theme, width);

        // The autocomplete right after the `onde`: the fields of the list first, then the variables and the parameters.
        const formula = formulaOf(page, HISTORY_BLOCKS.earnedPoints);
        await formula.focus();
        await page.keyboard.press('ControlOrMeta+End');
        for (let index = 0; index < 'campanha_id = 1)'.length; index++) await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Control+Space');
        const suggestions = page.getByRole('listbox');
        await expect(suggestions.getByLabel(/^campanha_id /)).toBeVisible();
        await expectSuggestionsSettled(page, suggestions);
        // The text cursor blinks (Monaco's own timer, not a CSS animation): painted over. The scroll bar of the list fades in and
        // out on its own timer and was caught half drawn: hidden (test-only CSS) just for this capture.
        const hideScrollbar = await page.addStyleTag({
          content: '.fc-formula-monaco .suggest-widget .scrollbar, .suggest-widget .scrollbar { visibility: hidden !important; }',
        });
        await inspect(page, 'epic8-where-autocomplete', theme, width, { mask: [page.locator('.fc-formula-monaco .cursors-layer .cursor')] });
        await hideScrollbar.evaluate((element) => (element as Element).remove());
        await page.keyboard.press('Escape');
        await expect(suggestions).toBeHidden();

        // The "Prévia" of February, scrolled to the counts of the Múltiplo.
        await layers(page).getByRole('treeitem', { name: /^Fonte do lote/ }).click();
        await openBottomTab(page, 'Prévia');
        await fixPeriod(previewPanel(page), 'periodo', DATA_MONTH);
        expect((await runPreview(page)).status(), 'rodar a prévia').toBe(200);
        const counts = previewCounts(page, HISTORY_BLOCKS.scores);
        await counts.scrollIntoViewIfNeeded();
        await expect(counts).toContainText('29 com itens');
        await inspect(page, 'epic8-preview', theme, width);

        // "Calcular" of (1, 1), scrolled to the items of the Múltiplo.
        await openBottomTab(page, 'Calcular');
        const form = await calculateRecord(page, { nota_id: '1', item_seq: '1' });
        const items = traceBlock(form, HISTORY_BLOCKS.scores);
        await items.scrollIntoViewIfNeeded();
        await expect(items).toContainText('2 itens');
        await inspect(page, 'epic8-calculate', theme, width);

        // The trace drawer of (1, 1) in a run with the full trace.
        await openWorkflow(page, name);
        await openTriggerFor(page);
        await triggerConfirmingOverlap(page);
        finishRun(epic8);
        await expectStatus(page, epic8, executionPanel(page, name), 'Com erros');
        await recordsTable(page).getByRole('button', { name: `Abrir o trace de ${keyText({ nota_id: '1', item_seq: '1' })}`, exact: true }).click();
        const drawer = traceDrawer(page);
        await expect(drawer).toContainText('2 itens');
        const drawerItems = drawer.getByRole('table', { name: `Itens de ${HISTORY_BLOCKS.scores}`, exact: true });
        await drawerItems.scrollIntoViewIfNeeded();
        await inspect(page, 'epic8-trace-drawer', theme, width, { mask: clockAreas(page) });
      });
    });
  }
}

/**
 * Waits for the suggestion list of the formula editor to stop moving, so the capture is the same at every run: the list is shown
 * (it fades in), the editor still has the focus (Monaco gives it back to the text after opening the list) and, over two frames in
 * a row, the list keeps its box and nothing but the blinking cursor is animating.
 */
async function expectSuggestionsSettled(page: Page, suggestions: Locator): Promise<void> {
  await expect(suggestions).toHaveCSS('opacity', '1');
  await expect(page.locator('.fc-formula-monaco textarea:focus, .fc-formula-monaco .inputarea:focus')).toHaveCount(1);
  await page.waitForFunction(() => {
    const box = (): string => JSON.stringify(document.querySelector('.suggest-widget')?.getBoundingClientRect());
    const animating = (): boolean =>
      document.getAnimations().some((animation) => {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
        return animation.playState === 'running' && !(target instanceof Element && target.closest('.cursors-layer'));
      });
    const state = window as unknown as { __suggestBox?: string };
    const now = box();
    const still = state.__suggestBox === now && !animating();
    state.__suggestBox = now;
    return still;
  });
}
