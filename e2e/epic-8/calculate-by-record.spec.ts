// Epic 8 · "Calcular" by record on the "Campanha de referência — histórico" (fluxo 3, roteiro 5), with the period of
// February 2026, against the table of Contratos calculated by hand:
// - (1, 1): client 1, the 2 items in the order of the date; rule 1 of "Recorrência"; `ja_pontuou` verdadeiro,
//   `pontos_historico` 20,00, `compras_historico` 2 and `pontos_finais` 28,34;
// - (2, 2): client 2, 1 item; `elegivel` falso, so rule 2 (`ja_pontuou` verdadeiro, no bonus) and `pontos_finais` 0,00;
// - (5, 1): client 4, 1 item of the campaign 2; `ja_pontuou` falso and `pontos_historico` 0,00, with `compras_historico` 1
//   (the `onde` takes the item out of the sum, not out of the count);
// - (17, 2): client 1; `pontos_finais` 150,00, by the ceiling (148,32 + 5,00 passes it).
// Both modes; nothing is saved.
import type { Locator } from '@playwright/test';
import { openBottomTab, openWorkflowEditor, shownValue, traceBlock } from '../epic-5/support/screens';
import { signIn } from '../support/screens';
import { HISTORY_BLOCKS, HISTORY_WORKFLOW } from './support/campaign';
import { CLIENT_ITEMS, historyRecord, type HistoryRecord } from './support/expected';
import { expect, test } from './support/fixtures';
import { calculateRecord, itemRows } from './support/screens';

/** A number of the API ("28.34") as the screen writes it ("28,34"). */
const brazilian = (value: string) => value.replace('.', ',');
const word = (value: boolean) => (value ? 'verdadeiro' : 'falso');

/** The outputs of the record, as "Saídas" shows them. */
async function expectOutputs(form: Locator, expected: HistoryRecord): Promise<void> {
  const outputs = form.getByRole('region', { name: 'Saídas', exact: true });
  await expect(shownValue(outputs, 'pontos')).toHaveText(brazilian(expected.pontos));
  await expect(shownValue(outputs, 'elegivel')).toHaveText(word(expected.elegivel));
  await expect(shownValue(outputs, 'ja_pontuou')).toHaveText(word(expected.ja_pontuou));
  await expect(shownValue(outputs, 'pontos_historico')).toHaveText(brazilian(expected.pontos_historico));
  await expect(shownValue(outputs, 'compras_historico')).toHaveText(expected.compras_historico);
  await expect(shownValue(outputs, 'pontos_finais')).toHaveText(brazilian(expected.pontos_finais));
}

/** The items of "Pontuações anteriores" in the trace of the record: the count and each item, in order. */
async function expectItems(form: Locator, client: string): Promise<void> {
  const block = traceBlock(form, HISTORY_BLOCKS.scores);
  const items = CLIENT_ITEMS[client] ?? [];
  await expect(block).toContainText(items.length === 1 ? '1 item' : `${items.length} itens`);
  const rows = itemRows(block, HISTORY_BLOCKS.scores);
  await expect(rows).toHaveCount(items.length);
  for (const [index, item] of items.entries()) {
    await expect(rows.nth(index).getByRole('cell')).toHaveText([item.campanha_id, item.valor_compra ?? 'vazio', item.taxa, item.data_pontuacao]);
  }
}

const CASES = [
  { key: { nota_id: '1', item_seq: '1' }, client: '1', rule: 'Regra 1', why: 'já pontuou e é elegível: o bônus' },
  { key: { nota_id: '2', item_seq: '2' }, client: '2', rule: 'Regra 2', why: 'já pontuou, mas não é elegível: sem bônus' },
  { key: { nota_id: '5', item_seq: '1' }, client: '4', rule: 'Regra 3', why: 'o item é da campanha 2: fora do onde, mas na contagem' },
  { key: { nota_id: '17', item_seq: '2' }, client: '1', rule: 'Regra 1', why: 'os pontos com o bônus passam do teto' },
] as const;

test('o Calcular de (1, 1), (2, 2), (5, 1) e (17, 2) traz os itens e os valores da conta à mão', async ({ page, epic8 }) => {
  test.setTimeout(epic8.mode === 'real' ? 180_000 : 90_000);
  await signIn(page, epic8.account('admin'));
  await openWorkflowEditor(page, HISTORY_WORKFLOW);
  await openBottomTab(page, 'Calcular');

  for (const { key, client, rule, why } of CASES) {
    await test.step(`(${key.nota_id}, ${key.item_seq}): ${why}`, async () => {
      const expected = historyRecord(key.nota_id, key.item_seq);
      const form = await calculateRecord(page, key);
      await expect(form.getByRole('status')).toHaveText(`Resultado do cálculo: ${expected.status === 'ok' ? 'ok' : 'com avisos'}`);
      await expectItems(form, client);
      await expect(traceBlock(form, HISTORY_BLOCKS.recurrence)).toContainText(rule);
      await expectOutputs(form, expected);
    });
  }
});
