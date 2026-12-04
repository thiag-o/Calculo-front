// Epic 8 · integration on the simulated API: the Admin creates a Multiple Fonte block ("Fonte Múltiplo") on the reference
// campaign, links it to the record, writes `EXISTE(pontuacoes[] onde campanha_id = 1)` in a Decision Table and sees the preview
// and "Calcular" with the items; the Auditor sees the same block and the same workflow only for reading. The preview and
// "Calcular" answers are the contract's examples of the "Campanha de referência — histórico" (history-simulation.ts).
// The real-mode flows of the epic are the ones of e2e/epic-8/ (F150).
import type { Locator, Page } from '@playwright/test';
import { escape, openBottomTab, openWorkflowEditor, previewCounts, previewPanel, runPreview, sampleRecord, calculate, unitRunForm, traceBlock, canvasNode } from '../epic-5/support/screens';
import { draftSaved, layers, properties } from '../epic-4/support/screens';
import { BASE_WORKFLOW, HISTORY_BLOCKS, HISTORY_WORKFLOW, RECURRENCE_CONDITION } from '../support/history-campaign';
import { expect, test } from '../support/history-fixtures';
import { signIn } from '../support/screens';

/** Picks the option of a select (Radix Select) whose name starts with `option` ("nota_id · Inteiro" by "nota_id"). */
async function choose(page: Page, select: Locator, option: string): Promise<void> {
  await select.click();
  await page.getByRole('option', { name: new RegExp(`^${escape(option)}( ·|$)`) }).click();
  await expect(select).toContainText(option);
}

/** Types a Decision Table cell: a double click edits it, Tab leaves it. */
async function fillCell(grid: Locator, rule: number, column: number, text: string): Promise<void> {
  const row = grid.getByRole('row').filter({ has: grid.page().getByRole('rowheader', { name: `Regra ${rule}`, exact: true }) });
  await row.getByRole('gridcell').nth(column).dblclick();
  const input = grid.getByRole('textbox', { name: new RegExp(`^Regra ${rule}, `) });
  await input.fill(text);
  await input.press('Tab');
}

/** The Multiple block on the canvas by name ("Pontuações anteriores, Fonte Múltiplo"; `canvasNode` of the epic 5 does not know the kind). */
const multipleNode = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: new RegExp(`^${escape(name)}, Fonte Múltiplo`) });

const toolbar = (page: Page) => page.getByRole('toolbar', { name: 'Incluir bloco' });

