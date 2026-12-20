// Epic 12 · roteiro 4 to 7 (global plan): on a copy already componentized (made through the API, with the tests of the client
// imported into the function), the Configurador runs the tests of the function and sends it for review; the Aprovador approves
// and publishes the v1 of the function (the flow of the epic 10); the Configurador chooses the v1 in the instance, and the
// problem "sem versão" goes away. **Calcular** with the record (10, 2) shows the nested trace: the component "v1", the `fator`
// read inside it, rule 4 and the `pontos` of the reference campaign. **Expandir** shows the blocks inside, read only, and
// **Recolher** hides them. Then the copy is published and simulated with the `expected.csv`: "100% iguais", like the original.
// In real mode the function is also calculated with the typed inputs, reading the factor from the Excel (the simulation does not
// read the Excel of a function: that step runs only there).
import { suffix } from '../epic-2/support/screens';
import { calculate, canvas, openUnitRun, properties } from '../epic-4/support/screens';
import { canvasNode, openBottomTab, openWorkflowEditor, shownValue, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { DATA_MONTH } from '../epic-7/support/campaign';
import { REFERENCE_FILE_NAME, campaignReferenceFile, recordCount } from '../epic-7/support/reference-file';
import { comparisonCount, executionPanel, panelStatus, simulateDialog } from '../epic-7/support/screens';
import { openVersion, runTestsInEditor, signInAfterApi, uploadReferenceFileThroughApi } from '../epic-10/support/screens';
import { publishSavedDraft } from '../support/published-version';
import { expect, test } from './support/fixtures';
import { GROUP_NAME, KEY, componentizeThroughApi, importFunctionTests, instanceNode, instanceVersion, prepareComponentizeCopy } from './support/screens';

test('a função é publicada pelo fluxo do épico 10, a instância escolhe a v1, o Calcular mostra o trace aninhado e o Expandir lê os blocos', async ({ page, epic12 }) => {
  test.setTimeout(epic12.mode === 'real' ? 480_000 : 150_000);
  const copy = await prepareComponentizeCopy(page, epic12, `Campanha publicar função e2e ${suffix()}`);
  const made = await componentizeThroughApi(page, copy, `${GROUP_NAME} publicar e2e ${suffix()}`);
  await importFunctionTests(page, epic12, copy.apiOrigin, made.functionId);
  await signInAfterApi(page, epic12, copy.apiOrigin, 'configurator');

  await test.step('na função, Rodar testes passa todos e o Configurador envia para revisão', async () => {
    await page.goto(`/workflows/${made.functionId}/editor`);
    await runTestsInEditor(page);
    await expect(page.getByRole('status').filter({ hasText: /^\d+ passando · / })).toBeVisible();
    await expect(page.getByText(/falhando/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Enviar para revisão' });
    await dialog.getByRole('textbox', { name: 'Mensagem' }).fill('Pontuação do item da campanha.');
    await dialog.getByRole('button', { name: 'Enviar para revisão', exact: true }).click();
    await expect(page.getByText('Versão 1 enviada para revisão.')).toBeVisible();
  });

  await test.step('o Aprovador aprova e publica a v1 da função', async () => {
    await signInAfterApi(page, epic12, copy.apiOrigin, 'approver');
    await openVersion(page, made.functionId, 1);
    await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
    await expect(page.getByText('A v1 foi aprovada.')).toBeVisible();
    await page.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publicar versão' });
    await dialog.getByRole('button', { name: 'Publicar versão', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/^A v1 foi publicada/)).toBeVisible();
  });

  await signInAfterApi(page, epic12, copy.apiOrigin, 'configurator');

  // Only the real backend reads the Excel inside a function: the simulation runs a function over its typed inputs and does not
  // read a Fonte block there, so this step runs in real mode alone (roteiro 4).
  if (epic12.mode === 'real') {
    await test.step('Calcular a função com as entradas digitadas lê o fator do Excel', async () => {
      await page.goto(`/workflows/${made.functionId}/editor`);
      const form = await openUnitRun(page);
      // The fields take the Brazilian decimal (a point is refused and the request never leaves), and CIM is a category of the sheet.
      const inputs: Record<string, string> = { categoria: 'CIM', valor_item: '300,00', quantidade: '2', uf: 'PE', teto_pontos_item: '150,00' };
      for (const [name, value] of Object.entries(inputs)) await form.getByRole('textbox', { name, exact: true }).fill(value);
      expect((await calculate(page, form)).status(), 'calcular a função').toBe(200);
      // fator 0.05 (category CIM, from the sheet) × 300.00 × 2 units, rule 4 of the multiplier (1.10): the "PE com 2 unidades" test, 16,50.
      await expect(shownValue(form.getByRole('region', { name: 'Saídas' }), 'pontos')).toHaveText('16,50');
      // The editor fills the screen without the main navigation, which openWorkflowEditor clicks first: leave it for the home page.
      await page.goto('/');
    });
  }

  await openWorkflowEditor(page, copy.name);

  await test.step('na cópia, a instância escolhe a v1 e o problema "sem versão" some', async () => {
    await instanceNode(page).click();
    await instanceVersion(page).click();
    await page.getByRole('option', { name: /^v1 · publicada/ }).click();
    await expect(instanceVersion(page)).toContainText('v1');
    const problems = await openBottomTab(page, 'Problemas');
    await expect(problems).toContainText('Nenhum problema');
    await expect(properties(page).getByRole('list', { name: 'Ligação das entradas' }).getByRole('listitem')).toHaveCount(5);
  });

  await test.step('Calcular o registro (10, 2) mostra o componente v1 com o trace aninhado', async () => {
    await openBottomTab(page, 'Calcular');
    const form = unitRunForm(page);
    await fixPeriod(form, 'periodo', DATA_MONTH);
    await typeRecordKey(form, KEY);
    await form.getByRole('button', { name: 'Calcular', exact: true }).click();
    await expect(form.getByRole('status').filter({ hasText: 'Resultado do cálculo' })).toHaveText('Resultado do cálculo: ok');
    const inside = form.getByRole('list', { name: `Blocos de ${GROUP_NAME}` });
    for (const block of ['Fator da categoria', 'Multiplicador', 'Pontos base', 'Pontos']) await expect(inside.getByText(block, { exact: true })).toBeVisible();
    await expect(form.getByRole('region', { name: 'Entradas' }).getByText('grp_pontuacao.fator')).toBeVisible();
    // The record (10, 2): fator 0.05, 2 units of 300.00 in PE (rule 4 of the multiplier, 1.10) → the points of expected.csv.
    await expect(shownValue(form.getByRole('region', { name: 'Saídas' }), 'pontos')).toHaveText('45,68');
  });

  await test.step('Recolher esconde os blocos e Expandir os mostra de novo, só para leitura', async () => {
    // The group the instance came from may have been expanded or not: start from the collapsed instance.
    const node = instanceNode(page);
    const toggle = node.getByRole('button', { name: /^(Expandir|Recolher)$/ });
    if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
    await expect(toggle).toHaveAccessibleName('Expandir');
    await expect(canvas(page).getByRole('list', { name: `Blocos de ${GROUP_NAME}` })).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Recolher');
    const content = canvas(page).getByRole('list', { name: `Blocos de ${GROUP_NAME}` });
    await expect(content.getByText('Multiplicador', { exact: true })).toBeVisible();
    await expect(canvas(page).getByText('Para mudar, abra o componente.')).toBeVisible();
    // Read only: the blocks inside are not blocks of the workflow (they are not nodes of its canvas).
    await expect(canvasNode(page, 'Multiplicador', 'Tabela de Decisão')).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Expandir');
    await expect(canvas(page).getByRole('list', { name: `Blocos de ${GROUP_NAME}` })).toHaveCount(0);
  });

  await test.step('a cópia é publicada e simulada com o expected.csv: 100% iguais, como a original', async () => {
    await signInAfterApi(page, epic12, copy.apiOrigin, 'admin');
    const number = await publishSavedDraft(page, copy.apiOrigin, copy.id, 'Cópia com o componente (e2e)');
    const reference = campaignReferenceFile(epic12.mode);
    await uploadReferenceFileThroughApi(page, copy.apiOrigin, copy.id, REFERENCE_FILE_NAME, reference);
    await openVersion(page, copy.id, number);
    await page.getByRole('button', { name: 'Simular', exact: true }).click();
    await page.getByRole('menuitem', { name: REFERENCE_FILE_NAME, exact: true }).click();
    const dialog = simulateDialog(page);
    await fixPeriod(dialog, 'periodo', DATA_MONTH);
    await dialog.getByRole('button', { name: 'Simular', exact: true }).click();
    await expect(panelStatus(executionPanel(page, copy.name))).toHaveText('Com erros', { timeout: 120_000 });
    await expect(comparisonCount(page, 'Iguais')).toHaveText(recordCount(reference).toLocaleString('pt-BR'));
    await expect(comparisonCount(page, 'Diferentes')).toHaveText('0');
  });
});
