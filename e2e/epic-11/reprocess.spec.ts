// Epic 11 · roteiro 2 and 5 to 8 (global plan): the Operador reprocesses the batch of February 2026 that ran on the v1 of a
// copy of the "Campanha de referência — versões" with the v2 published (multiplier of PE 1.25), from the panel. The diff shows
// only the records of rule 4 changing, with the old and the new `pontos`, and the deadline of 7 days; the bell and "Precisa de
// você" ask for the confirmation; a second **Reprocessar** of the same period is refused with the link to the pending one;
// **Confirmar entrega** delivers only what changed and the CSV of the period brings the changed records with the revision 2 and
// the others with the 1. "Executar lote" of the same period offers **Reprocessar** in the overlap note, and **Reprocessar
// selecionados** takes only the records chosen. Each flow on its own copy (e2e/epic-11/support/screens.ts).
import { mainNavigation, suffix } from '../epic-2/support/screens';
import { csvRows, fixPeriod, triggerDialog } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { openWorkflow } from '../epic-7/support/screens';
import { csvByColumn, csvLine } from '../epic-9/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { V2_MULTIPLIER, recordsChangedBy } from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import {
  alertsPopover,
  awaitingBand,
  bellButton,
  changeCount,
  confirmDelivery,
  diffRow,
  diffSummary,
  executionPanel,
  expectedReprocessingCsv,
  needsYou,
  openExecution,
  panelStatus,
  publishV2,
  recordsTable,
  reprocessButton,
  reprocessDialog,
  versionsCopyWithBatch,
} from './support/screens';

/** "1.25" as the panel writes a value: "1,25". */
const brazilian = (value: string) => value.replace('.', ',');

/** The address of the panel of an execution. */
const EXECUTION_URL = /\/executions\/([0-9a-f-]{36})$/;

