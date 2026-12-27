// Epic 13, what goes wrong or does not deliver (test script, step 13 and the flows of the plan): the origin aborts and the
// closing aborts too, naming it, and delivers nothing; cancelling the closing while it waits cancels the run of the origin it
// started (simulated only: with the worker on, the small batch ends before the click); a simulation of the closing without
// the result of the origin delivers nothing of either.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { dependenciesSection, executionOfAddress, newestOriginMode, openClosingTrigger, origins, panelStatus, waitForStatus } from './support/screens';

const download = (page: Page) => page.getByRole('button', { name: 'Baixar CSV', exact: true });

test('a origem que aborta: o fechamento aborta, diz qual origem falhou e não entrega', async ({ page, epic13 }) => {
  test.setTimeout(420_000);
  // Real mode: with the error limit at 0 the two items without match abort the copy of the origin.
  const pair = await epic13.pair({ originChange: (definition) => ({ ...definition, settings: { ...definition.settings, error_limit_percent: '0' } }) });
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'operator');
  const dialog = await openClosingTrigger(page, pair);
  await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
  await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
  if (epic13.simulation) epic13.simulation.abortOrigin();
  else {
    await waitForStatus(page, epic13.apiOrigin(), executionOfAddress(page), ['aborted']);
    await page.reload();
  }
  await expect(panelStatus(page)).toContainText('Abortada', { timeout: 15_000 });
  await expect(page.getByText('Um workflow de que este depende não terminou. Nada foi entregue.')).toBeVisible();
  const origin = dependenciesSection(page).getByRole('list', { name: 'Origens' }).getByRole('listitem').filter({ hasText: pair.originName });
  await expect(origin).toContainText('Abortada');
  await expect(download(page)).toHaveAttribute('aria-disabled', 'true');
});

test('cancelar o fechamento que espera cancela a origem que ele disparou', async ({ page, epic13 }) => {
  test.skip(epic13.mode === 'real', 'Só no simulado: com o worker ligado o lote acaba antes do clique (roteiro, passo 13).');
  const pair = await epic13.pair();
  epic13.simulation!.declareDependency();
  await epic13.enter(page, 'operator');
  const dialog = await openClosingTrigger(page, pair);
  await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
  await expect(panelStatus(page)).toContainText('Aguardando dependências');

  await page.getByRole('button', { name: 'Cancelar execução', exact: true }).click();
  await page.getByRole('dialog', { name: 'Cancelar execução' }).getByRole('button', { name: 'Cancelar execução', exact: true }).click();

  await expect(panelStatus(page)).toContainText('Cancelada');
  await expect(dependenciesSection(page)).toContainText('Cancelada');
  expect(epic13.simulation!.runsOf(pair.originId).every((run) => run.state === 'cancelled')).toBe(true);
});

test('a simulação do fechamento sem resultado da origem não entrega nada dos dois', async ({ page, epic13 }) => {
  test.setTimeout(300_000);
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'configurator');
  await page.goto(`/workflows/${pair.closingId}/editor`);
  await page.getByRole('button', { name: 'Simular', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Simular' });
  const period = dialog.getByRole('group', { name: 'periodo', exact: true });
  const replace = period.getByRole('button', { name: 'Trocar por um valor fixo', exact: true });
  if (await replace.isVisible()) await replace.click();
  await period.getByLabel('Início', { exact: true }).fill('2026-02-01');
  await period.getByLabel('Fim', { exact: true }).fill('2026-02-28');
  await expect(origins(dialog)).toContainText('Vai rodar sem entregar.');
  await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
  await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
  const id = executionOfAddress(page);

  if (epic13.simulation) epic13.simulation.finishOrigin();
  else {
    await waitForStatus(page, epic13.apiOrigin(), id, ['completed', 'completed_with_errors']);
    await page.reload();
  }

  await expect(panelStatus(page)).toContainText('Com erros', { timeout: 15_000 });
  await expect(download(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText('A simulação não entrega arquivo.')).toBeVisible();
  expect(await newestOriginMode(page, epic13, epic13.apiOrigin(), pair.originId)).toBe('dependency');
});
