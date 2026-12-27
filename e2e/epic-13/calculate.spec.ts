// Epic 13, "Calcular" (test script, steps 4 and 10, and D422): without a kept result of the origin the editor says so and
// offers **Simular**, which goes to the panel of the simulation of the origin; then the same record is calculated with the
// kept result (note 1: 94.28 points, 3 items).
import { calculate, openBottomTab, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import { expect, test } from './support/fixtures';
import { executionOfAddress, panelStatus, waitForStatus } from './support/screens';

test('Calcular sem resultado oferece Simular a origem, que vai ao painel; depois calcula com o resultado guardado', async ({ page, epic13 }) => {
  test.setTimeout(300_000);
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'configurator');
  await page.goto(`/workflows/${pair.closingId}/editor`);
  await openBottomTab(page, 'Calcular');
  const form = unitRunForm(page);
  await typeRecordKey(form, { nota_id: '1' });

  await test.step('falta o resultado da origem', async () => {
    const response = await calculate(page, form);
    expect(response.status()).toBe(409);
    await expect(page.getByText(`Ainda não há resultado de ${pair.originName}`)).toBeVisible();
  });

  await test.step('Simular a origem abre o painel com o resultado', async () => {
    await page.locator('.fc-missing-result').getByRole('button', { name: 'Simular', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Simular' });
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    if (epic13.mode === 'real') {
      await waitForStatus(page, epic13.apiOrigin(), executionOfAddress(page), ['completed', 'completed_with_errors']);
      await page.reload();
    }
    await expect(page.getByRole('heading', { level: 1, name: pair.originName, exact: true })).toBeVisible();
    await expect(panelStatus(page)).toContainText('Com erros');
  });

  await test.step('Calcular usa o resultado guardado', async () => {
    await page.goto(`/workflows/${pair.closingId}/editor`);
    await openBottomTab(page, 'Calcular');
    await typeRecordKey(unitRunForm(page), { nota_id: '1' });
    const response = await calculate(page, unitRunForm(page));
    expect(response.status()).toBe(200);
    await expect(unitRunForm(page).getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
    const outputs = page.getByRole('region', { name: 'Saídas', exact: true });
    await expect(outputs).toContainText('94,28');
    await expect(outputs).toContainText(/itens_pontuados\D*3(?!\d)/);
  });
});
