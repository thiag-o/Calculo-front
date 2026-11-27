// Epic 8 · the editor of the "Campanha de referência — histórico" (fluxos 1 and 2, roteiro 2 to 4): the block "Pontuações
// anteriores" in the Múltiplo mode, with the link by `cliente_id`, the filter "Nos últimos 30 dias antes de @periodo.inicio",
// the order by `data` and the outputs as list fields (`[]`); the formulas of "Recorrência" and "Pontos já ganhos" with the
// `onde`; and the preview of February 2026: 29 records with items, 19 without, an average of 0,98 and a maximum of 2. Both
// modes; nothing is saved, so the workflow of `prepare-local` is used as it is.
import { expectFormula, formulaOf, layers, properties } from '../epic-4/support/screens';
import { escape, openBottomTab, openWorkflowEditor, previewCounts, previewPanel, runPreview } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { signIn } from '../support/screens';
import { DATA_MONTH, EARNED_POINTS_FORMULA, HISTORY_BLOCKS, HISTORY_WORKFLOW, RECURRENCE_CONDITION } from './support/campaign';
import { HISTORY_TOTALS, SCORES_COUNTS } from './support/expected';
import { expect, test } from './support/fixtures';
import { blockLayer, sourceProperties } from './support/screens';

test('o bloco Pontuações anteriores é Múltiplo, as fórmulas usam o onde e a Prévia conta os itens de fevereiro', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 90_000);
  await signIn(page, epic8.account('admin'));
  await openWorkflowEditor(page, HISTORY_WORKFLOW);

  await test.step('o bloco Múltiplo: ligação, filtro com data relativa, ordenação e saídas como campos de lista', async () => {
    await blockLayer(page, HISTORY_BLOCKS.scores, 'Fonte Múltiplo').click();
    const block = sourceProperties(page);
    const scope = HISTORY_BLOCKS.scores;
    await expect(block.getByRole('radiogroup', { name: `Modo (${scope})`, exact: true }).getByRole('radio', { name: 'Múltiplo', exact: true })).toBeChecked();
    await expect(block.getByRole('textbox', { name: `Nome da lista (${scope})`, exact: true })).toHaveValue('pontuacoes');
    await expect(block.getByRole('combobox', { name: 'Variável do workflow (ligação 1)', exact: true })).toContainText('cliente_id');
    await expect(block.getByRole('combobox', { name: 'Variável do dataset (ligação 1)', exact: true })).toContainText('cliente_id');
    const filter = block.getByRole('group', { name: 'Filtro 1', exact: true });
    await expect(filter.getByRole('radiogroup', { name: 'Comparar com (filtro 1)', exact: true }).getByRole('radio', { name: 'Data relativa', exact: true })).toBeChecked();
    await expect(filter.getByRole('textbox', { name: 'Nos últimos (filtro 1)', exact: true })).toHaveValue('30');
    await expect(filter.getByRole('combobox', { name: 'Dias antes de (filtro 1)', exact: true })).toContainText('@periodo.inicio');
    await expect(block.getByRole('group', { name: 'Critério 1', exact: true }).getByRole('combobox', { name: 'Direção (critério 1)', exact: true })).toContainText('Crescente');
    await expect(block.getByRole('combobox', { name: `Sem itens (${scope})`, exact: true })).toContainText('Lista vazia');
    await expect(block.getByRole('textbox', { name: `Limite de itens por registro (${scope})`, exact: true })).toHaveValue('10000');
    // The outputs become list fields: `valor_compra[]` in the formulas and in the layers.
    await expect(block.getByText('Na fórmula: valor_compra[]', { exact: true })).toBeVisible();
    for (const field of ['campanha_id', 'valor_compra', 'taxa', 'data_pontuacao']) {
      await expect(layers(page).getByRole('treeitem', { name: new RegExp(`^${escape(field)}\\[\\] , campo da lista`) })).toBeVisible();
    }
  });

  await test.step('as fórmulas com onde: a condição da Recorrência e os Pontos já ganhos', async () => {
    await blockLayer(page, HISTORY_BLOCKS.recurrence, 'Tabela de Decisão').click();
    const condition = properties(page).getByRole('region', { name: 'Condições' }).getByRole('textbox', { name: 'Condição 1', exact: true });
    await expectFormula(condition, RECURRENCE_CONDITION);
    await blockLayer(page, HISTORY_BLOCKS.earnedPoints, 'Cálculo').click();
    await expectFormula(formulaOf(page, HISTORY_BLOCKS.earnedPoints), EARNED_POINTS_FORMULA);
  });

  await test.step('a Prévia de fevereiro de 2026 conta os itens do Múltiplo', async () => {
    await openBottomTab(page, 'Prévia');
    await fixPeriod(previewPanel(page), 'periodo', DATA_MONTH);
    const response = await runPreview(page);
    expect(response.status(), 'rodar a prévia').toBe(200);
    await expect(previewPanel(page).getByRole('status')).toHaveText(`Prévia pronta: ${HISTORY_TOTALS.read} registros contados`);
    const counts = previewCounts(page, HISTORY_BLOCKS.scores);
    await expect(counts).toContainText(`${SCORES_COUNTS.found} com itens`);
    await expect(counts).toContainText(`${SCORES_COUNTS.noItems} sem itens`);
    await expect(counts).toContainText(`${SCORES_COUNTS.overLimit} acima do limite`);
    await expect(counts).toContainText(`média de ${SCORES_COUNTS.average} item por registro`);
    await expect(counts).toContainText(`máximo de ${SCORES_COUNTS.max}`);
    // Client 1 (invoices 1, 4 and 17) has the 2 items of the maximum.
    await expect(previewPanel(page).getByRole('list', { name: `Com o máximo de itens em ${HISTORY_BLOCKS.scores}: chaves de exemplo`, exact: true })).toContainText('nota_id 1 · item_seq 1');
  });
});
