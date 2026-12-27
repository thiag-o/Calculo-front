// Epic 13 · integration on the simulated API (F251): the Admin declares the origin as a dependency of the closing by note, includes
// a Fonte over its result, triggers the batch with the plan of the origins, sees the wait and the two blocked notes, dismisses the
// two errors in the origin (opening its record by the link of a blocked one) and reprocesses the failures. The answers are the
// contract's examples (dependencies-simulation.ts). The whole set of flows of the epic is e2e/epic-13/ (F252).
import type { Page } from '@playwright/test';
import { draftSaved, properties } from '../epic-4/support/screens';
import { calculate, openBottomTab, typeRecordKey, unitRunForm } from '../epic-5/support/screens';
import type { Schemas } from './contract';
import { signIn } from './screens';
import { CLOSING_ID, CLOSING_NAME, CLOSING_RUN_ID, ORIGIN_ID, ORIGIN_NAME, ORIGIN_RUN_ID, RETRY_RUN_ID, DATASET_ID } from './dependencies-simulation';
import { expect, test } from './dependencies-fixtures';

const RECORD_DRAWER = 'Trace do registro';
const panelTitle = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const totals = (page: Page) => page.getByRole('region', { name: 'Totais', exact: true });
/** The number of one line of the totals. */
const total = (page: Page, label: string) => totals(page).getByText(label, { exact: true }).locator('..');

async function choose(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('dialog').getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option }).click();
}

test('o Admin declara a origem, usa o resultado, executa o lote, vê a espera e os bloqueados e destrava', async ({ page, dependencies }) => {
  test.setTimeout(120_000);
  const { simulation } = dependencies;
  await signIn(page, dependencies.account());
  await page.goto(`/workflows/${CLOSING_ID}/editor`);

  await test.step('adicionar a dependência', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('"alias":"campanha"'));
    await properties(page).getByRole('button', { name: 'Adicionar dependência', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Adicionar dependência' });
    await dialog.getByRole('button', { name: new RegExp(`^${ORIGIN_NAME}`) }).click();
    await saved;
    await expect(properties(page).getByRole('group', { name: /^Dependência campanha/ })).toBeVisible();
  });

  await test.step('o bloco Fonte lê o resultado da dependência', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes('"dependency":"campanha"'));
    await page.getByRole('toolbar', { name: 'Incluir bloco' }).getByRole('button', { name: 'Fonte', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Incluir bloco Fonte' });
    await dialog.getByRole('radio', { name: 'Múltiplo', exact: true }).click();
    await dialog.getByRole('radio', { name: 'Resultado de workflow', exact: true }).click();
    await choose(page, 'Dependência', /^campanha/);
    await choose(page, 'Variável do workflow', /^nota_id/);
    await choose(page, 'Variável', /^item_seq/);
    await dialog.getByRole('button', { name: 'Incluir Fonte', exact: true }).click();
    const body = ((await saved).request().postDataJSON() as { definition: Schemas['WorkflowDefinition'] }).definition;
    expect(body.root.nodes[0]).toMatchObject({ type: 'source', mode: 'multiple', dependency: 'campanha' });
  });

  await test.step('Executar lote mostra o plano das origens', async () => {
    await page.goto(`/workflows/${CLOSING_ID}`);
    await page.getByRole('button', { name: 'Executar lote', exact: true }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Executar lote' });
    await expect(dialog.getByRole('status', { name: 'Origens' })).toContainText(ORIGIN_NAME);
    await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/executions/${CLOSING_RUN_ID}$`));
  });

  await test.step('a execução espera a origem e, quando ela termina, tem 2 bloqueados', async () => {
    await expect(page.getByText('Aguardando dependências').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Dependências' })).toContainText(ORIGIN_NAME);
    simulation.finishOrigin();
    await expect(total(page, 'Bloqueados')).toContainText('2', { timeout: 15_000 });
  });

  await test.step('o link do registro bloqueado abre o registro da origem pelo endereço', async () => {
    await page.getByRole('button', { name: 'Abrir o trace de nota_id 5', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: RECORD_DRAWER });
    await drawer.getByRole('button', { name: `Abrir o registro nota_id 5 · item_seq 3 de ${ORIGIN_NAME}`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/executions/${ORIGIN_RUN_ID}\\?record=b2c3`));
    await expect(page.getByRole('dialog', { name: RECORD_DRAWER })).toContainText('item_seq 3');
    await page.getByRole('dialog', { name: RECORD_DRAWER }).getByRole('button', { name: 'Fechar' }).first().click();
  });

  await test.step('os 2 erros são ignorados na origem', async () => {
    await page.getByRole('button', { name: /^Ignorar com justificativa os 2 registros/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Ignorar 2 registros com erro?' });
    await dialog.getByRole('textbox', { name: 'Justificativa' }).fill('Itens de teste, sem pontuação nesta campanha.');
    await dialog.getByRole('button', { name: 'Ignorar com justificativa', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(total(page, 'Ignorados com justificativa')).toContainText('2');
  });

  await test.step('Reprocessar falhas destrava os 2 registros do fechamento', async () => {
    await page.goto(`/executions/${CLOSING_RUN_ID}`);
    await page.getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Reprocessar falhas' });
    await dialog.getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/executions/${RETRY_RUN_ID}$`));
    await expect(panelTitle(page, 'Campanha de referência — fechamento por nota')).toBeVisible();
    await expect(total(page, 'Ok')).toContainText('2');
    await expect(total(page, 'Bloqueados')).toHaveCount(0);
  });
});

test('o Usado em leva a quem usa o resultado, o link da descrição abre a origem, o dataset em uso não é removido e o Calcular diz a falta do resultado', async ({ page, dependencies }) => {
  test.setTimeout(120_000);
  dependencies.simulation.declareDependency();
  await signIn(page, dependencies.account());

  await test.step('o Usado em da origem leva ao fechamento', async () => {
    await page.goto(`/workflows/${ORIGIN_ID}`);
    await page.getByRole('button', { name: CLOSING_NAME }).or(page.getByRole('link', { name: CLOSING_NAME })).first().click();
    await expect(page).toHaveURL(new RegExp(`/workflows/${CLOSING_ID}$`));
  });

  await test.step('o link da descrição para a origem abre a tela da v1 dela, a versão do trecho', async () => {
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Descrição', exact: true }).click();
    await page.getByRole('main').getByRole('button', { name: ORIGIN_NAME, exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`/workflows/${ORIGIN_ID}/versions/1$`));
    await expect(panelTitle(page, 'Versão 1')).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Publicada');
    await expect(page.getByRole('main')).toContainText('primeira versão, sem outra publicada');
  });

  await test.step('o dataset em uso mostra quem o usa', async () => {
    await page.goto(`/catalog/datasets/${DATASET_ID}`);
    await page.getByRole('button', { name: 'Remover dataset', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Remover dataset' });
    await dialog.getByRole('button', { name: 'Remover dataset', exact: true }).click();
    await expect(dialog).toContainText(ORIGIN_NAME);
    await expect(dialog).toContainText(CLOSING_NAME);
  });

  await test.step('o Calcular diz que falta o resultado da origem', async () => {
    await page.goto(`/workflows/${CLOSING_ID}/editor`);
    await openBottomTab(page, 'Calcular');
    const form = unitRunForm(page);
    await typeRecordKey(form, { nota_id: '5' });
    await calculate(page, form);
    await expect(page.getByText(`Ainda não há resultado de ${ORIGIN_NAME}`)).toBeVisible();
    await expect(form.getByRole('button', { name: 'Simular', exact: true })).toBeVisible();
  });
});
