// Epic 10 · fluxo 1 and roteiro 2 and 3 (global plan): the "Campanha de referência — versões" of `prepare-local` starts with the
// v1 published ("Versão inicial criada pelo prepare-local") and its five tests passing, four of the client and one of the
// configurator. The test only reads (running the tests saves nothing), so the shared workflow stays as it is. A copy made by the
// flows (`prepareVersionsCopy`) starts the same way: v1 Publicada and the five tests passing.
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { signInForApi } from '../epic-4/support/screens';
import { openWorkflow } from '../epic-7/support/screens';
import { COPY_VERSION_MESSAGE } from '../support/published-version';
import { PREPARE_LOCAL_MESSAGE, VERSIONS_WORKFLOW } from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import { menuLink, prepareVersionsCopy, signInAfterApi, testsList, versionRow } from './support/screens';

/** The Visão geral, Versões and Testes of a workflow that starts the epic: v1 published with `message`, five tests passing. */
async function expectStart(page: Page, name: string, message: string): Promise<void> {
  await test.step('Visão geral: a versão em produção é a v1, com a mensagem', async () => {
    await openWorkflow(page, name);
    const production = page.getByRole('region', { name: 'Versão em produção', exact: true });
    await expect(production).toContainText('v1');
    await expect(production).toContainText(message);
  });

  await test.step('Versões: a v1 publicada, com os 5 testes passando', async () => {
    await menuLink(page, 'Versões').click();
    const v1 = versionRow(page, 1);
    await expect(v1).toContainText('Publicada');
    await expect(v1).toContainText('5 de 5');
  });

  await test.step('Testes: 5 testes, 4 do cliente e 1 do configurador, e Rodar testes dá 5 passando', async () => {
    await menuLink(page, 'Testes').click();
    await expect(page.getByText('5 testes · 4 do cliente', { exact: true })).toBeVisible();
    const tests = testsList(page).getByRole('listitem');
    await expect(tests).toHaveCount(5);
    await expect(tests.filter({ has: page.getByText('Cliente', { exact: true }) })).toHaveCount(4);
    await expect(tests.filter({ has: page.getByText('Configurador', { exact: true }) })).toHaveCount(1);
    await page.getByRole('button', { name: 'Rodar testes', exact: true }).first().click();
    // The summary of the run: "5 passando · rodados há instantes", without any failing.
    await expect(page.getByRole('status').filter({ hasText: /^5 passando · / })).toBeVisible();
    await expect(page.getByText(/falhando/)).toHaveCount(0);
    await expect(tests.filter({ hasText: 'passou' })).toHaveCount(5);
  });
}

test('a "Campanha de referência — versões" começa com a v1 publicada pelo prepare-local e os 5 testes passando', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 180_000 : 60_000);
  await signInForApi(page, epic10.account('configurator'));
  await expectStart(page, VERSIONS_WORKFLOW, PREPARE_LOCAL_MESSAGE);
});

test('a cópia que os fluxos usam começa igual: a v1 publicada e os 5 testes passando', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 240_000 : 60_000);
  const copy = await prepareVersionsCopy(page, epic10, `Campanha versões e2e ${suffix()}`);
  await signInAfterApi(page, epic10, copy.apiOrigin, 'configurator');
  await expectStart(page, copy.name, COPY_VERSION_MESSAGE);
});
