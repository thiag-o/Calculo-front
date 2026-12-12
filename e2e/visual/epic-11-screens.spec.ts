// Visual proof of the screens of epic 11 (project `visual`, simulated mode), in each theme and at the three widths (estilos.md
// §15), with the same checks as screens.spec.ts (scroll bar, text contrast): the dialog **Reprocessar**, the panel of the
// reprocessing with the band of the confirmation and the diff, "Precisa de você" with **Confirmar entrega**, **Reprocessar
// falhas** with the corrected file chosen, the modal of the justification, the **Depurar** screen and the search of **Ctrl K**.
// Everything runs on copies of the "Campanha de referência — versões" and of the "— falhas" made by the test
// (versions-simulation.ts), so the shared workflows stay as they are.
// Pixel comparison (F134, D45 option C): every capture is compared with the baseline. The texts that come from the clock of the
// simulated server (dates and hours, "há instantes") and the ids it makes vary from run to run, so `clockAreas` paints them over.
import type { Locator, Page } from '@playwright/test';
import { signInAfterApi } from '../epic-10/support/screens';
import { test as epic11Test, expect } from '../epic-11/support/fixtures';
import {
  awaitingBand,
  debugBlockPanel,
  debugHeading,
  diffSummary,
  dismissDialog,
  errorGroupsBox,
  failureRetryDialog,
  failuresCopyWithBatch,
  needsYou,
  openExecution,
  panelStatus,
  publishV2,
  reprocessButton,
  reprocessDialog,
  searchDialog,
  searchField,
  versionsCopyWithBatch,
} from '../epic-11/support/screens';
import { CORRECTED_FILE_NAME, FACTOR_BLOCK, FAILURES_WORKFLOW, REPEATED_FACTORS } from '../support/failures-campaign';
import { FIXED_CLOCK_FIXTURES, THEMES, VIEWPORT_HEIGHT, WIDTHS, inspect } from './support';

/** The epic 11 fixture with the fixed time zone and clock of the captures (ADR 0094): the relative times do not move with the hour. */
const test = epic11Test.extend(FIXED_CLOCK_FIXTURES);

/**
 * The file chosen in **Reprocessar falhas** in the capture: only chosen, never sent (the dialog is cancelled), so a fixed content keeps
 * the size the dialog writes beside the name, which is part of the baselines.
 */
const CHOSEN_FILE = {
  name: CORRECTED_FILE_NAME,
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: Buffer.from('PK simulado: fatores.xlsx', 'utf8'),
};

/** The texts that vary at each run: dates and hours of the simulated server, the relative times and the ids. */
function clockAreas(page: Page): Locator[] {
  return [
    page.getByText(/\d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} às \d{2}:\d{2}/),
    page.getByText(/\d{2}\/\d{2} \d{2}:\d{2}/),
    page.getByText(/há (instantes|\d)/),
    page.getByText(/ontem \d{2}:\d{2}/),
    page.locator('time'),
    // The short id of the execution the simulation makes at each run, beside the status: it is the element titled with the full
    // id, so a number of 8 digits elsewhere (a value of the diff) is not taken for it.
    page.locator('[title]').filter({ hasText: /^(Execução )?[0-9a-f]{8}$/ }),
  ];
}

/**
 * The areas of `clockAreas` that do not touch the open dialog (or the search of Ctrl K): a mask is painted over everything, also
 * over the dialog, so an area of the page behind it that crosses the dialog would cover its buttons and edges. What is under the
 * dialog is hidden by it; what is in it (the dates of the origin) comes from the fixed clock of the captures.
 */