test('o Admin cria o Múltiplo, escreve o EXISTE na Tabela e vê a Prévia e o Calcular com os itens', async ({ page, history }) => {
  test.setTimeout(120_000);
  await signIn(page, history.account('admin'));
  await openWorkflowEditor(page, BASE_WORKFLOW);
  // The workflow starts with the reference campaign: no Multiple block yet.
  await expect(canvasNode(page, 'Nota', 'Fonte Linear')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Canvas', exact: true }).getByRole('group', { name: /Fonte Múltiplo/ })).toHaveCount(0);

  await test.step('Fonte Múltiplo: dataset, ligação com o cliente do registro e ordenação', async () => {
    await toolbar(page).getByRole('button', { name: 'Fonte Múltiplo', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Incluir bloco Fonte' });
    await expect(dialog.getByRole('radio', { name: 'Múltiplo' })).toHaveAttribute('aria-checked', 'true');
    await dialog.getByRole('button', { name: /^Campanha: pontuações/ }).click();
    // Nothing is created before the link and the order are chosen, and the button says why.
    await expect(dialog.getByRole('button', { name: 'Incluir Fonte', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await choose(page, dialog.getByRole('combobox', { name: 'Variável do workflow', exact: true }), 'cliente_id');
    await expect(dialog.getByRole('combobox', { name: 'Variável do dataset', exact: true })).toContainText('cliente_id');
    await choose(page, dialog.getByRole('combobox', { name: 'Variável', exact: true }), 'data_pontuacao');
    await dialog.getByRole('button', { name: 'Incluir Fonte', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step('o bloco nasce Múltiplo e leva o nome da lista', async () => {
    const block = properties(page).getByRole('region', { name: 'Fonte', exact: true });
    await block.getByRole('textbox', { name: /^Nome do bloco/ }).fill(HISTORY_BLOCKS.scores);
    const listName = block.getByRole('textbox', { name: `Nome da lista (${HISTORY_BLOCKS.scores})`, exact: true });
    await listName.fill('pontuacoes');
    await expect(listName).toHaveValue('pontuacoes');
    await expect(block.getByRole('combobox', { name: `Sem itens (${HISTORY_BLOCKS.scores})`, exact: true })).toContainText('Lista vazia');
    await expect(block.getByRole('textbox', { name: `Limite de itens por registro (${HISTORY_BLOCKS.scores})`, exact: true })).toHaveValue('10000');
    await expect(multipleNode(page, HISTORY_BLOCKS.scores)).toBeVisible();
    await expect(layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(HISTORY_BLOCKS.scores)} ,`) })).toBeVisible();
  });

  await test.step('Tabela Recorrência: a condição lê a lista com o onde', async () => {
    await toolbar(page).getByRole('button', { name: 'Tabela de Decisão', exact: true }).click();
    const table = properties(page).getByRole('group', { name: /^Propriedades de / });
    await table.getByRole('textbox', { name: 'Nome', exact: true }).fill(HISTORY_BLOCKS.recurrence);
    await expect(properties(page).getByRole('group', { name: `Propriedades de ${HISTORY_BLOCKS.recurrence}` })).toBeVisible();
    const conditions = table.getByRole('region', { name: 'Condições' });
    await conditions.getByRole('button', { name: 'Incluir condição', exact: true }).click();
    await conditions.getByRole('textbox', { name: 'Condição 1', exact: true }).fill(RECURRENCE_CONDITION);
    const results = table.getByRole('region', { name: 'Resultados' });
    const done = results.getByRole('group', { name: 'Resultado 1', exact: true });
    await done.getByRole('textbox', { name: 'Nome da variável' }).fill('ja_pontuou');
    await choose(page, done.getByRole('combobox', { name: 'Tipo' }), 'Booleano');
    await table.getByRole('button', { name: 'Abrir tabela', exact: true }).click();
    const region = page.getByRole('region', { name: `Tabela de Decisão ${HISTORY_BLOCKS.recurrence}` });
    const grid = region.getByRole('grid', { name: `Regras de ${HISTORY_BLOCKS.recurrence}` });
    await region.getByRole('toolbar', { name: 'Regras e colunas' }).getByRole('button', { name: 'Incluir regra', exact: true }).click();
    await fillCell(grid, 1, 0, 'verdadeiro');
    await fillCell(grid, 1, 1, 'verdadeiro');
    await region.getByRole('button', { name: 'Voltar ao canvas', exact: true }).click();
  });

  await test.step('o rascunho gravado traz o Múltiplo no formato do contrato e a condição', async () => {
    const saved = draftSaved(page, (definition) => JSON.stringify(definition).includes(RECURRENCE_CONDITION));
    await layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(HISTORY_BLOCKS.recurrence)} ,`) }).click();
    const body = ((await saved).request().postDataJSON() as { definition: import('../support/contract').Schemas['WorkflowDefinition'] }).definition;
    const multiple = body.root.nodes.find((node) => node.type === 'source' && node.mode === 'multiple');
    expect(multiple).toMatchObject({
      type: 'source',
      mode: 'multiple',
      name: HISTORY_BLOCKS.scores,
      list_name: 'pontuacoes',
      links: [{ variable: 'cliente_id' }],
      no_items: 'empty_list',
      row_limit: 10_000,
      current_record: 'exclude',
    });
    const recurrence = body.root.nodes.find((node) => node.type === 'decision_table');
    expect(recurrence).toMatchObject({ conditions: [{ expression: RECURRENCE_CONDITION }] });
    await expect(page.getByRole('tab', { name: /^Problemas \d+/ })).toHaveCount(0);
  });

  await test.step('a Prévia conta os itens do Múltiplo', async () => {
    await openBottomTab(page, 'Prévia');
    const response = await runPreview(page);
    expect(response.status(), 'rodar a prévia').toBe(200);
    const panel = previewPanel(page);
    await expect(panel.getByRole('status')).toContainText('Prévia pronta');
    const counts = previewCounts(page, HISTORY_BLOCKS.scores);
    await expect(counts).toContainText('29 com itens');
    await expect(counts).toContainText('19 sem itens');
    await expect(counts).toContainText('média de 0,98 item por registro');
    await expect(counts).toContainText('máximo de 2');
  });

  await test.step('o Calcular do registro (1, 1) mostra os dois itens', async () => {
    await openBottomTab(page, 'Calcular');
    const form = unitRunForm(page);
    await sampleRecord(form, { nota_id: '1', item_seq: '1' }).click();
    const response = await calculate(page, form);
    expect(response.status(), 'calcular').toBe(200);
    await expect(form.getByRole('status')).toHaveText('Resultado do cálculo: ok');
    const block = traceBlock(form, HISTORY_BLOCKS.scores);
    await expect(block).toContainText('2 itens');
    await expect(block).toContainText('200,00');
    await expect(block).toContainText('100,00');
  });
});

test('o Auditor vê o bloco Múltiplo e o workflow só para leitura, sem Prévia nem Calcular', async ({ page, history }) => {
  await signIn(page, history.account('auditor'));
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/v1/workflows') && !path.endsWith('/draft/test-runs') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(`${request.method()} ${path}`);
  });
  await openWorkflowEditor(page, HISTORY_WORKFLOW);

  await expect(page.getByText('Só leitura', { exact: true })).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Incluir bloco' })).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: 'Painel inferior' }).getByRole('tab')).toHaveText(['Problemas', 'Testes']);
  await expect(multipleNode(page, HISTORY_BLOCKS.scores)).toBeVisible();

  await layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(HISTORY_BLOCKS.scores)} ,`) }).click();
  const block = properties(page).getByRole('region', { name: 'Fonte', exact: true });
  await expect(block.getByRole('textbox', { name: /^Nome do bloco/ })).toBeDisabled();
  await expect(block.getByRole('textbox', { name: `Nome da lista (${HISTORY_BLOCKS.scores})`, exact: true })).toBeDisabled();
  await expect(block.getByRole('combobox', { name: `Sem itens (${HISTORY_BLOCKS.scores})`, exact: true })).toBeDisabled();
  await expect(block.getByRole('textbox', { name: `Limite de itens por registro (${HISTORY_BLOCKS.scores})`, exact: true })).toBeDisabled();
  expect(writes, 'o Auditor não grava nada').toEqual([]);
});
