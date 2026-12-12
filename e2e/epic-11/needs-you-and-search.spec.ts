// Epic 11 · roteiro 5, 7 and 15 (global plan): the bell and "Precisa de você" ask for the confirmation of a reprocessing;
// **Confirmar entrega** of the Início opens its panel, the delivery is confirmed there and the item leaves the list. **Ctrl K**
// finds the "— falhas" by a part of its name and opens it; the path in the bar of the content says where the person is.
import { mainNavigation, suffix } from '../epic-2/support/screens';
import { signInForApi } from '../epic-4/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { FAILURES_WORKFLOW } from '../support/failures-campaign';
import { expect, test } from './support/fixtures';
import {
  alertsPopover,
  awaitingBand,
  bellButton,
  breadcrumb,
  confirmDelivery,
  needsYou,
  publishV2,
  reprocessThroughApi,
  searchDialog,
  searchField,
  versionsCopyWithBatch,
} from './support/screens';

test('o sino e o "Precisa de você" pedem a confirmação; Confirmar entrega abre o reprocessamento e o item sai da lista', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha precisa de você e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const reprocessing = await reprocessThroughApi(page, copy.apiOrigin, origin.id);
  // The alerts are read when the shell opens and every 30 s.
  await page.reload();

  await bellButton(page).click();
  const alert = alertsPopover(page).getByRole('listitem').filter({ hasText: 'Reprocessamento aguardando confirmação' }).filter({ hasText: copy.name });
  await expect(alert).toContainText(/Confirme até \d{2}\/\d{2} às \d{2}:\d{2}\./);
  await page.keyboard.press('Escape');

  await mainNavigation(page).getByRole('link', { name: 'Início', exact: true }).click();
  const item = needsYou(page).getByRole('listitem').filter({ hasText: copy.name });
  await item.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/executions/${reprocessing.id}$`));
  await expect(awaitingBand(page)).toBeVisible();
  await confirmDelivery(page);
  await expect(awaitingBand(page)).toHaveCount(0, { timeout: epic11.mode === 'real' ? 120_000 : 20_000 });

  // The Início read again (the list refreshes every 30 s): once the recent workflows show the copy, the list is loaded.
  await mainNavigation(page).getByRole('link', { name: 'Início', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('main').getByText(copy.name, { exact: true }).first()).toBeVisible();
  await expect(needsYou(page).getByRole('listitem').filter({ hasText: copy.name })).toHaveCount(0);
});

test('Ctrl K acha o "— falhas" pelo nome e abre o workflow; o caminho mostra onde se está', async ({ page, epic11 }) => {
  // The API session of the Admin first, as the other flows, to switch to the Operador on the shell.
  const apiOrigin = await signInForApi(page, epic11.account('admin'));
  await signInAfterApi(page, epic11, apiOrigin, 'operator');

  await page.keyboard.press('Control+K');
  await expect(searchDialog(page)).toBeVisible();
  await searchField(page).fill('falhas');
  // Other workflows may match "falhas" (in real mode the copies of the other flows stay): the one checked is the one opened.
  const option = searchDialog(page).getByRole('listbox', { name: 'Resultados', exact: true }).getByRole('option', { name: FAILURES_WORKFLOW, exact: true });
  await expect(option).toBeVisible();
  await option.click();
  await expect(searchDialog(page)).toHaveCount(0);

  await expect(page.getByRole('heading', { level: 1, name: FAILURES_WORKFLOW, exact: true })).toBeVisible();
  await expect(breadcrumb(page)).toContainText('Workflows');
  await expect(breadcrumb(page)).toContainText(FAILURES_WORKFLOW);
  await breadcrumb(page).getByRole('link', { name: 'Workflows', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Workflows', exact: true })).toBeVisible();
});

