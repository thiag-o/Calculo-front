// Epic 13, flow 1 (test script, steps 2 to 4 and 14): the Configurador builds from nothing, over the empty closing, a workflow
// that uses the result of the origin: the dependency with `periodo`, a Fonte Múltiplo over the result and the sum of the
// points; without `periodo` the problem of the API shows and "Enviar para revisão" is disabled. Then the cycle between
// workflows.
import type { Page } from '@playwright/test';
import { draftSaved, formulaOf, problemCounter, properties, writeFormula } from '../epic-4/support/screens';
import { choose } from '../epic-4/support/screens';
import type { Schemas } from '../support/contract';
import { expect, test } from './support/fixtures';
import { addDependency, dependencyGroup, periodValue } from './support/screens';

const submit = (page: Page) => page.getByRole('button', { name: 'Enviar para revisão', exact: true });
const insert = (page: Page) => page.getByRole('toolbar', { name: 'Incluir bloco' });
const definitionOf = (request: { postDataJSON(): unknown }) => (request.postDataJSON() as { definition: Schemas['WorkflowDefinition'] }).definition;

test('no fechamento pronto, o bloco Itens lê o resultado do workflow, com as colunas da chave e as saídas', async ({ page, epic13 }) => {
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'configurator');
  await page.goto(`/workflows/${pair.closingId}/editor`);
  await page.locator('.react-flow__pane').click({ position: { x: 10, y: 10 } });
  await expect(dependencyGroup(page)).toContainText(pair.originName);
  await expect(dependencyGroup(page)).toContainText('v1');
  await expect(periodValue(page)).toContainText('@periodo');

  await page.getByRole('tree', { name: 'Camadas' }).getByRole('treeitem', { name: /^Itens da nota/ }).click();
  await expect(properties(page).getByRole('radio', { name: 'Resultado de workflow', exact: true })).toBeChecked();
  await expect(properties(page).getByRole('combobox', { name: /^Dependência/ })).toContainText('campanha');
  const link = properties(page).getByRole('group', { name: 'Ligação 1', exact: true });
  await expect(link.getByRole('combobox', { name: /^Variável do workflow/ })).toContainText('nota_id');
  await expect(link.getByRole('combobox', { name: /^Variável do resultado/ })).toContainText('nota_id');
  await expect(properties(page).getByRole('group', { name: /^Ligação \d/ })).toHaveCount(1);
  const criterion = properties(page).getByRole('group', { name: 'Critério 1', exact: true });
  await expect(criterion.getByRole('combobox', { name: /^Variável/ })).toContainText('item_seq');
  await expect(criterion.getByRole('combobox', { name: /^Direção/ })).toContainText('Crescente');
  await expect(properties(page).getByRole('group', { name: /^Critério \d/ })).toHaveCount(1);
  const output = properties(page).getByRole('group', { name: 'Saída', exact: true });
  const keys = output.getByRole('group', { name: 'Chave do registro', exact: true });
  await expect(keys.getByRole('group', { name: 'Variável nota_id' })).toBeVisible();
  await expect(keys.getByRole('group', { name: 'Variável item_seq' })).toBeVisible();
  await expect(keys.getByRole('checkbox', { name: /^nota_id\[\]/ })).not.toBeChecked();
  await expect(keys.getByRole('checkbox', { name: /^item_seq\[\]/ })).not.toBeChecked();
  const values = output.getByRole('group', { name: 'Saídas', exact: true });
  await expect(values.getByRole('checkbox', { name: /^elegivel\[\]/ })).not.toBeChecked();
  await expect(values.getByRole('checkbox', { name: /^pontos\[\]/ })).toBeChecked();
  await expect(values.getByRole('textbox', { name: 'Nome no workflow (pontos)' })).toHaveValue('pontos_item');
});