async function outside(page: Page, dialog: Locator): Promise<{ mask: Locator[] }> {
  const box = await dialog.boundingBox();
  if (!box) throw new Error('O diálogo da captura não está na tela.');
  const mask: Locator[] = [];
  for (const area of clockAreas(page)) {
    const count = await area.count();
    for (let index = 0; index < count; index += 1) {
      const each = area.nth(index);
      const where = await each.boundingBox();
      if (!where) continue;
      const crosses = where.x < box.x + box.width && where.x + where.width > box.x && where.y < box.y + box.height && where.y + where.height > box.y;
      if (!crosses) mask.push(each);
    }
  }
  return { mask };
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test.describe(`épico 11, tema ${theme === 'light' ? 'claro' : 'escuro'}, ${width}px`, () => {
      test.use({ colorScheme: theme, viewport: { width, height: VIEWPORT_HEIGHT } });

      test('o Reprocessar, o diff com a faixa de confirmação e o "Precisa de você" não rolam na horizontal e têm contraste', async ({ page, epic11 }) => {
        test.setTimeout(300_000);
        const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha reprocessar visual e2e ${theme} ${width}`);
        await publishV2(page, epic11, copy);
        await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
        const mask = () => ({ mask: clockAreas(page) });

        // The dialog Reprocessar, on the panel of the batch of the v1.
        const panel = await openExecution(page, origin.id, copy.name);
        await reprocessButton(panel).click();
        const dialog = reprocessDialog(page);
        await expect(dialog.getByText('Versão 2 (publicada)')).toBeVisible();
        await inspect(page, 'epic11-reprocess-dialog', theme, width, await outside(page, dialog));

        // The panel of the reprocessing: the band of the confirmation and the diff.
        await reprocessButton(dialog).click();
        await expect(awaitingBand(page)).toBeVisible();
        await expect(diffSummary(page)).toBeVisible();
        await expect(page.getByRole('row').filter({ hasText: 'Muda' }).first()).toBeVisible();
        await awaitingBand(page).scrollIntoViewIfNeeded();
        await inspect(page, 'epic11-reprocessing-diff', theme, width, mask());

        // "Precisa de você" on the Início, with Confirmar entrega.
        await page.goto('/');
        await expect(needsYou(page).getByRole('button', { name: 'Confirmar entrega', exact: true })).toBeVisible();
        await inspect(page, 'epic11-needs-you', theme, width, mask());
      });

      test('o Reprocessar falhas com o arquivo, o modal da justificativa, a Depurar e o Ctrl K não rolam na horizontal e têm contraste', async ({ page, epic11 }) => {
        test.setTimeout(300_000);
        const { copy, origin } = await failuresCopyWithBatch(page, epic11, `Campanha falhas visual e2e ${theme} ${width}`);
        await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
        const mask = () => ({ mask: clockAreas(page) });

        // Reprocessar falhas, with the corrected file chosen.
        const panel = await openExecution(page, origin.id, copy.name);
        await panel.getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
        const retry = failureRetryDialog(page);
        await retry.getByLabel(`Arquivo corrigido de ${REPEATED_FACTORS.name} (.xlsx)`, { exact: true }).setInputFiles(CHOSEN_FILE);
        await expect(retry.getByRole('region', { name: 'Arquivos lidos', exact: true })).toContainText(CHOSEN_FILE.name);
        await inspect(page, 'epic11-failure-retry', theme, width, await outside(page, retry));
        await retry.getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(retry).toHaveCount(0);

        // The modal of the justification, of the error group, with the justification written and the danger button enabled:
        // white on `--fc-danger-solid` passes 4,5:1 in both themes (estilos §7.1, F200), so the check of §11 holds on it.
        await errorGroupsBox(page).getByRole('button', { name: new RegExp(`^Ignorar com justificativa os \\d+ registros de ${FACTOR_BLOCK}, multiple_rows$`) }).click();
        await dismissDialog(page).getByLabel('Justificativa').fill('Categoria repetida na planilha; o cliente corrige no próximo ciclo.');
        await expect(dismissDialog(page).getByRole('button', { name: 'Ignorar com justificativa', exact: true })).toBeEnabled();
        await inspect(page, 'epic11-dismiss', theme, width, await outside(page, dismissDialog(page)));
        await dismissDialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
        await expect(dismissDialog(page)).toHaveCount(0);

        // Depurar, on the first record of the error.
        await errorGroupsBox(page).getByRole('button', { name: `Depurar o primeiro registro de ${FACTOR_BLOCK}, multiple_rows`, exact: true }).click();
        await expect(debugHeading(page)).toBeVisible();
        await expect(debugBlockPanel(page)).toContainText('multiple_rows');
        // The canvas of the record drawn (its values loaded) before the capture.
        await expect(page.getByRole('region', { name: 'Canvas do registro', exact: true })).toBeVisible();
        await inspect(page, 'epic11-debug', theme, width, mask());

        // Ctrl K, with "falhas" typed, over the panel of the execution: the panel back on screen and the final list of the
        // search (the copy and the "— falhas", nothing else in this simulation) before the capture.
        await page.getByRole('button', { name: 'Voltar para a execução', exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`/executions/${origin.id}$`));
        await expect(panelStatus(panel)).toHaveText('Com erros');
        await page.keyboard.press('Control+K');
        await searchField(page).fill('falhas');
        const options = searchDialog(page).getByRole('listbox', { name: 'Resultados', exact: true }).getByRole('option');
        await expect(options).toHaveText([copy.name, FAILURES_WORKFLOW]);
        await inspect(page, 'epic11-command-palette', theme, width, await outside(page, searchDialog(page)));
      });
    });
  }
}
