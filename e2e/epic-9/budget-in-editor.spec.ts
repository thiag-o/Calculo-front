// Epic 9 · the "Campanha de referência — orçamento" in the editor (fluxo 1 of the epic, E9-22 to E9-25): the block "Orçamento"
// (category `cat-state`, type "Estado") with the rule `estado - MÍN(pontos, estado)` and its two outputs; in the properties, the
// state "Orçamento da campanha", global, `Decimal, 2 casas`, whose initial value comes from `campanha.campanhas`; the "Prévia" of
// February 2026 ("começa em 1.000,00 · termina em 0,00 · 48 registros aplicados", from the initial value); and "Calcular" of
// (1, 1) ("Antes 1.000,00 · depois 976,66", `pontos_concedidos` 23,34) and of (10, 2) ("depois 954,32": "Calcular" does not
// count the records before it). Both modes, on the shared workflow, which nothing here changes (the state has no value yet:
// no flow executes the shared workflow, each one runs on its own copy).
import { expectFormula, properties } from '../epic-4/support/screens';
import { openBottomTab, openWorkflowEditor, previewPanel, runPreview, shownValue, traceBlock } from '../epic-5/support/screens';
import { fixPeriod } from '../epic-6/support/screens';
import { calculateRecord } from '../epic-8/support/screens';
import { signIn } from '../support/screens';
import { BUDGET_BLOCK, BUDGET_STATE, BUDGET_WORKFLOW, DATA_MONTH, RULE } from './support/campaign';
import { BUDGET_FIRST_RUN, stateRecord } from './support/expected';
import { expect, test } from './support/fixtures';
import { initialValueBox, outputField, previewStateLine, ruleField, stateBlock, stateLayer, stateProperties } from './support/screens';

/** A number of the API ("976.66") as the screen writes it ("976,66"). */
const brazilian = (value: string) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

test('o orçamento no editor: o bloco, a regra, o estado, a Prévia e o Calcular de (1, 1) e (10, 2)', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 240_000 : 90_000);
  await signIn(page, epic9.account('admin'));
  await openWorkflowEditor(page, BUDGET_WORKFLOW);

  await test.step('o bloco Orçamento no canvas, com a categoria do Estado', async () => {
    const block = stateBlock(page, BUDGET_BLOCK);
    await expect(block).toBeVisible();
    await expect(block.locator('.fc-canvas-category')).toHaveAttribute('data-kind', 'state');
    await expect(block.getByRole('list', { name: 'Produz', exact: true })).toContainText('pontos_concedidos');
    await expect(block.getByRole('list', { name: 'Produz', exact: true })).toContainText('orcamento_restante');
  });

  await test.step('nas propriedades: o estado global, a regra e as saídas', async () => {
    // The blocks overlap on the canvas of the reference campaign: the layers select it.
    await stateLayer(page, BUDGET_BLOCK).click();
    const block = stateProperties(page);
    await expect(block.getByRole('combobox', { name: /^Estado/ })).toContainText(`${BUDGET_STATE} · Global`);
    await expect(block).toContainText('Decimal, 2 casas · Global');
    await expectFormula(ruleField(page, BUDGET_BLOCK), RULE);
    await expectFormula(outputField(page, 'pontos_concedidos'), 'estado_antes - estado_depois');
    await expectFormula(outputField(page, 'orcamento_restante'), 'estado_depois');
    await expect(properties(page)).toContainText('Use estado para o valor antes deste registro.');
  });

  await test.step('a Prévia de fevereiro aplica o estado em memória, a partir do valor inicial', async () => {
    await openBottomTab(page, 'Prévia');
    await fixPeriod(previewPanel(page), 'periodo', DATA_MONTH);
    expect((await runPreview(page)).status(), 'rodar a prévia').toBe(200);
    const line = previewStateLine(page, BUDGET_STATE);
    await expect(line).toContainText(
      `começa em ${brazilian(BUDGET_FIRST_RUN.before)} · termina em ${brazilian(BUDGET_FIRST_RUN.after)} · ${BUDGET_FIRST_RUN.records} registros aplicados`,
    );
    await expect(line).toContainText('valor inicial');
    await expect(previewPanel(page)).toContainText('A prévia não altera o estado.');
  });

  await test.step('o Calcular de (1, 1) e de (10, 2) parte do valor inicial e não altera o estado', async () => {
    await openBottomTab(page, 'Calcular');
    for (const key of [{ nota_id: '1', item_seq: '1' }, { nota_id: '10', item_seq: '2' }]) {
      const form = await calculateRecord(page, key);
      const before = BUDGET_FIRST_RUN.before;
      // "Calcular" does not count the records before this one in the batch: the state starts at its initial value.
      const after = (Number(before) - Number(stateRecord(key.nota_id, key.item_seq).pontos)).toFixed(2);
      const node = traceBlock(form, BUDGET_BLOCK);
      await expect(node).toContainText(`Antes ${brazilian(before)} · depois ${brazilian(after)}`);
      await expect(node).toContainText('valor inicial');
      const outputs = form.getByRole('region', { name: 'Saídas', exact: true });
      await expect(shownValue(outputs, 'pontos_concedidos')).toHaveText(brazilian(stateRecord(key.nota_id, key.item_seq).pontos));
      await expect(shownValue(outputs, 'orcamento_restante')).toHaveText(brazilian(after));
      await expect(form).toContainText('O Calcular não altera o estado.');
    }
  });

  await test.step('Abrir estado: o valor inicial vem de campanha.campanhas, e o estado ainda não tem valor', async () => {
    await stateLayer(page, BUDGET_BLOCK).click();
    await stateProperties(page).getByRole('button', { name: 'Abrir estado', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: BUDGET_STATE, exact: true })).toBeVisible();
    await expect(initialValueBox(page)).toContainText(/campanhas, orcamento_total, onde id = 1/);
    await expect(initialValueBox(page)).toContainText('Usado só enquanto o estado (ou a chave) ainda não tem valor.');
  });
});