test('monta o fechamento sobre o resultado da origem, e sem o periodo o envio fica bloqueado', async ({ page, epic13 }) => {
  test.setTimeout(180_000);
  const pair = await epic13.pair({ emptyClosing: true });
  await epic13.enter(page, 'configurator');
  await page.goto(`/workflows/${pair.closingId}/editor`);

  await test.step('adicionar a dependência: o periodo já vem ligado', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('"value":"@periodo"'));
    await addDependency(page, pair.originName);
    await saved;
    await expect(dependencyGroup(page)).toContainText(pair.originName);
    await expect(periodValue(page)).toContainText('@periodo');
  });

  await test.step('o bloco Fonte Múltiplo lê o resultado, ligado por nota_id', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('"dependency":"campanha"'));
    await insert(page).getByRole('button', { name: 'Fonte', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Incluir bloco Fonte' });
    await dialog.getByRole('radio', { name: 'Múltiplo', exact: true }).click();
    await dialog.getByRole('radio', { name: 'Resultado de workflow', exact: true }).click();
    for (const [label, option] of [['Dependência', /^campanha/], ['Variável do workflow', /^nota_id/], ['Variável', /^item_seq/]] as const) {
      await dialog.getByRole('combobox', { name: label, exact: true }).click();
      await page.getByRole('option', { name: option }).click();
    }
    await dialog.getByRole('button', { name: 'Incluir Fonte', exact: true }).click();
    const [node] = definitionOf((await saved).request()).root.nodes;
    expect(node).toMatchObject({ type: 'source', mode: 'multiple', dependency: 'campanha' });
  });

  await test.step('somar os pontos', async () => {
    await insert(page).getByRole('button', { name: 'Cálculo', exact: true }).click();
    const block = properties(page).getByRole('region', { name: 'Cálculo' });
    await block.getByRole('textbox', { name: /^Nome do bloco/ }).fill('Pontos da nota');
    await writeFormula(page, formulaOf(page, 'Pontos da nota'), 'SOMA(pontos[])');
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('pontos_nota'));
    await block.getByRole('textbox', { name: /^Nome da variável/ }).fill('pontos_nota');
    await saved;
  });

  await test.step('o campo de saída', async () => {
    const saved = draftSaved(page, (definition) => definition.root.output.fields.some((field) => field.variable === 'pontos_nota'));
    await page.getByRole('tree', { name: 'Camadas' }).getByRole('treeitem', { name: /^Saída/ }).click();
    const output = properties(page).getByRole('region', { name: 'Saída', exact: true });
    await output.getByRole('button', { name: 'Incluir campo', exact: true }).click();
    const field = output.getByRole('list', { name: 'Campos de saída' }).getByRole('listitem').first();
    const name = (await field.getByRole('textbox', { name: /^Nome/ }).inputValue()).trim();
    await choose(page, field.getByRole('combobox', { name: `Variável (${name})`, exact: true }), 'pontos_nota');
    await field.getByRole('textbox', { name: /^Nome/ }).fill('pontos_nota');
    await saved;
  });

  await test.step('sem o periodo, o problema da API e o envio desabilitado; desfazer volta', async () => {
    // Nothing selected: the panel shows the properties of the workflow.
    await page.locator('.react-flow__pane').click({ position: { x: 10, y: 10 } });
    await expect(dependencyGroup(page)).toBeVisible();
    await expect(submit(page)).not.toHaveAttribute('aria-disabled', 'true');
    const saved = draftSaved(page, (definition) => (definition.dependencies ?? [])[0]?.parameters.length === 0);
    await periodValue(page).click();
    await page.getByRole('option', { name: 'Sem valor', exact: true }).click();
    await saved;
    await expect(dependencyGroup(page)).toContainText(`Preencha o parâmetro periodo de ${pair.originName}. Ele é obrigatório.`);
    await expect(problemCounter(page)).toBeVisible();
    await expect(submit(page)).toHaveAttribute('aria-disabled', 'true');
    if (epic13.simulation) expect(epic13.simulation.savedDefinition().dependencies?.[0]?.parameters).toEqual([]);

    await page.keyboard.press('ControlOrMeta+Z');
    await expect(periodValue(page)).toContainText('@periodo');
    await expect(submit(page)).not.toHaveAttribute('aria-disabled', 'true');
  });
});

test('o ciclo entre workflows é recusado pela análise', async ({ page, epic13 }) => {
  test.setTimeout(120_000);
  // The closing already depends on the origin, in a published version.
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'configurator');
  await page.goto(`/workflows/${pair.originId}/editor`);

  await addDependency(page, pair.closingName);

  await expect(properties(page).getByText(/Ciclo entre workflows/).first()).toBeVisible();
  await expect(submit(page)).toHaveAttribute('aria-disabled', 'true');
});
