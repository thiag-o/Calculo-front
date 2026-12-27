// Epic 13, flows of the batch (test script, steps 5 to 9): the Operador runs the closing of February: the plan says the origin
// runs and delivers, the wait shows in the section Dependências, 18 records are ok and 2 blocked, and the CSV is the expected
// one; the second batch asks to confirm the period, says the result is reused and runs nothing of the origin; a blocked record
// leads to the record of the origin, where the errors are dismissed; "Reprocessar falhas" delivers the two.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CLOSING_CSV } from '../support/dependencies-simulation';
import { expect, test } from './support/fixtures';
import { deliveredLines, dependenciesSection, executionOfAddress, noteValues, finishRuns, openClosingTrigger, origins, panelStatus, total, waitForStatus } from './support/screens';

const DRAWER = 'Trace do registro';

/**
 * The lines a batch delivers according to the reference file of the back (`FLUXO_BACKEND_DIR`; without it, the copy of the
 * simulation, for the closing): those calculated, by the key.
 */
async function referenceLines(name: 'expected.csv' | 'expected_dependency.csv', keys: readonly string[]): Promise<Record<string, string>[]> {
  const dir = process.env.FLUXO_BACKEND_DIR?.trim();
  const text = dir ? await readFile(path.join(dir, 'tests/fixtures/reference_campaign', name), 'utf8') : CLOSING_CSV;
  const [header = [], ...rows] = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(','));
  return rows
    .map((row) => Object.fromEntries(header.map((column, index) => [column, row[index] ?? ''])))
    .filter((line) => line.status === 'ok' || line.status === 'ok_with_warnings')
    .map((line) => ({ ...line, key: keys.map((key) => line[key]).join('/') }));
}

