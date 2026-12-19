// Epic 12 · roteiro 3 (global plan): on a copy of the "— para componentizar" the Configurador selects the group "Pontuação" and
// clicks **Componentizar**: the dialog previews the interface (the five inputs, the outputs) and, once confirmed, the group
// becomes the instance "sem versão" of a new workflow função and the draft shows the problem that asks to publish it and to
// choose the version. Then **Abrir componente** opens the function. The copy is made by the test (e2e/epic-12/support/screens.ts).
import { signInAfterApi } from '../epic-10/support/screens';
import { suffix } from '../epic-2/support/screens';
import { canvasNode, openBottomTab, openWorkflowEditor, previewPanel } from '../epic-5/support/screens';
import { layers, properties } from '../epic-4/support/screens';
import { expect, test } from './support/fixtures';
import { GROUP_NAME, INPUT_NAMES, componentizeDialog, instanceNode, prepareComponentizeCopy } from './support/screens';

test('o Configurador componentiza o grupo: a função nasce e o nó fica sem versão, com o problema', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 240_000 : 90_000);
  const functionName = `${GROUP_NAME} manual e2e ${suffix()}`;
  const copy = await prepareComponentizeCopy(page, epic12, `Campanha componentizar e2e ${suffix()}`);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'configurator');
  await openWorkflowEditor(page, copy.name);

  await test.step('o Componentizar do grupo abre o diálogo com a prévia da interface', async () => {
    await canvasNode(page, GROUP_NAME, 'Grupo').click();
    await properties(page).getByRole('button', { name: 'Componentizar', exact: true }).click();
    const dialog = componentizeDialog(page);
    const preview = dialog.getByRole('region', { name: 'Interface do componente' });
    for (const input of INPUT_NAMES) await expect(preview).toContainText(input);
    for (const output of ['elegivel', 'pontos']) await expect(preview).toContainText(output);
    await dialog.getByRole('textbox', { name: 'Nome do workflow função' }).fill(functionName);
    await dialog.getByRole('button', { name: 'Componentizar', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step('no lugar do grupo fica o componente sem versão, e o rascunho pede para publicar e escolher a versão', async () => {
    await expect(instanceNode(page)).toBeVisible();
    await expect(page.getByText(`Publique ${functionName} e escolha a versão aqui.`).first()).toBeVisible();
    const problems = await openBottomTab(page, 'Problemas');
    await expect(problems).toContainText(`Publique o componente ${functionName} e escolha a versão.`);
  });

  await test.step('Abrir componente leva ao editor da função, com as entradas e a Prévia desabilitada com o motivo', async () => {
    await instanceNode(page).click();
    await properties(page).getByRole('button', { name: 'Abrir componente', exact: true }).click();
    await expect(page.getByRole('region', { name: `Editor de ${functionName}` })).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: 'Entradas do componente', exact: true })).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: 'Saídas do componente', exact: true })).toBeVisible();
    await page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab', { name: 'Prévia' }).click();
    const preview = previewPanel(page);
    await expect(preview.getByRole('button', { name: 'Rodar prévia', exact: true })).toBeDisabled();
    await expect(preview.getByText('Um workflow função não tem fonte de registros. Use Calcular com as entradas.')).toBeVisible();
    // No parameters and no batch actions on a function (the bar of the editor).
    await expect(page.getByRole('button', { name: 'Executar lote' })).toHaveCount(0);
  });
});
