// Epic 13, the roles (test script, step 18): the Configurador declares (build.spec.ts), the Operador executes and sees the
// tree (run.spec.ts), and the Auditor sees everything without acting: no "Executar lote", no "Adicionar dependência", no
// "Reprocessar falhas"; in the editor, "Adicionar dependência" is there disabled, with the reason.
import { expect, test } from './support/fixtures';
import { dependenciesSection, executionOfAddress, finishRuns, openClosingTrigger, total } from './support/screens';

test('o Auditor vê a árvore, os bloqueados e as dependências, sem agir', async ({ page, epic13 }) => {
  test.setTimeout(420_000);
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  let run = '';

  await test.step('o Operador executa e vê a árvore', async () => {
    await epic13.enter(page, 'operator');
    const dialog = await openClosingTrigger(page, pair);
    await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    run = executionOfAddress(page);
    await finishRuns(page, epic13, epic13.apiOrigin());
    await expect(total(page, 'Bloqueados')).toContainText('2', { timeout: 15_000 });
    await expect(dependenciesSection(page)).toContainText(pair.originName);
  });

  await test.step('o Auditor vê, sem Executar lote nem Reprocessar falhas', async () => {
    await epic13.enter(page, 'auditor');
    await page.goto(`/executions/${run}`);
    await expect(dependenciesSection(page)).toContainText(pair.originName);
    await expect(total(page, 'Bloqueados')).toContainText('2');
    await expect(page.getByRole('button', { name: 'Reprocessar falhas', exact: true })).toHaveCount(0);
    await page.goto(`/workflows/${pair.closingId}`);
    await expect(page.getByRole('heading', { level: 1, name: pair.closingName, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Executar lote', exact: true })).toHaveCount(0);
  });

  await test.step('e não declara dependência', async () => {
    await page.goto(`/workflows/${pair.closingId}/editor`);
    // The read-only editor keeps the button, disabled with its reason (estilos.md §14).
    await page.locator('.react-flow__pane').click({ position: { x: 10, y: 10 } });
    const add = page.getByRole('button', { name: 'Adicionar dependência', exact: true });
    await expect(add).toBeDisabled();
    await expect(add).toHaveAccessibleDescription('Você não tem permissão para editar este workflow');
  });
});
