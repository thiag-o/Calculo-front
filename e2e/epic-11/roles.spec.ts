// Epic 11 · roteiro 18 (global plan): the Auditor sees the diff of a reprocessing, the records ignored with a justification and
// the "Depurar" screen, and nothing that writes: no **Reprocessar**, **Confirmar entrega**, **Reprocessar falhas**,
// **Selecionar registros**, **Ignorar com justificativa** nor **Salvar como teste**; the only POST is the analysis of the frozen
// definition, which only reads (D67). The Operador's actions are in reprocess, failures and outdated-and-expired; the
// Configurador's and the Aprovador's in simulate. On a copy of the "— versões" (e2e/epic-11/support/screens.ts).
import { callApi, suffix } from '../epic-2/support/screens';
import { signInAfterApi, useApiAs } from '../epic-10/support/screens';
import type { Schemas } from '../support/contract';
import { expect, test } from './support/fixtures';
import {
  DISMISS_JUSTIFICATION,
  awaitingBand,
  debugHeading,
  diffSummary,
  dismissedSection,
  errorGroupsBox,
  openExecution,
  publishV2,
  recordKeys,
  reprocessButton,
  reprocessThroughApi,
  versionsCopyWithBatch,
} from './support/screens';

test('o Auditor vê o diff, os ignorados e a depuração, e nada que escreve', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha auditor e2e ${suffix()}`);
  const [failed] = await recordKeys(page, copy.apiOrigin, origin.id, 'error');
  expect(failed?.result_key, 'a v1 tem registro com erro').toBeTruthy();
  const dismissed = await callApi(page, copy.apiOrigin, 'POST', `/v1/executions/${origin.id}/dismissals`, {
    result_keys: [failed!.result_key!],
    justification: DISMISS_JUSTIFICATION,
  } satisfies Schemas['DismissalRequest']);
  expect(dismissed.status, `ignorar um registro (${String(dismissed.code)})`).toBe(200);
  await publishV2(page, epic11, copy);
  await useApiAs(page, copy.apiOrigin, epic11.account('operator'));
  const reprocessing = await reprocessThroughApi(page, copy.apiOrigin, origin.id);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'auditor');
  const writes: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() !== 'GET' && request.method() !== 'OPTIONS' && pathname.startsWith('/v1/') && !pathname.startsWith('/v1/session')) writes.push(`${request.method()} ${pathname}`);
  });

  await test.step('o reprocessamento: o diff e a faixa, sem Confirmar entrega', async () => {
    await openExecution(page, reprocessing.id, copy.name);
    await expect(awaitingBand(page)).toBeVisible();
    await expect(page.getByText('Nada foi entregue ainda. Só quem reprocessa execuções pode confirmar a entrega.')).toBeVisible();
    await expect(diffSummary(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmar entrega', exact: true })).toHaveCount(0);
  });

  await test.step('a execução de origem: os ignorados, sem Reprocessar, Reprocessar falhas nem Ignorar', async () => {
    const panel = await openExecution(page, origin.id, copy.name);
    await expect(dismissedSection(page)).toContainText(DISMISS_JUSTIFICATION);
    // Loaded before the absences: the header actions (Baixar CSV) and the error groups.
    await expect(panel.getByRole('button', { name: 'Baixar CSV', exact: true })).toBeVisible();
    await expect(errorGroupsBox(page).getByRole('listitem').first()).toBeVisible();
    await expect(reprocessButton(panel)).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Reprocessar falhas', exact: true })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Selecionar registros', exact: true })).toHaveCount(0);
    await expect(errorGroupsBox(page).getByRole('button', { name: /^Ignorar com justificativa/ })).toHaveCount(0);
  });

  await test.step('Depurar abre para leitura, sem Salvar como teste', async () => {
    await errorGroupsBox(page).getByRole('button', { name: /^Depurar o primeiro registro de / }).first().click();
    await expect(debugHeading(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Salvar como teste', exact: true })).toHaveCount(0);
  });

  expect(writes.filter((write) => !write.endsWith('/draft/analysis'))).toEqual([]);
});
