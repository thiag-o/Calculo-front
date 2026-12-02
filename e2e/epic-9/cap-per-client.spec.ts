// Epic 9 · the cap per client (the state by key; backend plan, Contratos, "Teto por cliente, primeira execução"), on a copy of the
// "Campanha de referência — teto por cliente" with a new state of its own (200,00 fixed, by `cliente_id`): after the batch of
// February, the section Estado "8 chaves · 48 registros"; in Estados, "8 chaves", client 2 with 30,74 and client 8 with 124,65;
// the statement filtered by client 1 (its initial value and its 9 records, v1 to v10); and "Ajustar valor" of the key 2, which
// sends the key and the version of the key. Both modes.
import { suffix } from '../epic-2/support/screens';
import type { Schemas } from '../support/contract';
import { CAP_WORKFLOW } from './support/campaign';
import { CAP_RUN } from './support/expected';
import { expect, test } from './support/fixtures';
import { adjustDialog, copyWithNewState, csvByColumn, csvLine, currentValueBox, runBatch, sendAdjustment, stateSection, statementRows, valueRow } from './support/screens';

const REASON = 'Bônus de atendimento ao cliente 2';

test('o teto por cliente: 8 chaves, os valores de cada uma, o extrato de uma chave e o ajuste da chave 2', async ({ page, epic9 }) => {
  test.setTimeout(epic9.mode === 'real' ? 300_000 : 90_000);
  const id = suffix();
  const name = `Campanha teto lote e2e ${id}`;
  const stateName = `Teto lote ${id}`;
  await copyWithNewState(page, epic9, CAP_WORKFLOW, name, stateName);
  const { panel } = await runBatch(page, epic9, name);

  await test.step('o painel: a seção Estado com as chaves e o CSV com o teto de cada registro', async () => {
    await expect(stateSection(page)).toContainText(`${stateName} · ${CAP_RUN.keys} chaves · 48 registros`);
    const rows = await csvByColumn(page, panel);
    expect(csvLine(rows, { nota_id: '11', item_seq: '3' }), '(11, 3): o teto do cliente 3 acaba').toMatchObject({ pontos_cliente: '50.87', teto_restante: '0.00' });
  });

  await test.step('Estados: 8 chaves, o cliente 2 com 30,74 e o 8 com 124,65', async () => {
    await stateSection(page).getByRole('button', { name: 'Abrir estado', exact: true }).click();
    await expect(currentValueBox(page)).toContainText(`${CAP_RUN.keys} chaves`);
    await expect(valueRow(page, '2')).toContainText('30,74');
    await expect(valueRow(page, '8')).toContainText('124,65');
  });

  await test.step('o extrato filtrado pelo cliente 1', async () => {
    await page.getByRole('group', { name: 'Filtrar o extrato pela chave', exact: true }).getByRole('searchbox', { name: 'cliente_id', exact: true }).fill('1');
    await expect(statementRows(page)).toHaveCount(CAP_RUN.client1Lines);
    await expect(statementRows(page).last()).toContainText('Valor inicial');
  });

  await test.step('Ajustar valor da chave 2', async () => {
    await valueRow(page, '2').getByRole('button', { name: 'Ajustar valor da chave 2', exact: true }).click();
    await expect(adjustDialog(page)).toContainText('Chave 2 · Valor atual 30,74 · versão 7');
    const response = await sendAdjustment(page, '50,00', REASON);
    expect(response.status(), 'ajustar a chave 2').toBe(201);
    expect(response.request().postDataJSON()).toEqual({
      key: { cliente_id: '2' },
      expected_version: 7,
      value: '50.00',
      reason: REASON,
      cascade_simulation_id: null,
    } satisfies Schemas['NewStateAdjustment']);
    await expect(adjustDialog(page)).toHaveCount(0);
    await expect(valueRow(page, '2')).toContainText('50,00');
  });
});
