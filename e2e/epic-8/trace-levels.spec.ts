// Epic 8 · the items of the Múltiplo in the stored trace (fluxo 8, roteiro 9), on a copy of the "Campanha de referência —
// histórico": with the trace level "Completo" (set in the editor), the run keeps the items, and the drawer of (1, 1) shows its
// 2 items; back to "Padrão", a new run of the same period (the overlap confirmed) keeps only the count, and the drawer says so
// with the note. Both modes.
import { suffix } from '../epic-2/support/screens';
import { draftSaved } from '../epic-4/support/screens';
import { openEditor } from '../epic-5/support/screens';
import { chooseOption, fixPeriod, openTrigger, recordsTable, workflowId, workflowPanel } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { executionPanel, expectStatus, finishRun, keyText, openWorkflow, traceDrawer, triggerConfirmingOverlap } from '../epic-7/support/screens';
import type { Page } from '@playwright/test';
import { publishSavedDraft } from '../support/published-version';
import { HISTORY_BLOCKS } from './support/campaign';
import { CLIENT_ITEMS } from './support/expected';
import { expect, test, type Epic8 } from './support/fixtures';
import { copyHistory, itemRows, itemsTable } from './support/screens';

const STANDARD_NOTE = 'Os itens só ficam guardados no nível de trace completo.';
const RECORD = { nota_id: '1', item_seq: '1' };

/**
 * Sets "Nível do trace" in the workflow panel of the editor and waits for the save. In real mode the batch runs only the
 * published version (E10-16), so the saved draft is then published as a new version; the simulated API already treats the
 * clean draft as published. Returns the number of the version the "Executar lote" dialog will show (1 in the simulated API).
 */
async function setTraceLevel(page: Page, epic8: Epic8, apiOrigin: string, name: string, label: 'Completo' | 'Padrão', level: 'full' | 'standard'): Promise<number> {
  await openWorkflow(page, name);
  await openEditor(page, name);
  const saved = draftSaved(page, (definition) => definition.settings.trace_level === level);
  await chooseOption(page, workflowPanel(page).getByRole('combobox', { name: 'Nível do trace', exact: true }), label);
  await saved;
  return epic8.mode === 'real' ? publishSavedDraft(page, apiOrigin, await workflowId(page, apiOrigin, name)) : 1;
}

/** Runs February 2026 from the editor bar until the end and opens the trace of (1, 1) in the drawer. */
async function runAndOpenTrace(page: Page, epic8: Epic8, name: string, level: 'full' | 'standard', version: number): Promise<void> {
  await fixPeriod(await openTrigger(page, undefined, version), 'periodo', DATA_MONTH);
  const execution = await triggerConfirmingOverlap(page);
  expect(execution.trace_level).toBe(level);
  finishRun(epic8);
  await expectStatus(page, epic8, executionPanel(page, name), 'Com erros');
  await recordsTable(page).getByRole('button', { name: `Abrir o trace de ${keyText(RECORD)}`, exact: true }).click();
  await expect(traceDrawer(page)).toBeVisible();
}

test('com o trace Completo a gaveta mostra os itens; com o Padrão, só a contagem e a nota', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 300_000 : 90_000);
  const name = `Campanha histórico trace e2e ${suffix()}`;
  const apiOrigin = await copyHistory(page, epic8, name);
  const items = CLIENT_ITEMS['1'] ?? [];

  await test.step('nível Completo: os 2 itens de (1, 1) na gaveta', async () => {
    const version = await setTraceLevel(page, epic8, apiOrigin, name, 'Completo', 'full');
    await runAndOpenTrace(page, epic8, name, 'full', version);
    const drawer = traceDrawer(page);
    await expect(drawer).toContainText('2 itens');
    await expect(itemRows(drawer, HISTORY_BLOCKS.scores)).toHaveCount(items.length);
    await expect(itemRows(drawer, HISTORY_BLOCKS.scores).first().getByRole('cell')).toContainText([items[0]!.campanha_id]);
    await expect(drawer).not.toContainText(STANDARD_NOTE);
    await drawer.press('Escape');
  });

  await test.step('nível Padrão: só a contagem, com a nota', async () => {
    const version = await setTraceLevel(page, epic8, apiOrigin, name, 'Padrão', 'standard');
    await runAndOpenTrace(page, epic8, name, 'standard', version);
    const drawer = traceDrawer(page);
    await expect(drawer).toContainText('2 itens');
    await expect(drawer).toContainText(STANDARD_NOTE);
    await expect(itemsTable(drawer, HISTORY_BLOCKS.scores)).toHaveCount(0);
  });
});
