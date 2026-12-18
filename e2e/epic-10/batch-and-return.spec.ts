// Epic 10 · roteiro 13 to 15 (global plan): "Executar lote" runs the published version. The Operador runs the v2 of a copy of
// the "Campanha de referência — versões" with February 2026 and the CSV carries `workflow_version` 2, and on the screen of the
// version there is no "Aprovar". A new workflow, without a published version, has "Executar lote" disabled with "Publique uma
// versão para executar o lote." and no schedule to save either. The Aprovador returns the v3 with the reason, and whoever sent
// it gets the alert in the bell.
import { callApi, suffix } from '../epic-2/support/screens';
import { signInForApi } from '../epic-4/support/screens';
import { trackCreatedWorkflow } from '../epic-5/support/created-workflows';
import { changeDraft, fixPeriod, triggerDialog } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { alertItem, bellButton, executionPanel, openSchedules, openWorkflow, panelStatus, scheduleDialog, triggerConfirmingOverlap } from '../epic-7/support/screens';
import { csvByColumn, csvLine } from '../epic-9/support/screens';
import type { Schemas } from '../support/contract';
import { RETURN_REASON, V2_MULTIPLIER, recordsChangedBy } from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import { openVersion, prepareVersion2, signInAfterApi, submitVersion, switchAccount, useApiAs, versionDetail, versionHeading } from './support/screens';

const NO_PUBLISHED_REASON = 'Publique uma versão para executar o lote.';

test('o Operador executa o lote da v2 publicada: o CSV traz workflow_version 2, e na versão não há Aprovar', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 300_000 : 120_000);
  const copy = await prepareVersion2(page, epic10, `Campanha versões e2e ${suffix()}`, { publish: true });
  await signInAfterApi(page, epic10, copy.apiOrigin, 'operator');

  await test.step('a Visão geral mostra a v2 em produção, e o lote roda a v2 com fevereiro de 2026', async () => {
    await openWorkflow(page, copy.name);
    await expect(page.getByRole('region', { name: 'Versão em produção', exact: true })).toContainText('v2');
    await page.getByRole('main').getByRole('button', { name: 'Executar lote', exact: true }).first().click();
    const dialog = triggerDialog(page);
    await expect(dialog.getByText('Versão 2', { exact: true })).toBeVisible();
    await fixPeriod(dialog, 'periodo', DATA_MONTH);
    const execution = await triggerConfirmingOverlap(page);
    expect(execution.workflow_version).toBe(2);
    const panel = executionPanel(page, copy.name);
    await expect(panelStatus(panel)).toHaveText('Com erros', { timeout: 120_000 });

    const rows = await csvByColumn(page, panel);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((row) => row.workflow_version))).toEqual(new Set(['2']));
    const [record] = recordsChangedBy(V2_MULTIPLIER);
    expect(csvLine(rows, record!.key)?.pontos, 'o registro da regra 4 com o multiplicador da v2').toBe(record!.after);
  });

  await test.step('o Operador vê a versão sem Aprovar, Devolver nem Publicar', async () => {
    await openVersion(page, copy.id, 2);
    for (const name of ['Aprovar', 'Devolver', 'Publicar versão']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  });
});

test('um workflow novo, sem versão publicada: Executar lote e o agendamento desabilitados com o motivo', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 180_000 : 90_000);
  const name = `Workflow sem versão e2e ${suffix()}`;
  const apiOrigin = await signInForApi(page, epic10.account('admin'));
  const created = await callApi(page, apiOrigin, 'POST', '/v1/workflows', { name, kind: 'batch' } satisfies Schemas['NewWorkflow']);
  expect(created.status, `criar o workflow (${String(created.code)})`).toBe(201);
  // Without a version it can be deleted at the end (real mode).
  trackCreatedWorkflow(page, apiOrigin, (created.body as Schemas['Workflow']).id);
  await switchAccount(page, epic10, 'admin', 'operator');

  await openWorkflow(page, name);
  const trigger = page.getByRole('main').getByRole('button', { name: 'Executar lote', exact: true }).first();
  await expect(trigger).toHaveAttribute('aria-disabled', 'true');
  await expect(trigger).toHaveAccessibleDescription(NO_PUBLISHED_REASON);

  await openSchedules(page, name);
  await page.getByRole('button', { name: 'Novo agendamento', exact: true }).first().click();
  const save = scheduleDialog(page).getByRole('button', { name: 'Salvar', exact: true });
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  await expect(scheduleDialog(page).getByText(NO_PUBLISHED_REASON)).toBeVisible();

  // The Admin signs back in for the cleanup (only an Admin deletes a workflow).
  await page.keyboard.press('Escape');
  await switchAccount(page, epic10, 'operator', 'admin');
});

test('o Aprovador devolve a v3 com o motivo, e quem enviou recebe o alerta no sino', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 300_000 : 120_000);
  const copy = await prepareVersion2(page, epic10, `Campanha versões e2e ${suffix()}`, { publish: true });
  await useApiAs(page, copy.apiOrigin, epic10.account('configurator'));
  // The v3 changes only the error limit, so the tests still pass and it can be sent.
  await changeDraft(page, copy.apiOrigin, copy.id, (definition) => ({ ...definition, settings: { ...definition.settings, error_limit_percent: '6' } }));
  await submitVersion(page, copy.apiOrigin, copy.id, 'Sobe o limite de erros para 6%');
  await signInAfterApi(page, epic10, copy.apiOrigin, 'approver');

  await test.step('Devolver espera o motivo; com ele, a v3 fica Devolvida, com o motivo', async () => {
    await openVersion(page, copy.id, 3);
    await page.getByRole('button', { name: 'Devolver', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Devolver versão' });
    const confirm = dialog.getByRole('button', { name: 'Devolver', exact: true });
    await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    await expect(dialog.getByText('Escreva o motivo da devolução')).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Motivo' }).fill(RETURN_REASON);
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('A v3 foi devolvida para quem enviou.')).toBeVisible();
    await expect(page.getByRole('main').getByText('Devolvida', { exact: true }).first()).toBeVisible();
    await expect(versionDetail(page, 'Motivo da devolução')).toHaveText(RETURN_REASON);
  });

  await switchAccount(page, epic10, 'approver', 'configurator');

  await test.step('o Configurador, que enviou, recebe "Versão devolvida" no sino e abre a v3', async () => {
    await bellButton(page).click();
    const alert = alertItem(page, `A versão 3 de ${copy.name} foi devolvida: ${RETURN_REASON}`);
    await expect(alert).toContainText('Versão devolvida');
    await alert.getByRole('button', { name: 'Abrir versão', exact: true }).click();
    await expect(versionHeading(page, 3)).toBeVisible();
    await expect(versionDetail(page, 'Motivo da devolução')).toHaveText(RETURN_REASON);
  });
});
