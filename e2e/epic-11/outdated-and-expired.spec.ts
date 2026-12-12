// Epic 11 · the end of a reprocessing that is not confirmed (global plan, "Fluxos ponta a ponta"): another delivery of the
// period after the diff makes **Confirmar entrega** answer `409 reprocessing_outdated`, and **Reprocessar** cancels that one
// and opens the dialog again with all the records of the period (D63, D64); a reprocessing waiting for more than 7 days expires
// without delivering, with the alert in the bell (simulated mode only: the real deadline is days, the clock of the simulation
// moves). Each flow on its own copy (e2e/epic-11/support/screens.ts).
import { callApi, suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import type { Schemas } from '../support/contract';
import { expect, test } from './support/fixtures';
import {
  alertsPopover,
  awaitingBand,
  bellButton,
  openExecution,
  panelStatus,
  publishV2,
  reprocessButton,
  reprocessDialog,
  reprocessThroughApi,
  runBatchThroughApi,
  versionsCopyWithBatch,
} from './support/screens';

const OUTDATED_TITLE = 'Não foi possível confirmar a entrega';
const OUTDATED_TEXT = 'Outra entrega mudou este período depois do reprocessamento. Cancele e reprocesse de novo.';
const RESTART_NOTE = 'O reprocessamento começa com todos os registros do período. Para reprocessar só alguns, selecione-os de novo.';
const EXPIRED_TEXT = 'Expirou sem confirmação. Nada foi entregue.';

/** A little more than the 7 days of the confirmation (FLUXO_REPROCESSING_CONFIRMATION_DAYS). */
const PAST_DEADLINE_MS = 8 * 24 * 60 * 60 * 1000;

test('outra entrega no período desatualiza o reprocessamento: Confirmar entrega é recusado e Reprocessar começa de novo', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha desatualizado e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const reprocessing = await reprocessThroughApi(page, copy.apiOrigin, origin.id);
  expect(reprocessing.status).toBe('awaiting_confirmation');
  // "Executar mesmo assim" of the same period on the v2: a delivery after the diff of the reprocessing.
  await runBatchThroughApi(page, copy.apiOrigin, copy.id, 2);

  await openExecution(page, reprocessing.id, copy.name);
  await expect(awaitingBand(page)).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: /^Entregar \d+ registros? com a revisão nova\?$/ });
  await confirm.getByRole('button', { name: 'Confirmar entrega', exact: true }).click();
  await expect(confirm).toHaveCount(0);

  const note = page.getByRole('group', { name: OUTDATED_TITLE, exact: true });
  await expect(note).toContainText(OUTDATED_TEXT);
  await expect(page.getByRole('button', { name: 'Confirmar entrega', exact: true })).toHaveCount(0);
  await reprocessButton(note).click();

  const dialog = reprocessDialog(page);
  await expect(dialog.getByText(RESTART_NOTE)).toBeVisible();
  await expect(dialog.getByText('Versão 2 (publicada)')).toBeVisible();
  await reprocessButton(dialog).click();
  await expect(dialog).toHaveCount(0);
  await expect(awaitingBand(page)).toBeVisible({ timeout: epic11.mode === 'real' ? 120_000 : 5_000 });
  expect(new URL(page.url()).pathname).not.toContain(reprocessing.id);
  // The outdated one was cancelled by **Reprocessar**: nothing of it is delivered.
  const outdated = await callApi(page, copy.apiOrigin, 'GET', `/v1/executions/${reprocessing.id}`);
  expect((outdated.body as Schemas['Execution']).status).toBe('cancelled');
});

test('um reprocessamento sem confirmação por mais de 7 dias expira sem entregar, com o alerta', async ({ page, epic11 }) => {
  test.skip(epic11.mode === 'real', 'O prazo real é de dias: só no simulado, onde o relógio da API anda.');
  test.setTimeout(150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha expirado e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const reprocessing = await reprocessThroughApi(page, copy.apiOrigin, origin.id);

  epic11.advanceClock(PAST_DEADLINE_MS);
  const panel = await openExecution(page, reprocessing.id, copy.name);
  await expect(panelStatus(panel)).toHaveText('Cancelada');
  await expect(panel.getByText(EXPIRED_TEXT)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar entrega', exact: true })).toHaveCount(0);

  await bellButton(page).click();
  const alert = alertsPopover(page).getByRole('listitem').filter({ hasText: 'Reprocessamento expirado' }).filter({ hasText: copy.name });
  await expect(alert).toContainText('expirou sem confirmação. Nada foi entregue.');

  // The period can be reprocessed again: the expired one is no longer pending.
  await page.keyboard.press('Escape');
  const source = await openExecution(page, origin.id, copy.name);
  await reprocessButton(source).click();
  await reprocessButton(reprocessDialog(page)).click();
  await expect(awaitingBand(page)).toBeVisible();
});
