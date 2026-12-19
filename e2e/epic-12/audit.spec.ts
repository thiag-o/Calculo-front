// Epic 12 · roteiro 12 (global plan): Auditoria › Configuração, filtered by the entity Workflow, shows "Grupo componentizado" in the
// workflow that had the group and "Workflow criado" (type Função) in the function it made, with who and when. On a copy made by the
// test; the Auditor reads.
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { expect, test } from './support/fixtures';
import { GROUP_ID, GROUP_NAME, componentizeThroughApi, prepareComponentizeCopy } from './support/screens';

const eventRows = (page: Page) => page.getByRole('table', { name: 'Eventos de configuração do tenant', exact: true }).getByRole('rowgroup').last().getByRole('row');

test('Auditoria › Configuração do workflow de origem mostra "Grupo componentizado", com quem e quando', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 300_000 : 120_000);
  const copy = await prepareComponentizeCopy(page, epic12, `Campanha auditoria e2e ${suffix()}`);
  const made = await componentizeThroughApi(page, copy, `${GROUP_NAME} auditoria e2e ${suffix()}`);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'auditor');

  await page.goto(`/audit/configuration?entity=workflow&entity_id=${copy.id}`);
  const row = eventRows(page).filter({ hasText: 'Grupo componentizado' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(epic12.accountName('admin'));
  await expect(row.getByRole('cell').first()).toHaveText(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  await row.getByRole('button', { name: /^Ver detalhe: Grupo componentizado, / }).click();
  const detail = page.getByRole('dialog', { name: 'Grupo componentizado' });
  await expect(detail.getByRole('row').filter({ hasText: 'Id do grupo' })).toContainText(GROUP_ID);
  await expect(detail.getByRole('row').filter({ hasText: 'Id da função' })).toContainText(made.functionId);
});

test('Auditoria › Configuração da função mostra "Workflow criado" de tipo Função, com quem e quando', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 300_000 : 120_000);
  const copy = await prepareComponentizeCopy(page, epic12, `Campanha auditoria função e2e ${suffix()}`);
  const made = await componentizeThroughApi(page, copy, `${GROUP_NAME} auditoria função e2e ${suffix()}`);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'auditor');

  await page.goto(`/audit/configuration?entity=workflow&entity_id=${made.functionId}`);
  const row = eventRows(page).filter({ hasText: 'Workflow criado' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(epic12.accountName('admin'));
  await expect(row.getByRole('cell').first()).toHaveText(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  await row.getByRole('button', { name: /^Ver detalhe: Workflow criado, / }).click();
  const detail = page.getByRole('dialog', { name: 'Workflow criado' });
  // The detail says the type of the new workflow in words: "Tipo" and "Função".
  await expect(detail.getByRole('row').filter({ hasText: 'Tipo' })).toContainText('Função');
  await expect(detail.getByRole('row').filter({ hasText: 'Componentizado de' })).toBeVisible();
  await expect(detail).toContainText(made.functionName);
});
