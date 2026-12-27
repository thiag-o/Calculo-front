// Epic 13, who uses what (test script, steps 15 and 16, and D422): the "Usado em" of the origin leads to the closing; the
// link of the description of the closing opens the screen of the origin; a dataset both use is not removed, and the answer
// says who uses it.
import { escape } from '../epic-5/support/screens';
import { expect, test } from './support/fixtures';

test('o Usado em leva ao fechamento, o link da descrição abre a origem e o dataset em uso não é removido', async ({ page, epic13 }) => {
  test.setTimeout(240_000);
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'admin');

  await test.step('Usado em, com a versão no rascunho e na publicada', async () => {
    await page.goto(`/workflows/${pair.originId}`);
    const usages = page.getByRole('table', { name: 'Workflows que usam este workflow' });
    await expect(usages.getByRole('columnheader')).toHaveText(['Workflow', 'Bloco', 'No rascunho', 'Na versão publicada']);
    const row = usages.getByRole('row').filter({ hasText: pair.closingName });
    // The name of the row is its first cell (a row header or a cell): the two versions are the last two.
    await expect(row).toContainText(/Dependência\s*campanha\s*v1\s*v1/);
    await row.getByRole('button', { name: pair.closingName, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/workflows/${pair.closingId}$`));
  });

  await test.step('o link da descrição para a origem abre a tela da v1 dela, a versão do trecho', async () => {
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Descrição', exact: true }).click();
    await page.getByRole('main').getByRole('button', { name: new RegExp(`^${escape(pair.originName)}$`) }).first().click();
    await expect(page).toHaveURL(new RegExp(`/workflows/${pair.originId}/versions/1$`));
    await expect(page.getByRole('heading', { level: 1, name: 'Versão 1', exact: true })).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Publicada');
    await expect(page.getByRole('main')).toContainText('primeira versão, sem outra publicada');
  });

  await test.step('o dataset em uso mostra quem o usa', async () => {
    const dataset = await epic13.datasetInUse(page, pair);
    await page.goto(`/catalog/datasets/${dataset.id}`);
    await page.getByRole('button', { name: 'Remover dataset', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Remover dataset' });
    await dialog.getByRole('button', { name: 'Remover dataset', exact: true }).click();
    await expect(dialog).toContainText('é usado por');
    await expect(dialog).toContainText(pair.originName);
    await expect(dialog).toContainText(pair.closingName);
    await dataset.release();
  });
});
