// Epic 12 · roteiro 2 and 10 (global plan): the Overview of a workflow function shows its type, the version in production, the
// Interface (the 5 inputs with their types and the 2 outputs) and "Usado em" with the workflow that uses it, on the draft and on
// the published version; for the Operador it is only read: no Executar lote, Simular nor Agendamentos. On a copy made by the test.
import { mainNavigation, suffix } from '../epic-2/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { expect, test } from './support/fixtures';
import { GROUP_NAME, INPUT_NAMES, OUTPUT_NAMES, preparePublishedPair } from './support/screens';

test('a Visão geral da função mostra o tipo, a Interface e o Usado em, só para ler', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 480_000 : 180_000);
  const { copy, made } = await preparePublishedPair(page, epic12, `Campanha visão geral e2e ${suffix()}`);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'operator');
  await page.goto(`/workflows/${made.functionId}`);

  await test.step('o tipo Função e a versão em produção', async () => {
    await expect(page.getByRole('heading', { level: 1, name: made.functionName, exact: true })).toBeVisible();
    await expect(page.getByText('Tipo: Função', { exact: true })).toBeVisible();
    await expect(page.getByText(/^v1 · publicada por /)).toBeVisible();
  });

  await test.step('a Interface lista as 5 entradas com os tipos e as 2 saídas', async () => {
    await expect(page.getByRole('heading', { level: 2, name: 'Interface', exact: true })).toBeVisible();
    const inputs = page.getByRole('table', { name: 'Entradas do componente', exact: true });
    for (const name of INPUT_NAMES) await expect(inputs.getByRole('row').filter({ hasText: name }).first()).toBeVisible();
    await expect(inputs.getByRole('row').filter({ hasText: 'categoria' })).toContainText('busca em fonte');
    await expect(inputs.getByRole('row').filter({ hasText: 'valor_item' })).toContainText('decimal(2)');
    await expect(inputs.getByRole('row').filter({ hasText: 'quantidade' })).toContainText('integer');
    const outputs = page.getByRole('table', { name: 'Saídas do componente', exact: true });
    for (const name of OUTPUT_NAMES) await expect(outputs.getByRole('row').filter({ hasText: name })).toBeVisible();
  });

  await test.step('o Usado em mostra a cópia, com a instância no rascunho e na versão publicada, ambos na v1', async () => {
    const usedIn = page.getByRole('region', { name: 'Usado em', exact: true });
    const row = usedIn.getByRole('row').filter({ hasText: copy.name });
    await expect(row).toContainText(GROUP_NAME);
    await expect(usedIn.getByRole('columnheader', { name: 'No rascunho', exact: true })).toBeVisible();
    await expect(usedIn.getByRole('columnheader', { name: 'Na versão publicada', exact: true })).toBeVisible();
    await expect(row.getByRole('cell').filter({ hasText: /^v1$/ })).toHaveCount(2);
    await expect(row).not.toContainText('há uma mais nova');
  });

  await test.step('o Operador só lê: sem Executar lote, Simular nem Agendamentos', async () => {
    for (const name of ['Executar lote', 'Simular']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await expect(mainNavigation(page).getByRole('link', { name: 'Agendamentos', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Abrir editor', exact: true }).or(page.getByRole('link', { name: 'Abrir editor', exact: true }))).toBeVisible();
  });

  await test.step('o workflow em lote ainda mostra o Executar lote, para o teste acima não ser vazio', async () => {
    await page.goto(`/workflows/${copy.id}`);
    await expect(page.getByRole('button', { name: 'Executar lote', exact: true }).or(page.getByRole('link', { name: 'Executar lote', exact: true })).first()).toBeVisible();
  });
});
