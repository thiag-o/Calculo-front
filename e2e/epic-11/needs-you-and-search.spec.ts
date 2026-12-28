// Epic 11 · roteiro 5, 7 and 15 (global plan): the bell and "Precisa de você" ask for the confirmation of a reprocessing;
// **Confirmar entrega** of the Início opens its panel, the delivery is confirmed there and the item leaves the list. **Ctrl K**
// finds the "— falhas" by a part of its name, past the first page of the list (D334), and opens it; the path in the bar of the
// content says where the person is.
import type { Page } from '@playwright/test';
import type { components } from '../../packages/react/src/api/generated/schema';
import { callApi, mainNavigation, suffix } from '../epic-2/support/screens';
import { signInForApi } from '../epic-4/support/screens';
import { trackCreatedWorkflow } from '../epic-5/support/created-workflows';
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

type WorkflowList = components['schemas']['WorkflowList'];

/** A page of the list of workflows (the default of the API): the search starts with one. */
const PAGE_SIZE = 50;

/** Real mode: a page of new workflows, all changed after the "— falhas", pushes it to the second page. Removed at the end. */
async function createPageOfWorkflows(page: Page, apiOrigin: string) {
  const run = suffix();
  for (let index = 1; index <= PAGE_SIZE; index += 1) {
    const body = { name: `Busca e2e ${run} ${index}`, kind: 'batch' } satisfies components['schemas']['NewWorkflow'];
    const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', body);
    expect(created.status, `criar o workflow pela API (${String(created.code)})`).toBe(201);
    trackCreatedWorkflow(page, apiOrigin, (created.body as { id: string }).id);
  }
}

/**
 * Simulated mode: the simulation answers the whole list at once, so this pages it as the API does: a page of other workflows
 * first and, by the cursor, the ones of the simulation, the "— falhas" among them.
 */
async function pageWorkflowList(page: Page, apiOrigin: string) {
  const listed = await callApi(page, apiOrigin, 'GET', '/v1/workflows');
  expect(listed.status, 'ler a lista de workflows').toBe(200);
  const { items } = listed.body as WorkflowList;
  const [model] = items;
  if (!model) throw new Error('A simulação não tem workflows.');
  const others = Array.from({ length: PAGE_SIZE }, (_, index) => ({
    ...model,
    id: `9a000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    name: `Outro workflow ${index + 1}`,
  }));
  await page.route(
    (url) => url.origin === apiOrigin && url.pathname === '/v1/workflows',
    async (route) => {
      const request = route.request();
      if (request.method() !== 'GET') return route.fallback();
      const second = new URL(request.url()).searchParams.get('cursor') === 'second';
      const body: WorkflowList = second ? { items, next_cursor: null } : { items: others, next_cursor: 'second' };
      return route.fulfill({
        json: body,
        headers: { 'access-control-allow-origin': new URL(page.url()).origin, 'access-control-allow-credentials': 'true' },
      });
    },
  );
}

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

  // The Início read again (the list refreshes every 30 s): "Precisa de você" is loaded once it shows a row or its empty state.
  // Not the recent workflows: they are only 6, and the other test of this file creates 50 in real mode.
  await mainNavigation(page).getByRole('link', { name: 'Início', exact: true }).click();
  await page.reload();
  const loaded = needsYou(page).getByRole('listitem').or(needsYou(page).getByText(/^Nada( recente)? precisa de você/));
  await expect(loaded.first()).toBeVisible();
  await expect(needsYou(page).getByRole('listitem').filter({ hasText: copy.name })).toHaveCount(0);
});

test('Ctrl K acha o "— falhas" pelo nome e abre o workflow; o caminho mostra onde se está', async ({ page, epic11 }) => {
  // The API session of the Admin first, as the other flows, to switch to the Operador on the shell.
  const apiOrigin = await signInForApi(page, epic11.account('admin'));
  if (epic11.mode === 'real') await createPageOfWorkflows(page, apiOrigin);
  await signInAfterApi(page, epic11, apiOrigin, 'operator');
  if (epic11.mode === 'simulated') await pageWorkflowList(page, apiOrigin);
  const first = (await callApi(page, apiOrigin, 'GET', '/v1/workflows')).body as WorkflowList;
  expect(first.items).toHaveLength(PAGE_SIZE);
  expect(first.items.map((workflow) => workflow.name)).not.toContain(FAILURES_WORKFLOW);
  expect(first.next_cursor).not.toBeNull();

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