test('o Operador executa o fechamento, reaproveita o resultado, abre o registro da origem, dispensa e reprocessa', async ({ page, epic13 }) => {
  test.setTimeout(420_000);
  const pair = await epic13.pair();
  epic13.simulation?.declareDependency();
  await epic13.enter(page, 'operator');
  let closingRun = '';

  await test.step('o plano: a origem vai rodar e entregar', async () => {
    const dialog = await openClosingTrigger(page, pair);
    await expect(origins(dialog)).toContainText(pair.originName);
    await expect(origins(dialog)).toContainText('Vai rodar e entregar o CSV dela.');
    await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    closingRun = executionOfAddress(page);
  });

  await test.step('a espera e os dois terminados: 18 certos e 2 bloqueados', async () => {
    await expect(dependenciesSection(page)).toContainText(pair.originName);
    await expect(dependenciesSection(page)).toContainText('Disparada por esta execução');
    if (epic13.simulation) await expect(panelStatus(page)).toContainText('Aguardando dependências');
    await finishRuns(page, epic13, epic13.apiOrigin());
    await expect(total(page, 'Ok')).toContainText('18', { timeout: 15_000 });
    await expect(total(page, 'Bloqueados')).toContainText('2');
  });

  await test.step('o CSV do fechamento é o esperado', async () => {
    const expected = await referenceLines('expected_dependency.csv', ['nota_id']);
    expect(noteValues(await deliveredLines(page))).toEqual(Object.fromEntries(expected.map((line) => [line.key, [line.pontos_nota, line.itens_pontuados]])));
  });

  await test.step('o CSV da origem é o esperado (modo real)', async () => {
    const [originRun] = await epic13.executionsOf(page, pair.originId);
    await dependenciesSection(page).getByRole('link', { name: pair.originName }).or(dependenciesSection(page).getByRole('button', { name: new RegExp(pair.originName) })).first().click();
    await expect(page).toHaveURL(new RegExp(`/executions/${originRun}$`));
    if (epic13.mode === 'real') {
      const keys = ['nota_id', 'item_seq'];
      const expected = await referenceLines('expected.csv', keys);
      const delivered = await deliveredLines(page, keys);
      expect(Object.fromEntries([...delivered].map(([key, line]) => [key, [line.pontos, line.elegivel]]))).toEqual(
        Object.fromEntries(expected.map((line) => [line.key, [line.pontos, line.elegivel]])),
      );
    }
  });

  await test.step('o segundo disparo reaproveita o resultado e não roda a origem de novo', async () => {
    const before = await epic13.executionsOf(page, pair.originId);
    const dialog = await openClosingTrigger(page, pair);
    await expect(origins(dialog)).toContainText('Reaproveita o resultado de');
    await dialog.getByRole('button', { name: 'Executar lote', exact: true }).click();
    await dialog.getByRole('button', { name: 'Executar mesmo assim', exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(closingRun));
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    await expect(dependenciesSection(page)).toContainText('Resultado reaproveitado');
    if (epic13.mode === 'real') await waitForStatus(page, epic13.apiOrigin(), executionOfAddress(page), ['completed_with_errors']);
    expect(await epic13.executionsOf(page, pair.originId)).toEqual(before);
  });

  await test.step('o filtro "bloqueado" traz só as notas 5 e 14, cada uma com o item da origem', async () => {
    await page.goto(`/executions/${closingRun}`);
    const records = page.getByRole('table', { name: /^Registros/ });
    await expect(records.getByRole('button', { name: 'Abrir o trace de nota_id 1', exact: true })).toBeVisible();
    await page.getByRole('group', { name: 'Filtros dos registros' }).getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name: 'bloqueado' }).click();
    await expect(records.getByRole('button', { name: /^Abrir o trace de/ })).toHaveText(['nota_id 5', 'nota_id 14']);
    const drawer = page.getByRole('dialog', { name: DRAWER });
    for (const [note, item] of [['14', '1'], ['5', '3']] as const) {
      await records.getByRole('button', { name: `Abrir o trace de nota_id ${note}`, exact: true }).click();
      await expect(drawer.getByRole('button', { name: `Abrir o registro nota_id ${note} · item_seq ${item} de ${pair.originName}`, exact: true })).toBeVisible();
      if (note === '14') await drawer.getByRole('button', { name: 'Fechar' }).first().click();
    }
  });

  await test.step('o registro bloqueado leva ao item da origem', async () => {
    const drawer = page.getByRole('dialog', { name: DRAWER });
    await drawer.getByRole('button', { name: `Abrir o registro nota_id 5 · item_seq 3 de ${pair.originName}`, exact: true }).click();
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}\?record=[0-9a-f]{64}$/);
    await expect(page.getByRole('dialog', { name: DRAWER })).toContainText('item_seq 3');
    await page.getByRole('dialog', { name: DRAWER }).getByRole('button', { name: 'Fechar' }).first().click();
  });

  await test.step('os 2 erros são ignorados na origem', async () => {
    await page.getByRole('button', { name: /^Ignorar com justificativa os 2 registros/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Ignorar 2 registros com erro?' });
    await dialog.getByRole('textbox', { name: 'Justificativa' }).fill('Itens de teste, sem pontuação nesta campanha.');
    await dialog.getByRole('button', { name: 'Ignorar com justificativa', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(total(page, 'Ignorados com justificativa')).toContainText('2');
  });

  await test.step('Reprocessar falhas entrega as notas 5 e 14', async () => {
    await page.goto(`/executions/${closingRun}`);
    await page.getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
    await page.getByRole('dialog', { name: 'Reprocessar falhas' }).getByRole('button', { name: 'Reprocessar falhas', exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(closingRun));
    await expect(page).toHaveURL(/\/executions\/[0-9a-f-]{36}$/);
    if (epic13.mode === 'real') {
      await waitForStatus(page, epic13.apiOrigin(), executionOfAddress(page), ['completed']);
      await page.reload();
    }
    await expect(total(page, 'Ok')).toContainText('2');
    await expect(total(page, 'Bloqueados')).toHaveCount(0);
    // The values of the two notes without the items dismissed in the origin (reference campaign, rule 20, step 7).
    const delivered = await deliveredLines(page);
    expect(noteValues(delivered)).toEqual({ '5': ['123.89', '2'], '14': ['159.73', '2'] });
    expect([...delivered.values()].map((line) => line.revision)).toEqual(['1', '1']);
  });
});
