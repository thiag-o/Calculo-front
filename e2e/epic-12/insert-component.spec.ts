// Epic 12 · roteiro 11 (global plan): in a new batch workflow with the campaign's batch source, **Inserir componente** finds the
// function by name and puts its instance pinned to the published version, with the inputs of the same name linked by themselves.
// Linking `uf` (text) to `quantidade` (integer) shows the error of type; undoing it clears it; linking `categoria` (which feeds a
// Fonte inside) to a calculated variable shows the note to use a read one; the output `pontos` is renamed to `pontos_item`.
import { suffix } from '../epic-2/support/screens';
import { choose, properties } from '../epic-4/support/screens';
import { openWorkflowEditor } from '../epic-5/support/screens';
import { signInAfterApi } from '../epic-10/support/screens';
import { expect, test } from './support/fixtures';
const FEEDS_SOURCE_NOTE = 'Esta entrada busca dados numa fonte: use uma variável lida.';
import { CALCULATED_TEXT, INPUT_NAMES, instanceNode, insertComponentButton, prepareBatchWithoutGroup, prepareComponentizedCopy } from './support/screens';

test('Inserir componente liga as entradas pelo nome, acusa o erro de tipo e deixa renomear a saída', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 360_000 : 120_000);
  const { made } = await prepareComponentizedCopy(page, epic12, `Campanha fonte da função e2e ${suffix()}`);
  const batch = await prepareBatchWithoutGroup(page, epic12, `Campanha inserir e2e ${suffix()}`);
  await signInAfterApi(page, epic12, batch.apiOrigin, 'configurator');
  await openWorkflowEditor(page, batch.name);

  await test.step('Inserir componente busca pelo nome e põe a instância na versão publicada', async () => {
    await insertComponentButton(page).click();
    const dialog = page.getByRole('dialog', { name: 'Inserir componente' });
    await dialog.getByRole('searchbox', { name: 'Buscar componente' }).fill(made.functionName);
    const item = dialog.getByRole('list', { name: 'Componentes' }).getByRole('button', { name: new RegExp(`^${made.functionName}`) });
    await item.click();
    await expect(dialog).toHaveCount(0);
    const panel = properties(page);
    await expect(panel.getByRole('combobox', { name: 'Versão' })).toContainText('v1 · publicada');
  });

  await test.step('as entradas de mesmo nome saem ligadas, sem problema', async () => {
    const panel = properties(page);
    for (const name of INPUT_NAMES) {
      const link = panel.getByRole('combobox', { name: `Variável da entrada ${name}` });
      await expect(link).toContainText(`${name} ·`);
    }
  });

  await test.step('ligar uf a uma variável inteira dá o erro de tipo; desfazer limpa', async () => {
    const panel = properties(page);
    const uf = panel.getByRole('combobox', { name: 'Variável da entrada uf' });
    await choose(page, uf, 'quantidade · integer');
    await expect(panel.getByText(/A entrada uf de .* é texto; quantidade é inteiro\./)).toBeVisible();
    await choose(page, uf, 'uf · text');
    await expect(panel.getByText(/A entrada uf de/)).toHaveCount(0);
  });

  await test.step('ligar categoria a uma variável calculada avisa para usar uma lida', async () => {
    const panel = properties(page);
    const category = panel.getByRole('combobox', { name: 'Variável da entrada categoria' });
    await choose(page, category, `${CALCULATED_TEXT} · text`);
    await expect(category).toHaveAccessibleDescription(FEEDS_SOURCE_NOTE);
    await expect(panel.getByText(FEEDS_SOURCE_NOTE)).toBeVisible();
    await choose(page, category, 'categoria · text');
    await expect(panel.getByText(FEEDS_SOURCE_NOTE)).toHaveCount(0);
  });

  await test.step('a saída pontos ganha outro nome no workflow', async () => {
    const panel = properties(page);
    const row = panel.getByRole('list', { name: 'Saídas usadas' }).getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: 'pontos', exact: true }) });
    const name = row.getByRole('textbox', { name: 'Nome no workflow' });
    await expect(name).toHaveValue('pontos');
    await name.fill('pontos_item');
    await name.press('Enter');
    await expect(name).toHaveValue('pontos_item');
    await expect(instanceNode(page, made.functionName)).toBeVisible();
  });
});