test('o Operador reprocessa a execução da v1 com a v2: o diff da regra 4, o prazo, o alerta, a recusa do segundo, Confirmar entrega e o CSV', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 480_000 : 150_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha reprocessar e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const changed = recordsChangedBy(V2_MULTIPLIER);
  expect(changed.length, 'a v2 muda registros da regra 4').toBeGreaterThan(0);
  let pendingUrl = '';

  await test.step('Reprocessar, no painel da execução da v1, roda a versão 2 publicada com todos os registros', async () => {
    const panel = await openExecution(page, origin.id, copy.name);
    await expect(panelStatus(panel)).toHaveText('Com erros');
    await reprocessButton(panel).click();
    const dialog = reprocessDialog(page);
    await expect(dialog.getByText('Versão 2 (publicada)')).toBeVisible();
    await expect(dialog.getByText('A execução de origem usou a v1.')).toBeVisible();
    await expect(dialog.getByText('Todos os registros do período')).toBeVisible();
    await reprocessButton(dialog).click();
    await expect(awaitingBand(page)).toBeVisible({ timeout: epic11.mode === 'real' ? 120_000 : 5_000 });
    await expect(page).toHaveURL(EXECUTION_URL);
    expect(new URL(page.url()).pathname).not.toContain(origin.id);
    pendingUrl = page.url();
  });

  await test.step('o diff mostra só os registros da regra 4 mudando, com o pontos antigo e o novo', async () => {
    await expect(diffSummary(page)).toContainText(changeCount(changed.length));
    for (const record of changed.slice(0, 3)) {
      const row = diffRow(page, record.key, 'Muda');
      await expect(row).toContainText(brazilian(record.before));
      await expect(row).toContainText(brazilian(record.after));
    }
  });

  await test.step('o sino e o "Precisa de você" pedem a confirmação', async () => {
    // The bell reads the alerts every 30 s; a new page reads them at once.
    await page.reload();
    await bellButton(page).click();
    await expect(alertsPopover(page).getByRole('listitem').filter({ hasText: 'Reprocessamento aguardando confirmação' }).filter({ hasText: copy.name })).toBeVisible();
    await page.keyboard.press('Escape');
    await mainNavigation(page).getByRole('link', { name: 'Início', exact: true }).click();
    const item = needsYou(page).getByRole('listitem').filter({ hasText: copy.name });
    await expect(item.getByRole('button', { name: 'Confirmar entrega', exact: true })).toBeVisible();
  });

  await test.step('um segundo Reprocessar do mesmo período é recusado, com o link para o pendente', async () => {
    const panel = await openExecution(page, origin.id, copy.name);
    await reprocessButton(panel).click();
    const dialog = reprocessDialog(page);
    await reprocessButton(dialog).click();
    await expect(dialog.getByText('Já existe um reprocessamento pendente')).toBeVisible();
    await dialog.getByRole('button', { name: 'Abrir reprocessamento pendente', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(pendingUrl);
    await expect(awaitingBand(page)).toBeVisible();
  });

  await test.step('Confirmar entrega entrega o que mudou: o CSV traz a revisão 2 nos mudados e a 1 nos outros', async () => {
    await confirmDelivery(page);
    const panel = executionPanel(page, copy.name);
    await expect(panelStatus(panel)).toHaveText(/^(Entregue|Com erros)$/, { timeout: epic11.mode === 'real' ? 120_000 : 20_000 });
    const rows = await csvByColumn(page, panel);
    for (const record of changed) {
      const line = csvLine(rows, record.key);
      expect(line?.pontos, `pontos de ${record.key.nota_id}/${record.key.item_seq}`).toBe(record.after);
      expect(line?.revision, 'a revisão seguinte').toBe('2');
      expect(line?.workflow_version).toBe('2');
    }
    const untouched = rows.filter((row) => !changed.some((record) => record.key.nota_id === row.nota_id && record.key.item_seq === row.item_seq));
    expect(untouched.length, 'os registros iguais seguem no CSV do período').toBeGreaterThan(0);
    expect(new Set(untouched.map((row) => row.revision)), 'os iguais seguem com a revisão 1').toEqual(new Set(['1']));
    if (epic11.mode === 'real') expectSameAsBackend(rows);
  });
});

/**
 * Real mode: the CSV of the period against the backend's `expected_reprocessing.csv` (B277, counted by hand), in the columns
 * both have (the key, `pontos`, `revision`, `workflow_version`, `status`).
 */
function expectSameAsBackend(rows: readonly Record<string, string>[]): void {
  const [header = [], ...lines] = csvRows(expectedReprocessingCsv());
  const columns = ['pontos', 'revision', 'workflow_version', 'status'].filter((column) => header.includes(column));
  expect(columns.length, 'o arquivo esperado do back tem colunas para comparar').toBeGreaterThan(0);
  const expected = lines.map((line) => Object.fromEntries(header.map((name, index) => [name, line[index] ?? ''])));
  expect(rows.length, 'o CSV do período tem as linhas do esperado').toBe(expected.length);
  for (const line of expected) {
    const got = csvLine(rows, { nota_id: line.nota_id ?? '', item_seq: line.item_seq ?? '' });
    expect(got, `a linha ${line.nota_id ?? ''}/${line.item_seq ?? ''} do esperado`).toBeDefined();
    for (const column of columns) expect(got?.[column], `${column} de ${line.nota_id ?? ''}/${line.item_seq ?? ''}`).toBe(line[column]);
  }
}

test('Executar lote do período já entregue oferece Reprocessar na nota de sobreposição', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 360_000 : 120_000);
  const { copy } = await versionsCopyWithBatch(page, epic11, `Campanha sobreposição e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');

  await openWorkflow(page, copy.name);
  await page.getByRole('main').getByRole('button', { name: 'Executar lote', exact: true }).first().click();
  const dialog = triggerDialog(page);
  await fixPeriod(dialog, 'periodo', DATA_MONTH);
  await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
  await expect(dialog.getByRole('list', { name: 'Execuções do mesmo escopo', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Executar mesmo assim', exact: true })).toBeVisible();
  await reprocessButton(dialog).click();

  const reprocessing = reprocessDialog(page);
  await expect(reprocessing.getByText('Versão 2 (publicada)')).toBeVisible();
  await reprocessButton(reprocessing).click();
  await expect(awaitingBand(page)).toBeVisible({ timeout: epic11.mode === 'real' ? 120_000 : 5_000 });
  await expect(diffSummary(page)).toContainText(changeCount(recordsChangedBy(V2_MULTIPLIER).length));
});

test('Reprocessar selecionados reprocessa só os registros escolhidos', async ({ page, epic11 }) => {
  test.setTimeout(epic11.mode === 'real' ? 360_000 : 120_000);
  const { copy, origin } = await versionsCopyWithBatch(page, epic11, `Campanha selecionados e2e ${suffix()}`);
  await publishV2(page, epic11, copy);
  await signInAfterApi(page, epic11, copy.apiOrigin, 'operator');
  const chosen = recordsChangedBy(V2_MULTIPLIER).slice(0, 2);
  expect(chosen.length, 'dois registros da regra 4').toBe(2);

  const panel = await openExecution(page, origin.id, copy.name);
  await panel.getByRole('button', { name: 'Selecionar registros', exact: true }).click();
  for (const record of chosen) {
    await recordsTable(page).getByRole('checkbox', { name: `Selecionar nota_id ${record.key.nota_id} · item_seq ${record.key.item_seq}`, exact: true }).check();
  }
  await expect(panel.getByRole('group', { name: 'Seleção de registros', exact: true }).getByRole('status')).toHaveText('2 selecionados');
  await panel.getByRole('button', { name: 'Reprocessar selecionados', exact: true }).click();

  const dialog = reprocessDialog(page);
  await expect(dialog.getByText('Só os 2 selecionados')).toBeVisible();
  await reprocessButton(dialog).click();
  await expect(awaitingBand(page)).toBeVisible({ timeout: epic11.mode === 'real' ? 120_000 : 5_000 });
  await expect(diffSummary(page)).toContainText(changeCount(2));
  for (const record of chosen) await expect(diffRow(page, record.key, 'Muda')).toBeVisible();
});
