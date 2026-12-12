// Epic 11 · roteiro 4 (global plan) and the roles that simulate: on a copy of the "Campanha de referência — versões" whose
// batch of February 2026 was delivered on the v1, the Configurador changes rule 4 to 1.30 in the draft and clicks **Simular**
// in the bar of the editor; the Aprovador simulates the v2 on the screen of the version ("Contra o que foi entregue"). Both
// panels show the diff against what was delivered, with the old and the new `pontos`, and nothing is delivered: the period
// keeps the CSV of the v1. Neither reprocesses: the panel of the batch has no **Reprocessar**, **Reprocessar falhas** nor
// **Ignorar com justificativa** for them. Each flow on its own copy (e2e/epic-11/support/screens.ts).
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { openWorkflowEditor } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { csvByColumn } from '../epic-9/support/screens';
import { openVersion, setMultiplier, signInAfterApi, useApiAs } from '../epic-10/support/screens';
import { V2_MULTIPLIER, recordsChangedBy } from '../support/versions-campaign';
import { expect, test, type Epic11 } from './support/fixtures';
import {
  changeCount,
  diffRow,
  diffSummary,
  errorGroupsBox,
  executionPanel,
  openExecution,
  panelStatus,
  publishV2,
  reprocessButton,
  versionsCopyWithBatch,
} from './support/screens';

/** The multiplier of the draft the Configurador simulates (roteiro 4). */
const DRAFT_MULTIPLIER = '1.30';

const simulateDialog = (page: Page) => page.getByRole('dialog', { name: 'Simular', exact: true });

/** "Simular" of the open dialog, with February 2026; the panel of the simulation opens with its diff. */
async function runSimulation(page: Page, epic11: Epic11, target: RegExp, workflow: string): Promise<void> {
  const dialog = simulateDialog(page);
  await expect(dialog.getByText(target)).toBeVisible();
  await expect(dialog.getByText('Nada é entregue e o estado não muda.')).toBeVisible();
  await fixPeriod(dialog, 'periodo', DATA_MONTH);
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // The panel of the simulation: the counts of the diff against what was delivered in the period.
  await expect(executionPanel(page, workflow)).toBeVisible();
  await expect(diffSummary(page)).toBeVisible({ timeout: epic11.mode === 'real' ? 120_000 : 20_000 });
}

/** The panel of the batch for someone who does not reprocess: none of the actions of the epic 11. */
async function expectNoReprocessing(page: Page, originId: string, workflow: string): Promise<void> {
  const panel = await openExecution(page, originId, workflow);
  await expect(panelStatus(panel)).toHaveText('Com erros');
  // Loaded before the absences: the header actions (Baixar CSV) and the error groups.
  await expect(panel.getByRole('button', { name: 'Baixar CSV', exact: true })).toBeVisible();
  await expect(errorGroupsBox(page).getByRole('listitem').first()).toBeVisible();
  await expect(reprocessButton(panel)).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Reprocessar falhas', exact: true })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Selecionar registros', exact: true })).toHaveCount(0);
  await expect(errorGroupsBox(page).getByRole('button', { name: /^Ignorar com justificativa/ })).toHaveCount(0);
}

test('o Configurador simula o rascunho pela barra do editor e o Aprovador a v2 pela tela da versão: o diff, nada entregue e nenhum reprocessa', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha simular e2e ${suffix()}`);
  const delivered = await csvByColumn(page, await openExecution(page, origin.id, copy.name));
  await publishV2(page, epic11, copy);
  await useApiAs(page, copy.apiOrigin, epic11.account('configurator'));
  await setMultiplier(page, copy.apiOrigin, copy.id, DRAFT_MULTIPLIER);

  await test.step('o Configurador: Simular na barra do editor, com a regra 4 em 1,30', async () => {
    await signInAfterApi(page, epic11, copy.apiOrigin, 'configurator');
    await openWorkflowEditor(page, copy.name);
    await page.getByRole('button', { name: 'Simular', exact: true }).first().click();
    await runSimulation(page, epic11, /^Rascunho · revisão \d+$/, copy.name);
    const changed = recordsChangedBy(DRAFT_MULTIPLIER);
    await expect(diffSummary(page)).toContainText(changeCount(changed.length));
    const [first] = changed;
    const row = diffRow(page, first!.key, 'Muda');
    await expect(row).toContainText(first!.before.replace('.', ','));
    await expect(row).toContainText(first!.after.replace('.', ','));
    await expectNoReprocessing(page, origin.id, copy.name);
  });

  await test.step('o Aprovador: Simular › Contra o que foi entregue, na tela da v2', async () => {
    await signInAfterApi(page, epic11, copy.apiOrigin, 'approver');
    await openVersion(page, copy.id, 2);
    await page.getByRole('main').getByRole('button', { name: 'Simular', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Contra o que foi entregue', exact: true }).click();
    await runSimulation(page, epic11, /^Versão 2$/, copy.name);
    await expect(diffSummary(page)).toContainText(changeCount(recordsChangedBy(V2_MULTIPLIER).length));
    await expectNoReprocessing(page, origin.id, copy.name);
  });

  await test.step('nada foi entregue: o CSV do período segue o da v1', async () => {
    const panel = await openExecution(page, origin.id, copy.name);
    expect(await csvByColumn(page, panel)).toEqual(delivered);
  });
});

