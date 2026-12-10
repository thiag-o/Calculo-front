// Epic 10 · roteiro 7 to 12 (global plan): the v2 of a copy of the "Campanha de referência — versões" was sent for review
// (the multiplier of PE 1.25, T1 changed by the Aprovador with the justification; prepared through the API). The Aprovador
// opens it from the bell, from "Precisa de você" and from Revisões; the screen of the version shows the sentence of the diff,
// the test of the client in highlight, "Calcular" on the version and "Simular" with expected.csv: on the v2 only the records
// rule 4 changes differ; on the v1, 100% equal. Then "Aprovar" and "Publicar versão": the v2 Publicada, the v1 Substituída.
import type { Locator, Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { shownValue, typeRecordKey } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { REFERENCE_FILE_NAME, campaignReferenceFile, recordCount } from '../epic-7/support/reference-file';
import { alertItem, bellButton, comparisonCount, executionPanel, panelStatus, simulateDialog } from '../epic-7/support/screens';
import {
  T1_JUSTIFICATION,
  T1_NAME,
  V1_MULTIPLIER,
  V2_MESSAGE,
  V2_MULTIPLIER,
  multiplierSentence,
  recordsChangedBy,
} from '../support/versions-campaign';
import { expect, test } from './support/fixtures';
import {
  changedTest,
  diffChange,
  menuLink,
  openVersion,
  openWorkflowItem,
  prepareVersion2,
  readVersions,
  signInAfterApi,
  testResult,
  versionDetail,
  versionHeading,
  versionRow,
  versionSection,
} from './support/screens';

/** "18.75" as the screen writes it ("18,75"). */
const brazilian = (value: string) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "Simular" of a version with the reference file, with the data month; the panel of the simulation opens. */
async function simulateVersion(page: Page, workflowName: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Simular', exact: true }).click();
  await page.getByRole('menuitem', { name: REFERENCE_FILE_NAME, exact: true }).click();
  const dialog = simulateDialog(page);
  await fixPeriod(dialog, 'periodo', DATA_MONTH);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/reference-files\/[^/]+\/simulations$/.test(new URL(r.url()).pathname)),
    dialog.getByRole('button', { name: 'Simular', exact: true }).click(),
  ]);
  expect(response.status(), 'disparar a simulação da versão').toBe(202);
  const panel = executionPanel(page, workflowName);
  // The campaign has 2 records with an error in the month (P14 without a product): the simulation ends "Com erros".
  await expect(panelStatus(panel)).toHaveText('Com erros', { timeout: 120_000 });
  return panel;
}

