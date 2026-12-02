// Epic 9 · the reference files of the budget and of the cap (roteiro of the epic; backend B232): on a copy of each workflow with
// a new state of its own, still without a value, the Admin sends the `expected_budget.csv` (or the `expected_cap.csv`) in Testes
// and runs "Simular" with February 2026: the simulation applies the state in memory from the initial value, "100% iguais", and
// the state does not change ("Simulação: o estado não mudou."; in Estados, "Ainda sem valor"). Real mode reads both files from
// FLUXO_BACKEND_DIR (B232).
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { truncatedPercent } from '../epic-7/support/engine';
import { recordCount } from '../epic-7/support/reference-file';
import {
  comparisonCount,
  comparisonSection,
  comparisonTable,
  executionPanel,
  finishRun,
  openWorkflowItem,
  referenceFileRow,
  simulate,
  uploadReferenceFile,
} from '../epic-7/support/screens';
import { BUDGET_WORKFLOW, CAP_WORKFLOW } from './support/campaign';
import { BUDGET_FILE_NAME, CAP_FILE_NAME, stateReferenceFile } from './support/expected';
import { expect, test, type Epic9 } from './support/fixtures';
import { copyWithNewState, expectStatus, openStates, stateRow, stateSection } from './support/screens';

/** "100% iguais · 58 de 58 registros". */
function summaryText(records: number): string {
  const percent = truncatedPercent(records, records).replace(/\.?0+$/, '');
  return `${percent}% iguais · ${records.toLocaleString('pt-BR')} de ${records.toLocaleString('pt-BR')} registros`;
}

/** Sends the file in Testes of the workflow `name` and runs "Simular": every record of the file is equal, and the state stays. */
async function simulateAllEqual(page: Page, epic9: Epic9, name: string, stateName: string, fileName: string, file: string): Promise<void> {
  const records = recordCount(file);
  await openWorkflowItem(page, name, 'Testes');
  const upload = await uploadReferenceFile(page, fileName, file);
  expect(upload.status(), 'enviar o arquivo de referência').toBe(201);
  await expect(referenceFileRow(page, fileName)).toContainText('Chave: nota_id, item_seq');
  const simulation = await simulate(page, fileName);
  const panel = executionPanel(page, name);
  finishRun(epic9, simulation.id);
  // The 2 records without a product end the simulation "Com erros"; they are in the file with the status `error`.
  await expectStatus(epic9, panel, 'Com erros');
  await expect(comparisonSection(page)).toContainText(summaryText(records));
  await expect(comparisonCount(page, 'Iguais')).toHaveText(records.toLocaleString('pt-BR'));
  for (const label of ['Diferentes', 'Status diferente', 'Fora do resultado', 'Fora do arquivo']) {
    await expect(comparisonCount(page, label)).toHaveText('0');
  }
  await expect(comparisonTable(page)).toContainText('Nenhuma divergência');
  await expect(stateSection(page)).toContainText('Simulação: o estado não mudou.');
  await openStates(page);
  await expect(stateRow(page, stateName)).toContainText('Ainda sem valor');
}

test('o expected_budget.csv, simulado com o estado sem valor, dá 100% iguais', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const id = suffix();
  const name = `Campanha orçamento referência e2e ${id}`;
  const stateName = `Orçamento referência ${id}`;
  await copyWithNewState(page, epic9, BUDGET_WORKFLOW, name, stateName);
  await simulateAllEqual(page, epic9, name, stateName, BUDGET_FILE_NAME, stateReferenceFile('budget', epic9.mode));
});

test('o expected_cap.csv, simulado com o teto sem valor, dá 100% iguais', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const id = suffix();
  const name = `Campanha teto referência e2e ${id}`;
  const stateName = `Teto referência ${id}`;
  await copyWithNewState(page, epic9, CAP_WORKFLOW, name, stateName);
  await simulateAllEqual(page, epic9, name, stateName, CAP_FILE_NAME, stateReferenceFile('cap', epic9.mode));
});
