// Epic 8 · the limit of items and "Sem itens" of the Fonte Múltiplo (fluxo 6, roteiro 8), in the editor of a copy of the
// "Campanha de referência — histórico" (the shared workflow is not changed): with the limit 1, "Calcular" of (1, 1), whose
// client has 2 items, ends with the error `item_limit_exceeded` in the block; back to 10.000 and with "Sem itens: Descartar o
// registro", (3, 1), whose client has no item in the window, comes back ignored. Both modes.
import { suffix } from '../epic-2/support/screens';
import { draftSaved } from '../epic-4/support/screens';
import { openBottomTab, openEditor, traceBlock } from '../epic-5/support/screens';
import { chooseOption } from '../epic-6/support/screens';
import { openWorkflow } from '../epic-7/support/screens';
import type { Schemas } from '../support/contract';
import { HISTORY_BLOCKS } from './support/campaign';
import { expect, test } from './support/fixtures';
import { blockLayer, calculateRecord, copyHistory, sourceProperties } from './support/screens';

type Definition = Schemas['WorkflowDefinition'];

/** The Múltiplo of the saved definition. */
function scoresOf(definition: Definition): Schemas['MultipleSourceNode'] | undefined {
  const all = (nodes: Definition['root']['nodes']): Definition['root']['nodes'] => nodes.flatMap((node) => (node.type === 'group' ? [node, ...all(node.nodes)] : [node]));
  return all(definition.root.nodes).find((node): node is Schemas['MultipleSourceNode'] => node.type === 'source' && node.mode === 'multiple');
}

test('com o limite 1, o Calcular de (1, 1) dá erro; com Sem itens Descartar, (3, 1) sai ignorado', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 90_000);
  const name = `Campanha histórico limite e2e ${suffix()}`;
  await copyHistory(page, epic8, name);
  await openWorkflow(page, name);
  await openEditor(page, name);
  const scope = HISTORY_BLOCKS.scores;
  const limit = sourceProperties(page).getByRole('textbox', { name: `Limite de itens por registro (${scope})`, exact: true });

  await test.step('limite de 1 item: o cliente 1 tem 2, e o registro dá erro no bloco', async () => {
    await blockLayer(page, scope, 'Fonte Múltiplo').click();
    const saved = draftSaved(page, (definition) => scoresOf(definition)?.row_limit === 1);
    await limit.fill('1');
    await limit.press('Enter');
    await saved;
    await openBottomTab(page, 'Calcular');
    const form = await calculateRecord(page, { nota_id: '1', item_seq: '1' });
    await expect(form.getByRole('status')).toHaveText('Resultado do cálculo: erro');
    const block = traceBlock(form, scope);
    await expect(block).toContainText('item_limit_exceeded');
    await expect(block).toContainText('Aumente o limite do bloco ou filtre mais');
  });

  await test.step('limite de volta a 10.000 e Sem itens Descartar: (3, 1) sem itens sai ignorado', async () => {
    await blockLayer(page, scope, 'Fonte Múltiplo').click();
    const restored = draftSaved(page, (definition) => scoresOf(definition)?.row_limit === 10_000);
    await limit.fill('10000');
    await limit.press('Enter');
    await restored;
    const discard = draftSaved(page, (definition) => scoresOf(definition)?.no_items === 'discard');
    await chooseOption(page, sourceProperties(page).getByRole('combobox', { name: `Sem itens (${scope})`, exact: true }), 'Descartar o registro');
    await discard;
    await openBottomTab(page, 'Calcular');
    const form = await calculateRecord(page, { nota_id: '3', item_seq: '1' });
    await expect(form.getByRole('status')).toHaveText('Resultado do cálculo: ignorado');
    await expect(traceBlock(form, scope)).toContainText('Nenhum item');
    await expect(form).toContainText('no_items');
  });
});
