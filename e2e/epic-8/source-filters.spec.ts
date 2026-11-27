// Epic 8 · the filters of a Fonte block with a variable of the record and a relative date (roteiro 10), on a copy of the
// "Campanha de referência — histórico": in "Pontuações anteriores", a new filter compares `cliente_id` of the dataset with
// the variable `cliente_id` of the record, and the date filter goes from "@periodo.inicio" to "Hoje". The draft saves
// `values: ["cliente_id"]` and the anchor `now`, and the preview of February 2026 finds no item (the scores are all from
// before February 2026, far from the last 30 days of today). Both modes.
import type { Page } from '@playwright/test';
import { suffix } from '../epic-2/support/screens';
import { draftSaved } from '../epic-4/support/screens';
import { openBottomTab, openEditor, previewCounts, previewPanel, runPreview } from '../epic-5/support/screens';
import { chooseOption, fixPeriod } from '../epic-6/support/screens';
import { openWorkflow } from '../epic-7/support/screens';
import type { Schemas } from '../support/contract';
import { DATA_MONTH, HISTORY_BLOCKS } from './support/campaign';
import { HISTORY_RECORDS } from './support/expected';
import { expect, test } from './support/fixtures';
import { blockLayer, copyHistory, sourceProperties } from './support/screens';

type Definition = Schemas['WorkflowDefinition'];

/** The filters of the Múltiplo in the saved definition. */
function scoresFilters(definition: Definition): Schemas['SourceFilter'][] {
  const all = (nodes: Definition['root']['nodes']): Definition['root']['nodes'] => nodes.flatMap((node) => (node.type === 'group' ? [node, ...all(node.nodes)] : [node]));
  const node = all(definition.root.nodes).find((each) => each.type === 'source' && each.mode === 'multiple');
  return node?.type === 'source' && node.mode === 'multiple' ? node.filters : [];
}

/** The radio "Comparar com" of a filter. */
const compareWith = (page: Page, number: number, kind: 'Valor' | 'Variável' | 'Data relativa') =>
  sourceProperties(page).getByRole('radiogroup', { name: `Comparar com (filtro ${number})`, exact: true }).getByRole('radio', { name: kind, exact: true });

test('um filtro com Variável do registro e outro com Data relativa a partir de Hoje mudam a Prévia', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 90_000);
  const name = `Campanha histórico filtros e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await openWorkflow(page, name);
  await openEditor(page, name);
  await blockLayer(page, HISTORY_BLOCKS.scores, 'Fonte Múltiplo').click();
  const block = sourceProperties(page);

  await test.step('Variável: cliente_id do dataset igual ao cliente_id do registro', async () => {
    await block.getByRole('button', { name: 'Incluir filtro', exact: true }).click();
    await chooseOption(page, block.getByRole('combobox', { name: 'Variável (filtro 2)', exact: true }), 'cliente_id');
    await compareWith(page, 2, 'Variável').click();
    const saved = draftSaved(page, (definition) => scoresFilters(definition)[1]?.values[0] === 'cliente_id');
    await block.getByRole('combobox', { name: 'Valor (filtro 2)', exact: true }).click();
    await page.getByRole('listbox', { name: 'Variáveis (Valor, filtro 2)', exact: true }).getByRole('option', { name: /^cliente_id/ }).click();
    const filter = scoresFilters((((await saved).request().postDataJSON()) as Schemas['DraftUpdate']).definition)[1];
    expect(filter).toMatchObject({ operator: '=', values: ['cliente_id'], anchor: null });
  });

  await test.step('Data relativa: nos últimos 30 dias antes de Hoje', async () => {
    await expect(compareWith(page, 1, 'Data relativa')).toBeChecked();
    const saved = draftSaved(page, (definition) => scoresFilters(definition)[0]?.anchor === 'now');
    await block.getByRole('combobox', { name: 'Dias antes de (filtro 1)', exact: true }).click();
    await page.getByRole('option', { name: 'Hoje', exact: true }).click();
    const filter = scoresFilters((((await saved).request().postDataJSON()) as Schemas['DraftUpdate']).definition)[0];
    expect(filter).toMatchObject({ operator: 'last_days', values: ['30'], anchor: 'now' });
  });

  await test.step('a Prévia de fevereiro não acha item nos últimos 30 dias de hoje', async () => {
    await openBottomTab(page, 'Prévia');
    await fixPeriod(previewPanel(page), 'periodo', DATA_MONTH);
    expect((await runPreview(page)).status(), 'rodar a prévia').toBe(200);
    const counts = previewCounts(page, HISTORY_BLOCKS.scores);
    await expect(counts).toContainText('0 com itens');
    await expect(counts).toContainText(`${HISTORY_RECORDS.length} sem itens`);
  });
});
