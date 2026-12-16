// Epic 11 · F189 (F200): in the section "Diferenças" of a reprocessing, "Carregar mais" goes away with the focus on it when the
// last page arrives. The decision reads `document.activeElement`, not the pair onFocus/onBlur: it goes to
// the title of the section, never to the body. The campaign has fewer than 50 differences, so the list is split in two pages
// here: the first page has one key and a cursor, and the cursor leads to an empty last page.
import type { Locator, Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import type { Schemas } from '../support/contract';
import { expect, test, type Epic11 } from './support/fixtures';
import { awaitingBand, openExecution, publishV2, reprocessButton, reprocessDialog, versionsCopyWithBatch } from './support/screens';

const LAST_PAGE_CURSOR = 'f200-last-page';

const FIRST_PAGE_RECORD: Schemas['DiffRecord'] = {
  result_key: 'f200'.padEnd(64, '0'),
  record_key: { nota_id: 'N-F200', item_seq: '1' },
  class: 'not_in_result',
  delivered_revision: 1,
  old: null,
  new: null,
  changed_fields: [],
  old_unavailable: null,
};

/** Opens the reprocessing of the campaign (awaiting the confirmation) with the list of the diff in two pages. */
async function openDiffInTwoPages(page: Page, epic11: Epic11): Promise<Locator> {
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha foco diff e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');

  await page.route('**/v1/executions/*/diff/records*', async (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    const body: Schemas['DiffRecordList'] =
      cursor === LAST_PAGE_CURSOR ? { items: [], next_cursor: null } : { items: [FIRST_PAGE_RECORD], next_cursor: LAST_PAGE_CURSOR };
    if (cursor === LAST_PAGE_CURSOR) await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  const panel = await openExecution(page, origin.id, copy.name);
  await reprocessButton(panel).click();
  await reprocessButton(reprocessDialog(page)).click();
  await expect(awaitingBand(page)).toBeVisible({ timeout: epic11.mode === 'real' ? 120_000 : 5_000 });

  return page.getByRole('region', { name: 'Diferenças', exact: true });
}

// Keyboard-only guard (F229): this is the case of the person who uses only the keyboard, and it must keep working. It does NOT
// prove the fix of F200: it also passes without it. What proves the fix is the test of the `focusout` below.
test('o foco de "Carregar mais" vai para o título "Diferenças" quando a última página chega', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const section = await openDiffInTwoPages(page, epic11);
  const more = section.getByRole('button', { name: 'Carregar mais', exact: true });
  await expect(more).toBeVisible();
  // By the keyboard, as the person who gets to the end of the list does.
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(more).toHaveCount(0);
  await expect(section.getByRole('heading', { name: 'Diferenças', exact: true })).toBeFocused();
});

test('o foco vai para o título mesmo se o navegador disparar o blur no botão antes dele sair', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const section = await openDiffInTwoPages(page, epic11);
  const more = section.getByRole('button', { name: 'Carregar mais', exact: true });
  await expect(more).toBeVisible();
  await more.focus();
  // The window or the browser fires blur/focusout on the button (a change of window, the removal itself) while
  // `document.activeElement` is still on it: the decision cannot depend on that pair of events.
  await more.dispatchEvent('focusout');
  await page.keyboard.press('Enter');
  await expect(more).toHaveCount(0);
  await expect(section.getByRole('heading', { name: 'Diferenças', exact: true })).toBeFocused();
});
