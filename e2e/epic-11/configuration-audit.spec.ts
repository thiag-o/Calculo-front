// Epic 11 · roteiro 16 (global plan): Auditoria › Configuração filtered by the entity Execução shows "Reprocessamento confirmado"
// and "Registros ignorados", with who and when. The events are made by the actions themselves: **Confirmar entrega** of a
// reprocessing (by the Operador, on the screen) and the dismissal of a record with a justification (by the Operador, through
// the API, as roles.spec.ts does); the simulation writes them in the contract's format, and the real backend does the same.
// The Execução is like the other entities: no link of its own. On a copy of the "— versões" (e2e/epic-11/support/screens.ts).
import { callApi, suffix } from '../epic-2/support/screens';
import { signInAfterApi, useApiAs } from '../epic-10/support/screens';
import type { Schemas } from '../support/contract';
import { expect, test } from './support/fixtures';
import {
  DISMISS_JUSTIFICATION,
  awaitingBand,
  confirmDelivery,
  executionPanel,
  openExecution,
  panelStatus,
  publishV2,
  recordKeys,
  reprocessThroughApi,
  versionsCopyWithBatch,
} from './support/screens';

/** "10/12 13:55": the column "Quando". */
const WHEN = /\d{2}\/\d{2} \d{2}:\d{2}/;

test('Auditoria › Configuração, filtrada pela entidade Execução, mostra o reprocessamento confirmado e os registros ignorados, com quem e quando', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha auditoria execução e2e ${suffix()}`);
  const [failed] = await recordKeys(page, copy.apiOrigin, origin.id, 'error');
  const failedKey = failed?.result_key;
  if (!failedKey) throw new Error('A v1 não tem registro com erro para ignorar.');
  await publishV2(page, epic11, copy);

  // The Operador acts: ignores a record of the origin and reprocesses it, then confirms the delivery on the screen.
  await useApiAs(page, copy.apiOrigin, epic11.account('operator'));
  const dismissed = await callApi(page, copy.apiOrigin, 'POST', `/v1/executions/${origin.id}/dismissals`, {
    result_keys: [failedKey],
    justification: DISMISS_JUSTIFICATION,
  } satisfies Schemas['DismissalRequest']);
  expect(dismissed.status, `ignorar um registro (${String(dismissed.code)})`).toBe(200);
  const reprocessing = await reprocessThroughApi(page, copy.apiOrigin, origin.id);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  await openExecution(page, reprocessing.id, copy.name);
  await confirmDelivery(page);
  // The confirmation went through: the delivery ends "Com erros" (the records that failed fail again) and the band is gone.
  await expect(panelStatus(executionPanel(page, copy.name))).toHaveText('Com erros', { timeout: epic11.mode === 'real' ? 120_000 : 20_000 });
  await expect(awaitingBand(page)).toHaveCount(0);

  // The Auditor reads the trail.
  await signInAfterApi(page, epic11, copy.apiOrigin, 'auditor');
  // Straight to the tab (the Acessos one, opened first by the menu, is another list and not this test's).
  await page.goto('/audit/configuration');
  await expect(page.getByRole('heading', { level: 2, name: 'Configuração', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Entidade' }).click();
  await page.getByRole('option', { name: 'Execução', exact: true }).click();

  const table = page.getByRole('table', { name: 'Eventos de configuração do tenant', exact: true });
  const rows = table.getByRole('rowgroup').last().getByRole('row');
  const operator = epic11.accountName('operator');
  // The event of an execution names it by the short id (no name), the first 8 characters of its id.
  const ignored = rows.filter({ hasText: 'Registros ignorados' }).filter({ hasText: origin.id.slice(0, 8) });
  const confirmed = rows.filter({ hasText: 'Reprocessamento confirmado' }).filter({ hasText: reprocessing.id.slice(0, 8) });
  for (const [label, row] of [['Registros ignorados', ignored], ['Reprocessamento confirmado', confirmed]] as const) {
    await expect(row, label).toHaveCount(1);
    await expect(row, `quem: ${label}`).toContainText(operator);
    await expect(row, `quando: ${label}`).toContainText(WHEN);
    await expect(row, `a entidade: ${label}`).toContainText('Execução');
    // No raw code and no link of its own: the entity is plain text, like the others.
    await expect(row).not.toContainText(/execution_/);
    await expect(row.getByRole('link')).toHaveCount(0);
  }

  // Only the two of the execution: the filter leaves out the events of the workflow (the publication of the v2, for one).
  await expect(table.getByText('Versão publicada', { exact: true })).toHaveCount(0);

  // The detail of the dismissal: the justification, not the keys of the records.
  await ignored.getByRole('button', { name: /^Ver detalhe: Registros ignorados, / }).click();
  const detail = page.getByRole('dialog', { name: 'Registros ignorados' });
  await expect(detail).toContainText(DISMISS_JUSTIFICATION);
});
