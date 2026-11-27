// Epic 8 · the reference files (fluxos 5 and 9, roteiro 7 and 11): on a copy of the "Campanha de referência — histórico", the
// Admin sends the `expected_history.csv` in Testes and runs "Simular" with February 2026: "100% iguais"; and the original
// "Campanha de referência" stays at 100% with the `expected.csv` of epic 7. Real mode reads both files from FLUXO_BACKEND_DIR
// (B184, B206, B207); the copies keep the shared workflows' Testes lists clean.
import { suffix } from '../epic-2/support/screens';
import { truncatedPercent } from '../epic-7/support/engine';
import { REFERENCE_FILE_NAME, campaignReferenceFile, recordCount } from '../epic-7/support/reference-file';
import {
  comparisonCount,
  comparisonSection,
  comparisonTable,
  copyAsAdmin,
  executionPanel,
  expectStatus,
  finishRun,
  openWorkflowItem,
  referenceFileRow,
  simulate,
  uploadReferenceFile,
} from '../epic-7/support/screens';
import type { Page } from '@playwright/test';
import { CAMPAIGN_WORKFLOW } from './support/campaign';
import { HISTORY_FILE_NAME, historyReferenceFile } from './support/expected';
import { expect, test, type Epic8 } from './support/fixtures';
import { copyHistory } from './support/screens';

/** "100% iguais · 58 de 58 registros". */
function summaryText(records: number): string {
  const percent = truncatedPercent(records, records).replace(/\.?0+$/, '');
  return `${percent}% iguais · ${records.toLocaleString('pt-BR')} de ${records.toLocaleString('pt-BR')} registros`;
}

/** Sends the file in Testes of the workflow `name` and runs "Simular": every record of the file is equal. */
async function simulateAllEqual(page: Page, epic8: Epic8, name: string, fileName: string, file: string): Promise<void> {
  const records = recordCount(file);
  await openWorkflowItem(page, name, 'Testes');
  const upload = await uploadReferenceFile(page, fileName, file);
  expect(upload.status(), 'enviar o arquivo de referência').toBe(201);
  await expect(referenceFileRow(page, fileName)).toContainText('Chave: nota_id, item_seq');
  await simulate(page, fileName);
  const panel = executionPanel(page, name);
  finishRun(epic8);
  // The 2 records without a product end the simulation "Com erros"; they are in the file with the status `error`.
  await expectStatus(page, epic8, panel, 'Com erros');
  await expect(comparisonSection(page)).toContainText(summaryText(records));
  await expect(comparisonCount(page, 'Iguais')).toHaveText(records.toLocaleString('pt-BR'));
  for (const label of ['Diferentes', 'Status diferente', 'Fora do resultado', 'Fora do arquivo']) {
    await expect(comparisonCount(page, label)).toHaveText('0');
  }
  await expect(comparisonTable(page)).toContainText('Nenhuma divergência');
}

test('o expected_history.csv, simulado com fevereiro de 2026, dá 100% iguais', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 300_000 : 90_000);
  const name = `Campanha histórico referência e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await simulateAllEqual(page, epic8, name, HISTORY_FILE_NAME, historyReferenceFile(epic8.mode));
});

test('a Campanha de referência original continua a 100% com o expected.csv do épico 7', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 300_000 : 90_000);
  const name = `Campanha original referência e2e ${suffix()}`;
  await copyAsAdmin(page, epic8, CAMPAIGN_WORKFLOW, name);
  await simulateAllEqual(page, epic8, name, REFERENCE_FILE_NAME, campaignReferenceFile(epic8.mode));
});