test('o Aprovador abre a v2 pelo sino, pelo Início e pelas Revisões, confere o diff, calcula, simula, aprova e publica', async ({ page, epic10 }) => {
  test.setTimeout(epic10.mode === 'real' ? 400_000 : 150_000);
  const reference = campaignReferenceFile(epic10.mode);
  const copy = await prepareVersion2(page, epic10, `Campanha versões e2e ${suffix()}`, { reference: { name: REFERENCE_FILE_NAME, text: reference } });
  await signInAfterApi(page, epic10, copy.apiOrigin, 'approver');
  const changed = recordsChangedBy(V2_MULTIPLIER);
  const records = recordCount(reference);

  await test.step('o sino avisa a versão para revisão e abre a v2', async () => {
    await bellButton(page).click();
    const alert = alertItem(page, `Versão 2 de ${copy.name} enviada para revisão`);
    await expect(alert).toContainText('Versão para revisão');
    await alert.getByRole('button', { name: 'Abrir versão', exact: true }).click();
    await expect(versionHeading(page, 2)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/workflows/${copy.id}/versions/2$`));
  });

  await test.step('"Precisa de você", no Início, leva à v2', async () => {
    await page.goto('/home');
    const needs = page.getByRole('region', { name: 'Precisa de você', exact: true });
    // Since E11-25 the version in review reaches who approves as the pending alert `version_submitted`.
    const item = needs.getByRole('listitem').filter({ hasText: copy.name });
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('Versão para revisão');
    await expect(item).toContainText(`enviada para revisão por ${epic10.accountName('configurator')}`);
    await item.getByRole('button', { name: 'Revisar versão', exact: true }).click();
    await expect(versionHeading(page, 2)).toBeVisible();
  });

  await test.step('Revisões leva à v2, com a mensagem', async () => {
    await page.goto('/home');
    await menuLink(page, 'Revisões').click();
    await page.getByRole('button', { name: `Revisar versão: ${copy.name}, v2`, exact: true }).click();
    await expect(versionHeading(page, 2)).toBeVisible();
    await expect(page.getByText(V2_MESSAGE).first()).toBeVisible();
    await expect(versionDetail(page, 'Base')).toHaveText('contra a v1');
  });

  await test.step('o que muda: a frase do multiplicador e o teste do cliente em destaque, com a justificativa', async () => {
    await expect(diffChange(page, multiplierSentence(V1_MULTIPLIER, V2_MULTIPLIER))).toBeVisible();
    // The test of the client with a new expected output comes first in "Testes que mudaram", in highlight.
    const changedTests = versionSection(page, 'O que muda').getByRole('region', { name: 'Testes que mudaram', exact: true }).getByRole('listitem');
    await expect(changedTests.first()).toContainText(T1_NAME);
    const t1 = changedTest(page, T1_NAME);
    await expect(t1).toContainText('Cliente');
    await expect(t1).toContainText('saída esperada alterada');
    await expect(t1).toContainText(`Justificativa: ${T1_JUSTIFICATION}`);
    await expect(t1).toContainText(epic10.accountName('approver'));
    await expect(testResult(page, T1_NAME)).toContainText('passou');
  });

  await test.step('Calcular na versão: um registro de PE da regra 4 dá os pontos com 1,25', async () => {
    const [record] = changed;
    expect(record, 'a regra 4 muda ao menos um registro de fevereiro').toBeDefined();
    const form = versionSection(page, 'Calcular').getByRole('form', { name: 'Calcular', exact: true });
    await fixPeriod(form, 'periodo', DATA_MONTH);
    await typeRecordKey(form, record!.key);
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && /\/versions\/2\/unit-runs$/.test(new URL(r.url()).pathname)),
      form.getByRole('button', { name: 'Calcular', exact: true }).click(),
    ]);
    expect(response.status(), 'calcular na versão').toBe(200);
    await expect(form.getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
    await expect(shownValue(form.getByRole('region', { name: 'Saídas', exact: true }), 'pontos')).toHaveText(brazilian(record!.after));
  });

  await test.step('Simular a v2 com expected.csv: só os registros da regra 4 diferem', async () => {
    await simulateVersion(page, copy.name);
    await expect(comparisonCount(page, 'Diferentes')).toHaveText(changed.length.toLocaleString('pt-BR'));
    await expect(comparisonCount(page, 'Iguais')).toHaveText((records - changed.length).toLocaleString('pt-BR'));
  });

  await test.step('Simular a v1 com o mesmo arquivo: 100% iguais', async () => {
    await openVersion(page, copy.id, 1);
    await simulateVersion(page, copy.name);
    await expect(comparisonCount(page, 'Iguais')).toHaveText(records.toLocaleString('pt-BR'));
    await expect(comparisonCount(page, 'Diferentes')).toHaveText('0');
  });

  await test.step('Aprovar e Publicar versão: a v2 publicada, a v1 substituída', async () => {
    await openVersion(page, copy.id, 2);
    await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
    await expect(page.getByText('A v2 foi aprovada.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publicar versão' });
    await dialog.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('A v2 foi publicada. Os lotes e os agendamentos passam a rodar com ela.')).toBeVisible();
    await expect(page.getByRole('main').getByText('Publicada', { exact: true }).first()).toBeVisible();

    await openWorkflowItem(page, copy.name, 'Versões');
    await expect(versionRow(page, 2)).toContainText('Publicada');
    await expect(versionRow(page, 1)).toContainText('Substituída');
    const versions = await readVersions(page, copy.apiOrigin, copy.id);
    expect(versions.map(({ number, status }) => ({ number, status }))).toEqual([
      { number: 2, status: 'published' },
      { number: 1, status: 'superseded' },
    ]);
  });
});
